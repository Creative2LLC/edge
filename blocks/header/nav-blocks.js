/**
 * Reads the nav page's Nav Menu, Nav Group, Nav Feature and Nav Note blocks into the menu
 * data header.js already turns into the mega menu and the mobile menu (buildMegaNavList).
 *
 * A Nav Menu block starts a menu; every Nav Group, Feature and Note after it, in page order,
 * belongs to it. Authors are asked for one section per menu, which gives the content tree
 * menu > group > link, but a page with several menus in one section reads the same.
 *
 * Only loaded when the nav page uses these blocks: the Mega Nav blocks never reach here.
 *
 * Labels left blank take the linked page's title from the site index, so a page renamed
 * in AEM renames its menu entry. A group set to list child pages adds the heading page's
 * published children from the same index. The index is cached in localStorage, so only the
 * first page view of a visit waits for it, and then no longer than NAV_INDEX_WAIT_MS.
 */

const NAV_INDEX_KEY = 'ncmec.navIndex.v1';
const NAV_INDEX_TTL_MS = 15 * 60 * 1000;
const NAV_INDEX_WAIT_MS = 1500;
const CHILD_PAGES = 'child-pages';
const COLUMN_VALUES = ['1', '2', '3'];
const SOURCE_VALUES = [CHILD_PAGES, 'picked-links'];

const textOf = (element) => element?.textContent?.replace(/\s+/g, ' ').trim() || '';

// A page-picker field is published as a link whose text is the path itself.
const isPathText = (text) => /^(\/|https?:)/i.test(text);

/** The site path a link points to, as the index lists it, or '' for another site. */
export function navPagePath(href) {
  if (!href) return '';
  try {
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return '';
    const path = url.pathname
      .replace(/^\/content\/edge(?=\/|$)/, '')
      .replace(/\.html?$/i, '')
      .replace(/\/index$/, '')
      .replace(/\/+$/, '');
    return path || '/';
  } catch {
    return '';
  }
}

