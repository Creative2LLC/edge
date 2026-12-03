import { createMediaPicture } from '../../scripts/remote-picture.js';
import resolveSiteHref from '../../scripts/link-utils.js';
import { applyButtonStyle } from '../../scripts/button-utils.js';
import { readListFilterState, writeListFilterState } from '../../scripts/list-filter-state.js';
import { showSkeleton, clearSkeleton, setButtonLoading } from '../../scripts/skeleton.js';
import { observeCardTextBudget } from '../../scripts/card-text-budget.js';
import {
  DEFAULT_LIST_SORT,
  normalizeListSort,
} from '../../scripts/list-sort.js';
import {
  createPaginationControls,
  isPaginationMode,
  normalizePaginationMode,
} from '../../scripts/pagination-controls.js';
import {
  getBlockRows,
  readLinkField,
  readTextField,
} from '../../scripts/block-field-utils.js';

// Blogs offer four sorts (client list, 2026-11-13). The API sends the full library list
// (resources share it), so the block keeps only these, in this order, with these labels.
// Any other sort (an old link, a different admin default) falls back to newest first.
const ARTICLE_SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title_asc', label: 'A-Z' },
  { value: 'title_desc', label: 'Z-A' },
];
// Offered only while a search is typed (the API's default order for a search).
const RELEVANCE_SORT = { value: 'relevance', label: 'Best match' };

// "Browse by area" is this fixed list (client, 2026-11-20), in this order, whether or not
// any blog carries an area yet. The values are the backend's primary_area slugs
// (BlogTaxonomyService), which the API filters on as areas[]. An area no blog carries
// yet simply shows no results.
const BLOG_AREAS = [
  { value: 'news', label: 'News' },
  { value: 'missing', label: 'Missing' },
  { value: 'exploited', label: 'Exploited' },
  { value: 'prevention', label: 'Prevention' },
  { value: 'partners', label: 'Partners' },
  { value: 'child-sex-trafficking', label: 'Child Sex Trafficking' },
  { value: 'unidentified', label: 'Unidentified' },
  { value: 'recovery-and-support', label: 'Recovery and Support' },
];

// The Refine row (Topic, Story type, Program or series) is off (client, 2026-11-20). Its
// code stays: links that arrive with one of those filters still apply it and show a chip
// that clears it. Set to true to bring the row back.
const SHOW_REFINE = false;

function normalizeArticleSort(value, fallback = DEFAULT_LIST_SORT) {
  const sort = normalizeListSort(value, fallback);
  return ARTICLE_SORTS.some((option) => option.value === sort) ? sort : DEFAULT_LIST_SORT;
}

const FIELD_LABELS = {
  heading: ['heading', 'title'],
  apiBaseUrl: ['api base url', 'api url', 'article api base url', 'article api url'],
  selected: ['selected', 'selected ids', 'selected slugs', 'article ids', 'selected articles'],
  exclude: ['exclude', 'exclude slugs', 'excluded slugs', 'excluded articles'],
  filters: ['filters', 'preset filters'],
  pageSize: ['page size', 'items per page', 'limit', 'initial count'],
  searchPlaceholder: ['search placeholder', 'placeholder'],
  loadMoreText: ['load more text', 'load more'],
  paginationMode: ['pagination mode', 'display mode', 'results mode'],
  audiencePreset: ['audience preset', 'preset audience', 'default audience'],
  issuePreset: ['issue preset', 'preset issue', 'default issue'],
  typePreset: ['type preset', 'preset type', 'default type'],
  tagPreset: ['tag preset', 'preset tag', 'default tag'],
  detailBasePath: ['detail base path', 'article detail base path', 'article base path', 'blog base path'],
};

const FIELD_COLUMN_INDEX = {
  heading: 0,
  apiBaseUrl: 1,
  selected: 2,
  exclude: 3,
  filters: 4,
  pageSize: 5,
  searchPlaceholder: 6,
  loadMoreText: 7,
  paginationMode: 8,
  audiencePreset: 9,
  issuePreset: 10,
  typePreset: 11,
  tagPreset: 12,
  detailBasePath: 13,
};

function normalizeText(value) { return `${value || ''}`.trim(); }

const TRUNCATED_ENDING = /\s*(?:\.{3}|…)$/;

/** An article body as plain text, with a space between blocks. */
function bodyText(html) {
  if (!html) return '';
  // An inert document: nothing in it runs or loads.
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  doc.body.querySelectorAll('figure, figcaption, script, style').forEach((el) => el.remove());
  doc.body.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, div, br, blockquote').forEach((el) => el.after(' '));
  return doc.body.textContent.replace(/\s+/g, ' ').trim();
}

/**
 * Imported blogs carry the old site's meta description as their excerpt, which
 * it had already cut at ~100 characters with "...". Shown as is, the text ran
 * out partway along a row, so the ellipsis landed after a word or two instead
 * of at the end of the line budget. When the excerpt was cut, carry on from the
 * same point in the body and let the card's line clamp add the ellipsis.
 */
