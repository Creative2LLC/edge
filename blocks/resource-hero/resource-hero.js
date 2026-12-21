import { createOptimizedPicture } from '../../scripts/aem.js';
import { decorateInlineColors, moveAttributes } from '../../scripts/scripts.js';
import {
  getAueResourcePath,
  getBlockRows,
  readAueResourceFields,
  readImageField,
  readLinkField,
  readRichTextField,
  readTextField,
} from '../../scripts/block-field-utils.js';
import { applyAnimatedMarkers } from '../../scripts/animated-marker.js';
import { resourceSection, taxonomyLabelMap } from '../../scripts/resource-taxonomy.js';
import { bindGatedLink } from '../../scripts/resource-gate.js';
import { applyButtonStyle } from '../../scripts/button-utils.js';
import { isTopLevelPage } from '../../scripts/link-utils.js';
import buildHeroSidePanel from '../../scripts/hero-side-panel.js';
import { vimeoPlayerUrl } from '../../scripts/vimeo-utils.js';

const AEM_PUBLISH_ASSET_ORIGIN = 'https://publish-p171653-e1855116.adobeaemcloud.com';

// The authored Universal Tags are not shown in the hero for now (2026-11-20).
// The field, the sync into the backend and the rendering below all stay, so
// setting this back to true is all it takes to bring the Tags row back.
const SHOW_TAGS = false;

// 2026-11-22: the whole details panel under the title (Format / Audience /
// Program / Time and its "More details" disclosure) is hidden on resource pages.
// Every taxonomy field stays in the model and still syncs to the backend, which
// is where the Resource Browser's filters and cards get them. Set this back to
// true to bring the panel back exactly as it was.
const SHOW_DETAILS_PANEL = false;

const FIELD_INDEX = {
  variant: 0,
  content_height: 1,
  content_position: 2,
  media_image: 3,
  media_imageAlt: 4,
  media_overlayOpacity: 5,
  media_gradientOverlay: 6,
  content_showBreadcrumbs: 7,
  content_breadcrumbs: 8,
  pageTitle: 9,
  'jcr:description': 10,
  resourceBody: 11,
  content_textColor: 12,
  watchLabel: 13,
  videoFile: 14,
  videoFilePath: 15,
  videoUrl: 16,
  downloadLabel: 17,
  downloadFile: 18,
  downloadFilePath: 19,
  downloadUrl: 20,
  gated: 21,
  authorName: 22,
  articleDate: 23,
  thumbnail: 24,
  audience: 25,
  issue: 26,
  resourceType: 27,
  language: 28,
  programs: 29,
  gradeAges: 30,
  length: 31,
  durationMinutes: 32,
  weight: 33,
  tags: 34,
  markerTerms: 35,
  markerColor: 36,
  markerStyle: 37,
  content_titleSize: 38,
  content_titleColor: 39,
  content_titleWeight: 40,
};

const TITLE_SIZE_TOKENS = ['title-sm', 'title-md', 'title-lg', 'title-xl'];
const TITLE_COLOR_TOKENS = [
  'title-white', 'title-navy', 'title-navy-medium', 'title-blue', 'title-grey', 'title-gray-lightest', 'title-red',
  // No longer offered, still rendered for pages that use them.
  'title-brand', 'title-orange',
];
const TITLE_WEIGHT_TOKENS = ['title-bold', 'title-black'];

/**
 * Per-instance title sizing is OFF: the global scale in styles/styles.css owns
 * typography (see audits/typography-audit.md). The title-sm/md/lg/xl and
 * title-bold/title-black classes were a second, block-local type scale competing
 * with the global one. Flip this to true to hand size control back to authors.
 *
 * content_titleSize / content_titleWeight are deliberately still read and still
 * occupy their rows — deleting them from the model would shift every later
 * field's index on already-published pages. Title COLOR is unaffected.
 *
 * TO RESTORE (two steps, both required):
 *   1. Set this constant to true.
 *   2. Put the field's real `options` back in the block's _*.json model and drop
 *      the "(set by site styles)" label suffix + the "Locked." description.
 *      The pre-lock definitions are in git — see the commit that added this note.
 * Step 2 alone does nothing (the JS still ignores the value); step 1 alone leaves
 * the author staring at a control with one inert choice. Never DELETE the field:
 * its cell index is load-bearing on already-published pages.
 */
const ALLOW_AUTHOR_TYPE_OVERRIDES = false;

const RESOURCE_FIELD_NAMES = Object.keys(FIELD_INDEX);

// The Side Panel tab (2026-12-10), the page Hero's navy panel as on the Blog Hero. Its
// rows come AFTER every older row, so pages published before it keep their shape and
// show no panel. panelImageAlt has no row: xwalk folds it into the image's <img alt>.
const PANEL_ROWS = [
  'panelTitle', 'panelText', 'panelPrimaryText', 'panelPrimaryLink',
  'panelSecondaryText', 'panelSecondaryLink', 'panelFooterText', 'panelImage',
];
const PANEL_FIELD_NAMES = [...PANEL_ROWS, 'panelImageAlt'];

// Tag values and labels come from the backend taxonomy (npm run build:taxonomy).
// The value sets double as cell recognisers on flattened published pages, so
// they must stay the backend's exact values.
const TAXONOMY_GROUPS = ['audience', 'issue', 'resourceType', 'language', 'programs', 'gradeAges', 'length'];

function normalizeText(value) {
  return `${value || ''}`.trim();
}

function normalizeKey(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isUniversalEditor() {
  return Boolean(document.querySelector('[data-aue-resource]'));
}

function normalizeFieldValue(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeFieldValue(entry)).filter(Boolean).join(',');
  }
  if (typeof value === 'object') {
    const aemPath = value[['_path'].join('')];
    const direct = value.value
      || value.html
      || value.text
      || value.href
      || value.path
      || value.url
      || value.src
      || value.fileReference
      || aemPath
      || value['repo:path'];
    if (direct) return normalizeFieldValue(direct);

    return Object.values(value)
      .map((entry) => normalizeFieldValue(entry))
      .filter(Boolean)
      .join(',');
  }

  return String(value).trim();
}