function titleFromPath(href) {
  const path = navPagePath(href) || href || '';
  const slug = path.split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
  return slug
    .replace(/\.(html|htm)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

async function fetchNavIndex() {
  const response = await fetch('/query-index.json?limit=5000');
  if (!response.ok) return null;
  const json = await response.json();
  return (json.data || []).map(({ path, title, robots }) => ({
    path,
    title: title || '',
    hidden: /noindex/i.test(robots || ''),
  }));
}

function loadNavIndex() {
  let cached = null;
  try {
    const stored = JSON.parse(window.localStorage.getItem(NAV_INDEX_KEY) || 'null');
    if (Array.isArray(stored?.pages)) cached = stored;
  } catch {
    cached = null;
  }

  const fresh = cached && Date.now() - cached.savedAt < NAV_INDEX_TTL_MS;
  const request = fresh ? null : fetchNavIndex()
    .then((pages) => {
      if (pages) {
        try {
          window.localStorage.setItem(
            NAV_INDEX_KEY,
            JSON.stringify({ savedAt: Date.now(), pages }),
          );
        } catch {
          // Storage full or blocked: the menu still works, it just fetches again.
        }
      }
      return pages;
    })
    .catch(() => null);

  // A stale copy is used now and replaced in the background.
  if (cached) return Promise.resolve(cached.pages);
  return Promise.race([
    request,
    new Promise((resolve) => { setTimeout(() => resolve(null), NAV_INDEX_WAIT_MS); }),
  ]);
}

// One reader for published pages and the editor: the markup has the same shape in both
// (checked against AEM's own output, 2027-01-01), and the editor marks text fields with
// data-aue-prop but not page-picker links, so the shape is what is read. Block fields are
// one row each in model order, empty ones included; fields named group_, menu_ or cta_
// share one cell, a paragraph each; an item is a row with a cell per field; a page-picker
// link's text is its path; a one-paragraph rich text field loses its <p>.
const rowsOf = (block) => [...block.querySelectorAll(':scope > div')];
const propOf = (element) => element?.dataset?.aueProp || element?.dataset?.richtextProp || '';

/** The parts of a grouped cell: each field is its own paragraph, or the cell is one field. */
function partsOf(cell) {
  const parts = [...cell.querySelectorAll(':scope > p, :scope > div')];
  return parts.length ? parts : [cell];
}

function linkOf(element) {
  const anchor = element?.tagName === 'A' ? element : element?.querySelector('a');
  return anchor?.getAttribute('href') ? anchor.href : '';
}

function readNavMenu(block) {
  let label = '';
  let href = '';
  rowsOf(block).forEach((row) => [...row.children].forEach((cell) => {
    partsOf(cell).forEach((part) => {
      const link = linkOf(part);
      if (link) href = href || link;
      else label = label || textOf(part);
    });
  }));
  return { label, href };
}

function readGroupLink(row) {
  let label = '';
  let href = '';
  [...row.children].forEach((cell) => {
    const link = linkOf(cell);
    if (link) href = href || link;
    else label = label || textOf(cell);
  });
  return { label, href };
}

function readNavGroup(block) {
  const group = {
    heading: '',
    href: '',
    column: '1',
    source: 'picked-links',
    description: '',
    links: [],
  };

  // Row 1: the group_ fields, told apart by name in the editor and by shape when
  // published (a link, a column number, a source value, else the heading).
  const [first, ...rest] = rowsOf(block);
  const firstIsGroup = first && !first.hasAttribute('data-aue-resource') && first.children.length < 2;
  if (firstIsGroup) {
    partsOf(first.children[0] || first).forEach((part) => {
      const prop = propOf(part);
      const text = textOf(part);
      const link = linkOf(part);
      if (prop === 'group_heading') group.heading = text;
      else if (link) group.href = group.href || link;
      else if (prop === 'group_column' || COLUMN_VALUES.includes(text)) group.column = text || group.column;
      else if (prop === 'group_source' || SOURCE_VALUES.includes(text)) group.source = text || group.source;
      else if (text && !group.heading) group.heading = text;
    });
  }

  // Then the description row (plain text, no link), then one row per Nav Link.
  let descriptionSeen = false;
  (firstIsGroup ? rest : rowsOf(block)).forEach((row) => {
    const isItem = row.hasAttribute('data-aue-resource') || !!row.querySelector('a[href]');
    if (!isItem && !descriptionSeen && !group.links.length && row.children.length < 2) {
      descriptionSeen = true;
      group.description = textOf(row);
      return;
    }
    group.links.push(readGroupLink(row));
  });

  group.links = group.links.filter((link) => link.href);
  return group;
}

function readNavFeature(block) {
  const feature = {
    eyebrow: '',
    image: null,
    title: '',
    titleHref: '',
    description: '',
    cta: null,
  };

  const readImage = (cell) => {
    const picture = cell?.querySelector('picture, img');
    if (picture) feature.image = feature.image || picture.cloneNode(true);
  };
  const readContent = (cell) => {
    const blocks = [...cell.querySelectorAll(':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')];
    const [titleEl, ...restEls] = blocks.length ? blocks : [cell];
    feature.title = textOf(titleEl);
    feature.titleHref = linkOf(titleEl);
    feature.description = restEls.map(textOf).filter(Boolean).join(' ');
  };
  const readCta = (cell) => {
    const href = linkOf(cell);
    const label = partsOf(cell).filter((part) => !part.querySelector('a')).map(textOf).join(' ');
    if (href || label) feature.cta = { label, href };
  };

  const cells = rowsOf(block).map((row) => row.children[0] || row);
  if (cells.length === 4) {
    // image, small heading, text, button: in model order.
    const [image, eyebrow, content, cta] = cells;
    readImage(image);
    feature.eyebrow = textOf(eyebrow);
    if (textOf(content)) readContent(content);
    readCta(cta);
    return feature;
  }

  // Fewer rows than fields: tell them apart by shape.
  cells.forEach((cell) => {
    if (cell.querySelector('picture, img')) readImage(cell);
    else if ([...cell.querySelectorAll('a[href]')].some((a) => isPathText(textOf(a)))) readCta(cell);
    else if (cell.querySelector(':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4')) readContent(cell);
    else if (textOf(cell)) feature.eyebrow = feature.eyebrow || textOf(cell);
  });
  return feature;
}

function readNavNote(block) {
  const cell = rowsOf(block)[0]?.children[0];
  return cell?.innerHTML.trim() || '';
}

function emptyMenu(label, href) {
  return {
    menu: label,
    menuLink: href,
    columns: new Map(),
    columnOrder: [],
    featured: [],
    footer: [],
  };
}

/**
 * Reads the nav blocks into menus for buildMegaNavList: a Map of menu label to
 * { menu, menuLink, columns, columnOrder, featured, footer }.
 */
export default async function readNavMenus(blocks) {
  const parsed = [];
  let current = null;
  blocks.forEach((block) => {
    if (block.classList.contains('nav-menu')) {
      current = {
        ...readNavMenu(block), groups: [], features: [], notes: [],
      };
      parsed.push(current);
      return;
    }
    if (!current) return;
    if (block.classList.contains('nav-group')) current.groups.push(readNavGroup(block));
    else if (block.classList.contains('nav-feature')) current.features.push(readNavFeature(block));
    else if (block.classList.contains('nav-note')) current.notes.push(readNavNote(block));
  });

  const needsIndex = parsed.some((menu) => !menu.label || menu.groups.some((group) => (
    (!group.heading && group.href)
    || group.source === CHILD_PAGES
    || group.links.some((link) => !link.label)
  )));
  const pages = needsIndex ? await loadNavIndex() : null;
  const byPath = new Map((pages || []).map((page) => [page.path, page]));

  const titleFor = (label, href) => {
    if (label && !isPathText(label)) return label;
    return byPath.get(navPagePath(href))?.title || titleFromPath(href) || label;
  };

  const childPagesOf = (href, skip) => {
    const parent = navPagePath(href);
    if (!parent || !pages) return [];
    const prefix = parent === '/' ? '/' : `${parent}/`;
    return pages
      .filter((page) => page.path.startsWith(prefix)
        && !page.path.slice(prefix.length).includes('/')
        && page.path !== parent
        && !page.hidden
        && !skip.has(page.path))
      .sort((a, b) => (a.title || a.path).localeCompare(b.title || b.path))
      .map((page) => ({ label: page.title || titleFromPath(page.path), href: page.path }));
  };

  const menus = new Map();
  parsed.forEach((source) => {
    const label = titleFor(source.label, source.href);
    if (!label) return;
    const menu = menus.get(label) || emptyMenu(label, source.href);
    menus.set(label, menu);

    source.groups.forEach((group) => {
      const column = COLUMN_VALUES.includes(group.column) ? group.column : '1';
      if (!menu.columns.has(column)) {
        menu.columns.set(column, []);
        menu.columnOrder.push(column);
        menu.columnOrder.sort();
      }

      const links = group.links.map((link) => ({
        label: titleFor(link.label, link.href),
        href: link.href,
        children: [],
      }));
      if (group.source === CHILD_PAGES && group.href) {
        const skip = new Set(links.map((link) => navPagePath(link.href)));
        childPagesOf(group.href, skip)
          .forEach((page) => links.push({ ...page, children: [] }));
      }

      const heading = group.heading || (group.href ? titleFor('', group.href) : '');
      // A heading with no page and no links is the small label over a column.
      const labelOnly = heading && !group.href && !links.length && !group.description;
      menu.columns.get(column).push({
        title: labelOnly ? '' : heading,
        link: group.href,
        description: group.description,
        sublinks: [],
        image: null,
        button: null,
        label: labelOnly ? heading : '',
        nestedLinks: links,
      });
    });

    source.features.forEach((feature) => {
      menu.featured.push({
        label: feature.eyebrow,
        image: feature.image,
        title: feature.title,
        link: feature.titleHref,
        description: feature.description,
        button: feature.cta ? {
          label: feature.cta.label || titleFor('', feature.cta.href),
          href: feature.cta.href,
        } : null,
      });
    });

    source.notes.filter(Boolean).forEach((footerHtml) => {
      menu.footer.push({ footerHtml, title: '', description: '' });
    });
  });

  return menus;
}
