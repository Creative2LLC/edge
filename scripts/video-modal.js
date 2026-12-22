/*
 * A YouTube or Vimeo video played in a pop-up over the page, for blocks whose cards
 * carry a video link. Same look as the Resource Downloads player, which keeps its own
 * copy (it also plays DAM and S3 files).
 */
import { loadCSS } from './aem.js';
import { parseVideoLink } from './video-still.js';
import { vimeoPlayerUrl } from './vimeo-utils.js';

let modal = null;

function playerUrl(link) {
  const video = parseVideoLink(link);
  if (video?.provider === 'youtube') {
    return `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`;
  }
  if (video?.provider === 'vimeo') return vimeoPlayerUrl(link, { autoplay: '1' });
  return '';
}

function getModal() {
  if (modal) return modal;
  loadCSS(`${window.hlx?.codeBasePath || ''}/styles/video-modal.css`);

  const root = document.createElement('div');
  root.className = 'video-modal';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.hidden = true;

  const backdrop = document.createElement('div');
  backdrop.className = 'video-modal-backdrop';

  const dialog = document.createElement('div');
  dialog.className = 'video-modal-dialog';

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'video-modal-close';
  closeButton.setAttribute('aria-label', 'Close video');
  closeButton.innerHTML = '&times;';

  const frame = document.createElement('div');
  frame.className = 'video-modal-frame';

  dialog.append(closeButton, frame);
  root.append(backdrop, dialog);
  document.body.append(root);

  let opener = null;
  const close = () => {
    if (root.hidden) return;
    root.hidden = true;
    document.body.style.overflow = '';
    // Removing the player stops the video.
    frame.replaceChildren();
    opener?.focus?.();
    opener = null;
  };

  closeButton.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  // The close button is the only control outside the player: keep Tab inside.
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' && document.activeElement === closeButton) {
      event.preventDefault();
      frame.querySelector('iframe')?.focus();
    }
  });

  modal = {
    open(link, title, from) {
      const src = playerUrl(link);
      if (!src) return false;
      const iframe = document.createElement('iframe');
      iframe.src = src;
      iframe.title = title || 'Video';
      iframe.allow = 'autoplay; fullscreen; picture-in-picture';
      iframe.allowFullscreen = true;
      frame.replaceChildren(iframe);
      root.setAttribute('aria-label', title || 'Video');
      root.hidden = false;
      document.body.style.overflow = 'hidden';
      opener = from || document.activeElement;
      closeButton.focus();
      return true;
    },
  };
  return modal;
}

/**
 * Plays a YouTube or Vimeo link in the pop-up. False (and nothing opens) when the link
 * is not one, so the caller can let the click go ahead.
 * @param {string} link
 * @param {string} [title] read out for the dialog and the player
 * @param {Element} [from] gets focus back when the pop-up closes
 * @returns {boolean}
 */
export default function openVideoModal(link, title = '', from = null) {
  if (!parseVideoLink(link)) return false;
  return getModal().open(link, title, from);
}
