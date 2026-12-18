import { toClassName } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';
import {
  getFieldSelector, readImageField, readLinkField, readRichTextField, readTextField, setItemLabel,
} from '../../scripts/block-field-utils.js';
import { isOnDarkSection } from '../../scripts/button-utils.js';
import createRemoteSafePicture from '../../scripts/remote-picture.js';

/*
 * Image Tabs: an optional heading and description, a row of tabs, and under the
 * selected tab its own optional heading and description over a grid of logo tiles.
 * Built for the corporate partners page: one tab per kind of partner.
 *
 * A logo belongs to the nearest tab above it in the content tree, so the tree reads
 * the way the page does. Logos above the first tab join the first tab. With no tabs,
 * or one, there is no tab row: the block is a plain logo grid.
 *
 * Published pages carry no field names. The block's own fields come first, one
 * single-cell row each, in model order, empty ones included. Then each item is one
 * row with a cell per field: a tab has 4 cells (label, icon, heading, description)
 * and a logo 3 (logo, text, link). That count is how a published page tells them
 * apart, so keep the two counts different if either model gains a field.
 */
const BLOCK_FIELDS = ['heading', 'description', 'columns'];
const TAB_MODEL = 'image-tabs-tab';
const LOGO_MODEL = 'image-tabs-logo';
const TAB_CELLS = 4;
const COLUMNS = ['3', '4', '5', '6'];
const DEFAULT_COLUMNS = '4';
// Past this many tabs, one scrolling row reads better than several wrapped rows.
const TAB_SCROLL_THRESHOLD = 9;
// A tile at 3 per row is about 330px of logo: 600px covers a high-density screen.
const LOGO_WIDTH = '600';

// The editor rebuilds a block after every change; this keeps the author on their tab.
const activeTabByResource = new Map();
// Each decorated block's controls, for the URL hash and the editor's selection.
const blockStates = new Set();

function isAuthoring(block) {
  return block.hasAttribute('data-aue-resource')
    || Boolean(block.querySelector('[data-aue-resource], [data-aue-prop], [data-richtext-prop]'));
}

function rowKind(row) {
  const model = row.getAttribute('data-aue-model');
  if (model === TAB_MODEL) return 'tab';
  if (model === LOGO_MODEL) return 'logo';
  if (row.children.length >= TAB_CELLS) return 'tab';
  if (row.children.length > 1) return 'logo';
  return 'field';
}

function moveInstrumentationFrom(from, to) {
  if (from && to) moveInstrumentation(from, to);
}

/**
 * Reads one of the block's own fields. In the editor it is found by name, but only in
 * the block's own rows: a tab has a heading and a description too. On a published page
 * it is found by position.
 */
function readBlockField(reader, fieldRows, name, editor) {
  const selector = getFieldSelector(name);
  const scope = fieldRows.find((row) => row.matches(selector) || row.querySelector(selector))
    || document.createElement('div');
  const positional = fieldRows[BLOCK_FIELDS.indexOf(name)]?.children[0] || null;
  return reader(scope, name, { fallbackCell: editor ? null : positional });
}

/** The editor may write a select's value without a field name: find it by value. */
function readColumns(fieldRows, editor) {
  const field = readBlockField(readTextField, fieldRows, 'columns', editor);
  if (COLUMNS.includes(field.value)) return field.value;
  const byValue = fieldRows
    .map((row) => row.textContent.trim())
    .find((value) => COLUMNS.includes(value));
  return byValue || DEFAULT_COLUMNS;
}

