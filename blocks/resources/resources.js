import { moveInstrumentation } from '../../scripts/scripts.js';
import createRemoteSafePicture, { createMediaPicture, resolveDamAssetUrl } from '../../scripts/remote-picture.js';
import applyPngBackdrop from '../../scripts/png-backdrop.js';
import resolveSiteHref, { currentSiteLocale, withWebScheme } from '../../scripts/link-utils.js';
import {
  editorLinkCell,
  getFieldSelector,
  readImageField,
  readLinkField,
  readRichTextField,
  readTextField,
  setItemLabel,
} from '../../scripts/block-field-utils.js';
import attachDragScroll, {
  createCarouselArrow,
  getCarouselItemIndex,
  getPreviousCarouselItemIndex,
  scrollToCarouselItem,
} from '../../scripts/carousel-utils.js';
import focusScrollableRegion from '../../scripts/a11y-utils.js';
import { bindGatedLink } from '../../scripts/resource-gate.js';
import { showSkeleton } from '../../scripts/skeleton.js';
import getSiteSearchConfig from '../../scripts/site-search-config.js';
import { observeCardTextBudget } from '../../scripts/card-text-budget.js';
import { createVideoStill, parseVideoLink } from '../../scripts/video-still.js';
import openVideoModal from '../../scripts/video-modal.js';
import {
  applyButtonStyle,
  isDarkSurface,
  markButtonSurface,
  readAppendedStyles,
  restyleAppendedButtons,
  takeAppendedStyleCells,
} from '../../scripts/button-utils.js';

const BLOCK_PROPS = [
  'heading',
  'subheading',
  'headerMaxWidth',
  'button',
  'buttonLink',
  'settings',
  'backgroundColor',
  'apiBaseUrl',
  'selected',
  'limit',
  'audiencePreset',
  'issuePreset',
  'typePreset',
  'tagPreset',
  'languagePreset',
  'programPreset',
  'gradeAgePreset',
  'layout',
  'autoFill',
];

const RESOURCE_ACTION_LABELS = {
  en: {
    learnMore: 'Learn More',
    downloadPdf: 'Download PDF',
    viewResource: 'View Resource',
  },
  es: {
    learnMore: 'Mas informacion',
    downloadPdf: 'Descargar PDF',
    viewResource: 'Ver recurso',
  },
};

const DEFAULT_HEADER_BUTTON_TEXT = 'Find other resources';
// The resource library. A header button the author labelled but never linked goes here.
const DEFAULT_HEADER_BUTTON_LINK = '/resources';

/**
 * Smallest headerMaxWidth worth honouring. Belt to hasAuthoringProps' braces:
 * an author capping the header at under 160px is not expressing a layout, and
 * a stray value that parses to a small number should never be able to wrap the
 * heading one word per line again.
 */
const MIN_HEADER_MAX_WIDTH = 160;
const CONFIG_ROW_INDEX = {
  heading: 0,
  subheading: 1,
  headerMaxWidth: 2,
  button: 3,
  buttonLink: 4,
  settings: 5,
  apiBaseUrl: 6,
  selected: 7,
  limit: 8,
  buttonStyle: 9,
};
const CONFIG_FIELD_LABELS = {
  heading: ['heading'],
  subheading: ['subheading'],
  headerMaxWidth: ['header max width', 'header max width px'],
  button: ['button', 'button text'],
  buttonLink: ['button link'],
  settings: ['settings'],
  apiBaseUrl: ['api base url'],
  selected: ['selected', 'selected resource slugs or ids'],
  limit: ['limit', 'resource limit'],
  buttonStyle: ['button style'],
};

function resourceActionLabels() {
  return RESOURCE_ACTION_LABELS[currentSiteLocale()] || RESOURCE_ACTION_LABELS.en;
}

function normalizeConfigLabel(value) {
  return String(value || '')
    .replace(/\([^)]*\)/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isLabeledConfigRow(row) {
  if (!row || row.children.length < 2) return false;
  const label = normalizeConfigLabel(row.children[0].textContent);
  return Object.values(CONFIG_FIELD_LABELS).some((labels) => labels.includes(label));
}

function isResourceItemRow(row) {
  if (!row) return false;
  if (row.querySelector('picture')) return true;
  if (row.querySelector(getFieldSelector('title'))) return true;
  if (row.querySelector(getFieldSelector('image'))) return true;
  return row.children.length >= 6 && !isLabeledConfigRow(row);
}

function extractConfigRows(block) {
  const rows = [...block.querySelectorAll(':scope > div')];
  const configRows = rows.filter((row) => BLOCK_PROPS.some(
    (prop) => row.querySelector(getFieldSelector(prop)),
  ));

  if (configRows.length) return configRows;
  if (!rows.length) return [];

  if (rows[0].children.length > 1 && !isLabeledConfigRow(rows[0])) {
    const compactRows = [rows[0]];
    for (let index = 1; index < rows.length; index += 1) {
      const row = rows[index];
      if (isResourceItemRow(row)) break;
      if (row.textContent.trim()) compactRows.push(row);
      if (compactRows.length >= Object.keys(CONFIG_ROW_INDEX).length) break;
    }
    return compactRows;
  }

  const publishedRows = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (publishedRows.length && isResourceItemRow(row)) break;
    publishedRows.push(row);
    if (publishedRows.length >= Object.keys(CONFIG_ROW_INDEX).length) break;
  }

  return publishedRows.length ? publishedRows : [rows[0]];
}

function findPropElement(configRows, name) {
  return configRows
    .map((row) => row.querySelector(getFieldSelector(name)))
    .find(Boolean) || null;
}

function configRowCell(row) {
  if (!row) return null;
  return row.children.length === 2 ? row.children[1] : row.children[0] || row;
}

function findLabeledConfigCell(configRows, name) {
  const labels = CONFIG_FIELD_LABELS[name] || [];
  if (!labels.length) return null;

  const row = configRows.find((candidate) => {
    if (candidate.children.length < 2) return false;
    return labels.includes(normalizeConfigLabel(candidate.children[0].textContent));
  });

  return configRowCell(row);
}

/**
 * True when these rows were rendered by the Universal Editor, i.e. they carry
 * data-aue-prop / data-richtext-prop instrumentation.
 *
 * This gates the POSITIONAL fallbacks below. Those exist for PUBLISHED pages,
 * where instrumentation is stripped and a field's only identity is its position
 * — that is what the two-revision index pairs like [3, 2] are for. Inside the
 * editor the props are authoritative: a field carrying no prop is genuinely
 * empty, and guessing by position instead lands on whatever row or cell happens
 * to occupy that index.
 *
 * That is the homepage bug. headerMaxWidth is unset on that page, so on
 * .aem.page and .aem.live it correctly resolved to '' and no max-width was
 * applied — both verified. In the editor CONFIG_ROW_INDEX.headerMaxWidth = 2
 * indexed into a configRows array of a different shape and yielded a value
 * parseInt() read as 6, so the heading got `max-width: 6px` and the whole
 * header collapsed to one word per line.
 */
function hasAuthoringProps(configRows) {
  return configRows.some((row) => row.querySelector('[data-aue-prop], [data-richtext-prop]'));
}

