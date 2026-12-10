/* What the Site Banner and Site Modal blocks show on the Site Messages page itself: a strip
   that says whether the message is live, when and where it shows, above a preview of it.
   The live site never renders these blocks in place; scripts/site-messages.js reads them. */
import { loadCSS } from './aem.js';
import { scheduleState } from './site-messages.js';

const TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/New_York',
});

const FREQUENCY_LABELS = {
  'frequency-session': 'Once per visit',
  'frequency-always': 'On every page view',
  'frequency-day': 'At most once a day',
  'frequency-week': 'At most once a week',
  'frequency-once': 'Only once per visitor',
};

function formatWhen(ms) {
  return `${TIME_FORMAT.format(new Date(ms))} ET`;
}

function statusLabel(message) {
  const state = scheduleState(message);
  if (state === 'off') return { state, text: 'Off' };
  if (state === 'scheduled') return { state, text: `Scheduled: starts ${formatWhen(message.start)}` };
  if (state === 'ended') return { state, text: `Ended ${formatWhen(message.end)}` };
  return { state, text: message.end ? `Live until ${formatWhen(message.end)}` : 'Live' };
}

function placementLabel(message) {
  const list = message.pages.join(', ');
  switch (message.showOn) {
    case 'show-home':
      return 'Shows on: the home page';
    case 'show-only':
      return list ? `Shows on: ${list}` : 'Shows on: no pages yet (add them in Pages)';
    case 'show-except':
      return list ? `Shows on: every page except ${list}` : 'Shows on: every page';
    default:
      return 'Shows on: every page';
  }
}

export function loadPreviewStyles() {
  return loadCSS(`${window.hlx?.codeBasePath || ''}/styles/site-message-preview.css`);
}

/**
 * The strip above a preview.
 * @param {object} message from readBanner or readModal
 * @param {string} kindLabel 'Site Banner' or 'Site Modal'
 * @returns {HTMLElement}
 */
export function buildMessageInfo(message, kindLabel) {
  const info = document.createElement('div');
  info.className = 'site-message-info';

  const title = document.createElement('p');
  title.className = 'site-message-info-title';
  const kind = document.createElement('span');
  kind.className = 'site-message-info-kind';
  kind.textContent = kindLabel;
  const name = document.createElement('span');
  name.className = 'site-message-info-name';
  name.textContent = message.name || 'Untitled (add a Name)';
  title.append(kind, name);

  const { state, text } = statusLabel(message);
  const status = document.createElement('span');
  status.className = `site-message-info-status is-${state}`;
  status.textContent = text;
  title.append(status);
  info.append(title);

  const details = [placementLabel(message)];
  if (message.kind === 'banner') {
    details.push(message.closable ? 'Visitors can close it' : 'Visitors cannot close it');
    details.push(message.link && !message.linkText
      ? 'The whole banner is a link, so clicking it can\'t open the pop-up'
      : 'Clicking it opens the live pop-up (links in it still go to their pages)');
  } else if (message.bannerClickOnly) {
    details.push('Opens only when a visitor clicks the banner, never by itself');
  } else {
    const delay = message.delaySeconds ? `, ${message.delaySeconds} seconds after the page loads` : ', as soon as the page loads';
    details.push(`${FREQUENCY_LABELS[message.frequency] || FREQUENCY_LABELS['frequency-session']}${delay}`);
    details.push('Clicking the banner also opens it');
  }
  details.push(`If more than one ${message.kind === 'banner' ? 'banner' : 'pop-up'} is live on a page, only the top one shows.`);

  const list = document.createElement('ul');
  list.className = 'site-message-info-details';
  details.forEach((detail) => {
    const item = document.createElement('li');
    item.textContent = detail;
    list.append(item);
  });
  info.append(list);

  return info;
}
