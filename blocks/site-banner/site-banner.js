/* Site Banner: one site-wide announcement bar, authored on the Site Messages page
   (/fragments/site-messages). On that page this block is a preview with its status; the
   live bar above every page's header is placed by scripts/site-messages.js, which reads
   these same rows. */
import { moveInstrumentation } from '../../scripts/scripts.js';
import { setItemLabel } from '../../scripts/block-field-utils.js';
import { buildBannerBar, readBanner } from '../../scripts/site-messages.js';
import { buildMessageInfo, loadPreviewStyles } from '../../scripts/site-message-preview.js';

export default async function decorate(block) {
  const { banner, fields } = readBanner(block);
  const stylesReady = loadPreviewStyles();

  const bar = buildBannerBar(banner, { preview: true });
  // In the editor, keep the text editable in place.
  [['heading', '.site-banner-bar-heading'], ['text', '.site-banner-bar-text']].forEach(([name, selector]) => {
    const target = bar.querySelector(selector);
    if (fields[name].source && target) moveInstrumentation(fields[name].source, target);
  });
  // The preview is not a live link.
  bar.querySelectorAll('a[href]').forEach((anchor) => anchor.addEventListener('click', (event) => event.preventDefault()));

  const preview = document.createElement('div');
  preview.className = 'site-message-preview site-banner-preview';
  if (banner.heading || banner.textHtml || banner.pictureHtml) {
    preview.append(bar);
  } else {
    const empty = document.createElement('p');
    empty.className = 'site-message-preview-empty';
    empty.textContent = 'Add a Heading or Text in the Content tab to see the banner here.';
    preview.append(empty);
  }

  setItemLabel(block, [banner.name && `Site Banner: ${banner.name}`]);
  await stylesReady;
  block.replaceChildren(buildMessageInfo(banner, 'Site Banner'), preview);
}
