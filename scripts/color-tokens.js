/*
 * Brand colour palette: the single source of truth for every colour dropdown in a block
 * model, and for the runtime remap of colours stored on already-published pages.
 *
 * A published page keeps the hex its author picked, frozen into the page markup, so
 * swapping a model's options changes nothing live on its own. remapLegacyColors() rewrites
 * the old palette's values to their successors before any block reads them, following the
 * client's mapping sheet (2026-09-16). The CSS mirror is the --ncmec-* tokens in
 * styles/styles.css; `npm run lint:palette` keeps both, and every model, in step.
 */

/** The 19 swatches, in design-sheet order. */
export const PALETTE = [
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Navy Dark', hex: '#00264D' },
  { name: 'Navy Medium', hex: '#004B76' },
  { name: 'Blue Dark', hex: '#006D90' },
  { name: 'Blue Medium', hex: '#008EB7' },
  { name: 'Blue Light', hex: '#92D6E3' },
  { name: 'Gray Dark', hex: '#414042' },
  { name: 'Gray Medium', hex: '#939598' },
  { name: 'Gray Light', hex: '#C7C8CA' },
  { name: 'Gray Lightest', hex: '#F1F2F2' },
  { name: 'Yellow', hex: '#FDB913' },
  { name: 'Yellow Dark', hex: '#F7941D' },
  { name: 'Red', hex: '#AE1B1F', note: 'urgent only' },
  { name: 'Peach Dark', hex: '#F26D5F' },
  { name: 'Peach Medium', hex: '#F8AC99' },
  { name: 'Beige Dark', hex: '#FAAB60' },
  { name: 'Beige Medium', hex: '#FDCFA3' },
  { name: 'Green Medium', hex: '#5ABB64' },
  { name: 'Green Light', hex: '#A2D4A3' },
];

/* Site surface steps: the rungs the palette lacks between its own neutrals. The site layers
   surfaces (a card on a section on the page), and those layers only read if neighbouring
   colours stay apart, so dozens of stray greys, warm tints, pale blues and navys were
   condensed onto these few steps instead of onto the nearest swatch (2026-09-16). */
export const SITE_NEUTRALS = [
  { name: 'Warm Off-White', hex: '#F4F1EC' },
  { name: 'Warm Gray', hex: '#ECE8E3' },
  { name: 'Blue Tint', hex: '#E9F7FA' },
  { name: 'Navy Raised', hex: '#0F3357' },
  // Card surfaces only: behind an overlay image it is the dark overlay the old near-black
  // card colour gave before the palette remake. Never a text or section colour.
  { name: 'Black', hex: '#000000' },
];
const byName = (name) => [...PALETTE, ...SITE_NEUTRALS].find((swatch) => swatch.name === name);

/* The light site steps. Every background and card-background dropdown offers them after
   Gray Lightest, and blocks that wash a picked colour to a tint paint these solid. */
export const LIGHT_SURFACES = ['Warm Off-White', 'Warm Gray', 'Blue Tint'].map(byName);

/* The surface ladder, lightest to darkest. Neighbouring surfaces on a page are drawn from
   these, so lint:palette checks every pair within a ladder stays visibly apart. */
export const SURFACE_LADDER = {
  light: ['White', 'Warm Off-White', 'Gray Lightest', 'Blue Tint', 'Warm Gray', 'Gray Light'].map(byName),
  dark: ['Navy Medium', 'Navy Raised', 'Navy Dark'].map(byName),
};

/* What a section's Background Color dropdown offers. lint:palette requires exactly this list. */
export const SECTION_BACKGROUNDS = [
  'White', 'Gray Lightest', 'Warm Off-White', 'Warm Gray', 'Blue Tint', 'Gray Light', 'Gray Medium',
  'Gray Dark', 'Navy Medium', 'Navy Raised', 'Navy Dark',
].map(byName);

/* The swatches that pass WCAG AA (4.5:1) as body text on every surface of one family:
   the light surfaces (White, Gray Lightest) or the dark ones (Navy Dark, Navy Medium,
   Blue Dark, Gray Dark). Text-colour dropdowns offer only these; the other twelve are
   for backgrounds, icons, markers and charts. */
export const TEXT_COLORS = ['#FFFFFF', '#00264D', '#004B76', '#006D90', '#414042', '#F1F2F2', '#AE1B1F'];

