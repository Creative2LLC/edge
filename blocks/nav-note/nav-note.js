import { setItemLabel } from '../../scripts/block-field-utils.js';

// The header reads this block (blocks/header/nav-blocks.js). Here it only gets a readable
// name in the editor's content tree; the markup the header reads is left as it is.
export default function decorate(block) {
  const text = block.querySelector('[data-richtext-prop="content"], [data-aue-prop="content"]')?.textContent || '';
  setItemLabel(block, [text ? `Note: ${text}` : '']);
}
