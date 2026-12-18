/*
 * A page opened at /page#some-tab, where a Tabs or Image Tabs block has a tab with that
 * id: put the block's tab row just below the sticky header. Shared by both tab blocks.
 *
 * The browser's own jump to the #id happens before the header exists and before later
 * sections, images and (in the Universal Editor) the editor's own markup have loaded, so
 * the row then drifts: down to the bottom of the screen, or back up to the page top. This
 * waits for the header, scrolls, then holds the row in place while the page settles.
 */

const GAP = 24;
const HOLD_MS = 4000;
const HEADER_WAIT_MS = 5000;

/** How far down the page the sticky header reaches right now. */
export function stickyHeaderBottom() {
  const header = document.querySelector('header');
  if (!header) return 0;
  return [header, ...header.querySelectorAll('*')].reduce((bottom, el) => {
    const { position } = getComputedStyle(el);
    if (position !== 'fixed' && position !== 'sticky') return bottom;
    const rect = el.getBoundingClientRect();
    // Bars stacked at the top of the screen (a utility strip over the nav), not an open menu.
    const onTopBand = rect.height > 0 && rect.bottom > 0
      && rect.top < window.innerHeight / 3 && rect.bottom < window.innerHeight / 2;
    return onTopBand ? Math.max(bottom, rect.bottom) : bottom;
  }, 0);
}

/** The header loads after the page's blocks; wait for it (5 seconds at most). */
export function whenHeaderLoaded(callback, waited = 0) {
  const header = document.querySelector('header');
  const loaded = !header || header.dataset.headerLoading === 'false'
    || header.querySelector('.header[data-block-status="loaded"]');
  if (loaded || waited >= HEADER_WAIT_MS) callback();
  else setTimeout(() => whenHeaderLoaded(callback, waited + 100), 100);
}

let revealed = false;

/**
 * Brings the tab row holding the tab with this id just below the header. Once per page:
 * the editor decorates a block again on every edit, and must not jump each time. Stops as
 * soon as the reader scrolls, taps or types.
 */
export function revealTabOnLoad(tabId) {
  if (revealed || !tabId) return;
  revealed = true;

  let stopped = false;
  const stop = () => { stopped = true; };
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  events.forEach((type) => window.addEventListener(type, stop, { once: true, passive: true }));
  const finish = () => events.forEach((type) => window.removeEventListener(type, stop));

  // Looked up each time: the editor may have rebuilt the block since.
  const tabRow = () => {
    const tab = document.getElementById(tabId);
    return tab?.isConnected ? (tab.closest('[role="tablist"]') || tab) : null;
  };

  whenHeaderLoaded(() => {
    const start = performance.now();
    const hold = () => {
      const row = tabRow();
      if (stopped || !row || performance.now() - start > HOLD_MS) {
        finish();
        return;
      }
      const offBy = row.getBoundingClientRect().top - (stickyHeaderBottom() + GAP);
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const target = Math.min(Math.max(0, window.scrollY + offBy), Math.max(0, maxScroll));
      if (Math.abs(target - window.scrollY) > 1) {
        window.scrollTo({ top: target, behavior: 'instant' });
      }
      requestAnimationFrame(hold);
    };
    requestAnimationFrame(hold);
  });
}