/* Old value → successor. The first block is the client's mapping sheet (plus the near-
   identical brand blue and yellows); the second is hand-typed near-misses of those colours
   found on published pages (2026-09-16 scan). */
const LEGACY_COLORS = {
  '#007294': '#006D90',
  '#008DB6': '#008EB7',
  '#404041': '#414042',
  '#0D273B': '#004B76',
  '#A1A1A1': '#939598',
  '#E07E27': '#F7941D',
  '#FCBC7E': '#FAAB60',
  // The sheet names Green Dark, but that is the Donate button's colour alone; every
  // published use of this green is an icon or accent.
  '#7BC581': '#5ABB64',
  '#E13E30': '#AE1B1F',
  '#F58A80': '#F26D5F',
  '#F6F6F6': '#F1F2F2',
  '#E7E4E1': '#C7C8CA',
  '#DDD5CC': '#ECE8E3',
  '#FECF5D': '#FDB913',
  '#FFB81C': '#FDB913',
  '#C5EAF2': '#92D6E3',

  '#008EB6': '#008EB7',
  '#0F94BF': '#008EB7',
  // A legacy cyan still on our-impact-report, where it read 1.9 against the page.
  '#39C1DA': '#008EB7',
  '#039AB5': '#008EB7',
  '#FAAD67': '#FAAB60',
  '#F7941C': '#F7941D',
  '#F4961C': '#F7941D',
  '#FC951C': '#F7941D',
  '#81BE89': '#5ABB64',
  '#E6E4E1': '#C7C8CA',
  '#E7E5E2': '#C7C8CA',
  '#DBD5CF': '#ECE8E3',

  // Stray surface colours condensed onto the ladder (see SITE_NEUTRALS): each joins the step
  // of its own family (warm stays warm, blue stays blue), never a neighbouring one.
  '#F7F9FB': '#FFFFFF',
  '#F7FAFC': '#FFFFFF',
  '#F7FBFD': '#FFFFFF',
  '#F8FBFD': '#FFFFFF',
  '#F8FBFE': '#FFFFFF',
  '#FBFDFF': '#FFFFFF',
  '#FFFAFA': '#FFFFFF',
  '#F0EFED': '#F4F1EC',
  '#F3EFE9': '#F4F1EC',
  '#F3EFEA': '#F4F1EC',
  '#F3F2F0': '#F4F1EC',
  '#F4F0EA': '#F4F1EC',
  '#F4F0EC': '#F4F1EC',
  '#F5F0EB': '#F4F1EC',
  '#F6F3EF': '#F4F1EC',
  '#E8EEF1': '#F1F2F2',
  '#EEEEEE': '#F1F2F2',
  '#EEF1F5': '#F1F2F2',
  '#EEF2F5': '#F1F2F2',
  '#EEF3F6': '#F1F2F2',
  '#EEF4F7': '#F1F2F2',
  '#F2F5F7': '#F1F2F2',
  '#F3F7FA': '#F1F2F2',
  '#F4F5F5': '#F1F2F2',
  '#F4F7FA': '#F1F2F2',
  '#F4F8FB': '#F1F2F2',
  '#F5F7F8': '#F1F2F2',
  '#F5F9FB': '#F1F2F2',
  '#F6F6F5': '#F1F2F2',
  '#E3F0F5': '#E9F7FA',
  '#E7F4FA': '#E9F7FA',
  '#E7F6FA': '#E9F7FA',
  '#E8F1F5': '#E9F7FA',
  '#E8F7FB': '#E9F7FA',
  '#E9F1F5': '#E9F7FA',
  '#E9F2F8': '#E9F7FA',
  '#E9FBFF': '#E9F7FA',
  '#EAF4F8': '#E9F7FA',
  '#ECF6FA': '#E9F7FA',
  '#EDF4F8': '#E9F7FA',
  '#EDF4F9': '#E9F7FA',
  '#EEF5F8': '#E9F7FA',
  '#EEF5FB': '#E9F7FA',
  '#EEF7FB': '#E9F7FA',
  '#EEFBFF': '#E9F7FA',
  '#EFFBFF': '#E9F7FA',
  '#ECE8E4': '#ECE8E3',
  '#EDEBE9': '#ECE8E3',
  '#EDECEA': '#ECE8E3',
  '#EEEBE9': '#ECE8E3',
  '#EFE8E2': '#ECE8E3',
  '#EFE9E4': '#ECE8E3',
  '#EFEBE8': '#ECE8E3',
  '#092348': '#00264D',
  '#143654': '#0F3357',
  '#1D4B89': '#004B76',
};