/** Words as an id that #links can use, unique on the page and in this block. */
function uniqueId(text, fallback, taken) {
  const base = toClassName(text) || fallback;
  let id = base;
  for (let n = 2; taken.has(id) || document.getElementById(id); n += 1) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

/** An address typed without its scheme (www.adobe.com) still works. */
function cleanHref(value) {
  const href = `${value || ''}`.trim();
  if (!href) return '';
  if (/^(https?:|mailto:|tel:|\/|#|\.)/i.test(href)) return href;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(href)) return `https://${href}`;
  return '';
}

function hostOf(href) {
  try {
    return new URL(href, window.location.href).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/* ---- reading ---- */

function readTab(row) {
  const cells = [...row.children];
  return {
    row,
    label: readTextField(row, 'label', { fallbackCell: cells[0] }),
    icon: readImageField(row, 'icon', { fallbackCell: cells[1] }),
    heading: readTextField(row, 'heading', { fallbackCell: cells[2] }),
    description: readRichTextField(row, 'description', { fallbackCell: cells[3] }),
    logos: [],
  };
}

function readLogo(row) {
  const cells = [...row.children];
  const logo = readImageField(row, 'logo', { fallbackCell: cells[0] });
  const text = readTextField(row, 'text', { fallbackCell: cells[1] });
  const link = readLinkField(row, 'link', { fallbackCell: cells[2] });
  return {
    row,
    logo,
    text,
    name: (text.value || logo.img?.getAttribute('alt') || '').trim(),
    href: cleanHref(link.value),
  };
}

/** Tabs in order, each holding the logos under it in the content tree. */
function groupRows(itemRows) {
  const tabs = [];
  const orphans = [];
  itemRows.forEach((row) => {
    if (rowKind(row) === 'tab') tabs.push(readTab(row));
    else (tabs.at(-1)?.logos || orphans).push(readLogo(row));
  });
  if (tabs.length) tabs[0].logos.unshift(...orphans.splice(0));
  return { tabs, orphans };
}

/* ---- building ---- */

function buildText(field, tag, className, editor) {
  const isRich = 'html' in field;
  const value = isRich ? field.text : field.value;
  if (!value && !(editor && field.source)) return null;
  const el = document.createElement(tag);
  el.className = className;
  moveInstrumentationFrom(field.source, el);
  if (isRich) {
    if (field.cell) el.append(...field.cell.childNodes);
  } else {
    el.textContent = value;
  }
  return el;
}

/** A heading over a description: the block's own, or a tab's. */
function buildHeader({
  heading, description, level, className, editor,
}) {
  const header = document.createElement('div');
  header.className = className;
  const headingEl = buildText(heading, level, 'image-tabs-heading u-h3', editor);
  const descriptionEl = buildText(description, 'div', 'image-tabs-description', editor);
  if (headingEl) header.append(headingEl);
  if (descriptionEl) header.append(descriptionEl);
  return header;
}

function buildPicture(logo, name) {
  const src = logo.img.getAttribute('src') || '';
  // SVG logos stay as they are: the image service resizes only bitmaps.
  const isSvg = /\.svg(?:[?#]|$)/i.test(src);
  const picture = (!isSvg && createRemoteSafePicture(src, name, false, [{ width: LOGO_WIDTH }]))
    || logo.picture?.cloneNode(true)
    || logo.img.cloneNode(true);
  const img = picture.tagName === 'IMG' ? picture : picture.querySelector('img');

  // Keep the editor's binding on the new image so the author can still swap it.
  if (logo.source && logo.source !== logo.picture && logo.source !== logo.img) {
    moveInstrumentation(logo.source, picture);
  }
  if (logo.picture && picture.tagName === 'PICTURE') moveInstrumentation(logo.picture, picture);
  if (img) {
    moveInstrumentation(logo.img, img);
    img.alt = name;
    img.loading = 'lazy';
    img.decoding = 'async';
  }
  return picture;
}

function buildLogo({
  row, logo, text, name, href,
}) {
  const item = document.createElement('li');
  item.className = 'image-tabs-item';
  moveInstrumentationFrom(row, item);
  setItemLabel(item, [name, logo.img ? 'Logo' : '']);

  if (!logo.img && !name) {
    // Editor only: an empty item stays visible and selectable.
    const placeholder = document.createElement('span');
    placeholder.className = 'image-tabs-tile image-tabs-placeholder';
    placeholder.textContent = 'Add a logo or text';
    item.append(placeholder);
    return item;
  }

  const tile = document.createElement(href ? 'a' : 'div');
  tile.className = 'image-tabs-tile';
  if (href) {
    tile.href = href;
    // A link needs a name; without one, say where it goes.
    if (!name) {
      const host = hostOf(href);
      if (host) tile.setAttribute('aria-label', host);
    }
  }

  if (logo.img) {
    // The frame is what sits inside the tile's padding, whatever the image is.
    const frame = document.createElement('span');
    frame.className = 'image-tabs-logo';
    frame.append(buildPicture(logo, name));
    tile.append(frame);
  } else {
    // No logo: the partner's name stands in for it.
    tile.classList.add('is-text');
    const words = document.createElement('span');
    words.className = 'image-tabs-name';
    words.textContent = name;
    moveInstrumentationFrom(text.source, words);
    tile.append(words);
  }
  item.append(tile);
  return item;
}

function editorNote(text) {
  const note = document.createElement('p');
  note.className = 'image-tabs-editor-note';
  note.textContent = text;
  return note;
}

function tabLabel(tab, index) {
  return tab.label.value.trim() || `Tab ${index + 1}`;
}

/** A tab's section heading, description and logos; with no tab, just logos. */
function buildPanel({
  tab, logos, index, editor, headingLevel,
}) {
  const panel = document.createElement('div');
  panel.className = 'image-tabs-panel';

  if (tab) {
    const header = buildHeader({
      heading: tab.heading,
      description: tab.description,
      level: headingLevel,
      className: 'image-tabs-panel-header',
      editor,
    });
    if (editor) {
      // The tab's fields are edited from here: selecting this note, or the heading or
      // description, opens the tab in the properties panel.
      moveInstrumentationFrom(tab.row, header);
      setItemLabel(header, [`Tab: ${tabLabel(tab, index)}`]);
      header.prepend(editorNote(`Tab: ${tabLabel(tab, index)}. Select to edit its label, icon, heading and description.`));
    }
    if (header.childElementCount) panel.append(header);
  }

  const shown = logos.filter((logo) => logo.logo.img || logo.name || editor);
  if (shown.length) {
    const list = document.createElement('ul');
    list.className = 'image-tabs-list';
    // Safari drops list semantics from a list styled without bullets.
    list.setAttribute('role', 'list');
    shown.forEach((logo) => list.append(buildLogo(logo)));
    panel.append(list);
  } else if (editor) {
    panel.append(editorNote(tab
      ? 'No logos here yet. In the content tree, add an Image Tabs Logo below this tab.'
      : 'Add Image Tabs Tab and Image Tabs Logo items with the + button on this block.'));
  }
  return panel;
}

function buildTabIcon(icon) {
  const media = icon.picture?.cloneNode(true) || icon.img?.cloneNode(true);
  if (!media) return null;
  const wrap = document.createElement('span');
  wrap.className = 'image-tabs-tab-icon tab-icon';
  wrap.setAttribute('aria-hidden', 'true');
  const img = media.tagName === 'IMG' ? media : media.querySelector('img');
  if (img) img.alt = '';
  wrap.append(media);
  return wrap;
}

/* ---- tab switching ---- */

function activate(state, index, { focus = false } = {}) {
  state.buttons.forEach((button, i) => {
    const selected = i === index;
    button.setAttribute('aria-selected', selected ? 'true' : 'false');
    button.tabIndex = selected ? 0 : -1;
    state.panels[i].hidden = !selected;
  });
  if (focus) state.buttons[index].focus();
  if (state.resource) activeTabByResource.set(state.resource, index);
}

function bindKeyboard(state, tablist) {
  tablist.addEventListener('keydown', (event) => {
    const current = state.buttons.indexOf(document.activeElement);
    if (current < 0) return;
    const last = state.buttons.length - 1;
    const next = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activate(state, next, { focus: true });
  });
}

function indexForHash(state, hash) {
  let id = (hash || '').replace(/^#/, '');
  try {
    id = decodeURIComponent(id);
  } catch {
    return -1;
  }
  if (!id) return -1;
  // Exact id first; then ignore case, spaces and hyphens, so #FoundationPartners and
  // #Foundation-Partners open the "Foundation Partners" tab as #foundation-partners does.
  const exact = state.buttons.findIndex((button) => button.id === id);
  if (exact >= 0) return exact;
  const loose = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const wanted = loose(id);
  return wanted ? state.buttons.findIndex((button) => loose(button.id) === wanted) : -1;
}

function liveStates() {
  blockStates.forEach((state) => {
    if (!state.block.isConnected) blockStates.delete(state);
  });
  return [...blockStates];
}

function openTabForHash(hash) {
  liveStates().forEach((state) => {
    const index = indexForHash(state, hash);
    if (index >= 0) activate(state, index);
  });
}

/** How far down the page the sticky header reaches right now. */
function stickyHeaderBottom() {
  const header = document.querySelector('header');
  if (!header) return 0;
  return [header, ...header.querySelectorAll('*')].reduce((bottom, el) => {
    const { position } = getComputedStyle(el);
    if (position !== 'fixed' && position !== 'sticky') return bottom;
    const rect = el.getBoundingClientRect();
    // Bars stacked at the top of the screen (a utility strip over the nav), not an open menu.
    const onTopBand = rect.height > 0 && rect.bottom > 0
      && rect.top < window.innerHeight / 3 && rect.bottom < window.innerHeight / 2;
    return onTopBand ? Math.max(bottom, rect.bottom) : bottom;
  }, 0);
}

/** The header loads after the page's blocks; wait for it (5 seconds at most). */
function whenHeaderLoaded(callback, waited = 0) {
  const header = document.querySelector('header');
  const loaded = !header || header.dataset.headerLoading === 'false'
    || header.querySelector('.header[data-block-status="loaded"]');
  if (loaded || waited >= 5000) callback();
  else setTimeout(() => whenHeaderLoaded(callback, waited + 100), 100);
}

/**
 * Where a #link to a tab stops: the whole tab row just below the sticky header, whatever
 * the header's height at this width, and whichever wrapped row of tabs the tab is on.
 * The browser's own jumps (plain links, back and forward) use it.
 */
function syncScrollOffset() {
  const base = Math.round(stickyHeaderBottom()) + 24;
  liveStates().forEach(({ buttons, tablist }) => {
    const rowTop = tablist.getBoundingClientRect().top;
    buttons.forEach((button) => {
      const below = Math.max(0, Math.round(button.getBoundingClientRect().top - rowTop));
      button.style.setProperty('--image-tabs-scroll-offset', `${base + below}px`);
    });
  });
}

/**
 * A page opened at #foundations: the browser jumps to the tab before the header exists.
 * Once it has loaded, set the tab row just below it, unless the reader has moved on.
 */
function revealOnLoad(tablist) {
  let interacted = false;
  const stop = () => { interacted = true; };
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  events.forEach((type) => window.addEventListener(type, stop, { once: true, passive: true }));
  whenHeaderLoaded(() => requestAnimationFrame(() => {
    events.forEach((type) => window.removeEventListener(type, stop));
    if (interacted) return;
    const top = tablist.getBoundingClientRect().top + window.scrollY - stickyHeaderBottom() - 24;
    window.scrollTo({ top: Math.max(0, top) });
  }));
}

let listening = false;
function listenOnce() {
  if (listening) return;
  listening = true;

  // A link to #corporate-partners on this page opens that tab. Caught before the click
  // is handled, because a Sticky Nav scrolls there itself and never changes the hash.
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href*="#"]');
    if (!link) return;
    const url = new URL(link.href, window.location.href);
    if (url.hash && url.pathname === window.location.pathname) openTabForHash(url.hash);
  }, true);

  // Back and forward between #links.
  window.addEventListener('hashchange', () => openTabForHash(window.location.hash));

  // The header is a different height on a phone, a tablet and a desktop.
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(syncScrollOffset, 200);
  });

  // Editor: picking a logo or a tab in the content tree shows the tab it is in.
  document.addEventListener('aue:ui-select', (event) => {
    const { resource, selected } = event.detail || {};
    if (!resource || selected === false) return;
    liveStates().forEach((state) => {
      const target = [...state.block.querySelectorAll('[data-aue-resource]')]
        .find((el) => el.getAttribute('data-aue-resource') === resource);
      const index = state.panels.indexOf(target?.closest('.image-tabs-panel'));
      if (index >= 0) activate(state, index);
    });
  }, true);
}

/* ---- block ---- */

export default function decorate(block) {
  const editor = isAuthoring(block);
  const rows = [...block.children];
  const fieldRows = rows.filter((row) => rowKind(row) === 'field');
  const { tabs, orphans } = groupRows(rows.filter((row) => rowKind(row) !== 'field'));

  block.classList.add(`image-tabs-cols-${readColumns(fieldRows, editor)}`);
  if (isOnDarkSection(block)) block.classList.add('is-on-dark');

  const heading = readBlockField(readTextField, fieldRows, 'heading', editor);
  const description = readBlockField(readRichTextField, fieldRows, 'description', editor);
  const blockHeader = buildHeader({
    heading,
    description,
    level: 'h2',
    className: 'image-tabs-header',
    editor,
  });
  // A tab's section heading sits under the block's heading in the page outline.
  const headingLevel = heading.value ? 'h3' : 'h2';

  const content = [];
  if (blockHeader.childElementCount) content.push(blockHeader);

  if (tabs.length < 2) {
    // Nothing to switch between: one section, or a bare grid of logos.
    content.push(buildPanel({
      tab: tabs[0] || null,
      logos: tabs[0]?.logos || orphans,
      index: 0,
      editor,
      headingLevel,
    }));
    block.replaceChildren(...content);
    return;
  }

  const taken = new Set();
  const blockId = uniqueId('', 'image-tabs', taken);
  const tablist = document.createElement('div');
  tablist.className = 'image-tabs-tablist tab-list is-outlined';
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', heading.value || 'Categories');
  if (tabs.length > TAB_SCROLL_THRESHOLD) tablist.classList.add('is-scroll');

  const panels = document.createElement('div');
  panels.className = 'image-tabs-panels';

  const state = {
    block,
    tablist,
    buttons: [],
    panels: [],
    resource: block.getAttribute('data-aue-resource') || '',
  };

  tabs.forEach((tab, index) => {
    const label = tabLabel(tab, index);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'image-tabs-tab tab';
    button.id = uniqueId(label, `${blockId}-tab-${index + 1}`, taken);
    button.setAttribute('role', 'tab');

    const icon = buildTabIcon(tab.icon);
    if (icon) button.append(icon);
    const words = document.createElement('span');
    words.textContent = label;
    button.append(words);

    const panel = buildPanel({
      tab, logos: tab.logos, index, editor, headingLevel,
    });
    panel.id = `${button.id}-panel`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', button.id);
    panel.tabIndex = 0;
    button.setAttribute('aria-controls', panel.id);

    button.addEventListener('click', () => activate(state, index));
    state.buttons.push(button);
    state.panels.push(panel);
    tablist.append(button);
    panels.append(panel);
  });

  bindKeyboard(state, tablist);
  content.push(tablist, panels);
  block.replaceChildren(...content);

  const fromHash = indexForHash(state, window.location.hash);
  const remembered = activeTabByResource.get(state.resource);
  let initial = 0;
  if (fromHash >= 0) initial = fromHash;
  else if (remembered !== undefined && remembered < tabs.length) initial = remembered;
  activate(state, initial);

  blockStates.add(state);
  listenOnce();
  if (editor) return;
  whenHeaderLoaded(syncScrollOffset);
  if (fromHash >= 0) revealOnLoad(tablist);
}