function cardExcerpt(article) {
  const excerpt = normalizeText(article.excerpt);
  if (!TRUNCATED_ENDING.test(excerpt)) return excerpt;
  const stem = excerpt.replace(TRUNCATED_ENDING, '');
  const text = bodyText(article.body);
  const start = text.indexOf(stem.slice(0, 40));
  if (start < 0) return `${stem}…`;
  // Far more than five lines; the clamp shows what fits.
  return text.slice(start, start + 600);
}
function normalizeToken(value) { return normalizeText(value).toLowerCase(); }
function parseIntSafe(value, fallback = 9) {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
}
function normalizeApiBaseUrl(value) { return normalizeText(value).replace(/\/+$/, ''); }
function getRows(block) { return getBlockRows(block); }

function parseList(value) {
  const seen = new Set();
  return `${value || ''}`.split(/[\n,]+/).map((entry) => entry.trim()).filter((entry) => {
    const key = normalizeToken(entry);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseKeyValueLines(value) {
  return `${value || ''}`.split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean).reduce((map, entry) => {
    const [rawKey, ...rawValue] = entry.split(':');
    if (!rawValue.length) return map;
    map[normalizeToken(rawKey)] = rawValue.join(':').trim();
    return map;
  }, {});
}

function parseFilterLists(value) {
  const map = parseKeyValueLines(value);
  return {
    audience: parseList(map.audience || map.audiences),
    issue: parseList(map.issue || map.issues),
    type: parseList(map.type || map.types),
    tags: parseList(map.tag || map.tags),
  };
}

function splitSelectedArticles(values) {
  return values.reduce((accumulator, value) => {
    if (/^\d+$/.test(value)) accumulator.ids.push(value);
    else accumulator.slugs.push(value);
    return accumulator;
  }, { ids: [], slugs: [] });
}

function findUrlLikeValue(value) {
  const match = `${value || ''}`.match(/https?:\/\/[^\s<>"]+/i);
  return match ? match[0].replace(/[),.;]+$/, '') : '';
}

function getPropValue(scope, name) {
  return normalizeText(readLinkField(scope, name).value || readTextField(scope, name).value);
}

function readConfigValue(rows, name, fallback = '') {
  const propValue = rows
    .map((row) => readLinkField(row, name).value || readTextField(row, name).value)
    .find(Boolean);
  if (propValue) {
    return normalizeText(propValue) || fallback;
  }

  const columnIndex = FIELD_COLUMN_INDEX[name];
  if (columnIndex !== undefined) {
    const value = rows.map((row) => {
      const cell = [...row.children][columnIndex];
      if (!cell) return '';
      const anchor = cell.querySelector('a');
      if (anchor) return normalizeText(anchor.getAttribute('href') || anchor.textContent);
      if (name === 'apiBaseUrl') return findUrlLikeValue(cell.textContent) || normalizeText(cell.textContent);
      return normalizeText(cell.textContent);
    }).find(Boolean);
    if (value) return value;
  }

  if (name === 'apiBaseUrl') {
    const url = rows.map((row) => row.querySelector('a')?.href || findUrlLikeValue(row.textContent)).find(Boolean);
    if (url) return normalizeText(url);
  }

  return fallback;
}

function getLegacyValue(block, name) {
  const labels = FIELD_LABELS[name] || [];
  const row = getRows(block).find((entry) => entry.children.length === 2 && labels.some((label) => {
    const key = normalizeText(entry.children[0].textContent).toLowerCase();
    return key === label || key.includes(label);
  }));
  if (!row) return '';
  const valueCell = row.children[1];
  const anchor = valueCell.querySelector('a');
  return normalizeText(anchor?.getAttribute('href') || valueCell.textContent);
}

function getFieldValue(block, name, fallback = '') {
  const rows = getRows(block);
  return getPropValue(block, name)
    || readConfigValue(rows, name)
    || getLegacyValue(block, name)
    || fallback;
}

// A published page has one row per model field, in model order, and no field names.
// FIELD_COLUMN_INDEX describes the old one-row table, so on published pages the search
// placeholder and Load More label always showed their defaults, and a blank heading
// borrowed the next row's text. This is the model's order since 2026-05-14 and is only
// trusted when the row count matches. Only the optional text fields read it: the other
// fields keep their old readers, so live behaviour does not shift under them.
const PUBLISHED_ROWS = [
  'heading', 'apiBaseUrl', 'selected', 'exclude', 'pageSize', 'searchPlaceholder',
  'loadMoreText', 'paginationMode', 'audiencePreset', 'issuePreset', 'typePreset',
  'tagPreset', 'detailBasePath',
];

// FIELD_COLUMN_INDEX still counts the "filters" row the model dropped in May, so on a
// published page it read every later field one row late: Items Per Page came from the
// search placeholder (the authored value was never seen) and Results Navigation from an
// empty preset (authored pagination fell back to Load More). When the row count proves
// the current shape, read the right row; older published tables keep the old readers.
function readCurrentField(block, name, fallback = '') {
  const prop = getPropValue(block, name);
  if (prop) return prop;
  const rows = getRows(block);
  if (rows.length === PUBLISHED_ROWS.length && rows.every((row) => row.children.length === 1)) {
    const cell = rows[PUBLISHED_ROWS.indexOf(name)];
    const anchor = cell.querySelector('a');
    return normalizeText(anchor?.getAttribute('href') || cell.textContent) || fallback;
  }
  return getFieldValue(block, name, fallback);
}

// Optional text: what the author typed, or nothing. A blank field never falls back to
// built-in copy or to another field's row.
function readOptionalText(block, name) {
  const field = readTextField(block, name);
  if (field.source) return normalizeText(field.value);
  const rows = getRows(block);
  if (rows.length === PUBLISHED_ROWS.length && rows.every((row) => row.children.length === 1)) {
    return normalizeText(rows[PUBLISHED_ROWS.indexOf(name)].textContent);
  }
  return getLegacyValue(block, name);
}

let groupIdCounter = 0;
function groupId() {
  groupIdCounter += 1;
  return groupIdCounter;
}

function buildMessage(title, description) {
  const wrapper = document.createElement('div');
  wrapper.className = 'article-list-message';
  const heading = document.createElement('h2');
  heading.className = 'article-list-message-title';
  heading.textContent = title;
  wrapper.append(heading);
  if (description) {
    const text = document.createElement('p');
    text.className = 'article-list-message-copy';
    text.textContent = description;
    wrapper.append(text);
  }
  return wrapper;
}

function buildPill(label, className = '') {
  const pill = document.createElement('span');
  pill.className = `article-list-pill ${className}`.trim();
  pill.textContent = label;
  return pill;
}

function createFilterSelect(label) {
  const select = document.createElement('select');
  select.className = 'article-list-filter';
  select.setAttribute('aria-label', label);
  return select;
}

function createSortSelect(label) {
  const select = document.createElement('select');
  select.className = 'article-list-filter article-list-sort';
  select.setAttribute('aria-label', label);
  return select;
}

function createViewIcon(view) {
  const icon = document.createElement('span');
  icon.className = `article-list-view-icon article-list-view-icon-${view}`;
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = view === 'list'
    ? '<svg viewBox="0 0 20 20" fill="none"><path d="M4 5.5H16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4 10H16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M4 14.5H16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 20 20" fill="none"><rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1.2" stroke="currentColor" stroke-width="1.6"/><rect x="11" y="3.5" width="5.5" height="5.5" rx="1.2" stroke="currentColor" stroke-width="1.6"/><rect x="3.5" y="11" width="5.5" height="5.5" rx="1.2" stroke="currentColor" stroke-width="1.6"/><rect x="11" y="11" width="5.5" height="5.5" rx="1.2" stroke="currentColor" stroke-width="1.6"/></svg>';
  return icon;
}

function createViewToggleButton(label, view, activeView) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'article-list-view-button view-toggle-button';
  button.dataset.view = view;
  button.setAttribute('aria-label', `${label} view`);
  button.title = label;
  button.append(createViewIcon(view));
  if (view === activeView) button.classList.add('is-active');
  button.setAttribute('aria-pressed', String(view === activeView));
  return button;
}

function setFilterOptions(select, label, options = []) {
  select.replaceChildren();
  const defaultOption = document.createElement('option');
  defaultOption.value = '';
  defaultOption.textContent = label;
  select.append(defaultOption);
  options.forEach((option) => {
    const entry = document.createElement('option');
    entry.value = option.value;
    entry.textContent = option.label;
    select.append(entry);
  });
  select.disabled = options.length === 0;
}
function createChip(label, onRemove) {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'article-list-active-chip';
  chip.append(buildPill(label, 'is-active-chip'));
  const close = document.createElement('span');
  close.className = 'article-list-active-chip-close';
  close.textContent = 'x';
  chip.append(close);
  chip.addEventListener('click', onRemove);
  return chip;
}

function applyResultView(cardsContainer, buttons, view) {
  cardsContainer.dataset.view = view;
  buttons.forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function syncSelectValue(select, selectedValues) {
  const values = Array.from(selectedValues || []);
  const selected = values.length ? values[values.length - 1] : '';
  if (!selected) {
    select.value = '';
    return;
  }

  const option = [...select.options].find((entry) => normalizeToken(entry.value) === selected);
  select.value = option?.value || '';
}

function debounce(callback, wait = 300) {
  let timeoutId;
  return (...args) => {
    window.clearTimeout(timeoutId);
    timeoutId = window.setTimeout(() => callback(...args), wait);
  };
}

function ensurePreconnect(url) {
  try {
    const { origin } = new URL(url, window.location.href);
    if (origin === window.location.origin) return;

    const existing = [...document.head.querySelectorAll('link[rel="preconnect"]')]
      .some(({ href }) => href.replace(/\/$/, '') === origin);
    if (existing) return;

    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = origin;
    link.crossOrigin = '';
    document.head.append(link);
  } catch {
    // Ignore malformed author-provided URLs; fetch error handling will surface failures.
  }
}

function normalizeContentBasePath(value) {
  return normalizeText(value).replace(/\/+$/, '');
}

// The API's own URL wins. Detail Base Path is only for articles that come without one:
// the blog listing still carries a stale "/content/edge/resources/Blogs" from before the
// blogs moved to /about/ncmec-news, which would send every card to a 404.
function buildArticleHref(article, config) {
  const own = article.primary_url || article.detail_path || article.page_path;
  if (normalizeText(own)) return resolveSiteHref(own);

  const detailBasePath = normalizeContentBasePath(config.detailBasePath);
  if (detailBasePath && normalizeText(article.slug)) {
    return resolveSiteHref(`${detailBasePath}/${article.slug}`);
  }

  return resolveSiteHref(own);
}

let articleTitleSeq = 0;

function buildCard(article, index = 0, config = {}) {
  const card = document.createElement('article');
  card.className = 'article-list-card';
  card.style.setProperty('--article-card-index', String(index % 12));
  const linkHref = buildArticleHref(article, config);

  // The whole card opens the article. The cover is for the mouse and touch only
  // (tabindex -1, aria-hidden): it used to be a second focusable link, so keyboard
  // users tabbed twice per card and screen readers heard every article twice.
  // "Read More" below is the one real link, described by the title (2026-12-02).
  if (linkHref) {
    const cover = document.createElement('a');
    cover.className = 'article-list-card-link-cover';
    cover.href = linkHref;
    cover.tabIndex = -1;
    cover.setAttribute('aria-hidden', 'true');
    card.append(cover);
  }

  const image = article.thumbnail || article.header_image;
  if (image) {
    const media = document.createElement('div');
    media.className = 'article-list-card-media';
    // The EDS media copy, resized; the DAM image if the blog has none yet.
    media.append(createMediaPicture(article.thumbnail_media, image, { alt: article.title || 'Article image' }));
    card.append(media);
  }

  const body = document.createElement('div');
  body.className = 'article-list-card-body';
  // Cards carry no tag pills: they took a lot of room in the grid, and the listing's own
  // filters already do their job. A blog's tags still show in its header (article-details).

  if (normalizeText(article.article_date_label)) {
    const date = document.createElement('p');
    date.className = 'article-list-card-date';
    date.textContent = article.article_date_label;
    body.append(date);
  }

  const title = document.createElement('h3');
  // Shared listing-card title size (24px); the list view keeps its larger heading.
  title.className = 'article-list-card-title u-card-title';
  title.textContent = article.title || 'Article';
  articleTitleSeq += 1;
  title.id = `article-list-card-title-${articleTitleSeq}`;
  body.append(title);

  const excerptText = cardExcerpt(article);
  if (excerptText) {
    const excerpt = document.createElement('p');
    excerpt.className = 'article-list-card-excerpt';
    excerpt.textContent = excerptText;
    body.append(excerpt);
  }

  if (linkHref) {
    const link = document.createElement('a');
    link.className = 'article-list-card-link';
    link.href = linkHref;
    link.textContent = 'Read More';
    // Every card says "Read More": the title says which article.
    link.setAttribute('aria-describedby', title.id);
    // The shared text-link style draws its own arrow; the block no longer does.
    applyButtonStyle(link, 'text-link');
    body.append(link);
  }

  card.append(body);
  return card;
}

function buildShell(config) {
  const inner = document.createElement('div');
  inner.className = 'article-list-inner';
  const header = document.createElement('div');
  header.className = 'article-list-header';

  const headerTop = document.createElement('div');
  headerTop.className = 'article-list-header-top';

  if (config.heading) {
    const heading = document.createElement('h2');
    heading.className = 'article-list-heading';
    heading.textContent = config.heading;
    headerTop.append(heading);
  }

  const viewToggle = document.createElement('div');
  viewToggle.className = 'article-list-view-toggle view-toggle';
  const gridButton = createViewToggleButton('Grid', 'grid', config.defaultView);
  const listButton = createViewToggleButton('List', 'list', config.defaultView);
  viewToggle.append(gridButton, listButton);
  if (headerTop.children.length) header.append(headerTop);

  // Broad to narrow, each group named: area pills, then the Refine dropdowns,
  // then one row for search, sort and the grid/list switch (client mock-up).
  const controls = document.createElement('div');
  controls.className = 'article-list-controls';

  const searchWrap = document.createElement('label');
  searchWrap.className = 'article-list-search-wrap';
  const searchInput = document.createElement('input');
  searchInput.className = 'article-list-search';
  searchInput.type = 'search';
  searchInput.placeholder = config.searchPlaceholder;
  // The box has no visible label, so it needs a name even when the placeholder is blank.
  searchInput.setAttribute('aria-label', config.searchPlaceholder || 'Search articles');
  searchWrap.append(searchInput);
  // Search, sort and the grid/list switch share one row, under the filters
  // (client mock-up). It is built here and appended after the filter groups.
  const searchRow = document.createElement('div');
  searchRow.className = 'article-list-search-row';

  const areaGroup = document.createElement('div');
  areaGroup.className = 'article-list-group article-list-area-group';
  const areaLabel = document.createElement('p');
  areaLabel.className = 'article-list-group-label';
  areaLabel.id = `article-list-area-label-${groupId()}`;
  areaLabel.textContent = 'Browse by area';
  const areaPills = document.createElement('div');
  areaPills.className = 'article-list-area-pills';
  areaPills.setAttribute('role', 'group');
  areaPills.setAttribute('aria-labelledby', areaLabel.id);
  areaGroup.append(areaLabel, areaPills);
  controls.append(areaGroup);

  const refineGroup = document.createElement('div');
  refineGroup.className = 'article-list-group article-list-refine-group';
  const refineLabel = document.createElement('p');
  refineLabel.className = 'article-list-group-label';
  refineLabel.textContent = 'Refine';
  const issueSelect = createFilterSelect('Topic');
  const typeSelect = createFilterSelect('Story type');
  const tagSelect = createFilterSelect('Program or series');
  const sortSelect = createSortSelect('Sort articles');
  const filterRow = document.createElement('div');
  filterRow.className = 'article-list-filter-row';
  filterRow.append(issueSelect, typeSelect, tagSelect);
  const sortWrap = document.createElement('div');
  sortWrap.className = 'article-list-sort-wrap';
  const sortLabel = document.createElement('span');
  sortLabel.className = 'article-list-sort-label';
  sortLabel.textContent = 'Sort';
  sortWrap.append(sortLabel, sortSelect);
  refineGroup.append(refineLabel, filterRow);
  if (SHOW_REFINE) controls.append(refineGroup);
  searchRow.append(searchWrap, sortWrap, viewToggle);
  controls.append(searchRow);
  header.append(controls);
  inner.append(header);

  // Count first, then what is switched on, then the way to switch it off —
  // "Clear Filters" used to float between the chips and the count.
  const meta = document.createElement('div');
  meta.className = 'article-list-meta';
  const count = document.createElement('p');
  count.className = 'article-list-count';
  const activeFilters = document.createElement('div');
  activeFilters.className = 'article-list-active-filters';
  const clearAllButton = document.createElement('button');
  clearAllButton.className = 'article-list-clear-all';
  clearAllButton.type = 'button';
  clearAllButton.textContent = 'Clear all';
  clearAllButton.hidden = true;
  meta.append(count, activeFilters, clearAllButton);
  inner.append(meta);

  const cardsContainer = document.createElement('div');
  cardsContainer.className = 'article-list-grid';
  // Same 5-line title + excerpt budget as the Resource Browser cards.
  observeCardTextBudget(cardsContainer, {
    card: '.article-list-card',
    title: '.article-list-card-title',
    text: '.article-list-card-excerpt',
    property: '--al-excerpt-lines',
  });
  const emptyState = document.createElement('p');
  emptyState.className = 'article-list-empty';
  emptyState.hidden = true;
  emptyState.textContent = 'No articles match your current filters.';
  const footer = document.createElement('div');
  footer.className = 'article-list-footer';
  const loadMoreButton = document.createElement('button');
  loadMoreButton.className = 'article-list-load-more';
  loadMoreButton.type = 'button';
  // A button needs a label: a blank Load More field gets a plain one, never an empty button.
  loadMoreButton.textContent = config.loadMoreText || 'Load More';
  const pagination = createPaginationControls('article-list', 'Article results pagination');
  footer.append(loadMoreButton, pagination.nav);
  inner.append(cardsContainer, emptyState, footer);

  return {
    inner,
    searchInput,
    areaPills,
    issueSelect,
    typeSelect,
    tagSelect,
    sortSelect,
    viewButtons: [gridButton, listButton],
    activeFilters,
    clearAllButton,
    count,
    cardsContainer,
    emptyState,
    loadMoreButton,
    pagination,
  };
}

function renderApiList(block, config) {
  const layout = buildShell(config);
  const {
    inner,
    searchInput,
    areaPills,
    issueSelect,
    typeSelect,
    tagSelect,
    sortSelect,
    viewButtons,
    activeFilters,
    clearAllButton,
    count,
    cardsContainer,
    emptyState,
    loadMoreButton,
    pagination,
  } = layout;
  const usePagination = isPaginationMode(config.paginationMode);
  const selected = splitSelectedArticles(parseList(config.selectedField));
  const excluded = parseList(config.excludeField);
  const state = {
    query: '',
    selectedAudience: new Set(),
    selectedIssue: new Set(),
    selectedType: new Set(),
    selectedPrograms: new Set(),
    selectedTags: new Set(),
    sort: '',
    hasExplicitSort: false,
    view: config.defaultView,
    page: 0,
    lastPage: 1,
    total: 0,
    loading: false,
  };
  const defaultState = {
    query: '',
    selectedAudience: parseList(config.audiencePreset).map(normalizeToken),
    selectedIssue: parseList(config.issuePreset).map(normalizeToken),
    selectedType: parseList(config.typePreset).map(normalizeToken),
    selectedPrograms: parseList(config.tagPreset).map(normalizeToken),
    selectedTags: [],
  };
  const locationState = readListFilterState();
  state.query = locationState.hasQuery ? locationState.query : defaultState.query;
  state.view = locationState.view || config.defaultView;
  state.hasExplicitSort = locationState.hasSort;
  state.sort = locationState.hasSort ? normalizeArticleSort(locationState.sort) : '';
  state.selectedAudience = new Set(
    locationState.areas.present
      ? locationState.areas.values
      : defaultState.selectedAudience,
  );
  state.selectedIssue = new Set(
    locationState.topics.present
      ? locationState.topics.values
      : defaultState.selectedIssue,
  );
  state.selectedType = new Set(
    locationState.storyTypes.present
      ? locationState.storyTypes.values
      : defaultState.selectedType,
  );
  state.selectedPrograms = new Set(
    locationState.programs.present ? locationState.programs.values : defaultState.selectedPrograms,
  );
  state.selectedTags = new Set(
    locationState.tags.present ? locationState.tags.values : defaultState.selectedTags,
  );
  // Tag links in a blog hero point here with the filter already in the query string (see
  // buildListFilterHref in article-details.js). The reader was being dropped at the top of the
  // listing page with no sign that anything had been filtered, so once the first filtered
  // response has rendered, bring the results into view.
  const arrivedFiltered = locationState.hasQuery
    || locationState.areas.present
    || locationState.topics.present
    || locationState.storyTypes.present
    || locationState.programs.present
    || locationState.tags.present;
  // A hash in the URL means the browser is already scrolling somewhere deliberate; do not
  // fight it. Guards to a single scroll so later filter changes never yank the page around.
  let hasScrolledToResults = !arrivedFiltered || Boolean(window.location.hash);

  const scrollToResults = () => {
    if (hasScrolledToResults) return;
    hasScrolledToResults = true;

    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    window.requestAnimationFrame(() => {
      block.scrollIntoView({ behavior, block: 'start' });
    });
  };

  const optionLabels = {
    audience: new Map(),
    issue: new Map(),
    type: new Map(),
    programs: new Map(),
    tags: new Map(),
  };
  const syncUrlState = (replace = true) => {
    writeListFilterState({
      query: state.query,
      areas: [...state.selectedAudience],
      topics: [...state.selectedIssue],
      storyTypes: [...state.selectedType],
      programs: [...state.selectedPrograms],
      tags: [...state.selectedTags],
      sort: state.hasExplicitSort ? state.sort : '',
      view: state.view,
    }, replace);
  };
  const syncFilterControls = () => {
    syncSelectValue(issueSelect, state.selectedIssue);
    syncSelectValue(typeSelect, state.selectedType);
    syncSelectValue(tagSelect, state.selectedPrograms);
  };
  const syncSortControl = () => {
    sortSelect.value = state.sort || '';
  };
  let refreshArticles = () => {};
  let loadArticles = async () => {};
  let activeController = null;
  let requestToken = 0;

  // Several areas can be on at once (client, 2026-11-30): a pill toggles, the API returns
  // blogs in ANY of the chosen areas (whereIn), and "All articles" clears them. The pills are
  // built once and only re-marked after each response; rebuilding them knocked keyboard focus
  // off the pill just pressed, which matters now that picking areas takes several presses.
  let areaButtons = [];
  const syncAreaPills = () => {
    areaButtons.forEach(({ value, button }) => {
      const active = value
        ? state.selectedAudience.has(value)
        : state.selectedAudience.size === 0;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  };
  areaButtons = [{ value: '', label: 'All articles' }, ...BLOG_AREAS].map((option) => {
    const value = normalizeToken(option.value);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'article-list-area-pill';
    button.textContent = option.label;
    button.addEventListener('click', () => {
      if (!value) state.selectedAudience.clear();
      else if (state.selectedAudience.has(value)) state.selectedAudience.delete(value);
      else state.selectedAudience.add(value);
      syncAreaPills();
      syncUrlState(false);
      refreshArticles(true);
    });
    areaPills.append(button);
    return { value, button };
  });
  syncAreaPills();

  const updateFilters = (filters = {}) => {
    const audiences = filters.areas || [];
    const issues = filters.topics || [];
    const types = filters.story_types || [];
    const programs = filters.programs || [];
    setFilterOptions(issueSelect, 'Topic', issues);
    setFilterOptions(typeSelect, 'Story type', types);
    setFilterOptions(tagSelect, 'Program or series', programs);
    // The API's labels still name any other area a link brings in (e.g. an older hero tag).
    optionLabels.audience = new Map(
      [...audiences, ...BLOG_AREAS].map((option) => [normalizeToken(option.value), option.label]),
    );
    optionLabels.issue = new Map(
      issues.map((option) => [normalizeToken(option.value), option.label]),
    );
    optionLabels.type = new Map(
      types.map((option) => [normalizeToken(option.value), option.label]),
    );
    optionLabels.programs = new Map(
      programs.map((option) => [normalizeToken(option.value), option.label]),
    );
    optionLabels.tags = new Map(
      (filters.tags || []).map((option) => [normalizeToken(option.slug), option.name]),
    );
    syncAreaPills();
    syncFilterControls();
  };
  const updateSorting = (sorting = {}, appliedSort = DEFAULT_LIST_SORT) => {
    // While a search is typed the API lists best matches first (applied sort
    // "relevance") unless a sort was picked, so the menu offers that too.
    const searching = appliedSort === RELEVANCE_SORT.value || Boolean(state.query.trim());
    setFilterOptions(sortSelect, 'Sort', searching ? [RELEVANCE_SORT, ...ARTICLE_SORTS] : ARTICLE_SORTS);
    const fallbackSort = normalizeArticleSort(sorting.default || DEFAULT_LIST_SORT);
    if (!state.hasExplicitSort) {
      state.sort = appliedSort === RELEVANCE_SORT.value
        ? RELEVANCE_SORT.value
        : normalizeArticleSort(appliedSort || fallbackSort, fallbackSort);
    } else {
      state.sort = normalizeArticleSort(state.sort, fallbackSort);
    }
    syncSortControl();
  };
  const renderActiveFilters = () => {
    activeFilters.replaceChildren();
    const facets = [
      ...[...state.selectedAudience].map((value) => ({ facet: 'audience', value })),
      ...[...state.selectedIssue].map((value) => ({ facet: 'issue', value })),
      ...[...state.selectedType].map((value) => ({ facet: 'type', value })),
      ...[...state.selectedPrograms].map((value) => ({ facet: 'programs', value })),
      ...[...state.selectedTags].map((value) => ({ facet: 'tags', value })),
    ];
    facets.forEach(({ facet, value }) => {
      const label = optionLabels[facet].get(value) || value;
      activeFilters.append(createChip(label, () => {
        if (facet === 'audience') state.selectedAudience.delete(value);
        if (facet === 'issue') state.selectedIssue.delete(value);
        if (facet === 'type') state.selectedType.delete(value);
        if (facet === 'programs') state.selectedPrograms.delete(value);
        if (facet === 'tags') state.selectedTags.delete(value);
        syncAreaPills();
        syncFilterControls();
        syncUrlState();
        refreshArticles(true);
      }));
    });
    clearAllButton.hidden = !facets.length && !state.query.trim();
  };

  const updatePagination = () => {
    if (!usePagination) {
      pagination.nav.hidden = true;
      return;
    }
    pagination.update({
      page: state.page,
      lastPage: state.lastPage,
      onPage: (page) => loadArticles(true, page),
    });
  };

  loadArticles = async (reset = false, targetPage = null) => {
    if (state.loading && !reset && targetPage === null) return;
    if (activeController) activeController.abort();

    const currentToken = requestToken + 1;
    requestToken = currentToken;
    const controller = new AbortController();
    activeController = controller;

    if (reset) {
      state.page = 0;
      state.lastPage = 1;
      cardsContainer.replaceChildren();
      emptyState.hidden = true;
    }

    state.loading = true;
    // Placeholders only while the grid is empty; a "Load more" appends under
    // real cards, where the button's own beacon is the right signal.
    const isInitialFill = !cardsContainer.children.length;
    if (isInitialFill) {
      count.textContent = 'Loading articles...';
      showSkeleton(cardsContainer, {
        count: Math.min(config.pageSize, 6),
        item: 'article-list-card',
        media: 'article-list-card-media',
        body: 'article-list-card-body',
        lines: ['label', 'title', 'title-sm', 'text', 'text-sm'],
        label: 'Loading articles',
      });
    }
    loadMoreButton.disabled = true;
    const restoreLoadMore = isInitialFill ? null : setButtonLoading(loadMoreButton);
    pagination.nav.querySelectorAll('button').forEach((button) => {
      button.disabled = true;
    });

    const url = new URL('/api/articles', `${config.apiBaseUrl}/`);
    url.searchParams.set('per_page', String(config.pageSize));
    url.searchParams.set('page', String(targetPage || (reset ? 1 : state.page + 1)));
    if (state.query.trim()) url.searchParams.set('search', state.query.trim());
    if (state.hasExplicitSort && state.sort) url.searchParams.set('sort', state.sort);
    state.selectedAudience.forEach((value) => url.searchParams.append('areas[]', value));
    state.selectedIssue.forEach((value) => url.searchParams.append('topics[]', value));
    state.selectedType.forEach((value) => url.searchParams.append('story_types[]', value));
    state.selectedPrograms.forEach((value) => url.searchParams.append('programs[]', value));
    state.selectedTags.forEach((value) => url.searchParams.append('tags[]', value));
    selected.ids.forEach((value) => url.searchParams.append('ids[]', value));
    selected.slugs.forEach((value) => url.searchParams.append('slugs[]', value));
    excluded.forEach((value) => url.searchParams.append('exclude_slugs[]', value));

    try {
      const response = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`API request failed with HTTP ${response.status}.`);
      const payload = await response.json();
      if (currentToken !== requestToken) return;

      if (usePagination) cardsContainer.replaceChildren();
      clearSkeleton(cardsContainer);
      const startIndex = cardsContainer.children.length;
      (payload.data || []).forEach((article, index) => {
        cardsContainer.append(buildCard(article, startIndex + index, config));
      });

      state.page = payload.meta?.current_page || 1;
      state.lastPage = payload.meta?.last_page || 1;
      state.total = payload.meta?.total ?? cardsContainer.children.length;
      updateFilters(payload.filters || {});
      updateSorting(payload.sorting || {}, payload.applied_filters?.sort || DEFAULT_LIST_SORT);
      renderActiveFilters();

      let shownStart = state.total ? 1 : 0;
      if (state.total && usePagination) {
        shownStart = ((state.page - 1) * config.pageSize) + 1;
      }
      const shownEnd = usePagination
        ? Math.min(state.page * config.pageSize, state.total)
        : cardsContainer.children.length;
      count.textContent = state.total ? `Showing ${shownStart}-${shownEnd} of ${state.total} articles` : 'Showing 0 articles';
      emptyState.hidden = cardsContainer.children.length > 0;
      loadMoreButton.hidden = usePagination || state.page >= state.lastPage || state.total === 0;
      updatePagination();
      scrollToResults();
    } catch (error) {
      // An abort means a newer request already owns the placeholders.
      if (error.name === 'AbortError') return;
      clearSkeleton(cardsContainer);
      count.textContent = error?.message || 'Articles unavailable.';
      emptyState.hidden = cardsContainer.children.length > 0;
    } finally {
      if (currentToken === requestToken) {
        activeController = null;
        if (restoreLoadMore) restoreLoadMore();
        loadMoreButton.disabled = false;
        state.loading = false;
      }
    }
  };

  refreshArticles = loadArticles;

  const applyFacet = (select, set) => {
    if (!select.value) return;
    set.add(normalizeToken(select.value));
    syncFilterControls();
    syncUrlState();
    loadArticles(true);
  };

  searchInput.value = state.query;
  searchInput.addEventListener('input', debounce(() => {
    state.query = searchInput.value;
    syncUrlState();
    loadArticles(true);
  }));
  issueSelect.addEventListener('change', () => {
    applyFacet(issueSelect, state.selectedIssue);
  });
  typeSelect.addEventListener('change', () => {
    applyFacet(typeSelect, state.selectedType);
  });
  tagSelect.addEventListener('change', () => {
    applyFacet(tagSelect, state.selectedPrograms);
  });
  sortSelect.addEventListener('change', () => {
    // "Best match" is what a search gets by default, so picking it un-picks a sort.
    state.hasExplicitSort = sortSelect.value !== RELEVANCE_SORT.value;
    state.sort = state.hasExplicitSort
      ? normalizeArticleSort(sortSelect.value)
      : RELEVANCE_SORT.value;
    syncUrlState();
    loadArticles(true);
  });
  loadMoreButton.addEventListener('click', () => loadArticles(false));
  clearAllButton.addEventListener('click', () => {
    state.query = '';
    state.selectedAudience.clear();
    state.selectedIssue.clear();
    state.selectedType.clear();
    state.selectedPrograms.clear();
    state.selectedTags.clear();
    searchInput.value = '';
    syncAreaPills();
    syncFilterControls();
    syncUrlState();
    loadArticles(true);
  });
  viewButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const nextView = button.dataset.view === 'list' ? 'list' : 'grid';
      if (state.view === nextView) return;
      state.view = nextView;
      applyResultView(cardsContainer, viewButtons, state.view);
      syncUrlState();
    });
  });

  syncSortControl();
  applyResultView(cardsContainer, viewButtons, state.view);
  block.replaceChildren(inner);
  window.requestAnimationFrame(() => {
    loadArticles(true);
  });
}

