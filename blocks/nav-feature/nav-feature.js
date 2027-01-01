import { setItemLabel } from '../../scripts/block-field-utils.js';

// The header reads this block (blocks/header/nav-blocks.js). Here it only gets a readable
// name in the editor's content tree; the markup the header reads is left as it is.
export default function decorate(block) {
  const title = block.querySelector('[data-richtext-prop="content"] > :first-child, [data-aue-prop="content"] > :first-child')?.textContent || '';
  setItemLabel(block, [title ? `Feature: ${title}` : '']);
}