/* The warm grey was mostly stored as a 32% tint (#DDD5CC52). The client asked for solid Gray
   Lightest, but that is also the page background, so every tinted card vanished into the page.
   It becomes solid Warm Gray, the ladder step closest to how the tint used to look on the old
   page grey. A remap must not change a value's shape, though: blocks that read
   published cells by position tell a card background from a button colour by its translucency
   (split-card-info's isAlphaColor). So the tint becomes FE alpha, which renders as solid
   (99.6%) but still reads as translucent. */
const SOLID_SUCCESSORS = new Set(['#DDD5CC', '#DBD5CF']);
const SOLID_ALPHA = 'FE';

/* Hand-typed gradient stops, which the client keeps as they are. Their blocks have no other
   live colour field (the rest are locked to site styles), so they skip the remap whole. */
const GRADIENT_BLOCKS = '.cta-card-1, .support-cta';
export const GRADIENT_STOP_FIELDS = new Set(['gradientLeft', 'gradientRight', 'backgroundStart', 'backgroundEnd']);

/* ---- contrast ----
   A colour a block picks for a SURFACE is free; a colour it puts on TEXT has to clear WCAG
   AA on whatever it sits on: 4.5:1, or 3:1 once the text is at least 24px, or 18.66px bold.
   These two helpers are how a block keeps an authored or coded colour readable instead of
   guessing. See the contrast findings in audits/report-2026-09-17/accessibility/. */

const INK_DARK = '#00264D'; // Navy Dark: the palette's darkest text colour.
const INK_LIGHT = '#FFFFFF';

