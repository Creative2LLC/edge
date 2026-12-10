/* Site Messages: the site-wide banner and pop-up (modal) that authors run from one page,
   Fragments > Site Messages (/content/edge/Fragments/site-messages, live at
   /fragments/site-messages). /fragments is already left out of the sitemap and of site
   search, so the page itself never surfaces anywhere.

   That page holds any number of Site Banner and Site Modal blocks. Each one is Off until
   an author sets it to Live, and can carry a start and end time and a list of pages. On
   every page the site shows the FIRST live banner and the FIRST live modal, in page order,
   that apply to that page. Turning one on, or off, is a publish of that one page.

   On the author (where the client mostly works) they read the author's copy of that page,
   so they show as soon as it is saved. Inside the Universal Editor the banner shows too,
   but the pop-up opens only from a click on the banner, never by itself: it would cover
   the page being edited.

   This module is on the critical path (scripts.js calls startSiteMessages in loadEager),
   so it holds only what the banner needs to paint: reading the blocks, the rules, the
   banner itself and the loader. The modal's code and styles load only when one is due. */
import { loadCSS } from './aem.js';
import { applyButtonStyle, markButtonSurface } from './button-utils.js';
import resolveSiteHref from './link-utils.js';

export const SITE_MESSAGES_PATH = '/fragments/site-messages';
const AUTHOR_ROOT = '/content/edge';
const CACHE_KEY = 'ncmec.siteBanner.v1';
const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const CLOSED_KEY = 'ncmec.siteBanner.closed';
const MODAL_SEEN_PREFIX = 'ncmec.siteModal.';
const NY_TIME_ZONE = 'America/New_York';

/* Published rows, in model order. Add new fields at the END of a model, or every later
   row moves on published pages. Two fields have no row: xwalk folds imageAlt into the
   <img alt>, and the banner's linkText into its link cell as the anchor's text.
   The selects are also read BY VALUE (their values are prefixed), so they hold even if a
   row ever moves. */
export const BANNER_ROWS = [
  'messageName', 'status', 'startDate', 'endDate', 'showOn', 'pagePaths', 'closable',
  'heading', 'text', 'link', 'image', 'background',
];
export const MODAL_ROWS = [
  'messageName', 'status', 'startDate', 'endDate', 'showOn', 'pagePaths', 'frequency', 'delay',
  'image', 'heading', 'text', 'buttonText', 'buttonLink', 'secondaryText', 'secondaryLink',
  'background',
];

const CHOICES = {
  status: ['status-off', 'status-live'],
  showOn: ['show-all', 'show-home', 'show-only', 'show-except'],
  closable: ['closable-no', 'closable-yes'],
  frequency: ['frequency-session', 'frequency-always', 'frequency-day', 'frequency-week', 'frequency-once'],
  delay: ['delay-0', 'delay-3', 'delay-5', 'delay-10', 'delay-click'],
  background: ['bg-blue-tint', 'bg-navy', 'bg-blue-dark', 'bg-yellow', 'bg-white'],
};
const DEFAULTS = {
  status: 'status-off',
  showOn: 'show-all',
  closable: 'closable-no',
  frequency: 'frequency-session',
  delay: 'delay-3',
};
const DARK_BACKGROUNDS = ['bg-navy', 'bg-blue-dark'];

function normalizeText(value) {
  return `${value || ''}`.replace(/\s+/g, ' ').trim();
}

/* ---- Reading a block ------------------------------------------------------ */

/**
 * A block's fields by name: `{ value, html, source, cell }`. A field the editor has bound
 * (data-aue-prop) is read by name, the rest by row. `source` is the bound element, so a
 * preview can move the binding onto what it renders.
 */
function readFields(block, order) {
  const cells = [...block.children].map((row) => row.firstElementChild || row);
  return Object.fromEntries(order.map((name, index) => {
    const source = block.querySelector(`[data-aue-prop="${name}"], [data-richtext-prop="${name}"]`);
    const cell = source || cells[index] || null;
    return [name, {
      source,
      cell,
      value: normalizeText(cell?.textContent),
      html: `${cell?.innerHTML || ''}`.trim(),
    }];
  }));
}

/** A select's value: its own row if that holds one of its values, else any row that does. */
function readChoice(block, fields, name) {
  const allowed = CHOICES[name];
  const own = fields[name]?.value.toLowerCase();
  if (allowed.includes(own)) return own;
  const found = [...block.children]
    .map((row) => normalizeText(row.textContent).toLowerCase())
    .find((value) => allowed.includes(value));
  return found || DEFAULTS[name] || allowed[0];
}

