/**
 * Photo or logo? Blocks built for a logo get photos too (Logo Btn 1x6 Col Card Grid,
 * client 2026-12-02): squeezed into a logo box a photo reads as a stray thumbnail, and
 * a logo stretched edge to edge gets cropped. This reads the image itself, so authors
 * never have to pick a mode.
 *
 * - SVG, wide marks (2:1 or wider) and small images (under 200px both ways) are logos.
 * - Anything else is a photo, unless its border is transparent or one flat colour —
 *   which is what a square badge, or a logo on a plain box, looks like. That check needs
 *   the pixels, so it runs once the image has loaded, and only where the browser lets
 *   a canvas read them (same-origin images; everything else keeps the shape verdict).
 */
const WIDE_RATIO = 2;
const ICON_SIZE = 200;
const SAMPLE = 24;

function intrinsicSize(img) {
  // Published images carry the ORIGINAL size as attributes; the served rendition may be
  // scaled, but keeps the ratio, so the natural size is the fallback.
  const width = parseInt(img.getAttribute('width'), 10) || img.naturalWidth || 0;
  const height = parseInt(img.getAttribute('height'), 10) || img.naturalHeight || 0;
  return { width, height };
}

function shapeKind(img) {
  if (/\.svg(?:[?#]|$)/i.test(img.currentSrc || img.src || '')) return 'logo';
  const { width, height } = intrinsicSize(img);
  if (!width || !height) return '';
  if (width / height >= WIDE_RATIO || Math.max(width, height) < ICON_SIZE) return 'logo';
  return 'photo';
}

function hasPlainBorder(img) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE;
    canvas.height = SAMPLE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(img, 0, 0, SAMPLE, SAMPLE);
    const { data } = context.getImageData(0, 0, SAMPLE, SAMPLE);

    const last = SAMPLE - 1;
    const border = [];
    for (let i = 0; i < SAMPLE; i += 1) border.push([i, 0], [i, last], [0, i], [last, i]);

    let transparent = 0;
    const lightness = border.map(([x, y]) => {
      const offset = (y * SAMPLE + x) * 4;
      if (data[offset + 3] < 200) transparent += 1;
      return 0.2126 * data[offset] + 0.7152 * data[offset + 1] + 0.0722 * data[offset + 2];
    });
    if (transparent > border.length / 4) return true;

    const count = lightness.length;
    const mean = lightness.reduce((sum, value) => sum + value, 0) / count;
    const variance = lightness.reduce((sum, value) => sum + (value - mean) ** 2, 0) / count;
    return Math.sqrt(variance) < 4;
  } catch {
    // A cross-origin image taints the canvas: keep the verdict from its shape.
    return false;
  }
}

/**
 * Calls onKind('photo' | 'logo') as soon as the shape is known (before load on published
 * pages, from the size attributes), then again once the pixels have been checked.
 * @param {HTMLImageElement} img
 * @param {(kind: 'photo' | 'logo') => void} onKind
 */
export default function watchImageKind(img, onKind) {
  if (!img) return;

  const early = shapeKind(img);
  if (early) onKind(early);

  const settle = () => {
    const kind = shapeKind(img) || 'logo';
    onKind(kind === 'photo' && hasPlainBorder(img) ? 'logo' : kind);
  };

  if (img.complete && img.naturalWidth) settle();
  else img.addEventListener('load', settle, { once: true });
}
