/**
 * Header AMBER Alert indicator. While the AMBER feed has active alerts, the utility bar's
 * "AMBER Alerts" link, and its copy in the mobile menu, turns into an amber pill with a
 * red count. Nothing changes while the feed loads, when it fails, or when no alert is active.
 *
 * The count is the number of children in the feed: one per card on the AMBER Alerts page.
 * `?amber_preview=sample` counts the backend's sample alert instead, as that page does.
 */
import getSiteSearchConfig from './site-search-config.js';

const CACHE_KEY = 'ncmec-amber-active-count';
// The backend caches the feed for 60s. This spares a visitor's later pages a request.
const CACHE_MS = 2 * 60 * 1000;
const LINK_SELECTOR = '.top-banner-links a, .nav-mobile-meta-links a';
const ACTIVE_CLASS = 'has-active-amber';

function previewCase() {
  return (new URLSearchParams(window.location.search).get('amber_preview') || '').trim();
}

function readCachedCount() {
  try {
    const cached = JSON.parse(window.sessionStorage.getItem(CACHE_KEY) || 'null');
    if (Number.isInteger(cached?.count) && Date.now() - cached.at < CACHE_MS) return cached.count;
  } catch (error) {
    // Storage blocked or unreadable: fetch instead.
  }
  return null;
}

function writeCachedCount(count) {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ count, at: Date.now() }));
  } catch (error) {
    // Storage blocked: the next page fetches again.
  }
}

// A preview payload lists everyone in the alert; the AMBER page shows only the children.
function previewChildCount(payload) {
  const people = Array.isArray(payload?.data) ? payload.data : [];
  const children = people.filter((person) => ['child', 'missingchild'].includes(
    String(person.person_type || person.personType || '').toLowerCase().replace(/[^a-z]/g, ''),
  ));
  return children.length || Math.min(people.length, 1);
}

async function fetchActiveCount(apiBaseUrl, preview) {
  const path = preview
    ? `/api/amber-alerts/preview/${encodeURIComponent(preview === 'samples' ? 'sample' : preview)}`
    : '/api/amber-alerts';
  const response = await fetch(new URL(path, `${apiBaseUrl}/`), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const feed = await response.json();
  // A failed feed is "unknown", never "no active alerts".
  if (Number(feed?.success) !== 1) throw new Error('AMBER feed failed');
  if (!preview) return Array.isArray(feed.data) ? feed.data.length : 0;
  if (preview === 'samples' && Array.isArray(feed.samples) && feed.samples.length) {
    return feed.samples.reduce((total, sample) => total + previewChildCount(sample), 0);
  }
  return previewChildCount(feed);
}

// Matched by address, so the Spanish header's label works too.
function isAmberLink(link) {
  try {
    return /\/amber-alerts\/?$/i.test(new URL(link.href, window.location.href).pathname);
  } catch (error) {
    return false;
  }
}

function markLink(link, count) {
  if (link.classList.contains(ACTIVE_CLASS)) return;
  link.classList.add(ACTIVE_CLASS);

  const badge = document.createElement('span');
  badge.className = 'amber-alert-count';
  badge.setAttribute('aria-hidden', 'true');
  badge.textContent = count > 99 ? '99+' : String(count);

  const spoken = document.createElement('span');
  spoken.className = 'u-sr-only';
  const spanish = document.documentElement.lang.toLowerCase().startsWith('es');
  spoken.textContent = spanish ? ` (${count} activas)` : ` (${count} active)`;

  link.append(badge, spoken);
}

/**
 * Marks the header's AMBER Alerts links when alerts are active.
 * @param {Element} root the header block, after its utility bar and mobile menu are built
 */
export default async function showActiveAmberAlerts(root) {
  const links = [...(root?.querySelectorAll(LINK_SELECTOR) || [])].filter(isAmberLink);
  if (!links.length) return;

  const preview = previewCase();
  let count = preview ? null : readCachedCount();
  if (count === null) {
    try {
      count = await fetchActiveCount(getSiteSearchConfig().apiBaseUrl, preview);
    } catch (error) {
      return;
    }
    if (!preview) writeCachedCount(count);
  }

  if (count > 0) links.forEach((link) => markLink(link, count));
}