function looksLikeAddress(value) {
  return /^(?:https?:\/\/|\/|#|mailto:|tel:|www\.)/i.test(value);
}

/** A link field's address. In the editor an empty link reads back as its label: no address. */
function readLink(field) {
  const anchor = field?.cell?.querySelector('a[href]');
  const value = normalizeText(anchor?.getAttribute('href') || field?.value);
  return looksLikeAddress(value) ? value : '';
}

/**
 * The banner's link label. The editor binds it on its own; published, it is the link
 * anchor's text, which is the address itself when no label was given.
 */
function readLinkText(block, linkField) {
  const bound = block.querySelector('[data-aue-prop="linkText"]');
  if (bound) return normalizeText(bound.textContent);
  const anchor = linkField?.cell?.querySelector('a[href]');
  const text = normalizeText(anchor ? anchor.textContent : linkField?.value);
  if (!text || looksLikeAddress(text) || text === anchor?.getAttribute('href')) return '';
  return text;
}

/** Offset of a time zone from UTC at a given moment, in minutes. */
function zoneOffsetMinutes(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return (asUtc - date.getTime()) / 60000;
}

/**
 * A schedule time as epoch ms, or null. A value with a zone (what the date-time picker
 * stores) is exact. One without is NCMEC's own time, US Eastern; a bare date starts at
 * midnight, and as an END time covers that whole day.
 */
export function parseWhen(value, edge = 'start') {
  const text = normalizeText(value);
  if (!text) return null;
  if (/(?:z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const exact = Date.parse(text);
    return Number.isNaN(exact) ? null : exact;
  }

  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (!match) {
    const loose = Date.parse(text);
    return Number.isNaN(loose) ? null : loose;
  }
  const [, year, month, day, hour, minute] = match;
  // A bare date: midnight, or as an end, the day's last second.
  let clock = [Number(hour), Number(minute), 0];
  if (hour === undefined) clock = edge === 'end' ? [23, 59, 59] : [0, 0, 0];
  const wall = Date.UTC(Number(year), Number(month) - 1, Number(day), ...clock);
  return wall - zoneOffsetMinutes(new Date(wall), NY_TIME_ZONE) * 60000;
}

/** Paths as authors type them: commas or new lines, full URLs or site paths, * for "and below". */
export function splitPaths(value) {
  return `${value || ''}`
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      let path = entry;
      try {
        if (/^https?:\/\//i.test(path)) path = new URL(path).pathname;
      } catch {
        // keep what was typed
      }
      return path.startsWith('/') ? path : `/${path}`;
    });
}

/** Short stable id for a message, so "closed" and "seen" follow the message, not the page. */
function hashId(...parts) {
  const text = parts.map((part) => `${part || ''}`).join('|');
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash * 33) + text.charCodeAt(index)) % 4294967296;
  }
  return hash.toString(36);
}

function pictureHtml(field) {
  const picture = field?.cell?.querySelector('picture');
  if (picture) return picture.outerHTML;
  const img = field?.cell?.querySelector('img');
  return img ? img.outerHTML : '';
}

function commonSettings(block, fields) {
  return {
    name: fields.messageName.value,
    status: readChoice(block, fields, 'status'),
    start: parseWhen(fields.startDate.value, 'start'),
    end: parseWhen(fields.endDate.value, 'end'),
    showOn: readChoice(block, fields, 'showOn'),
    pages: splitPaths(fields.pagePaths.value),
    background: readChoice(block, fields, 'background'),
  };
}

/**
 * A Site Banner block as plain data. `fields` keeps the cells, for a preview that wants
 * the editor bindings; the rest is JSON-safe, which is what the banner cache stores.
 */
export function readBanner(block) {
  const fields = readFields(block, BANNER_ROWS);
  const banner = {
    kind: 'banner',
    ...commonSettings(block, fields),
    closable: readChoice(block, fields, 'closable') === 'closable-yes',
    heading: fields.heading.value,
    textHtml: normalizeText(fields.text.value) ? fields.text.html : '',
    link: readLink(fields.link),
    linkText: readLinkText(block, fields.link),
    pictureHtml: pictureHtml(fields.image),
  };
  banner.id = hashId('banner', banner.name, banner.heading, banner.textHtml, banner.link, banner.start);
  return { banner, fields };
}