function readSeparateConfigCell(configRows, name) {
  if (!configRows || configRows.length <= 1) return null;
  const labeledCell = findLabeledConfigCell(configRows, name);
  if (labeledCell) return labeledCell;

  // The exact-match label lookup above is safe anywhere. The row-index guess
  // below is not — see hasAuthoringProps.
  if (hasAuthoringProps(configRows)) return null;

  const index = CONFIG_ROW_INDEX[name];
  return Number.isInteger(index) ? configRowCell(configRows[index]) : null;
}

function textFromCell(cell) {
  return cell?.textContent?.trim() || '';
}

function hrefFromCell(cell) {
  const anchor = cell?.tagName === 'A' ? cell : cell?.querySelector?.('a[href]');
  return anchor?.href || anchor?.getAttribute('href') || textFromCell(cell);
}

function readConfigField(configRows, name, columnIndexes = []) {
  if (!configRows || configRows.length === 0) return '';
  const source = findPropElement(configRows, name);
  if (source) return source.textContent.trim();

  const separateCell = readSeparateConfigCell(configRows, name);
  const separateValue = textFromCell(separateCell);
  if (separateValue) return separateValue;

  // Column position is meaningful only on published pages — see hasAuthoringProps.
  if (hasAuthoringProps(configRows)) return '';

  const cols = [...(configRows[0]?.children || [])];
  const value = columnIndexes
    .map((index) => cols[index]?.textContent.trim())
    .find(Boolean);

  return value || '';
}

function readConfigLinkField(configRows, name, columnIndexes = []) {
  if (!configRows || configRows.length === 0) return '';
  const source = findPropElement(configRows, name);
  if (source) {
    const anchor = source.tagName === 'A' ? source : source.querySelector('a');
    return anchor?.href || source.textContent.trim();
  }

  const separateValue = hrefFromCell(readSeparateConfigCell(configRows, name));
  if (separateValue) return separateValue;

  // Column position is meaningful only on published pages — see hasAuthoringProps.
  if (hasAuthoringProps(configRows)) return '';

  const cols = [...(configRows[0]?.children || [])];
  const value = columnIndexes
    .map((index) => hrefFromCell(cols[index]))
    .find(Boolean);

  return value || '';
}

/**
 * A block-level link field in the editor. Author writes link fields with no field name, so
 * the named config rows above never include them. Author keeps the field's row at the
 * position CONFIG_ROW_INDEX gives live pages; editorLinkCell accepts the cell only when it
 * is an unnamed link cell, so a named or colour field is never read as the link.
 */
function readEditorConfigLink(block, configRows, name) {
  if (!hasAuthoringProps(configRows)) return '';
  const rows = [...block.querySelectorAll(':scope > div')]
    .filter((row) => !row.hasAttribute('data-aue-resource'));
  const cell = editorLinkCell(configRowCell(rows[CONFIG_ROW_INDEX[name]]));
  return cell ? hrefFromCell(cell) : '';
}