export default function decorate(block) {
  const filters = parseFilterLists(getFieldValue(block, 'filters'));
  const config = {
    heading: readOptionalText(block, 'heading'),
    apiBaseUrl: normalizeApiBaseUrl(getFieldValue(block, 'apiBaseUrl')),
    selectedField: getFieldValue(block, 'selected'),
    excludeField: getFieldValue(block, 'exclude'),
    // 12 fills whole rows of the four-column grid (and of three and two).
    pageSize: parseIntSafe(readCurrentField(block, 'pageSize', '12'), 12),
    searchPlaceholder: readOptionalText(block, 'searchPlaceholder'),
    loadMoreText: readOptionalText(block, 'loadMoreText'),
    paginationMode: normalizePaginationMode(readCurrentField(block, 'paginationMode', 'load-more')),
    defaultView: 'grid',
    audiencePreset: readCurrentField(block, 'audiencePreset') || filters.audience.join(', '),
    issuePreset: readCurrentField(block, 'issuePreset') || filters.issue.join(', '),
    typePreset: readCurrentField(block, 'typePreset') || filters.type.join(', '),
    tagPreset: readCurrentField(block, 'tagPreset') || filters.tags.join(', '),
    detailBasePath: readCurrentField(block, 'detailBasePath'),
  };
  ensurePreconnect(config.apiBaseUrl);

  block.replaceChildren(buildMessage('Loading articles...', ''));
  if (!config.apiBaseUrl) {
    block.replaceChildren(
      buildMessage(
        'Missing API configuration',
        'Set apiBaseUrl on this block so the article listing can load data.',
      ),
    );
    return;
  }

  renderApiList(block, config);
}