function channels(hex) {
  const value = String(hex ?? '').trim().replace('#', '');
  const full = value.length === 3 ? [...value].map((c) => c + c).join('') : value.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

function luminance(hex) {
  const rgb = channels(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((c) => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return (0.2126 * r) + (0.7152 * g) + (0.0722 * b);
}

/**
 * WCAG contrast ratio between two colours, 1 (identical) to 21 (black on white).
 * @param {string} a hex colour
 * @param {string} b hex colour
 * @returns {number} the ratio, or 0 if either colour is unreadable
 */
export function contrastRatio(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  if (x == null || y == null) return 0;
  const [hi, lo] = x >= y ? [x, y] : [y, x];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The palette ink — white or Navy Dark — that reads best on `background`.
 * @param {string} background hex colour the text sits on
 * @returns {string} '#FFFFFF' or '#00264D'
 */
export function readableInk(background) {
  return contrastRatio(INK_LIGHT, background) >= contrastRatio(INK_DARK, background)
    ? INK_LIGHT : INK_DARK;
}

/**
 * Keeps a colour's hue but darkens it until it clears `min` on `background`, so a block can
 * colour-code text (a stat, a status) without dropping below AA. Falls back to the readable
 * ink when even black would not clear it.
 * @param {string} hex the colour a block or author picked
 * @param {string} background hex colour the text sits on
 * @param {number} [min] required ratio: 4.5 normal text, 3 for large text
 * @returns {string} a hex that clears `min`
 */
export function ensureContrast(hex, background, min = 4.5) {
  const rgb = channels(hex);
  if (!rgb || !channels(background)) return hex;
  if (contrastRatio(hex, background) >= min) return hex;

  for (let scale = 0.95; scale > 0; scale -= 0.05) {
    const darker = `#${rgb.map((c) => Math.round(c * scale).toString(16).padStart(2, '0')).join('')}`;
    if (contrastRatio(darker, background) >= min) return darker;
  }
  return readableInk(background);
}

/**
 * Snaps a SURFACE an author picked to one that can carry text. Blue Medium is the case this
 * exists for: nothing in the palette clears 4.5 on it, white included (3.78), so a card
 * painted Blue Medium fails AA the moment it holds body copy. Returns the nearest palette
 * colour that white or Navy Dark can sit on — Blue Dark, for Blue Medium.
 * @param {string} hex the surface colour an author picked
 * @returns {string} the same hex when it can carry text, else the nearest one that can
 */
export function textSafeSurface(hex) {
  const rgb = channels(hex);
  if (!rgb) return hex;
  if (contrastRatio(INK_LIGHT, hex) >= 4.5 || contrastRatio(INK_DARK, hex) >= 4.5) return hex;

  const distance = (swatch) => {
    const other = channels(swatch.hex);
    return other ? other.reduce((sum, c, i) => sum + ((c - rgb[i]) ** 2), 0) : Infinity;
  };
  const safe = [...PALETTE, ...SITE_NEUTRALS]
    .filter((swatch) => contrastRatio(INK_LIGHT, swatch.hex) >= 4.5
      || contrastRatio(INK_DARK, swatch.hex) >= 4.5)
    .sort((a, b) => distance(a) - distance(b));
  return safe[0]?.hex ?? ensureContrast(hex, INK_LIGHT, 4.5);
}

/* rgb()/rgba() as the browser reports a computed background, to hex. A colour that is
   mostly transparent is not the surface — the next ancestor up is. */
function computedToHex(value) {
  const match = String(value || '').match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?/i);
  if (!match) return null;
  if (match[4] !== undefined && Number(match[4]) < 0.5) return null;
  return `#${match.slice(1, 4).map((c) => Math.round(Number(c)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The colour an element actually sits on: its own painted background, else the nearest
 * ancestor that paints one (a section's authored colour, the page background). Reads the
 * COMPUTED background rather than guessing — assuming white made this darken text on navy
 * sections, which turned passing elements into failures.
 * @param {Element} element must be in the document; a detached node has no computed style
 * @param {string} [fallback] the site's page background, used when nothing paints one
 * @returns {string} hex colour
 */
export function surfaceBehind(element, fallback = '#F1F2F2') {
  let current = element;
  while (current && current.nodeType === 1) {
    const own = current.dataset?.backgroundColor || current.style?.backgroundColor;
    const hex = String(own || '').trim();
    if (channels(hex)) return hex;
    const computed = computedToHex(own) || (typeof window !== 'undefined' && window.getComputedStyle
      ? computedToHex(window.getComputedStyle(current).backgroundColor)
      : null);
    if (computed) return computed;
    current = current.parentElement;
  }
  return fallback;
}

/**
 * An authored text colour, made readable on whatever it will sit on. Published pages carry
 * colours their authors picked under older palettes (cyans, ambers, Blue Medium as text),
 * and a dropdown change cannot reach them; this keeps the hue and darkens only as far as AA.
 * @param {string} color the authored text colour
 * @param {object} [options]
 * @param {string} [options.background] the block's own background, when it paints one
 * @param {Element} [options.element] the element, used to find the surface behind it
 * @param {number} [options.min] 4.5 for body copy, 3 for display-size headings
 * @returns {string} a hex that clears `min` on that surface
 */
export function readableTextColor(color, { background, element, min = 4.5 } = {}) {
  const surface = channels(background) ? background : surfaceBehind(element);
  return ensureContrast(color, surface, min);
}

/* A block cannot judge its own contrast while it decorates: the surface behind it is often
   painted by a block that has not run yet (a colored-text inside a colored-grid reads its
   navy row as transparent, concludes the page is light, and darkens text that was already
   readable). So a block REGISTERS the colour it wants and the check runs once the sections
   have loaded, when the real background is on screen. */
const pendingColors = [];

/**
 * Sets an authored colour now and re-checks it against the real surface after load.
 * @param {Element} element the element carrying the property (usually the block)
 * @param {string} property the custom property to write, or 'color'
 * @param {string} color the authored colour
 * @param {object} [options]
 * @param {number} [options.min] required ratio; omit to measure the element's own text size
 * @param {string} [options.background] a surface the caller already knows (a button's fill)
 */
export function setReadableColor(element, property, color, { min, background } = {}) {
  if (!element || !color) return;
  if (property === 'color') element.style.color = color;
  else element.style.setProperty(property, color);
  pendingColors.push({
    element, property, color, min, background,
  });
}

const READABLE_TEXT_SELECTOR = 'p,h1,h2,h3,h4,h5,h6,li,td,th,span,strong,em,a,div,button,figcaption';

function normalizeHex(value) {
  const rgb = channels(value);
  return rgb ? `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`.toLowerCase() : null;
}

/** Records on a darkened element what the author picked and what is shown instead. */
function markAdjusted(node, picked, shown) {
  node.dataset.readableAdjusted = picked;
  node.dataset.readableShown = normalizeHex(computedToHex(shown) || shown) || shown;
}

/**
 * Re-checks every colour registered by setReadableColor(), now that the page is painted.
 *
 * Measures at the element that RENDERS the colour, never at the block: several blocks paint
 * their background on an inner wrapper, so a block-level reading finds the section behind the
 * card and "corrects" text that sits on the card — which turned readable text into 1:1.
 * Idempotent: the queue drains, and a second call with nothing queued does nothing.
 */
export function applyReadableColors() {
  const queued = pendingColors.splice(0, pendingColors.length);
  queued.forEach(({
    element, property, color, min, background,
  }) => {
    if (!element?.isConnected) return;
    const intended = normalizeHex(color);
    const targets = property === 'color'
      ? [element]
      : [element, ...element.querySelectorAll(READABLE_TEXT_SELECTOR)];
    targets.forEach((node) => {
      if (!node.isConnected || !node.textContent?.trim()) return;
      const style = typeof window !== 'undefined' && window.getComputedStyle
        ? window.getComputedStyle(node) : null;
      // eslint-disable-next-line no-use-before-define
      const rendered = normalizeHex(computedToHex(style?.color) || '');
      // Only the elements actually showing the authored colour: a card's other text keeps
      // whatever the stylesheet gave it.
      if (!rendered || (intended && rendered !== intended)) return;
      // eslint-disable-next-line no-use-before-define
      const surface = channels(background) ? background : surfaceBehind(node);
      // eslint-disable-next-line no-use-before-define
      const required = min ?? minRatioFor(node);
      if (contrastRatio(rendered, surface) >= required) return;
      node.style.color = ensureContrast(rendered, surface, required);
      markAdjusted(node, rendered, node.style.color);
    });
  });
}

/**
 * What AA asks of text rendered at an element's size: 3:1 once it is 24px, or 18.66px bold,
 * and 4.5:1 below that. Lets a caller darken a display figure less than body copy.
 * @param {Element} element must be in the document
 * @returns {number} 3 or 4.5
 */
export function minRatioFor(element) {
  if (!element || typeof window === 'undefined' || !window.getComputedStyle) return 4.5;
  const style = window.getComputedStyle(element);
  const size = Number.parseFloat(style.fontSize) || 16;
  const weight = Number(style.fontWeight) || 400;
  return size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
}

/* Custom properties that carry a TEXT colour. Surfaces, borders, icons and markers are left
   alone: they are not text, and darkening them would change a design for no reason. */
const TEXT_COLOR_PROP = /colou?r/i;
const NON_TEXT_PROP = /(^|-)(bg|background|surface|border|outline|fill|stroke|shadow|icon|marker|accent|line|rule|divider|track|dot|overlay|scrim|wash|tint)(-|$)/i;

/**
 * The flat colour behind an element, or null when it cannot be known: text over a
 * background image, gradient, photo or video, or a see-through layer, is skipped rather
 * than guessed (surfaceBehind() reads colours only, so it would judge white text on a dark
 * photo against the light page and wrongly darken it).
 */
function trustedSurfaceBehind(element) {
  for (let current = element; current && current.nodeType === 1; current = current.parentElement) {
    const style = window.getComputedStyle(current);
    if (style.backgroundImage !== 'none') return null;
    const media = [...current.children].some((child) => /^(PICTURE|IMG|VIDEO|CANVAS)$/.test(child.tagName)
      && child !== element && !child.contains(element)
      && /^(absolute|fixed)$/.test(window.getComputedStyle(child).position));
    if (media) return null;
    const match = style.backgroundColor.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?/i);
    const alpha = match && match[4] !== undefined ? Number(match[4]) : 1;
    if (match && alpha > 0) {
      return alpha >= 0.98 ? computedToHex(style.backgroundColor) : null;
    }
  }
  return computedToHex(window.getComputedStyle(document.body).backgroundColor) || '#F1F2F2';
}

/**
 * A safety net for every block that lets authors pick a text colour freely. Many blocks
 * (card rows, split cards, CTA cards, section titles...) write the authored colour straight
 * onto an element or a --*-color property, with no contrast check, so a pale pick on a
 * light card fails AA. This finds those authored colours after the page is painted and
 * darkens — hue kept, only as far as AA — just the text actually rendering them, where the
 * background behind it is a flat colour that can be trusted. Runs after
 * applyReadableColors(), so a colour a block already corrected no longer matches and is
 * left alone. Marks each change with data-readable-adjusted.
 * @param {Element} scope usually main
 * @returns {number} how many elements were darkened
 */
export function applyAuthoredTextSafety(scope) {
  if (!scope || typeof window === 'undefined' || !window.getComputedStyle) return 0;
  let changed = 0;
  scope.querySelectorAll('[style*="color" i]').forEach((owner) => {
    const authored = new Set();
    // An inline colour applySurfaceInk() set is not the author's: counting it here darkened
    // that ink (white from a card judged mid-fade) and flagged it as an author's pick.
    const inkedBySurface = owner.hasAttribute('data-surface-ink');
    for (let i = 0; i < owner.style.length; i += 1) {
      const prop = owner.style[i];
      const isText = (prop === 'color' && !inkedBySurface)
        || (prop.startsWith('--') && TEXT_COLOR_PROP.test(prop) && !NON_TEXT_PROP.test(prop.slice(2)));
      if (isText) {
        const hex = normalizeHex(owner.style.getPropertyValue(prop).trim())
          || normalizeHex(computedToHex(owner.style.getPropertyValue(prop)) || '');
        if (hex) authored.add(hex);
      }
    }
    if (!authored.size) return;
    [owner, ...owner.querySelectorAll(READABLE_TEXT_SELECTOR)].forEach((node) => {
      if (node.dataset.readableAdjusted) return;
      const ownText = [...node.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (!ownText || !node.getClientRects().length) return;
      const rendered = normalizeHex(computedToHex(window.getComputedStyle(node).color) || '');
      if (!rendered || !authored.has(rendered)) return;
      const surface = trustedSurfaceBehind(node);
      if (!surface) return;
      const required = minRatioFor(node);
      if (contrastRatio(rendered, surface) >= required) return;
      node.style.color = ensureContrast(rendered, surface, required);
      markAdjusted(node, rendered, node.style.color);
      changed += 1;
    });
  });
  return changed;
}

/* The links styles.css colours: class-less links in running text. */
const TEXT_LINK_SELECTOR = ':is(p, li, td, th, dd, blockquote, figcaption) a:any-link:not([class])';

/* A surface painted from an authored field: an inline background, or a custom property
   naming one (--info-card-bg). */
const SURFACE_PROP = /(^|-)(bg|background|surface)(-|$)/i;

function paintsSurface(element) {
  const { style } = element;
  if (style.backgroundColor) return true;
  for (let i = 0; i < style.length; i += 1) {
    if (style[i].startsWith('--') && SURFACE_PROP.test(style[i].slice(2))) return true;
  }
  return false;
}

/**
 * Text a block's STYLESHEET colours, on a surface an author painted. A block picks its
 * default ink for its default surface (white on the info cards' navy), so an author or the
 * page assistant who paints the card white and leaves the text colour empty gets white on
 * white, and applyAuthoredTextSafety() never looks: that white is the stylesheet's, not
 * authored. This finds every element painted from an authored field and gives the text on
 * it that fails AA the readable ink, white or Navy Dark. Text with its own inline colour
 * is left to the passes above, and text links to applyLinkSurfaces(). Hidden text counts
 * too (a closed tab or accordion opens later). Re-judged on every run, since in the
 * editor the surface can change colour.
 * @param {Element} scope usually main
 * @returns {number} how many elements were re-inked
 */
export function applySurfaceInk(scope) {
  if (!scope || typeof window === 'undefined' || !window.getComputedStyle) return 0;
  scope.querySelectorAll('[data-surface-ink]').forEach((node) => {
    node.style.removeProperty('color');
    node.removeAttribute('data-surface-ink');
  });

  const nodes = new Set();
  [scope, ...scope.querySelectorAll('[style]')].filter(paintsSurface).forEach((owner) => {
    nodes.add(owner);
    owner.querySelectorAll(READABLE_TEXT_SELECTOR).forEach((node) => nodes.add(node));
  });

  let changed = 0;
  nodes.forEach((node) => {
    if (node.style.color || node.dataset.readableAdjusted) return;
    if (node.matches(TEXT_LINK_SELECTOR)) return;
    if (![...node.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) return;
    const rendered = normalizeHex(computedToHex(window.getComputedStyle(node).color) || '');
    const surface = rendered && trustedSurfaceBehind(node);
    if (!surface) return;
    const required = minRatioFor(node);
    const ink = readableInk(surface);
    // Already readable, or a surface no ink reads on (textSafeSurface's job, not this one's).
    if (contrastRatio(rendered, surface) >= required) return;
    if (contrastRatio(ink, surface) < required) return;
    node.style.color = ink;
    node.dataset.surfaceInk = '';
    changed += 1;
  });
  return changed;
}

/**
 * Plain links take the site link colour, a blue built for light sections. On a dark card or
 * section that a block never marked .is-on-dark (any card whose author picked a dark
 * background), that blue sinks into the navy: 2.9:1 on the info cards' #1A1A2E. This finds
 * those links once the page is painted and marks them data-link-on-dark, which gives them
 * the .is-on-dark treatment: white, with the underline setting them apart. Only a link that
 * fails AA where white passes; a block that already colours its links readably is left alone.
 * Re-judged on every run, since in the editor the card behind a link can change colour.
 * @param {Element} scope usually main
 * @returns {number} how many links were marked
 */
export function applyLinkSurfaces(scope) {
  if (!scope || typeof window === 'undefined' || !window.getComputedStyle) return 0;
  const links = [...scope.querySelectorAll(TEXT_LINK_SELECTOR)];
  // Clear every mark first, then measure: clearing one at a time would restyle the page
  // once per link.
  links.forEach((link) => link.removeAttribute('data-link-on-dark'));
  const onDark = links.filter((link) => {
    if (!link.getClientRects().length) return false;
    const rendered = normalizeHex(computedToHex(window.getComputedStyle(link).color) || '');
    const surface = trustedSurfaceBehind(link);
    if (!rendered || !surface) return false;
    const required = minRatioFor(link);
    return contrastRatio(rendered, surface) < required
      && contrastRatio(INK_LIGHT, surface) >= required;
  });
  onDark.forEach((link) => link.setAttribute('data-link-on-dark', ''));
  return onDark.length;
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
// A hex standing alone in a config value: bare, or one entry of a list such as
// "color|#hex icon-size|64px" or "Education:#hex Blog:#hex". Not {#hex}, which
// decorateInlineColors() resolves itself.
const VALUE_HEX_RE = /(^|[\s|:])(#[0-9a-f]{8}|#[0-9a-f]{6})(?=$|\s)/gi;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE']);

/**
 * Maps an old palette colour to its successor. Anything else, including a value that is
 * not a bare hex, comes back untouched.
 * @param {*} value Stored field value
 * @returns {*} The successor hex, or the value as given
 */
export function resolveBrandColor(value) {
  const match = String(value ?? '').trim().match(HEX_RE);
  if (!match) return value;

  let digits = match[1].toUpperCase();
  if (digits.length === 3) digits = [...digits].map((c) => c + c).join('');
  const rgb = `#${digits.slice(0, 6)}`;
  const next = LEGACY_COLORS[rgb];
  if (!next) return value;
  const alpha = digits.slice(6);
  return `${next}${alpha && SOLID_SUCCESSORS.has(rgb) ? SOLID_ALPHA : alpha}`;
}

/**
 * Maps every old palette colour that stands alone in a stored config value, which is a
 * bare hex or a list entry such as "color|#hex icon-size|64px". Non-strings come back as is.
 * @param {*} value Stored field value
 * @returns {*} The value with each old colour replaced by its successor
 */
export function remapColorValue(value) {
  if (typeof value !== 'string' || !value.includes('#')) return value;
  return value.replace(VALUE_HEX_RE, (match, lead, hex) => `${lead}${resolveBrandColor(hex)}`);
}

/**
 * Rewrites old palette colours in authored markup before blocks read it. A colour field
 * reaches the page as its own text node, usually auto-linked (<a href="#hex">#hex</a>);
 * list-style fields hold several ("color|#hex icon-size|64px"). See remapColorValue().
 * @param {Element} root Container to rewrite in place
 */
export function remapLegacyColors(root) {
  if (!root) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.nodeValue.includes('#') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
  });

  const updates = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const next = remapColorValue(node.nodeValue);
    if (next !== node.nodeValue && parent && !SKIP_TAGS.has(parent.tagName)
      && !parent.closest(GRADIENT_BLOCKS)) {
      updates.push([node, next]);
    }
  }

  updates.forEach(([node, next]) => {
    const link = node.parentElement.closest('a[href^="#"]');
    const href = link?.getAttribute('href');
    if (href && HEX_RE.test(href)) link.setAttribute('href', resolveBrandColor(href));
    node.nodeValue = next;
  });
}