/** A Site Modal block as plain data (see readBanner). */
export function readModal(block) {
  const fields = readFields(block, MODAL_ROWS);
  const delay = readChoice(block, fields, 'delay');
  const modal = {
    kind: 'modal',
    ...commonSettings(block, fields),
    frequency: readChoice(block, fields, 'frequency'),
    delaySeconds: Number(delay.replace('delay-', '')) || 0,
    // Never opens by itself: only from a click on the banner.
    bannerClickOnly: delay === 'delay-click',
    heading: fields.heading.value,
    textHtml: normalizeText(fields.text.value) ? fields.text.html : '',
    buttonText: fields.buttonText.value,
    buttonLink: readLink(fields.buttonLink),
    secondaryText: fields.secondaryText.value,
    secondaryLink: readLink(fields.secondaryLink),
    pictureHtml: pictureHtml(fields.image),
  };
  modal.id = hashId('modal', modal.name, modal.heading, modal.textHtml, modal.buttonLink, modal.start);
  return { modal, fields };
}

/* ---- The rules ------------------------------------------------------------ */

/** 'off' | 'scheduled' (live, not started) | 'ended' | 'live'. */
export function scheduleState(message, now = Date.now()) {
  if (message.status !== 'status-live') return 'off';
  if (message.start && now < message.start) return 'scheduled';
  if (message.end && now > message.end) return 'ended';
  return 'live';
}

/** The current page as a site path: no /content/edge, no .html, no trailing slash. */
export function currentSitePath(pathname = window.location.pathname) {
  let path = pathname || '/';
  if (path === AUTHOR_ROOT || path.startsWith(`${AUTHOR_ROOT}/`)) path = path.slice(AUTHOR_ROOT.length);
  path = path.replace(/\.html$/i, '').replace(/\/index$/i, '/').replace(/\/+$/, '');
  return path || '/';
}

function pathMatches(path, pattern) {
  const wanted = currentSitePath(pattern.replace(/\*+$/, ''));
  if (pattern.trim().endsWith('*')) {
    return wanted === '/' || path === wanted || path.startsWith(`${wanted}/`);
  }
  return path === wanted;
}

/** Whether a message's "Show on" setting covers a page. An English rule covers /es too. */
export function appliesToPage(message, pathname = window.location.pathname) {
  const path = currentSitePath(pathname);
  const english = path.replace(/^\/es(?=\/|$)/, '') || '/';
  const candidates = [...new Set([path, english])];
  const hit = (pattern) => candidates.some((candidate) => pathMatches(candidate, pattern));

  switch (message.showOn) {
    case 'show-home':
      return candidates.includes('/');
    case 'show-only':
      return message.pages.some(hit);
    case 'show-except':
      return !message.pages.some(hit);
    default:
      return true;
  }
}

export function isDarkBackground(background) {
  return DARK_BACKGROUNDS.includes(background);
}

/* ---- The banner ----------------------------------------------------------- */

/**
 * The banner bar. Used live (above the header) and as the preview on the Site Messages
 * page. Its look lives in styles/styles.css, so a cached banner can paint before any
 * block CSS has loaded.
 * @param {object} banner from readBanner
 * @param {{ preview?: boolean, onClose?: Function }} [options]
 */
