import { readTextField } from '../../scripts/block-field-utils.js';
import { stickyHeaderBottom, whenHeaderLoaded } from '../../scripts/tab-link-scroll.js';

const DEFAULT_LINKS = [
  'Overview|#overview',
  'Reports|#reports',
  'Report Response|#report-response',
  'Geography|#geography',
  'Downloads|#downloads',
  'Archives|#archives',
];

function normalizeText(value) {
  return String(value || '').trim();
}

function normalizeLines(value) {
  return String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function createLinkEntry(label, href) {
  const normalizedLabel = normalizeText(label);
  const normalizedHref = normalizeText(href);
  if (!normalizedLabel || !normalizedHref) return null;

  return { label: normalizedLabel, href: normalizedHref };
}

function parseLinkPairs(value) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const entries = [];
  const linkPattern = /(.+?)[|,]([^\s|,]+)(?=\s+[^|,]+[|,]|$)/g;
  let match = linkPattern.exec(normalized);

  while (match) {
    const entry = createLinkEntry(match[1], match[2]);
    if (entry) entries.push(entry);
    match = linkPattern.exec(normalized);
  }

  return entries;
}

function parseLinks(value) {
  const lines = normalizeLines(value);
  const source = lines.length ? lines : DEFAULT_LINKS;
  const links = source.flatMap(parseLinkPairs);

  return links.length ? links : DEFAULT_LINKS.flatMap(parseLinkPairs);
}

function readField(block, name, rowIndex, labels = []) {
  const field = readTextField(block, name, {
    rowIndex,
    labels,
  });

  return field.value;
}

function sectionForHref(href) {
  if (!href.startsWith('#')) return null;
  try {
    return document.getElementById(decodeURIComponent(href.slice(1)));
  } catch (e) {
    return null;
  }
}

/** Where the header ends: the nav pins here. --nav-height until the header has loaded. */
function headerBottom() {
  const measured = Math.round(stickyHeaderBottom());
  if (measured > 0) return measured;
  return parseInt(
    getComputedStyle(document.documentElement).getPropertyValue('--nav-height') || '64',
    10,
  );
}

function getScrollOffset() {
  const sectionNav = document.querySelector('.report-section-nav');
  const sectionNavHeight = sectionNav ? sectionNav.offsetHeight : 0;
  return headerBottom() + sectionNavHeight + 24;
}

/**
 * Pin the nav just below the header, not at a fixed 64px. On wide screens the header is the
 * utility strip plus a bar that grows once the page scrolls (153px in all), and a 64px pin
 * left the nav hidden behind it. The header loads after the page's blocks and changes height
 * when it goes sticky or changes breakpoint, so the offset is re-measured whenever it might
 * have moved. Not while a mega menu is open: its panel is not part of the resting bar. (The
 * header's <nav> itself is always aria-expanded on desktop, so that is not the test; the
 * full-screen phone menu is left out by stickyHeaderBottom, which only counts bars.)
 */
function pinBelowHeader(block) {
  const host = block.closest('.section') || block;
  let queued = false;
  const update = () => {
    queued = false;
    if (document.querySelector('header .nav-sections [aria-expanded="true"]')) return;
    host.style.setProperty('--report-section-nav-top', `${headerBottom()}px`);
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };

  update();
  window.addEventListener('resize', queue);
  whenHeaderLoaded(() => {
    queue();
    const header = document.querySelector('header');
    if (!header) return;
    new MutationObserver(queue).observe(header, {
      attributes: true,
      attributeFilter: ['class', 'aria-expanded'],
      subtree: true,
    });
    if ('ResizeObserver' in window) new ResizeObserver(queue).observe(header);
  });
}

function onScrollSettled(callback) {
  if ('onscrollend' in window) window.addEventListener('scrollend', callback, { once: true });
  else window.setTimeout(callback, 800);
}

function smoothScrollTo(target) {
  const landing = () => target.getBoundingClientRect().top + window.scrollY - getScrollOffset();
  window.scrollTo({ top: landing(), behavior: 'smooth' });

  // The page moves under the scroll: the header grows when it goes sticky, and sections
  // above the target finish loading or revealing. Once the scroll settles, take up the slack
  // so the heading lands just below the nav. A large drift means the visitor scrolled away
  // themselves, so leave that alone.
  const settle = (round) => {
    const drift = landing() - window.scrollY;
    if (Math.abs(drift) <= 2 || Math.abs(drift) > 1200) return;
    window.scrollBy({ top: drift, behavior: 'smooth' });
    if (round < 2) onScrollSettled(() => settle(round + 1));
  };
  onScrollSettled(() => settle(1));
}

function syncActiveLink(nav, links, select) {
  const sectionEntries = links
    .map((link) => ({
      link,
      section: sectionForHref(link.getAttribute('href') || ''),
    }))
    .filter((entry) => entry.section);

  if (!sectionEntries.length || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver((entries) => {
    const visible = entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => Math.abs(a.boundingClientRect.top) - Math.abs(b.boundingClientRect.top))[0];
    if (!visible) return;

    sectionEntries.forEach(({ link, section }) => {
      const isActive = section === visible.target;
      link.classList.toggle('is-active', isActive);
      if (isActive) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
      if (isActive) select.value = link.getAttribute('href') || '';
    });
  }, {
    rootMargin: '-30% 0px -55% 0px',
    threshold: [0, 0.2, 0.6],
  });

  sectionEntries.forEach(({ section }) => observer.observe(section));
  nav.dataset.observing = 'true';
}

export default function decorate(block) {
  const label = readField(block, 'label', 0, ['label']) || 'Report sections';
  const linksValue = readField(block, 'links', 1, ['links', 'items']);
  const links = parseLinks(linksValue);

  const nav = document.createElement('nav');
  nav.className = 'report-section-nav-inner';
  nav.setAttribute('aria-label', label);

  const list = document.createElement('ul');
  list.className = 'report-section-nav-list';

  const select = document.createElement('select');
  select.className = 'report-section-nav-select';
  select.setAttribute('aria-label', label);

  links.forEach((entry) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = entry.href;
    link.textContent = entry.label;
    link.className = 'report-section-nav-link';

    if (entry.href.startsWith('#')) {
      link.addEventListener('click', (e) => {
        const target = sectionForHref(entry.href);
        if (!target) return;
        e.preventDefault();
        smoothScrollTo(target);
        window.history.pushState(null, '', entry.href);
      });
    }

    item.append(link);
    list.append(item);

    const option = document.createElement('option');
    option.value = entry.href;
    option.textContent = entry.label;
    select.append(option);
  });

  select.addEventListener('change', () => {
    const href = select.value;
    const target = sectionForHref(href);
    if (target) {
      smoothScrollTo(target);
      window.history.pushState(null, '', href);
      return;
    }
    window.location.assign(href);
  });

  const currentHash = window.location.hash;
  if ([...select.options].some((option) => option.value === currentHash)) {
    select.value = currentHash;
  }

  nav.append(list, select);
  block.replaceChildren(nav);
  pinBelowHeader(block);
  syncActiveLink(nav, [...nav.querySelectorAll('a[href^="#"]')], select);
}