/* ---- telling authors ----
   A darkened colour must not be a silent surprise: the author picked one colour and the
   page shows another. Every element either pass darkens is marked with what was picked and
   what is shown; in the Universal Editor (never on the published site) those elements get a
   dashed outline and a hover note saying so, and how to keep the exact colour. */

function isEditorPage() {
  return typeof document !== 'undefined' && Boolean(document.querySelector('[data-aue-resource]'));
}

/**
 * Editor only: outlines each darkened element and explains it on hover.
 * @param {Element} scope usually main
 */
export function flagReadableAdjustments(scope) {
  if (!scope || !isEditorPage()) return;
  scope.querySelectorAll('[data-readable-adjusted]').forEach((node) => {
    const picked = node.dataset.readableAdjusted.toUpperCase();
    const shown = String(node.dataset.readableShown || '').toUpperCase();
    node.classList.add('readable-adjusted-flag');
    node.title = `Text colour ${picked} is shown as ${shown} on the site: ${picked} is too light `
      + 'to read on this background (WCAG AA). To use your colour exactly, choose a darker '
      + 'background or a darker text colour.';
  });
}

let firstPassDone = false;

/**
 * Runs every contrast step in order: authored colours blocks registered, then the safety
 * net for blocks that apply colours themselves, then default text on authored surfaces,
 * then text links on dark surfaces, then the editor notice. Called once the
 * page has loaded, and again by the editor after each change, so what an author sees while
 * editing is what visitors will see.
 * @param {Element} scope usually main
 */