export function buildBannerBar(banner, { preview = false, onClose } = {}) {
  const bar = document.createElement('div');
  bar.className = `site-banner-bar ${banner.background}`;
  if (!preview) {
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Announcement');
  }
  bar.dataset.siteMessage = banner.id;

  const inner = document.createElement('div');
  inner.className = 'site-banner-bar-inner';
  bar.append(inner);

  if (banner.pictureHtml) {
    const media = document.createElement('div');
    media.className = 'site-banner-bar-image';
    media.innerHTML = banner.pictureHtml;
    media.querySelectorAll('img').forEach((img) => {
      img.loading = 'eager';
      img.classList.add('site-banner-bar-img');
    });
    inner.append(media);
  }

  const copy = document.createElement('div');
  copy.className = 'site-banner-bar-copy';
  const href = banner.link ? resolveSiteHref(banner.link) : '';
  // No button text: the whole bar is the link (a stretched heading link, so links inside
  // the text still work).
  const wholeBarLink = Boolean(href) && !banner.linkText;

  if (banner.heading) {
    const heading = document.createElement('p');
    heading.className = 'site-banner-bar-heading';
    if (wholeBarLink) {
      const anchor = document.createElement('a');
      anchor.className = 'site-banner-bar-link';
      anchor.href = href;
      anchor.textContent = banner.heading;
      heading.append(anchor);
      bar.classList.add('is-linked');
    } else {
      heading.textContent = banner.heading;
    }
    copy.append(heading);
  }

  if (banner.textHtml) {
    const text = document.createElement('div');
    text.className = 'site-banner-bar-text';
    text.innerHTML = banner.textHtml;
    text.querySelectorAll('a[href]').forEach((anchor) => anchor.classList.add('site-banner-bar-text-link'));
    copy.append(text);
  }

  if (wholeBarLink && !banner.heading && !copy.querySelector('a')) {
    // Nothing to carry the link but the text: wrap it (unless it has links of its own,
    // which can't sit inside another link).
    const anchor = document.createElement('a');
    anchor.className = 'site-banner-bar-link';
    anchor.href = href;
    anchor.append(...copy.childNodes);
    copy.append(anchor);
    bar.classList.add('is-linked');
  }
  if (copy.childNodes.length) inner.append(copy);

  if (href && banner.linkText) {
    const actions = document.createElement('div');
    actions.className = 'site-banner-bar-actions';
    markButtonSurface(actions, isDarkBackground(banner.background));
    const button = document.createElement('a');
    button.className = 'site-banner-bar-button';
    button.href = href;
    button.textContent = banner.linkText;
    applyButtonStyle(button, 'primary');
    actions.append(button);
    inner.append(actions);
  }

  if (banner.closable) {
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'site-banner-bar-close';
    close.setAttribute('aria-label', 'Close announcement');
    close.innerHTML = '<span aria-hidden="true">&times;</span>';
    if (onClose) close.addEventListener('click', onClose);
    bar.append(close);
    bar.classList.add('is-closable');
  }

  return bar;
}

/**
 * Lets a click on the banner open the pop-up. The heading becomes the button, stretched
 * over the whole bar (or, with no heading, a labelled button covers it). Links and the
 * close button sit above it, so a click on them always does what they say; a banner
 * that is one big link gets no opener at all, because the link wins everywhere.
 * @param {HTMLElement} bar from buildBannerBar
 * @param {{ label?: string, onOpen: Function }} options
 * @returns {HTMLButtonElement|null}
 */
export function addBannerOpener(bar, { label = '', onOpen }) {
  if (bar.classList.contains('is-linked') || bar.querySelector('.site-banner-bar-open')) return null;
  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'site-banner-bar-open';
  opener.setAttribute('aria-haspopup', 'dialog');
  const heading = bar.querySelector('.site-banner-bar-heading');
  if (heading) {
    opener.textContent = heading.textContent;
    heading.replaceChildren(opener);
  } else {
    opener.classList.add('is-overlay');
    opener.setAttribute('aria-label', label || 'More about this announcement');
    // First in the bar, so it comes first when tabbing; positioning keeps it underneath.
    bar.prepend(opener);
  }
  opener.addEventListener('click', onOpen);
  bar.classList.add('is-openable');
  return opener;
}

/* ---- Live: storage helpers ------------------------------------------------ */

function storageGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private browsing); the messages still work.
  }
}

function closedBanners() {
  return (storageGet(window.sessionStorage, CLOSED_KEY) || '').split(',').filter(Boolean);
}

/* ---- Live: placing the banner --------------------------------------------- */

let activeBar = null;
let stopOffsetSync = null;

/**
 * The header is fixed to the top of the window and stays below the banner. From 900px up
 * the banner is sticky (styles.css), so they stay pinned together; on phones the banner
 * scrolls away and the header moves up to the top. header.css reads the offset.
 */
function syncHeaderOffset(bar) {
  const root = document.documentElement;
  let frame = 0;
  const update = () => {
    frame = 0;
    const bottom = bar.isConnected ? bar.getBoundingClientRect().bottom : 0;
    root.style.setProperty('--site-banner-offset', `${Math.max(0, Math.round(bottom))}px`);
  };
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };
  const observer = window.ResizeObserver ? new ResizeObserver(schedule) : null;
  observer?.observe(bar);
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  update();

  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    root.style.removeProperty('--site-banner-offset');
  };
}

function trackEvent(name, params) {
  import('./analytics.js')
    .then((analytics) => analytics.trackEvent(name, params))
    .catch(() => {});
}

function removeBanner() {
  stopOffsetSync?.();
  stopOffsetSync = null;
  activeBar?.remove();
  activeBar = null;
  document.body.classList.remove('has-site-banner');
}

