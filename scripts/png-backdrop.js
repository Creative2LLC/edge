/**
 * A PNG card image is shown whole over a blurred, enlarged copy of itself, the way the
 * Resource Downloads cards show every picture (client, 2026-12-09). The resource covers
 * are cut out on a transparent background, so cropped to fill a card they lost their
 * edges and sat on a flat box; over the blur they float on a wash of their own colours.
 * Photos (JPEG) keep filling the card.
 *
 * Adds .has-png-backdrop to the image's box at once, so the picture is laid out whole
 * from the start, and sets --png-backdrop once the image has loaded, from currentSrc:
 * the file the browser already fetched, so the backdrop costs no second request. The
 * block's CSS draws the blur (a ::before under the picture).
 */
const PNG_PATH = /\.png$/i;

/** True when the image's file is a PNG (the served copy may be WebP; the name keeps .png). */
export function isPngImage(img) {
  const src = img?.getAttribute('src') || '';
  if (!src || src.startsWith('data:')) return false;
  try {
    return PNG_PATH.test(new URL(src, window.location.href).pathname);
  } catch {
    return false;
  }
}

/**
 * @param {HTMLElement} box the element the picture fills
 * @param {HTMLImageElement} img
 * @returns {boolean} whether the box got the backdrop
 */
export default function applyPngBackdrop(box, img) {
  if (!box || !isPngImage(img)) return false;
  box.classList.add('has-png-backdrop');
  const set = () => {
    const src = img.currentSrc || img.src;
    if (src) box.style.setProperty('--png-backdrop', `url("${src.replace(/["\\]/g, '\\$&')}")`);
  };
  if (img.complete && img.naturalWidth) set();
  // Every load, not once: a failed copy falls back to another file (remote-picture.js).
  else img.addEventListener('load', set);
  return true;
}