export function refreshReadableColors(scope) {
  firstPassDone = true;
  applyReadableColors();
  applyAuthoredTextSafety(scope);
  applySurfaceInk(scope);
  applyLinkSurfaces(scope);
  flagReadableAdjustments(scope);
}

/* ---- colours that arrive late (editor only) ----
   A dropdown colour reaches the editor as a bare link with no field name, so blocks fetch it
   from the resource JSON, often after the contrast passes have run. Those passes then judged
   the block's default surface: text turned white for a default navy card stayed white when the
   card's real white arrived, which hid the text completely. */

function clearReadableAdjustments(scope) {
  scope.querySelectorAll('[data-readable-adjusted]').forEach((node) => {
    node.style.color = node.dataset.readableAdjusted;
    node.classList.remove('readable-adjusted-flag');
    node.removeAttribute('title');
    delete node.dataset.readableAdjusted;
    delete node.dataset.readableShown;
  });
}

let lateColorTimer;

/**
 * Waits for background-colour transitions running under scope. A late colour can start one:
 * an info card fades from its default navy to the white just fetched. Judged mid-fade, the
 * surface still reads dark, and its Navy Dark text was turned white on the white card.
 * @param {Element} scope
 * @returns {Promise<void>}
 */
async function settleSurfaceTransitions(scope) {
  const running = scope.getAnimations?.({ subtree: true })
    .filter((animation) => /background/.test(animation.transitionProperty || '')) || [];
  await Promise.allSettled(running.map((animation) => animation.finished));
}

/**
 * Judges the page's colours again once late colours have been applied. A short wait lets the
 * blocks apply what they fetched, and a burst of fetches (one per card) runs it once. Before
 * the first pass there is nothing to redo: that pass will see these colours itself.
 */
export function recheckAfterLateColors() {
  if (!isEditorPage()) return;
  clearTimeout(lateColorTimer);
  lateColorTimer = setTimeout(async () => {
    const main = document.querySelector('main');
    if (!firstPassDone || !main) return;
    await settleSurfaceTransitions(main);
    clearReadableAdjustments(main);
    refreshReadableColors(main);
  }, 100);
}
