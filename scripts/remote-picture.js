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
 * Shows `img` from its DAM web copy, falling back to the original if the copy
 * is missing (an asset AEM has not finished processing, say).
 */
export function setDamImageSrc(img, src) {
  const original = resolveDamAssetUrl(src);
  const shown = resolveDamImageUrl(src);
  img.decoding = 'async';
  if (shown !== original) {
    // Registered before any caller's own error handler, and it stops them: a
    // missing web copy is not a missing image. If the original fails too, that
    // second error reaches them as usual.
    img.addEventListener('error', (event) => {
      event.stopImmediatePropagation();
      img.src = original;
    }, { once: true });
  }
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
