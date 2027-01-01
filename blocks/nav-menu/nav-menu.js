import { setItemLabel } from '../../scripts/block-field-utils.js';

// The header reads this block (blocks/header/nav-blocks.js). Here it only gets a readable
// name in the editor's content tree; the markup the header reads is left as it is.
export default function decorate(block) {
  const label = block.querySelector('[data-aue-prop="menu_label"]')?.textContent || '';
  const page = block.querySelector('[data-aue-prop="menu_link"]')?.textContent || '';
  setItemLabel(block, [label ? `Menu: ${label}` : '', page ? `Menu: ${page}` : '']);
}