function readText(block, aemFields, name, fallback = '') {
  const field = readTextField(block, name);
  if (field.value) return field.value;

  const linkField = readLinkField(block, name);
  if (linkField.value) return linkField.value;

  return normalizeFieldValue(aemFields[name]) || fallback;
}

function readRichHtml(block, aemFields, name, fallback = '') {
  const field = readRichTextField(block, name);
  if (field.html) return field.html;
  return normalizeFieldValue(aemFields[name]) || fallback;
}

function readReference(block, aemFields, name, fallback = '') {
  const aemValue = normalizeFieldValue(aemFields[name]);
  if (aemValue) return aemValue;

  const linkField = readLinkField(block, name);
  if (linkField.value) return linkField.value;

  return readText(block, aemFields, name, fallback);
}

function moveFieldBinding(from, to) {
  if (!from || !to || from === to) return;
  moveAttributes(
    from,
    to,
    [...from.attributes]
      .map(({ nodeName }) => nodeName)
      .filter((attr) => attr.startsWith('data-aue-prop')
        || attr.startsWith('data-richtext-prop')
        || attr === 'data-aue-label'
        || attr.startsWith('data-richtext-')),
  );
}

function normalizeChoice(value, allowed, fallback) {
  const normalized = normalizeText(value).toLowerCase();
  return allowed.includes(normalized) ? normalized : fallback;
}

function normalizeHeight(value) {
  const trimmed = normalizeText(value).toLowerCase();
  if (!trimmed) return '';
  if (/^[0-9]*\.?[0-9]+$/.test(trimmed)) return `${trimmed}rem`;
  if (/^[0-9]*\.?[0-9]+(rem|px|vh|vw)$/.test(trimmed)) return trimmed;
  return '';
}