function showBanner(banner) {
  if (activeBar?.dataset.siteMessage === banner.id) return;
  removeBanner();

  const bar = buildBannerBar(banner, {
    onClose: () => {
      storageSet(window.sessionStorage, CLOSED_KEY, [...closedBanners(), banner.id].join(','));
      trackEvent('site_banner_close', { message: banner.name || banner.id });
      removeBanner();
    },
  });
  bar.addEventListener('click', (event) => {
    if (event.target.closest('a[href]')) {
      trackEvent('site_banner_click', { message: banner.name || banner.id });
    }
  });

  bar.dataset.siteMessageName = banner.name || banner.id;
  document.body.prepend(bar);
  document.body.classList.add('has-site-banner');
  activeBar = bar;
  stopOffsetSync = syncHeaderOffset(bar);
  // A Classy campaign link opens the donation checkout, as it does everywhere else.
  import('./classy-donate.js')
    .then(({ decorateDonateLinks }) => decorateDonateLinks(bar))
    .catch(() => {});
}

function bannerIsDue(banner) {
  return Boolean(banner)
    && scheduleState(banner) === 'live'
    && appliesToPage(banner)
    && !closedBanners().includes(banner.id);
}

/* ---- Live: the modal ------------------------------------------------------ */

const FREQUENCY_MS = {
  'frequency-day': 24 * 60 * 60 * 1000,
  'frequency-week': 7 * 24 * 60 * 60 * 1000,
};

function modalIsDue(modal) {
  if (!modal || scheduleState(modal) !== 'live' || !appliesToPage(modal)) return false;
  const key = `${MODAL_SEEN_PREFIX}${modal.id}`;
  switch (modal.frequency) {
    case 'frequency-always':
      return true;
    case 'frequency-once':
      return !storageGet(window.localStorage, key);
    case 'frequency-day':
    case 'frequency-week': {
      const seenAt = Number(storageGet(window.localStorage, key)) || 0;
      return Date.now() - seenAt > FREQUENCY_MS[modal.frequency];
    }
    default:
      return !storageGet(window.sessionStorage, key);
  }
}

function markModalSeen(modal) {
  const key = `${MODAL_SEEN_PREFIX}${modal.id}`;
  if (modal.frequency === 'frequency-always') return;
  if (modal.frequency === 'frequency-session') storageSet(window.sessionStorage, key, '1');
  else storageSet(window.localStorage, key, `${Date.now()}`);
}

/** Resolves once the cookie banner (bottom of the page, first visit) has been answered. */
function cookieBannerSettled() {
  const open = () => document.querySelector('.cookie-consent [role="dialog"]');
  if (!open()) return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener('ncmec:cookie-consent', () => resolve(), { once: true });
  });
}

function pageLoaded() {
  if (document.readyState === 'complete') return Promise.resolve();
  return new Promise((resolve) => { window.addEventListener('load', resolve, { once: true }); });
}

const wait = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms); });

/** Opens the pop-up now (its code and styles load on first use). */
async function openModal(modal) {
  if (document.querySelector('dialog.site-modal-dialog[open]')) return;
  const base = window.hlx?.codeBasePath || '';
  const [module] = await Promise.all([
    import(`${base}/blocks/site-modal/site-modal.js`),
    loadCSS(`${base}/blocks/site-modal/site-modal.css`),
  ]);
  if (document.querySelector('dialog.site-modal-dialog[open]')) return;
  // Seen, so it doesn't open again by itself later in the visit.
  markModalSeen(modal);
  module.openSiteModal(modal, { trackEvent });
}

async function scheduleModal(modal) {
  await pageLoaded();
  // The cookie consent block loads in loadLazy; give it a moment to open first.
  await wait(Math.max(modal.delaySeconds, 1) * 1000);
  await cookieBannerSettled();
  if (!modalIsDue(modal)) return;
  await openModal(modal);
}

/** A click on the banner opens the page's pop-up, whatever its schedule says. */
function connectBannerToModal(modal) {
  if (!activeBar || !modal) return;
  const bannerName = activeBar.dataset.siteMessageName || activeBar.dataset.siteMessage;
  addBannerOpener(activeBar, {
    label: modal.heading,
    onOpen: () => {
      trackEvent('site_banner_click', { message: bannerName, action: 'open_popup' });
      openModal(modal).catch(() => {});
    },
  });
}

/* ---- Live: loading the Site Messages page --------------------------------- */

function isUniversalEditor() {
  return Boolean(document.querySelector('[data-aue-resource]'));
}

