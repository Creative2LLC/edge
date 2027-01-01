import { setItemLabel } from '../../scripts/block-field-utils.js';

const ownText = (scope, name) => [...scope.querySelectorAll(`[data-aue-prop="${name}"]`)]
  .find((element) => element.closest('[data-aue-resource]') === scope)?.textContent || '';

// The header reads this block (blocks/header/nav-blocks.js). Here the group and its links
// only get readable names in the editor's content tree; the markup is left as it is.
export default function decorate(block) {
  const heading = ownText(block, 'group_heading');
  const page = ownText(block, 'group_link');
  setItemLabel(block, [heading ? `Group: ${heading}` : '', page ? `Group: ${page}` : '']);

  block.querySelectorAll(':scope > div[data-aue-resource]').forEach((item) => {
    setItemLabel(item, [ownText(item, 'label'), ownText(item, 'link')]);
  });
}
