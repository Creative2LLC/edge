/*
 * Vimeo links, shared by every block that plays a Vimeo video.
 *
 * An unlisted Vimeo video only plays with its privacy hash. Without it the player
 * answers 403 ("Sorry") and the oEmbed lookup for its thumbnail fails. Authors paste
 * the hash in either of two places:
 *   vimeo.com/1046574170/1174dd3a86                 (the share link: second path part)
 *   player.vimeo.com/video/1046574170?h=1174dd3a86  (embed code and some share links)
 * Public videos have no hash and work either way.
 */

const VIMEO_HOST_RE = /(^|\.)vimeo\.com$/i;
const VIDEO_ID_RE = /^\d+$/;
const HASH_RE = /^[0-9a-f]{6,}$/i;

function toUrl(link) {
  if (link instanceof URL) return link;
  const value = String(link || '').trim();
  // An address typed without https:// ("vimeo.com/123") would read as a path on this site.
  const withScheme = /^([\w-]+\.)*vimeo\.com\//i.test(value) ? `https://${value}` : value;
  try {
    return new URL(withScheme, window.location.href);
  } catch {
    return null;
  }
}

/**
 * The video id and privacy hash of a Vimeo link, or null when it is not one.
 * @param {string|URL} link
 * @returns {{ id: string, hash: string } | null}
 */
export function parseVimeoUrl(link) {
  const url = toUrl(link);
  if (!url || !VIMEO_HOST_RE.test(url.hostname)) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  // player.vimeo.com/video/ID, /showcase/123/video/ID, /groups/name/videos/ID and
  // /manage/videos/ID name the video right after "video(s)"; a share link
  // (vimeo.com/ID or /channels/name/ID) has it as the first all-digit part.
  const marker = parts.findIndex((part, index) => /^videos?$/i.test(part)
    && VIDEO_ID_RE.test(parts[index + 1] || ''));
  const idIndex = marker >= 0 ? marker + 1 : parts.findIndex((part) => VIDEO_ID_RE.test(part));
  if (idIndex < 0) return null;

  const pathHash = HASH_RE.test(parts[idIndex + 1] || '') ? parts[idIndex + 1] : '';
  const queryHash = url.searchParams.get('h') || '';
  return { id: parts[idIndex], hash: HASH_RE.test(queryHash) ? queryHash : pathHash };
}

/**
 * The player address for an iframe, with the privacy hash kept, or '' when the link
 * is not a Vimeo video.
 * @param {string|URL} link
 * @param {Object<string, string>} [params] extra player settings, e.g. { autoplay: '1' }
 * @returns {string}
 */
export function vimeoPlayerUrl(link, params = {}) {
  const video = parseVimeoUrl(link);
  if (!video) return '';
  const search = new URLSearchParams();
  if (video.hash) search.set('h', video.hash);
  Object.entries(params).forEach(([key, value]) => search.set(key, value));
  const query = search.toString();
  return `https://player.vimeo.com/video/${video.id}${query ? `?${query}` : ''}`;
}

/**
 * The video's page address, hash included, for Vimeo's oEmbed lookup (thumbnails).
 * @param {{ id: string, hash: string }} video from parseVimeoUrl
 * @returns {string}
 */
export function vimeoPageUrl(video) {
  return `https://vimeo.com/${video.id}${video.hash ? `/${video.hash}` : ''}`;
}
