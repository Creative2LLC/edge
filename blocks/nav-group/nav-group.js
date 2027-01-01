import { setItemLabel } from '../../scripts/block-field-utils.js';

// The header reads this block (blocks/header/nav-blocks.js). Here the group and its links
// only get readable names in the editor's content tree; the markup is left as it is.
// Page-picker links carry no data-aue-prop, so the link's own text (its path) stands in.
export default function decorate(block) {
  const groupCell = block.querySelector(':scope > div:first-child:not([data-aue-resource])');
  const heading = groupCell?.querySelector('[data-aue-prop="group_heading"]')?.textContent || '';
  const page = groupCell?.querySelector('a')?.textContent || '';
  setItemLabel(block, [heading ? `Group: ${heading}` : '', page ? `Group: ${page}` : '']);

  block.querySelectorAll(':scope > div[data-aue-resource]').forEach((item) => {
    const label = item.querySelector('[data-aue-prop="label"]')?.textContent || '';
    setItemLabel(item, [label, item.querySelector('a')?.textContent || '']);
  });
}
