import { createOptimizedPicture } from './aem.js';

const AEM_PUBLISH_ORIGIN = 'https://publish-p171653-e1855116.adobeaemcloud.com';

/** Spaces and other non-URL characters encoded once; an already-encoded path stays as it is. */
function encodeDamPath(path) {
  try {
    return encodeURI(decodeURI(path));
  } catch {
    // A bare "%" that is not an escape: encode just the spaces.
    return path.replace(/ /g, '%20');
  }
}

/**
 * Point a /content/dam/ path at the tier that actually serves it.
 *
 * DAM assets live on the AEM publish tier and are never mirrored onto the EDS
 * host, so a site-absolute `/content/dam/...` is always a 404 on *.aem.page and
 * *.aem.live. Being site-absolute is exactly what makes it dangerous here:
 * `isSameOrigin` below calls it same-origin and hands it to the optimizer,
 * which keeps it on the wrong host. Measured on /blog 2026-09-21: all nine
 * listing cards rendered an <img> with naturalWidth 0, including assets that
 * returned 200 from the publish tier.
 *
 * On an author host the DAM path already resolves against the current origin,
 * and unpublished assets exist ONLY there, so leave it untouched.
 *
 * DAM file names can contain spaces ("blog-dna-solving-the murder-of-mary-
 * theresa.png"; 21 of 427 blog images on 2026-12-01). The path runs to its
 * query, fragment or a quote, not to the first space, and is percent-encoded.
 * Stopping at the space requested ".../blog-dna-solving-the", a 404, so the
 * Blog Hero dropped its photo and the blog's cards showed none.
 */