function normalizeHexColor(value) {
  const trimmed = normalizeText(value);
  if (/^#[0-9a-f]{3}$/i.test(trimmed) || /^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

// Accept only a known style token (e.g. title-lg / title-navy); ignore anything else.
function normalizeToken(value, allowed) {
  const trimmed = normalizeText(value).toLowerCase();
  return allowed.includes(trimmed) ? trimmed : '';
}

function splitList(value) {
  const seen = new Set();
  return normalizeText(value)
    .split(/[\n,;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .filter((entry) => {
      const key = normalizeKey(entry);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function labelFor(group, value, section = '') {
  const key = normalizeKey(value);
  return taxonomyLabelMap(group, section)[key] || normalizeText(value);
}

function parseTagEntries(value) {
  return splitList(value)
    .map((entry) => entry.split('|')[0].trim())
    .filter(Boolean);
}

function cellText(cell) {
  return normalizeText(cell?.textContent || '');
}

function cellHtml(cell) {
  return normalizeText(cell?.innerHTML || '');
}

function textTokens(cell) {
  const nodes = [...(cell?.querySelectorAll?.('h1, h2, h3, h4, h5, h6, p, li, a, span') || [])];
  const values = nodes
    .map((node) => normalizeText(node.textContent))
    .filter(Boolean);

  if (values.length) return [...new Set(values)];

  return cellText(cell)
    .split(/[\n|]+/)
    .map((value) => normalizeText(value))
    .filter(Boolean);
}

// Rows of a block published from the current model. The content_* and media_* fields share
// one grouped cell each; jcr:description is a page property, never a row; empty fields
// keep their row.
const CURRENT_SHAPE_ROWS = [
  'variant', 'contentGroup', 'mediaGroup', 'pageTitle', 'resourceBody',
  'watchLabel', 'videoFile', 'videoFilePath', 'videoUrl',
  'downloadLabel', 'downloadFile', 'downloadFilePath', 'downloadUrl', 'gated',
  'authorName', 'articleDate', 'thumbnail',
  'audience', 'issue', 'resourceType', 'language', 'programs', 'gradeAges',
  'durationMinutes', 'weight', 'tags', 'markerTerms', 'markerColor', 'markerStyle',
];
const CURRENT_SHAPE_TEXT_FIELDS = [
  'pageTitle', 'videoFilePath', 'downloadFilePath', 'gated', 'authorName', 'articleDate',
  'audience', 'issue', 'resourceType', 'language', 'programs', 'gradeAges',
  'durationMinutes', 'weight', 'tags', 'markerTerms', 'markerColor', 'markerStyle',
];

function getCurrentShapeCells(block) {
  const cells = getBlockRows(block).map((row) => row.children[0] || row);
  const at = (name) => cells[CURRENT_SHAPE_ROWS.indexOf(name)];
  if (cells.length !== CURRENT_SHAPE_ROWS.length
    || !/^(default|compact|)$/.test(cellText(at('variant')))
    || !/^(circle|underline|)$/.test(cellText(at('markerStyle')))) return null;
  return Object.fromEntries(CURRENT_SHAPE_ROWS.map((name) => [name, at(name)]));
}

/**
 * Takes the Side Panel rows off a published block and returns their cells by name.
 *
 * Only a block of the current shape plus the panel rows qualifies (no older revision of
 * the model published 37 rows; live pages have 28 or 29). The rows are removed so every
 * reader below sees exactly the shape it always has, and so the panel's picture is never
 * taken for the hero's background image. The editor binds fields by name instead.
 */
function takePanelCells(block) {
  if (isUniversalEditor()) return {};
  const rows = getBlockRows(block);
  if (rows.length !== CURRENT_SHAPE_ROWS.length + PANEL_ROWS.length) return {};

  const cellOf = (row) => row.children[0] || row;
  const last = CURRENT_SHAPE_ROWS.length - 1;
  if (!/^(default|compact|)$/.test(cellText(cellOf(rows[0])))
    || !/^(circle|underline|)$/.test(cellText(cellOf(rows[last])))) return {};

  const panelRows = rows.slice(CURRENT_SHAPE_ROWS.length);
  panelRows.forEach((row) => row.remove());
  return Object.fromEntries(PANEL_ROWS.map((name, index) => [name, cellOf(panelRows[index])]));
}

function getFlattenedEntries(block) {
  if (isUniversalEditor()) return [];

  return getBlockRows(block)
    .map((row) => row.children[0] || row)
    .map((cell) => ({
      cell,
      text: cellText(cell),
      html: cellHtml(cell),
      key: normalizeKey(cellText(cell)),
      tokens: textTokens(cell),
      consumed: false,
    }))
    .filter((entry) => entry.text || entry.cell.querySelector('picture, img, a[href]'));
}

function tokenMatches(entry, allowed) {
  return entry.tokens.some((token) => allowed.includes(normalizeKey(token)));
}

function consumeMatching(entries, predicate) {
  const entry = entries.find((candidate) => !candidate.consumed && predicate(candidate));
  if (entry) entry.consumed = true;
  return entry || null;
}

function taxonomyValues(group) {
  return TAXONOMY_GROUPS.includes(group) ? Object.keys(taxonomyLabelMap(group)) : [];
}

function consumeTaxonomy(entries, group) {
  const allowed = taxonomyValues(group);
  const entry = consumeMatching(entries, (candidate) => {
    const values = splitList(candidate.text).map(normalizeKey);
    return values.length > 0 && values.every((value) => allowed.includes(value));
  });

  return entry?.text || '';
}

function consumeNumericField(entries) {
  const entry = consumeMatching(entries, (candidate) => {
    const tokens = candidate.tokens.map((token) => normalizeText(token));
    return tokens.length > 0 && tokens.every((token) => /^\d+$/.test(token));
  });

  return entry?.tokens.find((token) => /^\d+$/.test(normalizeText(token))) || '';
}

function extensionFromPath(value) {
  const clean = normalizeText(value).split(/[?#]/)[0];
  const last = clean.split('/').pop() || '';
  return last.includes('.') ? last.split('.').pop().toLowerCase() : '';
}

function findUrlLikeValue(value) {
  const match = normalizeText(value).match(/(?:https?:\/\/[^\s<>"]+|\/content\/dam\/[^\s<>"]+)/i);
  return match ? match[0].replace(/[),.;]+$/, '') : '';
}

function entryUrl(entry) {
  const anchor = entry.cell.querySelector('a[href]');
  return normalizeText(anchor?.getAttribute('href')) || findUrlLikeValue(entry.text);
}

function isVideoLink(value) {
  const normalized = normalizeText(value).toLowerCase();
  const extension = extensionFromPath(normalized);
  return ['mp4', 'mov', 'webm', 'm4v', 'ogv'].includes(extension)
    || normalized.includes('youtube.com')
    || normalized.includes('youtu.be')
    || normalized.includes('vimeo.com');
}

function isDownloadLink(value) {
  return ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'zip'].includes(extensionFromPath(value));
}

function consumeLink(entries, predicate) {
  const entry = consumeMatching(entries, (candidate) => {
    const url = entryUrl(candidate);
    return url && predicate(url);
  });

  return entry ? entryUrl(entry) : '';
}

function consumeContent(entries) {
  const leftovers = entries.filter((entry) => !entry.consumed && entry.text);
  const content = {};
  const heading = leftovers.find((entry) => entry.cell.querySelector('h1, h2, h3, h4, h5, h6'));

  if (heading) {
    heading.consumed = true;
    content.pageTitle = heading.text;
  }

  const remaining = entries.filter((entry) => !entry.consumed && entry.text);
  if (remaining.length >= 3) {
    content.pageTitle ||= remaining.shift().text;
    content.description = remaining.shift().text;
    content.resourceBody = remaining.map((entry) => entry.html || entry.text).join('');
    remaining.forEach((entry) => { entry.consumed = true; });
  } else if (remaining.length === 2) {
    content.pageTitle ||= remaining[0].text;
    content.resourceBody = remaining[1].html || remaining[1].text;
    remaining.forEach((entry) => { entry.consumed = true; });
  } else if (remaining.length === 1) {
    content.resourceBody = remaining[0].html || remaining[0].text;
    remaining[0].consumed = true;
  }

  return content;
}

function parseFlattenedFields(block) {
  const entries = getFlattenedEntries(block);
  if (!entries.length) return {};

  const fields = {};
  const variant = consumeMatching(entries, (entry) => ['default', 'compact'].includes(entry.key));
  if (variant) fields.variant = variant.text;

  const position = consumeMatching(entries, (entry) => tokenMatches(entry, ['left', 'center', 'right']));
  if (position) {
    fields.content_position = position.tokens.find((token) => (
      ['left', 'center', 'right'].includes(normalizeKey(token))
    )) || '';
    fields.content_showBreadcrumbs = position.tokens.find((token) => (
      ['show', 'hide'].includes(normalizeKey(token))
    )) || '';
  }

  const overlay = consumeMatching(entries, (entry) => entry.tokens.some((token) => /^(?:100|[1-9]?[0-9])$/.test(token)));
  if (overlay) {
    fields.media_overlayOpacity = overlay.tokens.find((token) => /^(?:100|[1-9]?[0-9])$/.test(token)) || '';
    fields.media_gradientOverlay = overlay.tokens.find((token) => (
      ['show', 'hide'].includes(normalizeKey(token))
    )) || '';
  }

  fields.markerStyle = consumeMatching(entries, (entry) => ['circle', 'underline'].includes(entry.key))?.text || '';
  fields.content_titleSize = consumeMatching(entries, (entry) => TITLE_SIZE_TOKENS.includes(entry.key))?.text || '';
  fields.content_titleColor = consumeMatching(entries, (entry) => TITLE_COLOR_TOKENS.includes(entry.key))?.text || '';
  fields.content_titleWeight = consumeMatching(entries, (entry) => TITLE_WEIGHT_TOKENS.includes(entry.key))?.text || '';
  fields.watchLabel = consumeMatching(entries, (entry) => entry.key === 'watch-video')?.text || '';
  fields.downloadLabel = consumeMatching(entries, (entry) => entry.key === 'download-resource')?.text || '';
  fields.gated = consumeMatching(entries, (entry) => ['true', 'false', 'gated', 'open'].includes(entry.key))?.text || '';
  fields.videoUrl = consumeLink(entries, isVideoLink);
  fields.downloadUrl = consumeLink(entries, isDownloadLink);
  fields.resourceType = consumeTaxonomy(entries, 'resourceType');
  fields.audience = consumeTaxonomy(entries, 'audience');
  fields.issue = consumeTaxonomy(entries, 'issue');
  fields.language = consumeTaxonomy(entries, 'language');
  fields.programs = consumeTaxonomy(entries, 'programs');
  fields.gradeAges = consumeTaxonomy(entries, 'gradeAges');
  fields.length = consumeTaxonomy(entries, 'length');

  // A block published from the current model is read by position. Value guessing printed
  // whatever it could not place (a second download URL, the tags, a custom button label)
  // as intro or body copy, and only recognised the stock button labels.
  const current = getCurrentShapeCells(block);
  if (current) {
    const text = (name) => cellText(current[name]);
    // The content_* settings share one grouped cell, a paragraph per filled field. Read
    // each by its vocabulary: matching the whole cell against one token never hit, so the
    // text colour and the title size/colour/weight did nothing on a published page.
    const contentParts = [...(current.contentGroup?.querySelectorAll(':scope > p') || [])]
      .map((part) => cellText(part));
    const contentPart = (predicate) => contentParts.find(predicate) || '';
    const isToken = (tokens) => (value) => tokens.includes(normalizeKey(value));
    return {
      ...fields,
      content_height: contentPart((value) => Boolean(normalizeHeight(value))),
      content_textColor: contentPart((value) => /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)),
      content_titleSize: contentPart(isToken(TITLE_SIZE_TOKENS)),
      content_titleColor: contentPart(isToken(TITLE_COLOR_TOKENS)),
      content_titleWeight: contentPart(isToken(TITLE_WEIGHT_TOKENS)),
      // The one free-text part: not a length, position, show/hide, colour or title token.
      content_breadcrumbs: contentPart((value) => !/^\d+(\.\d+)?(px|rem|vh|%)?$/i.test(value)
        && !isToken(['left', 'center', 'right', 'show', 'hide'])(value)
        && !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)
        && !isToken([...TITLE_SIZE_TOKENS, ...TITLE_COLOR_TOKENS, ...TITLE_WEIGHT_TOKENS])(value)),
      ...Object.fromEntries(CURRENT_SHAPE_TEXT_FIELDS.map((name) => [name, text(name)])),
      watchLabel: text('watchLabel') || fields.watchLabel,
      downloadLabel: text('downloadLabel') || fields.downloadLabel,
      videoUrl: text('videoUrl') && entryUrl({ cell: current.videoUrl, text: text('videoUrl') }),
      downloadUrl: text('downloadUrl') && entryUrl({ cell: current.downloadUrl, text: text('downloadUrl') }),
      resourceBody: cellHtml(current.resourceBody),
      description: '',
    };
  }

  if (fields.length) {
    fields.weight = consumeNumericField(entries);
  } else {
    fields.durationMinutes = consumeNumericField(entries);
    fields.weight = consumeNumericField(entries);
  }

  return {
    ...fields,
    ...consumeContent(entries),
  };
}
function isDamAssetUrl(value) {
  const raw = normalizeText(value);
  if (!raw) return false;

  try {
    return new URL(raw, window.location.href).pathname.startsWith('/content/dam/');
  } catch {
    return raw.startsWith('/content/dam/');
  }
}

function isAemAuthorHost(hostname = window.location.hostname) {
  return hostname.includes('adobeaemcloud.com');
}

function getAssetOrigin() {
  return isAemAuthorHost() ? window.location.origin : AEM_PUBLISH_ASSET_ORIGIN;
}

function resolveAssetUrl(value) {
  const raw = normalizeText(value);
  if (!raw) return '';

  try {
    const url = new URL(raw, window.location.href);
    if (!url.pathname.startsWith('/content/dam/')) return raw;
    if (url.hostname.includes('adobeaemcloud.com')) return url.toString();
    return new URL(`${url.pathname}${url.search}${url.hash}`, getAssetOrigin()).toString();
  } catch {
    if (raw.startsWith('/content/dam/')) return `${getAssetOrigin()}${raw}`;
  }

  return raw;
}

function videoMimeType(url) {
  const extension = new URL(url, window.location.href).pathname.split('.').pop().toLowerCase();
  if (extension === 'mov') return 'video/quicktime';
  return `video/${extension || 'mp4'}`;
}

function getVideoSource(link) {
  const normalized = link.toLowerCase();
  if (normalized.includes('youtube.com') || normalized.includes('youtu.be')) return 'youtube';
  if (normalized.includes('vimeo.com')) return 'vimeo';
  return 'video';
}

function getYoutubeId(url) {
  if (url.hostname.includes('youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
  if (url.searchParams.get('v')) return url.searchParams.get('v');

  const parts = url.pathname.split('/').filter(Boolean);
  const index = parts.findIndex((part) => ['embed', 'shorts', 'live'].includes(part));
  return index >= 0 ? parts[index + 1] || '' : '';
}

function buildEmbed(link, title) {
  const resolvedLink = resolveAssetUrl(link);
  const url = new URL(resolvedLink, window.location.href);
  const source = getVideoSource(url.href);

  if (source === 'youtube') {
    const videoId = getYoutubeId(url);
    const iframe = document.createElement('iframe');
    iframe.src = videoId
      ? `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?rel=0&autoplay=1`
      : url.href;
    iframe.title = title || 'YouTube video';
    iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    iframe.allowFullscreen = true;
    return iframe;
  }

  if (source === 'vimeo') {
    const iframe = document.createElement('iframe');
    // Keeps an unlisted video's privacy hash, without which Vimeo refuses to play it.
    iframe.src = vimeoPlayerUrl(url, { autoplay: '1' }) || url.href;
    iframe.title = title || 'Vimeo video';
    iframe.allow = 'autoplay; fullscreen; picture-in-picture';
    iframe.allowFullscreen = true;
    return iframe;
  }

  const video = document.createElement('video');
  video.controls = true;
  video.autoplay = true;
  video.playsInline = true;
  video.preload = 'metadata';

  const sourceEl = document.createElement('source');
  sourceEl.src = url.href;
  sourceEl.type = videoMimeType(url.href);
  video.append(sourceEl);
  return video;
}

function buildModal(title) {
  const modal = document.createElement('div');
  modal.className = 'resource-hero-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', title || 'Video');
  modal.hidden = true;

  const backdrop = document.createElement('div');
  backdrop.className = 'resource-hero-modal-backdrop';
  modal.append(backdrop);

  const dialog = document.createElement('div');
  dialog.className = 'resource-hero-modal-dialog';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'resource-hero-modal-close';
  closeBtn.setAttribute('aria-label', 'Close video');
  closeBtn.innerHTML = '&times;';
  dialog.append(closeBtn);

  const frame = document.createElement('div');
  frame.className = 'resource-hero-modal-frame';
  dialog.append(frame);

  modal.append(dialog);
  document.body.append(modal);

  const close = () => {
    modal.hidden = true;
    document.body.style.overflow = '';
    frame.replaceChildren();
  };

  const open = (videoUrl) => {
    frame.replaceChildren(buildEmbed(videoUrl, title));
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    closeBtn.focus();
  };

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.hidden) close();
  });

  return { open };
}

function formatPathSegment(segment) {
  const decoded = (() => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  })();
  return decoded
    .replace(/\.html$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

// Author URLs carry /content/edge (and .html); live ones don't. The trail starts
// below that root either way, and author links keep the author form so they open.
const AUTHOR_CONTENT_ROOT = '/content/edge';

function isAuthorContentPath() {
  const { pathname } = window.location;
  return pathname === AUTHOR_CONTENT_ROOT || pathname.startsWith(`${AUTHOR_CONTENT_ROOT}/`);
}

function getCurrentPathSegments() {
  const segments = window.location.pathname.replace(/\/$/, '').split('/').filter(Boolean);
  return isAuthorContentPath() ? segments.slice(2) : segments;
}

function buildCrumbHref(pathSegments, index) {
  const sitePath = `/${pathSegments.slice(0, index + 1).join('/')}`;
  return isAuthorContentPath() ? `${AUTHOR_CONTENT_ROOT}${sitePath}.html` : sitePath;
}

function parseTrailItem(item) {
  const [labelPart, hrefPart] = item.split('::').map((part) => part.trim());
  if (!labelPart) return null;
  return { label: labelPart, href: hrefPart || '' };
}

function parseBreadcrumbTrail(value) {
  return normalizeText(value)
    .split(/[>|]/)
    .map((item) => parseTrailItem(item.trim()))
    .filter(Boolean);
}

function buildPathBreadcrumbs() {
  const segments = getCurrentPathSegments();
  return segments
    .map((segment, index) => ({
      label: formatPathSegment(segment),
      href: index < segments.length - 1 ? buildCrumbHref(segments, index) : '',
    }))
    .filter((crumb) => crumb.label);
}

function normalizeHref(href) {
  if (!href) return '';
  try {
    const url = new URL(href, window.location.origin);
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '';
  }
}

function buildBreadcrumbs(fields) {
  if (fields.showBreadcrumbs !== 'show') return null;
  // Never on a top-level page (/resources): the trail would be just its name.
  if (isTopLevelPage()) return null;

  const parsed = parseBreadcrumbTrail(fields.breadcrumbs);
  const crumbs = parsed.length ? parsed : buildPathBreadcrumbs();
  if (!crumbs.length) return null;

  const nav = document.createElement('nav');
  nav.className = 'resource-hero-breadcrumbs';
  nav.setAttribute('aria-label', 'Breadcrumb');

  const list = document.createElement('ol');
  crumbs.forEach((crumb, index) => {
    const isCurrent = index === crumbs.length - 1;
    const item = document.createElement('li');
    if (isCurrent) item.classList.add('is-current');

    const href = normalizeHref(crumb.href);
    if (!isCurrent && href) {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = crumb.label;
      item.append(link);
    } else {
      const label = document.createElement('span');
      label.textContent = crumb.label;
      item.append(label);
    }

    list.append(item);
    if (index < crumbs.length - 1) {
      const separator = document.createElement('li');
      separator.className = 'separator';
      separator.setAttribute('aria-hidden', 'true');
      separator.textContent = '>';
      list.append(separator);
    }
  });

  nav.append(list);
  return nav;
}

function buildInstrumentedText(field, tagName, className, fallback = '') {
  if (!field.source && !field.value && !fallback) return null;

  const element = document.createElement(tagName);
  element.className = className;

  if (field.source) {
    moveFieldBinding(field.source, element);
    if (field.source.childNodes.length) {
      while (field.source.firstChild) element.append(field.source.firstChild);
    } else {
      element.textContent = field.value || fallback;
    }
  } else {
    element.textContent = field.value || fallback;
  }

  return element;
}

function buildRichText(field, className, fallbackHtml = '') {
  if (!field.source && !field.html && !fallbackHtml) return null;

  const wrapper = document.createElement('div');
  wrapper.className = className;

  if (field.source) {
    moveFieldBinding(field.source, wrapper);
    while (field.source.firstChild) wrapper.append(field.source.firstChild);
    if (!wrapper.textContent.trim() && fallbackHtml) wrapper.innerHTML = fallbackHtml;
  } else {
    wrapper.innerHTML = field.html || fallbackHtml;
  }

  return wrapper.textContent.trim() || wrapper.querySelector('img, picture, video, table, ul, ol')
    ? wrapper
    : null;
}

function compactMetaValues(values, maxVisible = 2) {
  const filtered = values.filter(Boolean);
  if (filtered.length <= maxVisible) return filtered.join(', ');

  return `${filtered.slice(0, maxVisible).join(', ')} +${filtered.length - maxVisible}`;
}

function formatDurationMinutes(value) {
  const minutes = Number.parseInt(normalizeText(value).replace(/[^0-9]/g, ''), 10);
  if (Number.isNaN(minutes) || minutes <= 0) return '';

  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

function buildMetaFact(group) {
  const value = compactMetaValues(group.values);
  if (!value) return null;

  const fact = document.createElement('span');
  fact.className = `resource-hero-meta-fact is-${group.key}`;
  fact.dataset.icon = group.icon;

  const label = document.createElement('span');
  label.className = 'resource-hero-meta-fact-label';
  label.textContent = group.label;

  const text = document.createElement('span');
  text.className = 'resource-hero-meta-fact-value';
  text.textContent = value;

  fact.append(label, text);
  return fact;
}

function buildMetaDetailItem(group) {
  const filtered = group.values.filter(Boolean);
  if (!filtered.length) return null;

  const item = document.createElement('div');
  item.className = 'resource-hero-meta-item';

  const label = document.createElement('dt');
  label.textContent = group.label;

  const value = document.createElement('dd');
  filtered.forEach((entry) => {
    const token = document.createElement('span');
    token.className = 'resource-hero-meta-token';
    token.textContent = entry;
    value.append(token);
  });

  item.append(label, value);
  return item;
}

function collectTaxonomyGroups(fields) {
  const duration = formatDurationMinutes(fields.durationMinutes || fields.length);
  // Prevention and General word some shared tags differently.
  const section = resourceSection({ programs: fields.programs });
  return [
    {
      key: 'type',
      label: 'Format',
      icon: '',
      values: splitList(fields.resourceType).map((value) => labelFor('resourceType', value, section)),
    },
    {
      key: 'audience',
      label: 'Audience',
      icon: '',
      values: splitList(fields.audience).map((value) => labelFor('audience', value, section)),
    },
    {
      key: 'program',
      label: 'Program',
      icon: '',
      values: splitList(fields.programs).map((value) => labelFor('programs', value)),
    },
    {
      key: 'time',
      label: 'Time',
      icon: '',
      values: duration ? [duration] : [],
    },
    {
      key: 'topic',
      label: 'Topic',
      icon: '',
      values: splitList(fields.issue).map((value) => labelFor('issue', value, section)),
    },
    {
      key: 'grade-age',
      label: 'Grade / Age',
      icon: '',
      values: splitList(fields.gradeAges).map((value) => labelFor('gradeAges', value, section)),
    },
    {
      key: 'language',
      label: 'Language',
      icon: '',
      values: fields.language ? [labelFor('language', fields.language)] : [],
    },
    {
      key: 'tags',
      label: 'Tags',
      icon: '',
      values: SHOW_TAGS ? parseTagEntries(fields.tags) : [],
    },
  ].filter((group) => group.values.filter(Boolean).length);
}

function buildTaxonomy(fields) {
  const groups = collectTaxonomyGroups(fields);
  if (!groups.length) return null;

  const primaryKeys = ['type', 'audience', 'program', 'time'];
  const primaryGroups = groups.filter((group) => primaryKeys.includes(group.key));
  groups.forEach((group) => {
    if (primaryGroups.length < 4 && !primaryGroups.includes(group)) {
      primaryGroups.push(group);
    }
  });

  const primarySet = new Set(primaryGroups.map((group) => group.key));
  const detailGroups = groups.filter((group) => (
    !primarySet.has(group.key) || group.values.filter(Boolean).length > 2
  ));
  const wrapper = document.createElement('aside');
  wrapper.className = 'resource-hero-meta';
  wrapper.setAttribute('aria-label', 'Resource details');

  if (primaryGroups.length) {
    const facts = document.createElement('div');
    facts.className = 'resource-hero-meta-facts';
    primaryGroups.map(buildMetaFact).filter(Boolean).forEach((fact) => facts.append(fact));
    wrapper.append(facts);
  }

  if (detailGroups.length) {
    const details = document.createElement('details');
    details.className = 'resource-hero-meta-details disclosure';

    const summary = document.createElement('summary');
    const summaryLabel = document.createElement('span');
    summaryLabel.textContent = 'More details';
    const summaryIcon = document.createElement('span');
    summaryIcon.className = 'accordion-icon';
    summaryIcon.setAttribute('aria-hidden', 'true');
    summary.append(summaryLabel, summaryIcon);
    details.append(summary);

    const panel = document.createElement('dl');
    panel.className = 'resource-hero-meta-panel';
    detailGroups.map(buildMetaDetailItem).filter(Boolean).forEach((item) => panel.append(item));
    details.append(panel);
    wrapper.append(details);
  }

  return wrapper;
}

function fileNameFromUrl(url) {
  return String(url || '').split(/[?#]/)[0].split('/').pop() || '';
}

function getSlugFromPathname() {
  const segments = window.location.pathname
    .replace(/\.html$/i, '')
    .replace(/\/+$/g, '')
    .split('/')
    .filter(Boolean);
  return segments[segments.length - 1] || '';
}

function buildActions(fields) {
  const videoSource = fields.videoUrl || fields.videoFilePath || fields.videoFile;
  const downloadSource = fields.downloadUrl || fields.downloadFilePath || fields.downloadFile;

  if (!videoSource && !downloadSource) return null;

  const actions = document.createElement('div');
  actions.className = 'resource-hero-actions';

  if (videoSource) {
    const modal = buildModal(fields.title || 'Video');
    const watch = document.createElement('button');
    watch.type = 'button';
    watch.className = 'resource-hero-action is-watch';
    watch.textContent = fields.watchLabel || 'Watch Video';
    applyButtonStyle(watch, 'primary');
    watch.addEventListener('click', () => modal.open(videoSource));
    actions.append(watch);
  }

  if (downloadSource) {
    const download = document.createElement('a');
    const href = resolveAssetUrl(downloadSource);
    const label = fields.downloadLabel || 'Download Resource';

    download.className = 'resource-hero-action is-download';
    download.href = href;
    download.textContent = label;
    // The look comes from the button standard: Primary alone, Secondary beside Watch.
    applyButtonStyle(download, videoSource ? 'secondary' : 'primary');
    if (isDamAssetUrl(downloadSource)) download.setAttribute('download', '');
    else {
      download.target = '_blank';
      download.rel = 'noopener noreferrer';
    }

    // Never gated, deliberately. This block renders a download from an authored
    // URL and makes no API call, so it cannot know where the file is stored —
    // and gating is decided by storage. What it used to do was set a real href
    // on the anchor and then draw a padlock over it from an authored string,
    // which stopped nobody who could read the markup. Gated downloads belong in
    // the resource-downloads block, which resolves them against the API and
    // never puts a URL in the DOM. bindGatedLink still runs here for the
    // download tracking it does either way.
    bindGatedLink(download, {
      gated: false,
      resourceSlug: getSlugFromPathname(),
      fileUrl: href,
      fileName: fileNameFromUrl(href),
      downloadLabel: label,
    });
    actions.append(download);
  }

  return actions;
}

function getPicture(block, aemFields, alt) {
  const imageField = readImageField(block, 'media_image');

  if (imageField.picture) {
    if (imageField.source && imageField.source !== imageField.picture) {
      moveFieldBinding(imageField.source, imageField.picture);
    }
    const img = imageField.picture.querySelector('img');
    if (img && alt) img.alt = alt;
    return imageField.picture;
  }

  const fallbackPicture = block.querySelector('picture');
  if (fallbackPicture) return fallbackPicture;

  const imagePath = normalizeFieldValue(aemFields.media_image);
  if (!imagePath) return null;

  return createOptimizedPicture(
    resolveAssetUrl(imagePath),
    alt || 'Resource hero image',
    false,
    [{ width: '750' }, { width: '2000' }],
  );
}

/** The Side Panel's fields: bound by name in the editor, by position on a published page. */
function readPanelFields(block, aemFields, cells) {
  const at = (name) => ({ fallbackCell: cells[name] || null });
  const text = (name) => {
    const field = readTextField(block, name, at(name));
    return { ...field, value: field.value || normalizeFieldValue(aemFields[name]) };
  };
  const rich = (name) => {
    const field = readRichTextField(block, name, at(name));
    return { ...field, html: field.html || normalizeFieldValue(aemFields[name]) };
  };
  const link = (name) => {
    const field = readLinkField(block, name, at(name));
    return { ...field, value: field.value || normalizeFieldValue(aemFields[name]) };
  };

  const alt = normalizeFieldValue(aemFields.panelImageAlt);
  const imageField = readImageField(block, 'panelImage', at('panelImage'));
  let { picture } = imageField;
  if (picture && imageField.source && imageField.source !== picture) {
    moveFieldBinding(imageField.source, picture);
  }
  const imagePath = picture ? '' : normalizeFieldValue(aemFields.panelImage);
  if (imagePath) {
    picture = createOptimizedPicture(resolveAssetUrl(imagePath), alt, false, [{ width: '600' }]);
  }
  const img = picture?.querySelector('img');
  if (img && alt) img.alt = alt;

  return {
    title: text('panelTitle'),
    text: rich('panelText'),
    primaryText: text('panelPrimaryText'),
    primaryLink: link('panelPrimaryLink'),
    secondaryText: text('panelSecondaryText'),
    secondaryLink: link('panelSecondaryLink'),
    footer: rich('panelFooterText'),
    image: { picture },
  };
}

function buildHiddenArchive(block) {
  const rows = getBlockRows(block)
    .filter((row) => row.querySelector('[data-aue-prop], [data-richtext-prop]'));
  if (!rows.length) return null;

  const archive = document.createElement('span');
  archive.hidden = true;
  rows.forEach((row) => archive.append(row));
  return archive;
}

function readFields(block, aemFields) {
  const flattened = parseFlattenedFields(block);
  const titleField = readTextField(block, 'pageTitle');
  const introField = readTextField(block, 'jcr:description');
  const bodyField = readRichTextField(block, 'resourceBody');
  const resolvedTitle = titleField.value
    || normalizeFieldValue(aemFields.pageTitle)
    || flattened.pageTitle;
  const resolvedIntro = introField.value
    || normalizeFieldValue(aemFields['jcr:description'])
    || flattened.description;
  const resolvedBodyHtml = bodyField.html
    || readRichHtml(block, aemFields, 'resourceBody', flattened.resourceBody);
  const bodyText = normalizeText(new DOMParser()
    .parseFromString(resolvedBodyHtml || '', 'text/html')
    .body.textContent);
  const promoteIntroToTitle = !resolvedTitle && resolvedIntro;
  const promoteBodyToTitle = !resolvedTitle
    && !resolvedIntro
    && bodyText
    && bodyText.length <= 140
    && !/[.!?]\s/.test(bodyText);
  let promotedTitle = resolvedTitle;
  if (promoteIntroToTitle) promotedTitle = resolvedIntro;
  else if (promoteBodyToTitle) promotedTitle = bodyText;

  return {
    variant: normalizeChoice(
      readText(block, aemFields, 'variant', flattened.variant),
      ['default', 'compact'],
      'default',
    ),
    height: normalizeHeight(readText(block, aemFields, 'content_height', flattened.content_height)),
    position: normalizeChoice(
      readText(block, aemFields, 'content_position', flattened.content_position),
      ['left', 'center', 'right'],
      'left',
    ),
    overlayOpacity: readText(block, aemFields, 'media_overlayOpacity', flattened.media_overlayOpacity || '50'),
    gradientOverlay: normalizeChoice(
      readText(block, aemFields, 'media_gradientOverlay', flattened.media_gradientOverlay),
      ['show', 'hide'],
      'show',
    ),
    showBreadcrumbs: normalizeChoice(
      readText(block, aemFields, 'content_showBreadcrumbs', flattened.content_showBreadcrumbs),
      ['show', 'hide'],
      'show',
    ),
    breadcrumbs: readText(block, aemFields, 'content_breadcrumbs', flattened.content_breadcrumbs),
    title: promotedTitle,
    titleField,
    // Imported pages hold the intro as body text; saving the resource in the backend
    // writes it as the description too, which only the editor sees. Show it once.
    intro: promoteIntroToTitle || normalizeText(resolvedIntro) === bodyText ? '' : resolvedIntro,
    introField,
    bodyHtml: promoteBodyToTitle ? '' : resolvedBodyHtml,
    bodyField,
    textColor: normalizeHexColor(readText(block, aemFields, 'content_textColor', flattened.content_textColor)),
    titleSize: normalizeToken(readText(block, aemFields, 'content_titleSize', flattened.content_titleSize), TITLE_SIZE_TOKENS),
    titleColor: normalizeToken(readText(block, aemFields, 'content_titleColor', flattened.content_titleColor), TITLE_COLOR_TOKENS),
    titleWeight: normalizeToken(readText(block, aemFields, 'content_titleWeight', flattened.content_titleWeight), TITLE_WEIGHT_TOKENS),
    watchLabel: readText(block, aemFields, 'watchLabel', flattened.watchLabel || 'Watch Video'),
    videoFile: readReference(block, aemFields, 'videoFile', flattened.videoFile),
    videoFilePath: readText(block, aemFields, 'videoFilePath', flattened.videoFilePath),
    videoUrl: readText(block, aemFields, 'videoUrl', flattened.videoUrl),
    downloadLabel: readText(block, aemFields, 'downloadLabel', flattened.downloadLabel || 'Download Resource'),
    downloadFile: readReference(block, aemFields, 'downloadFile', flattened.downloadFile),
    downloadFilePath: readText(block, aemFields, 'downloadFilePath', flattened.downloadFilePath),
    downloadUrl: readText(block, aemFields, 'downloadUrl', flattened.downloadUrl),
    gated: normalizeText(readText(block, aemFields, 'gated', flattened.gated)).toLowerCase(),
    authorName: readText(block, aemFields, 'authorName', flattened.authorName),
    articleDate: readText(block, aemFields, 'articleDate', flattened.articleDate),
    thumbnail: readReference(block, aemFields, 'thumbnail', flattened.thumbnail),
    audience: readText(block, aemFields, 'audience', flattened.audience),
    issue: readText(block, aemFields, 'issue', flattened.issue),
    resourceType: readText(block, aemFields, 'resourceType', flattened.resourceType),
    language: readText(block, aemFields, 'language', flattened.language),
    programs: readText(block, aemFields, 'programs', flattened.programs),
    gradeAges: readText(block, aemFields, 'gradeAges', flattened.gradeAges),
    length: readText(block, aemFields, 'length', flattened.length),
    durationMinutes: readText(block, aemFields, 'durationMinutes', flattened.durationMinutes),
    weight: readText(block, aemFields, 'weight', flattened.weight),
    tags: readText(block, aemFields, 'tags', flattened.tags),
    markerTerms: readText(block, aemFields, 'markerTerms', flattened.markerTerms),
    markerColor: normalizeHexColor(readText(block, aemFields, 'markerColor', flattened.markerColor)),
    markerStyle: normalizeChoice(
      readText(block, aemFields, 'markerStyle', flattened.markerStyle),
      ['circle', 'underline'],
      'circle',
    ),
  };
}
function applyBlockSettings(block, fields) {
  block.classList.add(
    `resource-hero-variant-${fields.variant}`,
    `resource-hero-pos-${fields.position}`,
  );
  if (fields.gradientOverlay === 'show') block.classList.add('resource-hero-gradient');
  if (fields.height) block.style.setProperty('--resource-hero-min-height', fields.height);

  const opacity = parseInt(fields.overlayOpacity, 10);
  if (!Number.isNaN(opacity) && opacity >= 0 && opacity <= 100) {
    block.style.setProperty('--resource-hero-overlay-opacity', String(opacity / 100));
  }
}

export default async function decorate(block) {
  block.classList.add('no-scroll-reveal', 'is-visible');
  block.classList.remove('scroll-reveal');

  const blockPath = getAueResourcePath(block);
  const aemFields = blockPath
    ? await readAueResourceFields(blockPath, [...RESOURCE_FIELD_NAMES, ...PANEL_FIELD_NAMES])
    : {};
  // Before anything else reads the block: this takes the panel's rows (and picture) out.
  const panelCells = takePanelCells(block);
  // Hidden while empty, in the editor too: authors add it from the Side Panel tab.
  const sidePanel = buildHeroSidePanel(readPanelFields(block, aemFields, panelCells), 'resource-hero');
  const fields = readFields(block, aemFields);
  const archive = buildHiddenArchive(block);

  applyBlockSettings(block, fields);

  const picture = getPicture(block, aemFields, readText(block, aemFields, 'media_imageAlt'));
  // Only a background photo keeps the hero's minimum height; on the plain wash
  // the hero fits its content.
  block.classList.toggle('resource-hero-has-image', Boolean(picture));
  const content = document.createElement('div');
  content.className = 'resource-hero-content';

  const layout = document.createElement('div');
  layout.className = 'resource-hero-layout';

  const main = document.createElement('div');
  main.className = 'resource-hero-main';

  const breadcrumbs = buildBreadcrumbs(fields);
  if (breadcrumbs) main.append(breadcrumbs);

  const title = buildInstrumentedText(
    fields.titleField,
    'h1',
    'resource-hero-title',
    fields.title || 'Resource title',
  );
  if (title) {
    if (ALLOW_AUTHOR_TYPE_OVERRIDES) {
      if (fields.titleSize) title.classList.add(fields.titleSize);
      if (fields.titleWeight) title.classList.add(fields.titleWeight);
    }
    if (fields.titleColor) title.classList.add(fields.titleColor);
    main.append(title);
  }

  const intro = buildInstrumentedText(
    fields.introField,
    'p',
    'resource-hero-intro',
    fields.intro,
  );
  if (intro) main.append(intro);

  const body = buildRichText(fields.bodyField, 'resource-hero-body richtext-preserve-spaces', fields.bodyHtml);
  if (body) main.append(body);

  const taxonomy = SHOW_DETAILS_PANEL ? buildTaxonomy(fields) : null;
  if (taxonomy) main.append(taxonomy);

  const actions = buildActions(fields);
  if (actions) main.append(actions);

  [title, intro, body].filter(Boolean).forEach((target) => {
    applyAnimatedMarkers(target, {
      terms: fields.markerTerms,
      color: fields.markerColor,
      style: fields.markerStyle,
    });
    decorateInlineColors(target);
    // A per-title color (applied as a CSS class) wins over the general text color.
    const titleColorWins = target === title && fields.titleColor;
    if (fields.textColor && !titleColorWins) target.style.color = fields.textColor;
  });

  layout.append(main);
  if (sidePanel) {
    layout.append(sidePanel);
    block.classList.add('has-side-panel');
  }
  content.append(layout);

  const children = [];
  if (picture) children.push(picture);
  children.push(content);
  if (archive) children.push(archive);

  block.replaceChildren(...children);
}