function isAuthorPath() {
  const { pathname } = window.location;
  return pathname === AUTHOR_ROOT || pathname.startsWith(`${AUTHOR_ROOT}/`);
}

/* On the author the folder is /content/edge/Fragments (capital F, as it was created);
   published, every path is lower case. */
const AUTHOR_FOLDER_SPELLINGS = ['/Fragments', '/fragments'];

function messagesPaths() {
  const spanish = /^(?:\/content\/edge)?\/es(?:[/.]|$)/.test(window.location.pathname);
  const locales = spanish ? ['/es', ''] : [''];
  if (!isAuthorPath()) return locales.map((locale) => `${locale}${SITE_MESSAGES_PATH}`);
  const page = SITE_MESSAGES_PATH.replace(/^\/fragments/, '');
  return locales.flatMap((locale) => AUTHOR_FOLDER_SPELLINGS
    .map((folder) => `${AUTHOR_ROOT}${locale}${folder}${page}`));
}

/** The first banner that is live now and applies here; a closed one still counts (and hides). */
function pickBanner(banners, now = Date.now()) {
  const banner = (banners || [])
    .find((candidate) => scheduleState(candidate, now) === 'live' && appliesToPage(candidate));
  return banner && bannerIsDue(banner) ? banner : null;
}

/**
 * The page's banner and modal blocks, read in page order, or null when there is no Site
 * Messages page. A failed request throws instead, so a banner already up stays up.
 */
async function fetchMessages() {
  const paths = messagesPaths();
  for (let index = 0; index < paths.length; index += 1) {
    const path = paths[index];
    // eslint-disable-next-line no-await-in-loop
    const response = await fetch(`${path}.plain.html`);
    if (response.ok) {
      // eslint-disable-next-line no-await-in-loop
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      // Media in the fragment is relative to the fragment, not to this page.
      const base = new URL(path, window.location.href);
      doc.querySelectorAll('img[src^="./media_"]').forEach((img) => {
        img.setAttribute('src', new URL(img.getAttribute('src'), base).href);
      });
      doc.querySelectorAll('source[srcset^="./media_"]').forEach((source) => {
        source.setAttribute('srcset', new URL(source.getAttribute('srcset'), base).href);
      });
      return {
        banners: [...doc.querySelectorAll('div.site-banner')].map((block) => readBanner(block).banner),
        modals: [...doc.querySelectorAll('div.site-modal')].map((block) => readModal(block).modal),
      };
    }
  }
  return null;
}

function readCache() {
  try {
    const cached = JSON.parse(storageGet(window.localStorage, CACHE_KEY) || 'null');
    if (!cached || Date.now() - cached.savedAt > CACHE_MAX_AGE) return null;
    if (cached.path !== messagesPaths()[0]) return null;
    return cached;
  } catch {
    return null;
  }
}

/**
 * Starts the site's banner and modal. Called from loadEager, before the page first
 * paints: a banner this visitor saw on an earlier page paints straight away from the
 * cache, so it never pushes the page down. The page is then read fresh, which adds,
 * swaps or removes the banner and schedules the modal. In the editor the modal waits for
 * a click on the banner. Never on the Site Messages page itself, which shows its own
 * previews.
 */
export function startSiteMessages() {
  if (window.isErrorPage) return;
  if (currentSitePath().toLowerCase().replace(/^\/es(?=\/)/, '') === SITE_MESSAGES_PATH) return;

  const inEditor = isUniversalEditor();
  const cachedBanner = pickBanner(readCache()?.banners);
  if (cachedBanner) showBanner(cachedBanner);

  fetchMessages()
    .then((messages) => {
      const now = Date.now();
      const banner = pickBanner(messages?.banners, now);
      const modal = (messages?.modals || [])
        .find((candidate) => scheduleState(candidate, now) === 'live' && appliesToPage(candidate));

      if (banner) {
        showBanner(banner);
        connectBannerToModal(modal);
      } else {
        removeBanner();
      }

      // Every banner that is (or will be) live, so the next page can choose for itself.
      const banners = (messages?.banners || [])
        .filter((candidate) => ['live', 'scheduled'].includes(scheduleState(candidate, now)));
      storageSet(window.localStorage, CACHE_KEY, banners.length
        ? JSON.stringify({ savedAt: now, path: messagesPaths()[0], banners })
        : null);

      if (modal && !modal.bannerClickOnly && !inEditor) scheduleModal(modal).catch(() => {});
    })
    .catch(() => {});
}
