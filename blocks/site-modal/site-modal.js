/* Site Modal: one site-wide pop-up, authored on the Site Messages page
   (/fragments/site-messages). On that page this block is a preview with its status and an
   "Open as a pop-up" button. On every other page scripts/site-messages.js reads these
   same rows and, when one is due, imports this file and calls openSiteModal(). */
import { moveInstrumentation } from '../../scripts/scripts.js';
import { setItemLabel } from '../../scripts/block-field-utils.js';
import { applyButtonStyle, markButtonSurface } from '../../scripts/button-utils.js';
import resolveSiteHref from '../../scripts/link-utils.js';
import { isDarkBackground, readModal } from '../../scripts/site-messages.js';
import { buildMessageInfo, loadPreviewStyles } from '../../scripts/site-message-preview.js';

let headingSeq = 0;

/* A button with a label but no link just closes the pop-up ("No thanks"). */
function buildLink(text, href, style, className) {
  if (!text && !href) return null;
  const control = document.createElement(href ? 'a' : 'button');
  control.className = className;
  if (href) control.href = resolveSiteHref(href);
  else {
    control.type = 'button';
    control.dataset.siteModalDismiss = '';
  }
  control.textContent = text || 'Learn More';
  applyButtonStyle(control, style);
  return control;
}

/**
 * The pop-up's content: image, heading, text and buttons on the chosen background.
 * @param {object} modal from readModal
 * @returns {HTMLElement}
 */
export function buildModalCard(modal) {
  const card = document.createElement('div');
  card.className = `site-modal-card ${modal.background || 'bg-blue-dark'}`;

  if (modal.pictureHtml) {
    const media = document.createElement('div');
    media.className = 'site-modal-image';
    media.innerHTML = modal.pictureHtml;
    card.append(media);
  }

  const body = document.createElement('div');
  body.className = 'site-modal-body';
  if (modal.heading) {
    const heading = document.createElement('h2');
    headingSeq += 1;
    heading.id = `site-modal-heading-${headingSeq}`;
    heading.className = 'site-modal-heading u-h4';
    heading.textContent = modal.heading;
    body.append(heading);
  }
  if (modal.textHtml) {
    const text = document.createElement('div');
    text.className = 'site-modal-text';
    text.innerHTML = modal.textHtml;
    body.append(text);
  }
  if (body.childNodes.length) card.append(body);

  const primary = buildLink(modal.buttonText, modal.buttonLink, 'primary', 'site-modal-button');
  const secondary = buildLink(modal.secondaryText, modal.secondaryLink, 'text-link', 'site-modal-button');
  if (primary || secondary) {
    const actions = document.createElement('div');
    actions.className = 'site-modal-actions';
    markButtonSurface(actions, isDarkBackground(modal.background));
    actions.append(...[primary, secondary].filter(Boolean));
    card.append(actions);
  }

  return card;
}

/**
 * Opens the pop-up as a modal <dialog>: the browser keeps focus inside it, Esc closes it,
 * and the page behind cannot be clicked or read by a screen reader until it closes. Focus
 * goes back where it was.
 * @param {object} modal from readModal
 * @param {{ trackEvent?: Function }} [options]
 */
export function openSiteModal(modal, { trackEvent = () => {} } = {}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'site-modal-dialog';

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'site-modal-close';
  close.setAttribute('aria-label', 'Close');
  close.innerHTML = '<span aria-hidden="true">&times;</span>';

  const card = buildModalCard(modal);
  const heading = card.querySelector('.site-modal-heading');
  if (heading) dialog.setAttribute('aria-labelledby', heading.id);
  else dialog.setAttribute('aria-label', modal.name || 'Announcement');

  dialog.append(close, card);
  document.body.append(dialog);

  const label = modal.name || modal.id;
  const previousOverflow = document.documentElement.style.overflow;
  let closedBy = 'close_button';
  const shut = (how) => {
    closedBy = how;
    if (dialog.open) dialog.close();
  };

  close.addEventListener('click', () => shut('close_button'));
  card.querySelectorAll('[data-site-modal-dismiss]').forEach((button) => {
    button.addEventListener('click', () => shut('dismiss_button'));
  });
  // A click on the dimmed backdrop lands on the <dialog> itself, never on the card.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) shut('backdrop');
  });
  dialog.addEventListener('cancel', () => { closedBy = 'escape'; });
  dialog.addEventListener('close', () => {
    document.documentElement.style.overflow = previousOverflow;
    dialog.remove();
    if (closedBy !== 'link') trackEvent('site_modal_close', { message: label, method: closedBy });
  });

  card.querySelectorAll('a[href]').forEach((anchor) => {
    anchor.addEventListener('click', () => {
      trackEvent('site_modal_click', { message: label, link_text: anchor.textContent.trim() });
      // Close first: a donate link opens the Classy checkout, which must not open under
      // this dialog (a modal dialog sits above everything else on the page).
      shut('link');
    });
  });

  import('../../scripts/classy-donate.js')
    .then(({ decorateDonateLinks }) => decorateDonateLinks(card))
    .catch(() => {});

  document.documentElement.style.overflow = 'hidden';
  dialog.showModal();
  trackEvent('site_modal_view', { message: label });
  return dialog;
}

export default async function decorate(block) {
  const { modal, fields } = readModal(block);
  const stylesReady = loadPreviewStyles();

  const info = buildMessageInfo(modal, 'Site Modal');
  const hasContent = Boolean(
    modal.heading || modal.textHtml || modal.pictureHtml || modal.buttonText,
  );

  const preview = document.createElement('div');
  preview.className = 'site-message-preview site-modal-preview';

  if (hasContent) {
    const card = buildModalCard(modal);
    // In the editor, keep the text editable in place.
    [['heading', '.site-modal-heading'], ['text', '.site-modal-text']].forEach(([name, selector]) => {
      const target = card.querySelector(selector);
      if (fields[name].source && target) moveInstrumentation(fields[name].source, target);
    });
    card.querySelectorAll('a[href]').forEach((anchor) => anchor.addEventListener('click', (event) => event.preventDefault()));
    preview.append(card);

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'site-message-info-open';
    open.textContent = 'Open as a pop-up';
    applyButtonStyle(open, 'secondary');
    open.addEventListener('click', () => openSiteModal(modal));
    info.append(open);
  } else {
    const empty = document.createElement('p');
    empty.className = 'site-message-preview-empty';
    empty.textContent = 'Add a Heading, Text or Image in the Content tab to see the pop-up here.';
    preview.append(empty);
  }

  setItemLabel(block, [modal.name && `Site Modal: ${modal.name}`]);
  await stylesReady;
  block.replaceChildren(info, preview);
}
