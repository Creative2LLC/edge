/*
 * A still from a YouTube or Vimeo link, for a card that has no picture of its own.
 *
 * The backend makes the same still for library resources (VideoLinkThumbnail). This one
 * is for hand-made cards, which never pass through the backend, so it is fetched in the
 * browser: YouTube serves its stills at a fixed address, and Vimeo answers its oEmbed
 * lookup from any site (Access-Control-Allow-Origin: *).
 */
import { parseVimeoUrl, vimeoPageUrl } from './vimeo-utils.js';

const YOUTUBE_ID = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{11})/i;

// YouTube's "no such size" answer is a 120x90 grey picture; real stills are wider.
const YOUTUBE_PLACEHOLDER_WIDTH = 120;

/**
 * Which video a link points to, or null when it is not a YouTube or Vimeo video.
 * @param {string} link
 * @returns {{ provider: string, id: string, hash?: string } | null} provider is
 *   'youtube' or 'vimeo'; hash is a Vimeo privacy hash
 */
export function parseVideoLink(link) {
  const value = String(link || '').trim();
  if (!value) return null;
  const youtube = value.match(YOUTUBE_ID);
  if (youtube) return { provider: 'youtube', id: youtube[1] };
  const vimeo = parseVimeoUrl(value);
  return vimeo ? { provider: 'vimeo', ...vimeo } : null;
}

async function vimeoStillUrl(video) {
  const url = new URL('https://vimeo.com/api/oembed.json');
  url.searchParams.set('url', vimeoPageUrl(video));
  url.searchParams.set('width', '1280');
  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!response.ok) return '';
  const { thumbnail_url: still } = await response.json();
  return still || '';
}

/**
 * An <img> showing the video's still, or null when the link is not a video. Vimeo's
 * still arrives after a lookup; when there is none (a private video, a typo) the image
 * calls onMissing so the caller can take its frame away.
 * @param {string} link
 * @param {{ alt?: string, onMissing?: () => void }} [options]
 * @returns {HTMLImageElement | null}
 */
export function createVideoStill(link, { alt = '', onMissing = () => {} } = {}) {
  const video = parseVideoLink(link);
  if (!video) return null;

  const img = document.createElement('img');
  img.alt = alt;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.className = 'video-still';

  if (video.provider === 'youtube') {
    // The large still exists only for HD uploads; the smaller one always does.
    const fallback = `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
    const useFallback = () => {
      if (img.src !== fallback) img.src = fallback;
      else onMissing();
    };
    img.addEventListener('error', useFallback);
    img.addEventListener('load', () => {
      if (img.naturalWidth <= YOUTUBE_PLACEHOLDER_WIDTH) useFallback();
    });
    img.src = `https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`;
    return img;
  }

  img.addEventListener('error', onMissing);
  vimeoStillUrl(video)
    .then((still) => {
      if (still) img.src = still;
      else onMissing();
    })
    .catch(onMissing);
  return img;
}
