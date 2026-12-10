/* The page Hero's navy side panel, shared by the Blog Hero and the Resource Hero.

   It shows only when one of its fields is filled, in the editor exactly as on the
   live site. An empty panel used to show an editor-only placeholder; the client
   did not want it there (2026-12-10). Authors add the panel from the block's
   Side Panel tab, which opens when the block itself is selected. */
import { moveInstrumentation } from './scripts.js';
import { applyButtonStyle, markButtonSurface } from './button-utils.js';
import resolveSiteHref from './link-utils.js';

function normalizeText(value) {
  return `${value || ''}`.replace(/\s+/g, ' ').trim();
}

/** Copies an authored field into a new element, keeping its editor binding. */
function fieldElement(tagName, className, field, { html = false } = {}) {
  const value = html ? `${field?.html || ''}`.trim() : normalizeText(field?.value);
  if (!value) return null;
  const element = document.createElement(tagName);
  element.className = className;
  if (html) element.innerHTML = value;
  else element.textContent = value;
  if (field.source) moveInstrumentation(field.source, element);
  return element;
}

function panelLink(className, textField, linkField, style) {
  const href = normalizeText(linkField?.value);
  const label = normalizeText(textField?.value);
  if (!href && !label) return null;
  const anchor = document.createElement('a');
  anchor.className = className;
  anchor.href = href ? resolveSiteHref(href) : '#';
  anchor.textContent = label || 'Learn More';
  applyButtonStyle(anchor, style);
  if (textField?.source) moveInstrumentation(textField.source, anchor);
  else if (linkField?.source) moveInstrumentation(linkField.source, anchor);
  return anchor;
}

/**
 * Builds the side panel, or returns null when no panel field is filled.
 *
 * Text and link fields are `{ value, source }`, rich text `{ html, source }` and
 * the image `{ picture }`, as the block-field-utils readers return them; `source`
 * is the element carrying the editor binding, if any. The classes are
 * `<prefix>-side-panel*`, so each block keeps its own styles.
 *
 * @param {object} panel title, text, primaryText, primaryLink, secondaryText,
 *   secondaryLink, footer, image
 * @param {string} prefix the block's class prefix, e.g. 'blog-hero'
 * @returns {HTMLElement|null}
 */
export default function buildHeroSidePanel(panel, prefix) {
  const cls = (part = '') => `${prefix}-side-panel${part}`;
  const panelEl = document.createElement('aside');
  panelEl.className = cls();

  const picture = panel.image?.picture || null;
  if (picture) {
    const media = document.createElement('div');
    media.className = cls('-image');
    media.append(picture);
    panelEl.append(media);
    panelEl.classList.add('has-panel-image');
  }

  const parts = [
    fieldElement('h2', `${cls('-title')} u-h3`, panel.title),
    fieldElement('div', cls('-text'), panel.text, { html: true }),
  ].filter(Boolean);
  panelEl.append(...parts);

  const primary = panelLink(cls('-btn'), panel.primaryText, panel.primaryLink, 'primary');
  const secondary = panelLink(cls('-btn'), panel.secondaryText, panel.secondaryLink, 'text-link');
  if (primary || secondary) {
    const actions = document.createElement('div');
    actions.className = cls('-actions');
    // The panel is always navy, so its buttons take the dark form.
    markButtonSurface(actions, true);
    actions.append(...[primary, secondary].filter(Boolean));
    panelEl.append(actions);
    parts.push(actions);
  }

  const footer = fieldElement('div', cls('-footer'), panel.footer, { html: true });
  if (footer) {
    panelEl.append(footer);
    parts.push(footer);
  }

  if (parts.length) return panelEl;
  if (picture) {
    // With only an image, the panel is the image (as the field's help text says).
    panelEl.classList.add('is-image-only');
    return panelEl;
  }
  return null;
}