function parseList(value) {
  const values = `${value || ''}`
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const seen = new Set();
  return values.filter((entry) => {
    const key = entry.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseKeyValueLines(value) {
  return `${value || ''}`
    .split(/[\n]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .reduce((map, entry) => {
      const [rawKey, ...rawValue] = entry.split(':');
      if (!rawValue.length) return map;
      map[rawKey.trim().toLowerCase()] = rawValue.join(':').trim();
      return map;
    }, {});
}

function getSettingValue(settings, keys) {
  return keys
    .map((key) => settings[key])
    .find(Boolean) || '';
}

function parseIntSafe(value, fallback = 6) {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
}

function normalizeApiBaseUrl(value) {
  return `${value || ''}`.trim().replace(/\/+$/, '');
}

// Resource pages picked in the editor ("Selected Resource Page 1-8"), appended at the
// END of the model so no earlier row moved. They do what typed slugs in `selected` do.
const PIN_FIELDS = ['pinned1', 'pinned2', 'pinned3', 'pinned4', 'pinned5', 'pinned6',
  'pinned7', 'pinned8'];
const PAGE_PATH = /\/content\/[^\s?#]+/;

/**
 * The resource slug a picked page stands for: its last path segment, which is
 * the page name the backend sync stores as the slug. The link's TEXT is the JCR
 * path with its original casing; the href is the lowercased public path, used
 * only when the text has no path (decorateButtons may rewrite a lone link's label).
 */
function pinnedSlug(cell) {
  const anchor = cell.tagName === 'A' ? cell : cell.querySelector('a');
  const text = (anchor?.textContent || cell.textContent || '').trim();
  const pagePath = text.match(PAGE_PATH)?.[0]
    || (anchor?.getAttribute('href') || '').trim()
    || (text.startsWith('/') ? text : '');
  const segment = pagePath.split(/[?#]/)[0].replace(/\.html$/i, '').replace(/\/+$/, '')
    .split('/').pop();
  try { return decodeURIComponent(segment || ''); } catch { return segment || ''; }
}

/**
 * Takes the picked pages out of the block before anything else reads it, the
 * same way takeLayout takes the layout row. In the editor they bind by name.
 * Published, they are found BY VALUE: a one-cell row holding a page link that
 * comes after the `limit` row. The header button's link (row 4) is the only
 * other one-cell page link and sits before it; card rows have several cells.
 * Their position is not used because older pages have fewer rows before them.
 * An unset picker leaves an empty one-cell row, which nothing reads as a card.
 */
function takePins(block) {
  // The block's own row holding a field, whatever the block's class is called.
  const rowOf = (node) => {
    let row = node;
    while (row.parentElement && row.parentElement !== block) row = row.parentElement;
    return row;
  };
  const editorCells = PIN_FIELDS
    .map((name) => block.querySelector(`[data-aue-prop="${name}"]`))
    .filter(Boolean);
  const rows = editorCells.length
    ? editorCells.map(rowOf)
    : [...block.children].slice(CONFIG_ROW_INDEX.limit + 1).filter((row) => (
      row.children.length === 1 && PAGE_PATH.test(row.textContent)
    ));
  const slugs = (editorCells.length ? editorCells : rows).map(pinnedSlug).filter(Boolean);
  rows.forEach((row) => row.remove());
  return [...new Set(slugs)];
}

/**
 * "Hidden Resource" items: resource pages the author keeps out of the related list
 * (2026-12-31). Each is a two-cell item row: the picked page, then the fixed Action
 * value "hide-from-related", written by the item's template. That second cell is how
 * a published row is told apart from everything else: settings rows have one cell and
 * cards eight or more. In the editor the row also names its model. They are taken out
 * first, so no other reader ever sees them.
 */
const HIDE_MODEL = 'resource-hide';
const HIDE_ACTION = 'hide-from-related';

function isHiddenRow(row) {
  if (row.getAttribute('data-aue-model') === HIDE_MODEL) return true;
  return row.children.length === 2 && row.lastElementChild.textContent.trim() === HIDE_ACTION;
}

function takeHidden(block) {
  return [...block.children].filter(isHiddenRow).map((row) => {
    row.remove();
    return { row, slug: pinnedSlug(row) };
  });
}

/**
 * "Fill With Related Resources", appended to the end of the block's model (2026-12-31).
 * Read by name in the editor and by VALUE on a published page, as Layout is: its stored
 * value names itself, and a page saved before the field existed has no such row.
 */
const AUTO_FILL = 'fill-related';

function takeAutoFill(block) {
  const field = block.querySelector('[data-aue-prop="autoFill"]');
  if (field) return field.textContent.trim() === AUTO_FILL;
  const row = [...block.children].find((child) => child.children.length <= 1
    && child.textContent.trim() === AUTO_FILL);
  if (!row) return false;
  row.remove();
  return true;
}

// A card's Video Link and Resource Page, appended to the card model after Link Style
// (2026-12-22). Published, a card row's first 8 cells are fixed (Image Alt and Link
// Text fold into Image and Link), so these are cells 9 and 10. They are taken out
// before anything else reads the row: Link Style is found as the row's LAST cell, and
// the old positional reader for Image Alt looks at cell 9. In the editor they bind by
// name and stay in place; parseResourceRow leaves them out of its positional list.
const CARD_EXTRA_FIELDS = ['videoUrl', 'resourcePage'];
const CARD_FIXED_CELLS = 8;
const CARD_EXTRA_SELECTOR = CARD_EXTRA_FIELDS.map((name) => `[data-aue-prop="${name}"]`).join(',');

function cellValue(cell) {
  const anchor = cell?.querySelector('a');
  return (anchor?.getAttribute('href') || cell?.textContent || '').trim();
}

function takeCardExtras(block) {
  if (block.matches('[data-aue-resource]') || block.querySelector('[data-aue-prop]')) return;
  [...block.children].forEach((row) => {
    if (row.children.length < CARD_FIXED_CELLS + CARD_EXTRA_FIELDS.length) return;
    const [videoCell, pageCell] = [...row.children].slice(CARD_FIXED_CELLS);
    row.dataset.cardVideo = cellValue(videoCell);
    row.dataset.cardResource = pinnedSlug(pageCell);
    videoCell.remove();
    pageCell.remove();
  });
}

/**
 * In the editor, a field AEM writes as a link (a URL in a text field, a picked page)
 * has no field name: it is a bare cell holding <a>. Author keeps every field's cell in
 * model order, the same position a published row has, so the cell is found there,
 * provided it names no other field.
 */
function editorExtraCell(row, name) {
  const named = row.querySelector(`[data-aue-prop="${name}"]`);
  if (named) return named;
  if (row.children.length < CARD_FIXED_CELLS + CARD_EXTRA_FIELDS.length) return null;
  const cell = row.children[CARD_FIXED_CELLS + CARD_EXTRA_FIELDS.indexOf(name)];
  return cell && !cell.matches('[data-aue-prop]') && !cell.querySelector('[data-aue-prop]')
    ? cell : null;
}

function readCardExtras(row) {
  if (row.dataset.cardVideo !== undefined) {
    return { videoUrl: row.dataset.cardVideo, resourceSlug: row.dataset.cardResource || '' };
  }
  const videoField = editorExtraCell(row, 'videoUrl');
  const pageField = editorExtraCell(row, 'resourcePage');
  return {
    videoUrl: cellValue(videoField),
    resourceSlug: pageField ? pinnedSlug(pageField) : '',
  };
}

function splitSelectedResources(values) {
  return values.reduce((accumulator, value) => {
    if (/^\d+$/.test(value)) accumulator.ids.push(value);
    else accumulator.slugs.push(value);
    return accumulator;
  }, { ids: [], slugs: [] });
}

// Words are a label, not an address.
function looksLikeAddress(value) {
  return /^(https?:|mailto:|tel:|www\.|\/|#)/i.test(value);
}

function parseResourceRow(row) {
  // The fixed cells only: the editor leaves Video Link and Resource Page in the row
  // (named, or as bare link cells at positions 9 and 10; see editorExtraCell). Rows of
  // older shapes, with fewer cells, are read as they always were.
  const cells = [...row.children].filter((cell) => !cell.matches(CARD_EXTRA_SELECTOR)
    && !cell.querySelector(CARD_EXTRA_SELECTOR));
  const cols = cells.length >= CARD_FIXED_CELLS + CARD_EXTRA_FIELDS.length
    ? cells.slice(0, CARD_FIXED_CELLS) : cells;

  function getLinkData(col, nextCol) {
    if (!col) return { url: '', text: '' };
    const anchor = col.querySelector('a');
    if (anchor && anchor.href) {
      const anchorText = anchor.textContent.trim();
      const rawHref = anchor.getAttribute('href') || '';
      const isUrlText = anchorText === anchor.href
        || anchorText === rawHref
        || anchorText.replace(/\/$/, '') === anchor.href.replace(/\/$/, '');
      return {
        // anchor.href has already resolved "www.x.org" against this page.
        url: /^www\./i.test(rawHref) ? rawHref : anchor.href,
        text: isUrlText ? (nextCol?.textContent.trim() || '') : anchorText,
      };
    }

    // Published, an empty link folds into its label: the cell holds only "Learn More".
    const value = col.textContent.trim();
    if (value && !looksLikeAddress(value)) {
      return { url: '', text: value };
    }

    return {
      url: value,
      text: nextCol?.textContent.trim() || '',
    };
  }

  function getFieldText(colIndex, propName) {
    return readTextField(row, propName, { fallbackCell: cols[colIndex] }).value;
  }

  function getRichField(colIndex, propName) {
    return readRichTextField(row, propName, { fallbackCell: cols[colIndex] });
  }

  if (cols.length >= 6) {
    const imageField = readImageField(row, 'image', { fallbackCell: cols[0] });
    const iconField = readImageField(row, 'icon', { fallbackCell: cols[1] });
    const altVal = readTextField(row, 'imageAlt', { fallbackCell: cols[8] }).value;
    const imageData = {
      picture: imageField.picture,
      src: imageField.img?.src || '',
      alt: altVal || imageField.img?.alt || '',
    };
    const iconData = {
      picture: iconField.picture,
      src: iconField.img?.src || '',
      alt: iconField.img?.alt || '',
    };
    const linkField = readLinkField(row, 'link', { fallbackCell: cols[5] });
    const titleField = getRichField(3, 'title');
    const subtitleField = getRichField(4, 'subtitle');

    // Published, linkText folds into the link cell (getLinkData reads it there), so it
    // has no cell of its own and cell 6 is the tags.
    let linkUrl;
    let linkText = readTextField(row, 'linkText').value;

    if (linkField.source) {
      linkUrl = linkField.value;
      // In the editor an empty link reads back as its label. Same rule as published:
      // no address, no button.
      if (linkUrl && !looksLikeAddress(linkUrl)) {
        if (!linkText) linkText = linkUrl;
        linkUrl = '';
      }
    } else {
      const linkData = getLinkData(cols[5]);
      linkUrl = linkData.url;
      if (!linkText) linkText = linkData.text;
    }
    linkUrl = withWebScheme(linkUrl);

    return {
      imagePicture: imageData.picture,
      imgSrc: imageData.src,
      imageAlt: imageData.alt,
      iconPicture: iconData.picture,
      iconSrc: iconData.src,
      iconColor: getFieldText(2, 'iconColor'),
      title: titleField.text,
      titleHtml: titleField.html,
      titleSource: titleField.source,
      subtitle: subtitleField.text,
      subtitleHtml: subtitleField.html,
      subtitleSource: subtitleField.source,
      linkUrl,
      linkText,
      tags: parseList(getFieldText(6, 'tags')),
      ...readCardExtras(row),
    };
  }

  return null;
}

// The icons hand-made cards carry (87 use the document, 26 the video, 2026-12-22), so
// a card filled from the library looks like one an author built.
const LIBRARY_ICONS = {
  video: '/content/dam/edge/icon-svgs/video.svg',
  document: '/content/dam/edge/icon-svgs/folded-document-icon.svg',
};

function libraryIcon(resource) {
  const types = resource.resource_type_values
    || String(resource.resource_type || '').split(',').map((type) => type.trim());
  const isVideo = types.includes('video');
  return resolveDamAssetUrl(isVideo ? LIBRARY_ICONS.video : LIBRARY_ICONS.document);
}

function mapApiResource(resource) {
  const labels = resourceActionLabels();

  return {
    imagePicture: null,
    imgSrc: resource.thumbnail || '',
    // The same image from the resource page's EDS media, resized and as WebP.
    imgMedia: resource.thumbnail_media || '',
    imageAlt: resource.title || '',
    iconPicture: null,
    iconSrc: libraryIcon(resource),
    iconColor: '',
    title: resource.title || '',
    // The card description: the top download's copy for an imported resource (its
    // hero intro is blank on purpose), else the intro. The API already falls back.
    subtitle: resource.card_excerpt || resource.excerpt || '',
    fromLibrary: true,
    // A video resource's free YouTube/Vimeo link: the card's picture plays it.
    videoUrl: resource.video_url || '',
    linkUrl: resource.primary_url || resource.detail_path || resource.download_url || resource.resource_url || '',
    detailUrl: resource.detail_path || '',
    downloadUrl: resource.download_url || resource.resource_url || '',
    linkText: resource.primary_action === 'download' ? labels.downloadPdf : labels.viewResource,
    linkAction: resource.primary_action || '',
    hasDetailPage: Boolean(resource.has_detail_page),
    hasDownload: Boolean(resource.has_download),
    gated: Boolean(resource.gated),
    slug: resource.slug || '',
    tags: [
      ...(resource.program_labels || []),
      ...(resource.grade_age_labels || []),
      ...((resource.tags || []).map((tag) => tag.name)),
    ].filter(Boolean).slice(0, 4),
  };
}

function buildTag(tag) {
  const pill = document.createElement('span');
  pill.className = 'resources-card-tag';
  pill.textContent = tag;
  return pill;
}

/**
 * A link in a card's title or subheading is part of the copy. decorateButtons made it a
 * button because it sat alone in its paragraph; the card's own button is the card link.
 */
function keepTextLinks(element) {
  element.querySelectorAll('a.button').forEach((link) => {
    link.classList.remove('button', 'primary', 'secondary');
    if (!link.classList.length) link.removeAttribute('class');
    if (link.title === link.textContent) link.removeAttribute('title');
  });
  element.querySelectorAll('.button-container').forEach((container) => {
    container.classList.remove('button-container');
    if (!container.classList.length) container.removeAttribute('class');
  });
}

function applyRichText(element, source, html, text) {
  if (source) {
    moveInstrumentation(source, element);
    const hasElementChildren = [...source.childNodes]
      .some((node) => node.nodeType === Node.ELEMENT_NODE);
    if (hasElementChildren) {
      while (source.firstChild) element.append(source.firstChild);
      keepTextLinks(element);
      return;
    }
  }
  if (html && /<[^>]+>/u.test(html)) {
    element.innerHTML = html;
    keepTextLinks(element);
    return;
  }
  element.textContent = text;
}

const EMPTY_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

// Editor only: an empty image field the canvas can target. The transparent image
// carries the field binding; CSS draws the dashed "add" outline around it.
function buildEmptyMediaSlot(className, prop, label) {
  const wrap = document.createElement('div');
  wrap.className = `${className} is-empty-slot`;
  wrap.dataset.slotLabel = `Add ${label.toLowerCase()}`;
  const img = document.createElement('img');
  img.src = EMPTY_PIXEL;
  img.alt = '';
  img.dataset.aueProp = prop;
  img.dataset.aueType = 'media';
  img.dataset.aueLabel = label;
  wrap.append(img);
  return wrap;
}

/**
 * Opens the card's video in the pop-up player. In the editor's edit mode a click
 * selects the card instead, so nothing opens there (Preview mode plays it).
 */
function bindVideoPlay(element, videoUrl, title) {
  element.addEventListener('click', (event) => {
    if (document.documentElement.classList.contains('adobe-ue-edit')) return;
    if (openVideoModal(videoUrl, title, element)) event.preventDefault();
  });
}

function buildResourceCard(resource, row) {
  const labels = resourceActionLabels();
  const card = document.createElement('div');
  card.className = 'resources-card';
  // A library resource (picked or related) shares the listing cards' line budget.
  if (resource.fromLibrary) card.classList.add('resources-card-library');
  if (row) {
    moveInstrumentation(row, card);
    setItemLabel(card, [resource.title, resource.subtitle]);
  }

  const hasIcon = resource.iconPicture || resource.iconSrc;
  // A video link pictures a card that has no image of its own (never over a chosen one).
  const videoStillLink = !resource.imagePicture && !resource.imgSrc
    && parseVideoLink(resource.videoUrl) ? resource.videoUrl : '';
  const hasImage = resource.imagePicture || resource.imgSrc || videoStillLink;
  if (hasImage && !hasIcon) card.classList.add('resources-card-no-icon');
  if (!hasImage && !hasIcon) card.classList.add('resources-card-no-media');
  const inEditor = card.hasAttribute('data-aue-resource');

  if (resource.imagePicture) {
    const imageWrap = document.createElement('div');
    imageWrap.className = 'resources-card-image';
    imageWrap.append(resource.imagePicture);
    const img = resource.imagePicture.querySelector('img');
    if (img) {
      const optimized = createRemoteSafePicture(img.src, img.alt, false, [{ width: '400' }]);
      // Null only when the src is empty; keeping the authored picture is the
      // better failure than replacing it with nothing.
      if (optimized) {
        moveInstrumentation(img, optimized.querySelector('img'));
        resource.imagePicture.replaceWith(optimized);
      }
    }
    applyPngBackdrop(imageWrap, imageWrap.querySelector('img'));
    card.append(imageWrap);
  } else if (resource.imgSrc) {
    const picture = createMediaPicture(resource.imgMedia, resource.imgSrc, {
      alt: resource.imageAlt, layout: 'tile', breakpoints: [{ width: '400' }],
    });
    if (picture) {
      const imageWrap = document.createElement('div');
      imageWrap.className = 'resources-card-image';
      imageWrap.append(picture);
      applyPngBackdrop(imageWrap, picture.querySelector('img'));
      card.append(imageWrap);
    }
  } else if (videoStillLink) {
    const imageWrap = document.createElement('div');
    imageWrap.className = 'resources-card-image resources-card-video-still';
    const still = createVideoStill(videoStillLink, {
      alt: resource.imageAlt || '',
      // No still (a private or mistyped video): the card reads as one with no picture.
      onMissing: () => {
        imageWrap.remove();
        if (!hasIcon) card.classList.add('resources-card-no-media');
      },
    });
    imageWrap.append(still);
    card.append(imageWrap);
  } else if (inEditor) {
    // The editor renders an empty Image field as a bare cell with no field binding,
    // so the icon was the card's only drop target and any picture dropped on a card
    // went to Icon. An empty, bound slot lets the Image field be filled on the canvas.
    card.append(buildEmptyMediaSlot('resources-card-image', 'image', 'Image'));
  }

  // A card with a YouTube or Vimeo link plays it from its picture: a hand-made card's
  // Video Link, or a video resource's own link.
  const playable = parseVideoLink(resource.videoUrl) ? resource.videoUrl : '';
  const pictureWrap = card.querySelector('.resources-card-image:not(.is-empty-slot)');
  if (playable && pictureWrap) {
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'resources-card-play';
    play.setAttribute('aria-label', `Play video${resource.title ? `: ${resource.title}` : ''}`);
    bindVideoPlay(play, playable, resource.title);
    pictureWrap.classList.add('has-video');
    pictureWrap.append(play);
  }

  const content = document.createElement('div');
  content.className = 'resources-card-content';

  if (resource.iconPicture || resource.iconSrc) {
    const iconWrap = document.createElement('div');
    iconWrap.className = 'resources-card-icon';
    if (resource.iconColor) {
      const iconImg = resource.iconPicture?.querySelector('img');
      const src = iconImg?.src || resource.iconSrc;
      if (src) {
        iconWrap.style.maskImage = `url(${src})`;
        iconWrap.style.webkitMaskImage = `url(${src})`;
        iconWrap.style.backgroundColor = resource.iconColor;
      }
      // The coloured icon is a mask, so the bound <img> was dropped and the icon
      // could not be selected on the canvas. Keep it, invisible, in the editor.
      if (inEditor && resource.iconPicture) {
        resource.iconPicture.classList.add('resources-card-icon-binding');
        iconWrap.append(resource.iconPicture);
      }
    } else if (resource.iconPicture) {
      iconWrap.append(resource.iconPicture);
    } else {
      const iconImg = document.createElement('img');
      iconImg.src = resource.iconSrc;
      iconImg.alt = '';
      iconImg.loading = 'lazy';
      iconWrap.append(iconImg);
    }
    content.append(iconWrap);
  } else if (inEditor) {
    content.append(buildEmptyMediaSlot('resources-card-icon', 'icon', 'Icon'));
  }

  if (resource.tags?.length) {
    const tagsWrap = document.createElement('div');
    tagsWrap.className = 'resources-card-tags';
    resource.tags.forEach((tag) => tagsWrap.append(buildTag(tag)));
    content.append(tagsWrap);
  }

  if (resource.title) {
    const titleEl = document.createElement('h3');
    // Shared listing-card title size (24px), same as the blog and resource browsers.
    titleEl.className = 'resources-card-title u-card-title';
    applyRichText(titleEl, resource.titleSource, resource.titleHtml, resource.title);
    content.append(titleEl);
  }

  if (resource.subtitle) {
    const sub = document.createElement('div');
    sub.className = 'resources-card-subheading';
    applyRichText(sub, resource.subtitleSource, resource.subtitleHtml, resource.subtitle);
    content.append(sub);
  }

  // Each card gets ONE button: the landing/detail page when it exists,
  // otherwise a (possibly gated) direct download.
  const actions = [];
  if (resource.hasDetailPage && resource.detailUrl) {
    actions.push({
      href: resource.detailUrl,
      label: resource.linkText || labels.viewResource,
      isDownload: false,
    });
  } else if (resource.hasDownload && resource.downloadUrl) {
    actions.push({ href: resource.downloadUrl, label: labels.downloadPdf, isDownload: true });
  }

  // A card with a video and no link of its own opens the video.
  const fallbackHref = resource.linkUrl || (parseVideoLink(resource.videoUrl) ? resource.videoUrl : '');
  if (!actions.length && fallbackHref) {
    actions.push({
      href: fallbackHref,
      label: resource.linkText || labels.learnMore,
      isDownload: resource.linkAction === 'download',
    });
  }

  const [linkStyle] = row ? readAppendedStyles(row, ['linkStyle'], [...row.children]) : [''];
  actions.forEach((action) => {
    const link = document.createElement('a');
    link.className = 'resources-card-link';
    applyButtonStyle(link, linkStyle || 'text-link');
    link.href = resolveSiteHref(action.href);
    if (action.isDownload) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.textContent = action.label;
    // The button that leads to the card's own video plays it here instead.
    if (playable && action.href === playable) bindVideoPlay(link, playable, resource.title);
    if (action.isDownload) {
      bindGatedLink(link, {
        gated: resource.gated,
        resourceSlug: resource.slug,
        fileUrl: action.href,
        downloadLabel: action.label,
      });
    }
    content.append(link);
  });

  // Editor only: a picked resource the library does not serve (its page is not
  // published yet, or it is not in the library) shows nowhere on the site.
  if (resource.pendingResource) {
    const note = document.createElement('p');
    note.className = 'resources-card-pending';
    note.textContent = `Resource "${resource.pendingResource}" is not published in the library yet, so this card does not show on the site.`;
    content.append(note);
  }

  card.append(content);
  return card;
}

function updateScrollbar(thumb, container) {
  const { scrollLeft, scrollWidth, clientWidth } = container;
  const maxScroll = scrollWidth - clientWidth;
  if (maxScroll <= 0) {
    thumb.style.width = '100%';
    thumb.style.left = '0';
    return;
  }
  const trackWidth = 200;
  const thumbWidth = Math.max((clientWidth / scrollWidth) * trackWidth, 40);
  const thumbLeft = (scrollLeft / maxScroll) * (trackWidth - thumbWidth);
  thumb.style.width = `${thumbWidth}px`;
  thumb.style.left = `${thumbLeft}px`;
}

async function loadApiResources(config) {
  const apiRoot = normalizeApiBaseUrl(config.apiBaseUrl);
  if (!apiRoot) return [];

  // Picked pages first, in the order picked, then any typed slugs or ids.
  const selected = splitSelectedResources([
    ...new Set([...(config.pins || []), ...parseList(config.selected)]),
  ]);
  const limit = parseIntSafe(config.limit, 6);
  const selectionCount = selected.ids.length + selected.slugs.length;
  const requestSize = Math.max(limit, selectionCount || limit);
  const url = new URL('/api/resources', `${apiRoot}/`);
  url.searchParams.set('per_page', String(requestSize));
  url.searchParams.set('locale', currentSiteLocale());

  parseList(config.audiencePreset).forEach((value) => {
    url.searchParams.append('audiences[]', value.toLowerCase());
  });
  parseList(config.issuePreset).forEach((value) => {
    url.searchParams.append('issues[]', value.toLowerCase());
  });
  parseList(config.typePreset).forEach((value) => {
    url.searchParams.append('types[]', value.toLowerCase());
  });
  parseList(config.tagPreset).forEach((value) => {
    url.searchParams.append('tags[]', value.toLowerCase());
  });
  parseList(config.languagePreset).forEach((value) => {
    url.searchParams.append('languages[]', value.toLowerCase());
  });
  parseList(config.programPreset).forEach((value) => {
    url.searchParams.append('programs[]', value.toLowerCase());
  });
  parseList(config.gradeAgePreset).forEach((value) => {
    url.searchParams.append('grade_ages[]', value.toLowerCase());
  });
  selected.ids.forEach((value) => url.searchParams.append('ids[]', value));
  selected.slugs.forEach((value) => url.searchParams.append('slugs[]', value));

  const response = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`API request failed with HTTP ${response.status}.`);
  }

  const payload = await response.json();
  return (payload.data || [])
    .slice(0, limit)
    .map((item) => ({ data: mapApiResource(item), row: null }));
}

/**
 * The library records of the resources picked on cards (Resource Page), by slug. Only
 * published, in-library resources come back; the rest are simply missing from the map.
 * @returns {Promise<Map<string, object>>}
 */
async function loadResourcesBySlug(config, slugs) {
  const apiRoot = normalizeApiBaseUrl(config.apiBaseUrl);
  const unique = [...new Set(slugs)];
  if (!apiRoot || !unique.length) return new Map();
  const url = new URL('/api/resources', `${apiRoot}/`);
  url.searchParams.set('per_page', String(unique.length));
  url.searchParams.set('locale', currentSiteLocale());
  unique.forEach((slug) => url.searchParams.append('slugs[]', slug));
  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`API request failed with HTTP ${response.status}.`);
  const payload = await response.json();
  return new Map((payload.data || []).map((item) => [item.slug, mapApiResource(item)]));
}

/**
 * A card that picked a resource: the library's card, with whatever the author filled in
 * on the card itself taking its place. The button is the exception: it always goes to the
 * picked resource (its page, or its download), so picking a Resource Page is all an author
 * does. Learn More URL is ignored here; cards were built with a "www.ncmec.org" placeholder
 * there, which would otherwise hide the real link (client, 2026-12-23). The card's own
 * Link Text still labels the button.
 */
function withAuthoredOverrides(library, authored) {
  const card = { ...library };
  if (authored.imagePicture || authored.imgSrc) {
    Object.assign(card, {
      imagePicture: authored.imagePicture,
      imgSrc: authored.imgSrc,
      imgMedia: '',
      imageAlt: authored.imageAlt || library.imageAlt,
    });
  }
  if (authored.iconPicture || authored.iconSrc) {
    Object.assign(card, { iconPicture: authored.iconPicture, iconSrc: authored.iconSrc });
  }
  if (authored.iconColor) card.iconColor = authored.iconColor;
  if (authored.title) {
    Object.assign(card, {
      title: authored.title,
      titleHtml: authored.titleHtml,
      titleSource: authored.titleSource,
    });
  }
  if (authored.subtitle) {
    Object.assign(card, {
      subtitle: authored.subtitle,
      subtitleHtml: authored.subtitleHtml,
      subtitleSource: authored.subtitleSource,
    });
  }
  if (authored.tags?.length) card.tags = authored.tags;
  if (authored.videoUrl) card.videoUrl = authored.videoUrl;
  if (authored.linkText) card.linkText = authored.linkText;
  return card;
}

// A resource's own landing page: /resources/<library>-resources/<slug>, under /es too,
// and /content/edge/... with .html in the editor. Hub pages (/resources/missing-children-
// issues) do not match, so they keep the newest resources.
const RESOURCE_PAGE = /\/resources\/[a-z0-9-]+-resources\/([^/?#]+?)(?:\.html)?\/?$/i;

function resourcePageSlug(pathname = window.location.pathname) {
  const slug = pathname.match(RESOURCE_PAGE)?.[1] || '';
  try { return decodeURIComponent(slug); } catch { return slug; }
}

/**
 * On a resource's own page: the resources most like it. Picked pages (and typed slugs)
 * come first, in order, then the backend fills the rest by shared audience, topic, type
 * and tags: the page's record and its `related_articles`, the endpoint Related Blogs and
 * Resources Carousel use. Null when the page has no published record yet, so the caller
 * can fall back to the newest.
 *
 * `exclude`: pages never to show (Hidden Resources, and pages already on a card). The
 * backend leaves them out, pinned or not, and the next best match takes their place.
 * `limit`: how many to ask for, when it is not the block's own Resource Limit.
 */
async function loadRelatedResources(config, slug, { limit: wanted, exclude = [] } = {}) {
  const apiRoot = normalizeApiBaseUrl(config.apiBaseUrl);
  if (!apiRoot || !slug) return null;

  // The backend caps related_limit at 12.
  const limit = Math.min(wanted ?? parseIntSafe(config.limit, 6), 12);
  const url = new URL(`/api/resources/${encodeURIComponent(slug)}`, `${apiRoot}/`);
  url.searchParams.set('related_limit', String(limit));
  url.searchParams.set('locale', currentSiteLocale());
  [...new Set([...(config.pins || []), ...parseList(config.selected)])]
    .forEach((pin) => url.searchParams.append('related_pins[]', pin));
  [...new Set(exclude.filter(Boolean))]
    .forEach((page) => url.searchParams.append('related_exclude[]', page));

  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!response.ok) return null;
  const payload = await response.json();
  const related = payload.data?.related_articles || [];
  return related.length
    ? related.slice(0, limit).map((item) => ({ data: mapApiResource(item), row: null }))
    : null;
}

/** The resource a card stands for: its picked Resource Page, or a Learn More link to one. */
function cardResourceSlug(data) {
  if (data.resourceSlug) return data.resourceSlug;
  if (!data.linkUrl) return '';
  try {
    return resourcePageSlug(new URL(data.linkUrl, window.location.href).pathname);
  } catch {
    return '';
  }
}

/**
 * In the editor only: the Hidden Resource items, as a row of chips under the cards, so
 * each can still be selected, changed or deleted on the canvas. On the site they are
 * gone, and only their effect on the list shows.
 */
function buildHiddenList(hidden) {
  const list = document.createElement('div');
  list.className = 'resources-hidden';
  const label = document.createElement('p');
  label.className = 'resources-hidden-label';
  const strong = document.createElement('strong');
  strong.textContent = 'Hidden from this list';
  label.append(strong, ' (shows only in the editor):');
  list.append(label);
  hidden.forEach(({ row, slug }) => {
    const chip = document.createElement('div');
    chip.className = slug ? 'resources-hidden-item' : 'resources-hidden-item is-empty';
    moveInstrumentation(row, chip);
    chip.textContent = slug || 'Pick a resource page to hide';
    setItemLabel(chip, [slug ? `Hidden: ${slug}` : 'Hidden Resource']);
    list.append(chip);
  });
  return list;
}

async function decorateBlock(block, pins = [], { hidden = [], autoFill = false } = {}) {
  const configRows = extractConfigRows(block);
  const settings = parseKeyValueLines(readConfigField(configRows, 'settings', [5, 4]));
  const config = {
    heading: readConfigField(configRows, 'heading', [0]),
    subheading: readConfigField(configRows, 'subheading', [1]),
    headerMaxWidth: readConfigField(configRows, 'headerMaxWidth'),
    backgroundColor: readConfigField(configRows, 'backgroundColor', [2])
      || getSettingValue(settings, ['backgroundcolor', 'background-color']),
    buttonText: readConfigField(configRows, 'button', [3, 2]),
    buttonLink: readConfigLinkField(configRows, 'buttonLink', [4, 3])
      || readEditorConfigLink(block, configRows, 'buttonLink')
      || getSettingValue(settings, ['buttonlink', 'button-link']),
    apiBaseUrl: readConfigField(configRows, 'apiBaseUrl', [6, 5])
      || getSettingValue(settings, ['apibaseurl', 'api-base-url']),
    selected: readConfigField(configRows, 'selected', [7, 6])
      || getSettingValue(settings, ['selected']),
    limit: readConfigField(configRows, 'limit', [8, 7])
      || getSettingValue(settings, ['limit'])
      || '6',
    audiencePreset: readConfigField(configRows, 'audiencePreset', [9, 8])
      || getSettingValue(settings, ['audiencepreset', 'audiences', 'audience']),
    issuePreset: readConfigField(configRows, 'issuePreset', [10, 9])
      || getSettingValue(settings, ['issuepreset', 'issues', 'issue']),
    typePreset: readConfigField(configRows, 'typePreset', [11, 10])
      || getSettingValue(settings, ['typepreset', 'types', 'type']),
    tagPreset: readConfigField(configRows, 'tagPreset', [12, 11])
      || getSettingValue(settings, ['tagpreset', 'tags', 'tag']),
    languagePreset: readConfigField(configRows, 'languagePreset', [13, 12])
      || getSettingValue(settings, ['languagepreset', 'languages', 'language']),
    programPreset: readConfigField(configRows, 'programPreset', [14, 13])
      || getSettingValue(settings, ['programpreset', 'programs', 'program']),
    gradeAgePreset: readConfigField(configRows, 'gradeAgePreset', [15, 14])
      || getSettingValue(settings, ['gradeagepreset', 'gradeages', 'grade_ages', 'grades']),
    pins,
  };
  // Picking a resource page asks for library cards, so it must not depend on the
  // author also knowing to fill in the API Base URL.
  if (pins.length && !config.apiBaseUrl) config.apiBaseUrl = getSiteSearchConfig().apiBaseUrl;

  configRows.forEach((row) => row.remove());
  if (config.backgroundColor) {
    block.style.backgroundColor = config.backgroundColor;
  }

  let resources = [...block.querySelectorAll(':scope > div')]
    .map((row) => {
      const resource = parseResourceRow(row);
      return resource ? { data: resource, row } : null;
    })
    .filter(Boolean);

  // Cards are shown in their authored order, whether hand-made or filled from a picked
  // Resource Page, so the two mix and drag into any order. Pages picked in the block's
  // own Selected Resource Page fields (and typed slugs) come after the cards. The newest,
  // preset and related lists are for blocks with NO cards: they are what such a block
  // shows instead (2026-12-22; before, any API setting hid every hand-made card).
  const hasCards = resources.length > 0;
  const cardSlugs = resources.map(({ data }) => data.resourceSlug).filter(Boolean);
  const blockPicks = Boolean(pins.length || parseList(config.selected).length);
  if ((cardSlugs.length || blockPicks) && !config.apiBaseUrl) {
    config.apiBaseUrl = getSiteSearchConfig().apiBaseUrl;
  }

  // On a resource's own page, with no cards authored and no tag presets, the block shows
  // the resources most like this one (the landing template's default). Picked pages
  // still lead. Authored cards or presets keep the block exactly as configured, unless
  // "Fill With Related Resources" is on: then the cards lead, in their authored order,
  // and the related resources fill the rest up to the Resource Limit. Either way the
  // Hidden Resources, and pages already on a card, are left out of the related list.
  const presets = [config.audiencePreset, config.issuePreset, config.typePreset, config.tagPreset,
    config.languagePreset, config.programPreset, config.gradeAgePreset];
  const relatedSlug = (!hasCards || autoFill) && !presets.some(Boolean) ? resourcePageSlug() : '';
  const hiddenSlugs = hidden.map(({ slug }) => slug).filter(Boolean);
  const isHidden = new Set(hiddenSlugs);
  if (relatedSlug && !config.apiBaseUrl) config.apiBaseUrl = getSiteSearchConfig().apiBaseUrl;
  const inEditor = block.matches('[data-aue-resource]') || Boolean(block.querySelector('[data-aue-prop]'));

  if (config.apiBaseUrl) {
    // This block builds its whole DOM only after the API answers, so without a
    // placeholder the section is simply absent for the length of the request.
    // The rows are safe to detach here: they were parsed into `resources`
    // above, and moveInstrumentation only reads attributes off them, so the
    // authored fallback below still works on the detached references.
    const shell = document.createElement('div');
    shell.className = 'resources-inner';
    const shellCards = document.createElement('div');
    shellCards.className = 'resources-cards';
    shell.append(shellCards);
    block.replaceChildren(shell);
    showSkeleton(shellCards, {
      count: 4,
      item: 'resources-card',
      media: 'resources-card-image',
      body: 'resources-card-content',
      lines: ['pill', 'title', 'text', 'text-sm'],
      label: 'Loading resources',
    });

    try {
      if (hasCards) {
        // Filling: the related list (picked pages first, as always) takes the slots the
        // cards leave, and never repeats a card. Not filling: just the picked pages.
        const onCardsOrHidden = [...resources.map(({ data }) => cardResourceSlug(data)),
          ...hiddenSlugs];
        const openSlots = parseIntSafe(config.limit, 6) - resources.length;
        let extras = Promise.resolve([]);
        if (relatedSlug) {
          if (openSlots > 0) {
            extras = loadRelatedResources(config, relatedSlug, {
              limit: openSlots,
              exclude: onCardsOrHidden,
            }).then((related) => related || []);
          }
        } else if (blockPicks) {
          extras = loadApiResources(config);
        }
        const [library, extraList] = await Promise.all([
          loadResourcesBySlug(config, cardSlugs),
          extras,
        ]);
        const picked = extraList.filter(({ data }) => !isHidden.has(data.slug));
        resources = resources.map(({ data, row }) => {
          if (!data.resourceSlug) return { data, row };
          const record = library.get(data.resourceSlug);
          return record
            ? { data: withAuthoredOverrides(record, data), row }
            : { data: { ...data, pendingResource: data.resourceSlug }, row };
        });
        const onCards = new Set(cardSlugs);
        resources.push(...picked.filter(({ data }) => !onCards.has(data.slug)));
      } else {
        // No published record for this page yet (or nothing related): the newest, as
        // before, without the page itself.
        const related = relatedSlug
          ? await loadRelatedResources(config, relatedSlug, { exclude: hiddenSlugs })
          : null;
        resources = related ?? (await loadApiResources(config))
          .filter((item) => (!relatedSlug || item.data.slug !== relatedSlug)
            && !isHidden.has(item.data.slug));
      }
    } catch (error) {
      // The API is unavailable: the hand-made cards still show. A card that picked a
      // resource is marked as such below, and shows only in the editor.
      resources = resources.map(({ data, row }) => (data.resourceSlug && !data.fromLibrary
        ? { data: { ...data, pendingResource: data.resourceSlug }, row }
        : { data, row }));
    }
  }

  // A picked resource the library did not return is left out on the site. In the editor
  // its card stays, with a note, so it can still be selected, moved or deleted.
  if (!inEditor) resources = resources.filter(({ data }) => !data.pendingResource);

  const inner = document.createElement('div');
  inner.className = 'resources-inner';

  const header = document.createElement('div');
  header.className = 'resources-header';
  const headerLeft = document.createElement('div');
  headerLeft.className = 'resources-header-left';

  const headerMaxWidthPx = parseInt(config.headerMaxWidth, 10);
  const headerMaxWidth = Number.isFinite(headerMaxWidthPx)
    && headerMaxWidthPx >= MIN_HEADER_MAX_WIDTH
    ? `${headerMaxWidthPx}px`
    : '';

  if (config.heading) {
    const heading = document.createElement('h2');
    heading.className = 'resources-heading';
    heading.textContent = config.heading;
    if (headerMaxWidth) heading.style.maxWidth = headerMaxWidth;
    headerLeft.append(heading);
  }

  if (config.subheading) {
    const subheading = document.createElement('p');
    subheading.className = 'resources-subheading';
    subheading.textContent = config.subheading;
    if (headerMaxWidth) subheading.style.maxWidth = headerMaxWidth;
    headerLeft.append(subheading);
  }

  header.append(headerLeft);

  // The header button shows when the author asked for one: a label, a link, or both.
  // A label with no link goes to the resource library, and a link with no label reads
  // "Find other resources". Neither: no button, in the editor and on the site alike
  // (the editor used to show a disabled grey placeholder that never published).
  if (config.buttonText || config.buttonLink) {
    const button = document.createElement('a');
    button.className = 'resources-button';
    button.textContent = config.buttonText || DEFAULT_HEADER_BUTTON_TEXT;
    button.href = config.buttonLink || resolveSiteHref(DEFAULT_HEADER_BUTTON_LINK);
    // The look comes from the button standard (Primary).
    header.append(applyButtonStyle(button, 'primary'));
  }
  markButtonSurface(header, isDarkSurface(config.backgroundColor));

  inner.append(header);

  const cardsContainer = document.createElement('div');
  cardsContainer.className = 'resources-cards';
  resources.forEach(({ data, row }) => {
    cardsContainer.append(buildResourceCard(data, row));
  });
  inner.append(cardsContainer);
  if (inEditor && hidden.length) inner.append(buildHiddenList(hidden));
  focusScrollableRegion(cardsContainer, 'Resource cards');
  // Library cards: title + description within the same 5 lines as the Resource Browser
  // and Related Blogs cards (scripts/card-text-budget.js). Hand-made cards are left as
  // authored.
  if (resources.some(({ data }) => data.fromLibrary)) {
    observeCardTextBudget(cardsContainer, {
      card: '.resources-card-library',
      title: '.resources-card-title',
      text: '.resources-card-subheading',
      property: '--resources-card-text-lines',
    });
  }

  const emptyState = document.createElement('p');
  emptyState.className = 'resources-empty';
  emptyState.textContent = 'No resources available.';
  emptyState.hidden = resources.length > 0;
  inner.append(emptyState);

  const footer = document.createElement('div');
  footer.className = 'resources-footer';
  footer.hidden = resources.length === 0;

  const scrollbar = document.createElement('div');
  scrollbar.className = 'resources-scrollbar';
  const scrollThumb = document.createElement('div');
  scrollThumb.className = 'resources-scrollbar-thumb';
  scrollbar.append(scrollThumb);
  footer.append(scrollbar);

  const nav = document.createElement('div');
  nav.className = 'resources-nav';
  const prevBtn = createCarouselArrow('prev', {
    className: 'resources-nav-btn resources-nav-prev',
    label: 'Previous',
  });

  const nextBtn = createCarouselArrow('next', {
    className: 'resources-nav-btn resources-nav-next',
    label: 'Next',
  });

  nav.append(prevBtn, nextBtn);
  footer.append(nav);
  inner.append(footer);

  attachDragScroll(cardsContainer);

  const goToResourceCard = (index) => {
    const cards = [...cardsContainer.children];
    if (!cards.length) return;
    const targetIndex = ((index % cards.length) + cards.length) % cards.length;
    scrollToCarouselItem(cardsContainer, cards[targetIndex]);
  };

  prevBtn.addEventListener('click', () => {
    const cards = [...cardsContainer.children];
    goToResourceCard(getPreviousCarouselItemIndex(cardsContainer, cards));
  });
  nextBtn.addEventListener('click', () => {
    const cards = [...cardsContainer.children];
    goToResourceCard(getCarouselItemIndex(cardsContainer, cards) + 1);
  });
  cardsContainer.addEventListener('scroll', () => {
    updateScrollbar(scrollThumb, cardsContainer);
  });
  requestAnimationFrame(() => updateScrollbar(scrollThumb, cardsContainer));

  block.replaceChildren(inner);
}

// Style dropdowns appended to this block's model after its pages were published. They
// are read before the block rebuilds its markup, then applied to the finished buttons.
// Layout was appended to the end of the model after pages were published, so it is
// read by name in the editor and by VALUE on a published page: its stored value
// ("layout-grid") names itself, and a page published before the field existed simply
// has no such row and stays a carousel. The row is taken out before decoration, as the
// appended style rows are, so nothing else ever sees it.
const GRID_LAYOUT = 'layout-grid';
function takeLayout(block) {
  const field = block.querySelector('[data-aue-prop="layout"]');
  if (field) return field.textContent.trim() === GRID_LAYOUT ? 'grid' : '';
  const row = [...block.children].find((child) => child.children.length <= 1
    && child.textContent.trim() === GRID_LAYOUT);
  if (!row) return '';
  row.remove();
  return 'grid';
}

export default async function decorate(block) {
  // Hidden Resource items before anything: they are item rows, and no other reader
  // should ever count them as cards or settings.
  const hidden = takeHidden(block);
  // Picked pages come out next, while every other row is where its reader expects it.
  const pins = takePins(block);
  const layout = takeLayout(block);
  const autoFill = takeAutoFill(block);
  // Before the style cells: each card's Link Style must be its row's last cell again.
  takeCardExtras(block);
  // Appended style dropdowns come out of the published markup first; see button-utils.
  takeAppendedStyleCells(block);
  const [buttonStyle] = readAppendedStyles(
    block,
    ['buttonStyle'],
    extractConfigRows(block),
  );
  // Set before decorating, so the cards are laid out as a grid from the first frame.
  block.classList.toggle('resources-layout-grid', layout === 'grid');
  await decorateBlock(block, pins, { hidden, autoFill });
  restyleAppendedButtons(block, {
    '.resources-button': buttonStyle,
  });
}