export function resolveDamAssetUrl(src) {
  const value = `${src || ''}`.trim();
  if (!value) return '';
  if (typeof window !== 'undefined' && window.location.hostname.includes('adobeaemcloud.com')) {
    return value;
  }

  const match = value.match(/\/content\/dam\/[^?#"']+/);
  return match ? `${AEM_PUBLISH_ORIGIN}${encodeDamPath(match[0].trim())}` : value;
}

/* AEM writes this web copy of every DAM image on upload (up to 1280px, JPEG). */
const DAM_WEB_RENDITION = '/_jcr_content/renditions/cq5dam.web.1280.1280.jpeg';

/**
 * The URL to SHOW a DAM photo at: its 1280px web copy, not the original.
 *
 * The originals are whatever was uploaded. Measured on /about/ncmec-news
 * 2026-11-30: 12 blog cards about 324px wide pulled 42.6 MB, the largest
 * single hero 14.4 MB, and decoding them stalled scrolling and the animations.
 * All 418 blog images have the web copy: 494 MB of originals become 71 MB
 * (1.2 MB -> 175 KB on average).
 *
 * JPEG only: a PNG may need its transparency and a GIF its animation, and the
 * web copy is a flat JPEG. Download links keep resolveDamAssetUrl, which
 * always serves the original file. On an author host this changes nothing.
 */
export function resolveDamImageUrl(src) {
  const value = resolveDamAssetUrl(src);
  if (!value.startsWith(`${AEM_PUBLISH_ORIGIN}/content/dam/`)) return value;
  // Already a rendition (or any other node under the asset): leave it alone.
  if (/\/_?jcr(:|_)content\//i.test(value)) return value;
  return /\.jpe?g$/i.test(value) ? `${value}${DAM_WEB_RENDITION}` : value;
}

/**
 * When `img` fails to load, tries each of `urls` in turn.
 *
 * Registered when the image is built, so before any caller's own error
 * handler, and it stops those handlers while a fallback is left: a missing
 * copy is not a missing image. When the last URL fails too, that error
 * reaches the callers as usual. A <picture>'s <source>s are dropped on the
 * first fallback, or the browser would keep choosing them over img.src.
 */
function fallBackThrough(img, urls) {
  const queue = [...new Set(urls.filter(Boolean))];
  if (!queue.length) return;
  const onError = (event) => {
    const next = queue.shift();
    if (!queue.length) img.removeEventListener('error', onError);
    event.stopImmediatePropagation();
    img.closest('picture')?.querySelectorAll('source').forEach((source) => source.remove());
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    img.src = next;
  };
  img.addEventListener('error', onError);
}

/**
 * Shows `img` from its DAM web copy, falling back to the original if the copy
 * is missing (an asset AEM has not finished processing, say).
 */
export function setDamImageSrc(img, src) {
  const shown = resolveDamImageUrl(src);
  img.decoding = 'async';
  fallBackThrough(img, [resolveDamAssetUrl(src)].filter((url) => url !== shown));
  img.src = shown;
}

/**
 * createOptimizedPicture(), but safe for images hosted somewhere else.
 *
 * `createOptimizedPicture` builds its srcset from `new URL(src).pathname` and
 * DISCARDS the origin (aem.js:487), because EDS's image optimizer only serves
 * assets from the site's own domain. Hand it a cross-origin URL and it silently
 * produces a same-origin path: a thumbnail at
 *
 *   https://publish-p171653-e1855116.adobeaemcloud.com/content/dam/.../x.jpg
 *
 * is requested as
 *
 *   /content/dam/.../x.jpg?width=800&format=webp
 *
 * on the EDS host, where nothing of the sort exists — so it 404s and the card
 * renders empty. Measured on the live site 2026-08-28: every resource thumbnail
 * was published, resolving, and returning 200 from the publish tier, while the
 * page requested it from the wrong origin entirely.
 *
 * Every backend-produced thumbnail lives on the AEM publish tier, so this is
 * not an edge case for resources — it is the normal case. `related-articles`
 * happens to work only because it assigns a plain `img.src` and never involves
 * the optimizer.
 *
 * Same-origin images keep the full optimizer treatment (webp, breakpoints);
 * cross-origin ones get a plain, correct <img>. Losing optimization on a
 * handful of thumbnails is obviously better than losing the images.
 */
/**
 * Whether the optimizer can actually serve this. A relative path is same-origin
 * by definition; an unparseable value is treated as remote so it is passed
 * through untouched rather than mangled into a broken path.
 */
export function isSameOrigin(src) {
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

export default function createRemoteSafePicture(src, alt = '', eager = false, breakpoints = undefined) {
  const value = resolveDamAssetUrl(typeof src === 'string' ? src : '');

  if (!value) return null;

  if (isSameOrigin(value)) {
    return breakpoints
      ? createOptimizedPicture(value, alt, eager, breakpoints)
      : createOptimizedPicture(value, alt, eager);
  }

  const picture = document.createElement('picture');
  const img = document.createElement('img');
  img.alt = alt;
  img.loading = eager ? 'eager' : 'lazy';
  setDamImageSrc(img, value);
  picture.append(img);

  return picture;
}

/* A file in the EDS media bus. EDS serves it from the site's own host, at any path. */
const EDS_MEDIA_PATH = /^\/media_[0-9a-f]+\.(jpe?g|png|gif|webp|avif)$/i;

/**
 * Widths to offer and how wide the image is drawn (`sizes`), per place it
 * appears. The browser picks the smallest width that covers the drawn size at
 * the screen's pixel density.
 */
export const MEDIA_IMAGE_LAYOUTS = {
  // Blog cards: three or four across from 700px (about 440px each), one across below.
  card: { widths: [480, 750, 1200], sizes: '(min-width: 700px) 460px, 100vw' },
  // A featured card: the image is half the row from 701px, full width below.
  feature: { widths: [750, 1200, 1600], sizes: '(min-width: 701px) 50vw, 100vw' },
  // The Blog Hero photo fills the page width.
  hero: { widths: [750, 1200, 1600, 2000], sizes: '100vw' },
  // Resource cards: four across from 1021px (about 310px wide; the carousel's
  // 346x300 box crops a 1.2:1 thumbnail at 360px), two across to 681px, one
  // below. Thumbnails are 1200px wide, so nothing larger is asked for.
  tile: { widths: [480, 750, 1200], sizes: '(min-width: 1021px) 360px, (min-width: 681px) 50vw, 100vw' },
};

function mediaUrl(path, width, format) {
  return `${path}?width=${width}&format=${format}&optimize=medium`;
}

/**
 * A blog's or resource's image from the EDS media copy of its page, resized
 * and as WebP, with the DAM image as the fallback.
 *
 * `media` is the "/media_<hash>.<ext>" path the article and resource APIs
 * give as `thumbnail_media` (and `header_image_media` for blogs). The
 * backend keeps it only after checking that the media file is the same size
 * as the DAM image (ArticleImageMediaService, ResourceImageMediaService), and
 * only while the record still uses that image.
 *
 * Why: the DAM serves every width the same file. A card about 440px wide
 * pulled the 1280px JPEG web copy (median 152 KB), and PNGs and GIFs came as
 * the original upload, up to 4 MB. From the media copy a card averages about
 * 42 KB and a 4 MB PNG is 100-230 KB, transparency kept (measured 2026-12-01
 * over all 427 blogs). `webply` is lossy WebP: plain `webp` keeps a PNG
 * lossless, and nearly as heavy.
 *
 * Without a media path, or on an AEM author host (where "/media_…" is not
 * served), this is createRemoteSafePicture(fallbackSrc, alt, eager,
 * breakpoints). If the media copy fails to load, the image falls back to the
 * DAM web copy, then the original.
 *
 * `sizes` replaces the layout's own, for a block that draws the same image
 * at several widths.
 */
export function createMediaPicture(media, fallbackSrc, {
  alt = '', eager = false, layout = 'card', sizes: sizesOverride = '', breakpoints = undefined,
} = {}) {
  const path = `${media || ''}`.trim();
  const onAuthor = typeof window !== 'undefined' && window.location.hostname.includes('adobeaemcloud.com');
  if (!EDS_MEDIA_PATH.test(path) || onAuthor) {
    return createRemoteSafePicture(fallbackSrc, alt, eager, breakpoints);
  }

  const { widths, sizes: layoutSizes } = MEDIA_IMAGE_LAYOUTS[layout] || MEDIA_IMAGE_LAYOUTS.card;
  const sizes = sizesOverride || layoutSizes;
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase().replace('jpeg', 'jpg');
  const picture = document.createElement('picture');
  const source = document.createElement('source');
  source.type = 'image/webp';
  source.sizes = sizes;
  source.srcset = widths.map((width) => `${mediaUrl(path, width, 'webply')} ${width}w`).join(', ');
  const img = document.createElement('img');
  // In the <picture> before it gets a src, so the browser never fetches the
  // fallback format first.
  picture.append(source, img);
  img.alt = alt;
  img.loading = eager ? 'eager' : 'lazy';
  img.decoding = 'async';
  if (fallbackSrc) {
    fallBackThrough(img, [resolveDamImageUrl(fallbackSrc), resolveDamAssetUrl(fallbackSrc)]);
  }
  img.src = mediaUrl(path, widths[Math.min(1, widths.length - 1)], ext);
  return picture;
}
