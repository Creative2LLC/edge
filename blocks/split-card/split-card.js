import { createOptimizedPicture } from '../../scripts/aem.js';
import { textSafeSurface } from '../../scripts/color-tokens.js';
import {
  editorLinkCell, readImageField, readLinkField, readRichTextField, readTextField, takeHeadingLevel,
} from '../../scripts/block-field-utils.js';
import {
  BUTTON_STYLES,
  applyButtonStyle,
  isDarkSurface,
  isOnDarkSection,
  markButtonSurface,
  resolveAuthoredButtonStyle,
} from '../../scripts/button-utils.js';

function resourcePathFromUrn(resource) {
  if (!resource) return '';
  if (resource.startsWith('/')) return resource;
  const match = resource.match(/(\/content\/[^?#]+)/);
  return match ? match[1] : '';
}

function normalizeJsonFieldValue(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object') {
    return (value.href || value.path || value.url || '').trim();
  }
  return '';
}

function normalizeColorValue(value) {
  const normalized = normalizeJsonFieldValue(value);
  if (!normalized) return '';

  const hexMatch = normalized.match(/#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})(?![0-9a-f])/i);
  if (/^https?:/i.test(normalized) && hexMatch) {
    return hexMatch[0];
  }

  return normalized;
}

function getHexBrightness(value) {
  const normalized = normalizeColorValue(value);
  const match = normalized.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/iu);
  if (!match) return null;

  const hex = match[1].length === 3
    ? match[1].split('').map((char) => `${char}${char}`).join('')
    : match[1];
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);

  return (red * 299 + green * 587 + blue * 114) / 1000;
}

function isDarkHexColor(value) {
  const brightness = getHexBrightness(value);
  return brightness !== null && brightness < 145;
}

function isLightHexColor(value) {
  const brightness = getHexBrightness(value);
  return brightness !== null && brightness >= 180;
}

function isValidSizeValue(value) {
  const normalized = String(value || '').trim();
  return /^(?:\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|vmin|vmax|ch|ex|lh|rlh)|calc\(.+\)|clamp\(.+\)|min\(.+\)|max\(.+\))$/iu
    .test(normalized);
}

function normalizeSizeValue(value) {
  const normalized = normalizeJsonFieldValue(value);
  if (!normalized) return '';
  if (/^\d+(\.\d+)?$/.test(normalized)) return `${normalized}px`;
  if (!isValidSizeValue(normalized)) return '';
  return normalized;
}

// Legacy values plus the seven the style dropdown now stores. Published cells are
// matched by value.
const BUTTON_STYLE_VALUES = ['default', 'solid', 'outlined', 'outline', 'link', ...BUTTON_STYLES];
const CONTENT_ALIGN_VALUES = ['left', 'center', 'right'];
const IMAGE_POSITION_VALUES = ['left', 'right'];
const IMAGE_SIZE_VALUES = ['even', 'smaller'];
const BLOCK_SIZE_VALUES = ['normal', 'smaller'];
const STYLING_VARIANT_VALUES = ['default', 'variant-2'];

// Published rows of the current model. imageAlt has no row: it publishes as the image's
// alt. Every field keeps its row when empty, so a current page always has exactly these
// rows (plus the appended Heading Level, taken first).
const CURRENT_FIELD_INDEX = {
  heading: 0,
  subheading: 1,
  image: 2,
  imagePosition: 3,
  imageSize: 4,
  buttonText: 5,
  buttonLink: 6,
  buttonColor: 7,
  buttonStyle: 8,
  buttonSubtext: 9,
  button2Text: 10,
  button2Link: 11,
  button2Color: 12,
  button2Style: 13,
  button2Subtext: 14,
  backgroundColor: 15,
  headingColor: 16,
  subheadingColor: 17,
  textColor: 18,
  contentAlign: 19,
  blockSize: 20,
  maxWidth: 21,
  stylingVariant: 22,
};
const CURRENT_ROW_COUNT = 23;

// Pages authored before the field-tab cleanup publish in the previous image-first order.
// Several optional fields do not emit rows when empty, so these indices mirror the old
// runtime fallback that matched those pages.
const LEGACY_FIELD_INDEX = {
  heading: 1,
  subheading: 2,
  buttonText: 3,
  buttonLink: 4,
  buttonColor: 5,
  buttonStyle: 6,
  button2Text: 7,
  button2Link: 8,
  button2Color: 9,
  button2Style: 10,
  backgroundColor: 11,
  headingColor: 12,
  subheadingColor: 13,
  textColor: 14,
  contentAlign: 15,
  imagePosition: 16,
  imageSize: 17,
  blockSize: 18,
  maxWidth: 19,
  stylingVariant: 20,
};

function normalizeOptionValue(value, allowedValues, fallback) {
  const normalized = normalizeJsonFieldValue(value).toLowerCase();
  return allowedValues.includes(normalized) ? normalized : fallback;
}

function isConfigToken(value) {
  const normalized = normalizeJsonFieldValue(value).toLowerCase();
  return [
    ...BUTTON_STYLE_VALUES,
    ...CONTENT_ALIGN_VALUES,
    ...IMAGE_POSITION_VALUES,
    ...IMAGE_SIZE_VALUES,
    ...BLOCK_SIZE_VALUES,
    ...STYLING_VARIANT_VALUES,
  ].includes(normalized)
    || isValidSizeValue(normalized)
    || normalizeColorValue(normalized).startsWith('#');
}

function normalizeButtonTextValue(value) {
  const normalized = normalizeJsonFieldValue(value);
  return isConfigToken(normalized) ? '' : normalized;
}

function normalizeLinkValue(value) {
  const normalized = normalizeJsonFieldValue(value);
  if (!normalized) return '';
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/iu.test(normalized)) return '';
  if (isConfigToken(normalized)) return '';
  if (/\s/u.test(normalized)) return '';
  return normalized;
}

async function getBlockResourceData(block) {
  const resource = block.getAttribute('data-aue-resource') || '';
  const resourcePath = resourcePathFromUrn(resource);
  if (!resourcePath) return {};

  try {
    const response = await fetch(`${resourcePath}.json`);
    if (!response.ok) return {};
    return await response.json();
  } catch (error) {
    return {};
  }
}

function getField(block, name) {
  return readTextField(block, name).value;
}

function getLinkField(block, name) {
  return readLinkField(block, name).value;
}

function getRowCells(block) {
  return [...block.querySelectorAll(':scope > div')]
    .map((row) => row.children[0] || row)
    .filter(Boolean);
}

function getFallbackText(block, index) {
  return getRowCells(block)[index]?.textContent?.trim() || '';
}

function getFallbackLink(block, index) {
  const cell = getRowCells(block)[index];
  const anchor = cell?.querySelector?.('a[href]');
  return anchor?.getAttribute('href') || cell?.textContent?.trim() || '';
}

function findFallbackOptionFromEnd(
  block,
  preferredIndex,
  allowedValues,
  fallback,
  honorPreferredFallback = true,
) {
  const preferred = normalizeOptionValue(getFallbackText(block, preferredIndex), allowedValues, '');
  if (preferred && (honorPreferredFallback || preferred !== fallback)) return preferred;

  const tailMatch = getRowCells(block)
    .slice()
    .reverse()
    .map((cell) => normalizeOptionValue(cell.textContent, allowedValues, ''))
    .find((value) => value && value !== fallback);

  return tailMatch || preferred || '';
}

function findFallbackOptionNear(block, preferredIndex, allowedValues, fallback) {
  const preferred = normalizeOptionValue(getFallbackText(block, preferredIndex), allowedValues, '');
  if (preferred) return preferred;

  const cells = getRowCells(block);
  const start = Math.max(0, preferredIndex - 2);
  const end = Math.min(cells.length - 1, preferredIndex + 2);
  for (let index = start; index <= end; index += 1) {
    if (index !== preferredIndex) {
      const value = normalizeOptionValue(cells[index]?.textContent, allowedValues, '');
      if (value && value !== fallback) return value;
    }
  }

  return '';
}

function findFallbackSizeFromEnd(block, preferredIndex) {
  const preferred = normalizeSizeValue(getFallbackText(block, preferredIndex));
  if (preferred) return preferred;

  return getRowCells(block)
    .slice()
    .reverse()
    .map((cell) => normalizeSizeValue(cell.textContent))
    .find(Boolean) || '';
}

/**
 * A page published from the current model, recognised by its shape: the exact row count,
 * no image in the heading slot, and a valid value (or nothing) in every select slot. Its
 * fields are read strictly by position. Deciding by an empty heading instead sent a card
 * with no heading down the legacy path, where its buttons read the wrong rows.
 */
function isCurrentShape(block) {
  const cells = getRowCells(block);
  const text = (name) => cells[CURRENT_FIELD_INDEX[name]]?.textContent.trim().toLowerCase() || '';
  const oneOf = (name, values) => !text(name) || values.includes(text(name));
  return cells.length === CURRENT_ROW_COUNT
    && [...block.querySelectorAll(':scope > div')].every((row) => row.children.length <= 1)
    && !cells[CURRENT_FIELD_INDEX.heading].querySelector('picture')
    && oneOf('imagePosition', IMAGE_POSITION_VALUES)
    && oneOf('imageSize', IMAGE_SIZE_VALUES)
    && oneOf('contentAlign', CONTENT_ALIGN_VALUES)
    && oneOf('blockSize', BLOCK_SIZE_VALUES)
    && oneOf('stylingVariant', STYLING_VARIANT_VALUES);
}

function getFallbackIndexMap(block, isEditor) {
  if (isEditor || isCurrentShape(block)) return CURRENT_FIELD_INDEX;

  const currentHeading = getFallbackText(block, CURRENT_FIELD_INDEX.heading);
  const legacyHeading = getFallbackText(block, LEGACY_FIELD_INDEX.heading);
  const currentMaxWidth = getFallbackText(block, CURRENT_FIELD_INDEX.maxWidth);
  const legacyVariant = getFallbackText(block, LEGACY_FIELD_INDEX.stylingVariant);

  if (!currentHeading && legacyHeading) return LEGACY_FIELD_INDEX;
  if (!isValidSizeValue(currentMaxWidth) && normalizeOptionValue(
    legacyVariant,
    STYLING_VARIANT_VALUES,
    '',
  )) {
    return LEGACY_FIELD_INDEX;
  }

  return CURRENT_FIELD_INDEX;
}

// Fields with no authored value frequently don't get their own row in the exported
// markup at all, so a positional fallback can silently grab a completely different
// field's value. In the editor, named data-aue-prop lookup is reliable whenever a
// field actually has content, so a failed name lookup there means the field is
// genuinely empty — never fall back to a position guess in that case. Positional
// fallback is only meaningful on true published pages (see cards.js /
// colored-icon-text.js for the same pattern).
function getFieldWithFallback(block, name, fallbackIndex, isEditor) {
  const value = getField(block, name);
  if (value || isEditor) return value;
  return getFallbackText(block, fallbackIndex);
}

function getLinkFieldWithFallback(block, name, fallbackIndex, isEditor) {
  const value = getLinkField(block, name);
  if (value) return value;
  // Author writes link fields with no field name, so the editor needs the positional cell
  // too, but only when it is an unnamed link cell (see editorLinkCell).
  if (isEditor && !editorLinkCell(getRowCells(block)[fallbackIndex])) return value;
  return getFallbackLink(block, fallbackIndex);
}

function getFlattenedEntries(block, isEditor) {
  if (isEditor) return [];

  return getRowCells(block)
    .map((cell) => ({
      cell,
      text: normalizeJsonFieldValue(cell.textContent),
      html: normalizeJsonFieldValue(cell.innerHTML),
      href: cell.querySelector?.('a[href]')?.getAttribute('href') || '',
      consumed: false,
    }))
    .filter((entry) => entry.text || entry.href || entry.cell.querySelector?.('picture'));
}

function consumeTextEntry(entries) {
  const entry = entries.find((candidate) => {
    if (candidate.consumed || !candidate.text) return false;
    if (candidate.cell.querySelector?.('picture')) return false;
    if (candidate.href) return false;
    return !isConfigToken(candidate.text);
  });

  if (entry) entry.consumed = true;
  return entry || null;
}

function consumeOptionEntry(entries, allowedValues) {
  const entry = entries.find((candidate) => (
    !candidate.consumed
      && normalizeOptionValue(candidate.text, allowedValues, '')
  ));

  if (entry) entry.consumed = true;
  return entry ? normalizeOptionValue(entry.text, allowedValues, '') : '';
}

function consumeLinkEntry(entries) {
  const entry = entries.find((candidate) => {
    if (candidate.consumed) return false;
    const value = candidate.href || candidate.text;
    return Boolean(normalizeLinkValue(value));
  });

  if (entry) entry.consumed = true;
  return entry ? normalizeLinkValue(entry.href || entry.text) : '';
}

function parseFlattenedFields(block, isEditor) {
  const entries = getFlattenedEntries(block, isEditor);
  if (!entries.length) return {};

  const heading = consumeTextEntry(entries);
  const subheading = consumeTextEntry(entries);
  const buttonText = consumeTextEntry(entries);
  const buttonLink = consumeLinkEntry(entries);
  const buttonStyle = consumeOptionEntry(entries, BUTTON_STYLE_VALUES);
  const button2Text = consumeTextEntry(entries);
  const button2Link = consumeLinkEntry(entries);
  const button2Style = consumeOptionEntry(entries, BUTTON_STYLE_VALUES);

  return {
    heading: heading?.text || '',
    subheadingHtml: subheading?.html || subheading?.text || '',
    buttonText: buttonText?.text || '',
    buttonLink,
    buttonStyle,
    button2Text: button2Text?.text || '',
    button2Link,
    button2Style,
  };
}
function getImage(block) {
  const imageField = readImageField(block, 'image', {
    fallbackCell: getRowCells(block).find((cell) => cell.querySelector('picture')),
  });
  const picture = imageField.picture || block.querySelector('picture');
  if (!picture) return null;

  const img = picture.querySelector('img');
  if (!img) return picture;

  const optimized = createOptimizedPicture(img.src, img.alt, false, [{ width: '800' }]);
  picture.replaceWith(optimized);
  return optimized;
}

function extractHexColor(cell) {
  if (!cell) return '';
  const hexRe = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/iu;
  const anchor = cell.querySelector?.('a');
  const hrefMatch = anchor?.getAttribute('href')?.match(hexRe);
  if (hrefMatch) return hrefMatch[0];
  const anchorTextMatch = anchor?.textContent?.trim()?.match(hexRe);
  if (anchorTextMatch) return anchorTextMatch[0];
  const textMatch = cell.textContent?.trim()?.match(hexRe);
  return textMatch ? textMatch[0] : '';
}

/**
 * Legacy color rows may still be auto-linked by EDS into button anchors
 * without data-aue-prop markers. Preserve the existing visible order for those rows.
 */
function collectColorValues(block) {
  const values = [];
  block.querySelectorAll(':scope > div').forEach((row) => {
    if (row.querySelector('[data-aue-prop]')) return;
    const value = extractHexColor(row);
    if (value) {
      values.push(value);
    }
  });

  return { values };
}

const COLOR_FIELD_NAMES = [
  'buttonColor',
  'button2Color',
  'backgroundColor',
  'headingColor',
  'subheadingColor',
  'textColor',
];

/**
 * Published pages carry no field names, so colours were guessed from the order their hex
 * values appear in (resolveFlattenedColors). A leftover Second Button Color on a card with
 * no second button shifted that guess by one: the background became the heading colour and
 * was never painted. Rows keep their empty fields, so read each colour at its own position
 * with the same current/legacy map the heading and buttons use. The positions are trusted
 * only when they account for exactly the colours in the block; otherwise returns null and
 * the order-based guess still applies.
 */
function readPositionalColors(block, fieldIndex, isEditor) {
  if (isEditor || COLOR_FIELD_NAMES.some((name) => fieldIndex[name] === undefined)) return null;

  const cells = getRowCells(block);
  const colors = {};
  const eachSlotIsAColour = COLOR_FIELD_NAMES.every((name) => {
    const cell = cells[fieldIndex[name]];
    const text = cell?.textContent?.trim() || '';
    colors[name] = text ? extractHexColor(cell) : '';
    return !text || Boolean(colors[name]);
  });
  const read = COLOR_FIELD_NAMES.map((name) => colors[name]).filter(Boolean).sort().join();
  const present = collectColorValues(block).values.slice().sort().join();

  return eachSlotIsAColour && read === present ? colors : null;
}

function resolveFlattenedColors(colorValues, hasPrimaryButton, hasSecondaryButton) {
  const buttonCount = (hasPrimaryButton ? 1 : 0) + (hasSecondaryButton ? 1 : 0);
  const remaining = colorValues.slice(buttonCount);

  if (remaining.length >= 4) {
    return {
      backgroundColor: remaining[0] || '',
      headingColor: remaining[1] || '',
      subheadingColor: remaining[2] || '',
      textColor: remaining[3] || '',
    };
  }

  if (remaining.length >= 2 && isDarkHexColor(remaining[0]) && isLightHexColor(remaining[1])) {
    return {
      backgroundColor: remaining[0],
      headingColor: '',
      subheadingColor: '',
      textColor: remaining[1],
    };
  }

  if (remaining[0] && isLightHexColor(remaining[0])) {
    return {
      backgroundColor: remaining[0],
      headingColor: remaining[1] || '',
      subheadingColor: remaining[2] || '',
      textColor: '',
    };
  }

  return {
    backgroundColor: '',
    headingColor: remaining[0] || '',
    subheadingColor: remaining[1] || '',
    textColor: remaining[2] || '',
  };
}

function buildButton(text, href, backgroundColor, style, isEditor) {
  if (!text && !href) return null;
  // A button with nowhere to go is not published. In the editor it still shows,
  // disabled, so the author can see the link is missing.
  if (!href && !isEditor) return null;

  const button = document.createElement(href ? 'a' : 'span');
  button.className = 'split-card-button';
  button.textContent = text || 'Learn More';

  if (href) {
    button.href = href;
  } else {
    button.setAttribute('aria-disabled', 'true');
    button.title = 'Add a link to publish this button';
  }

  // The look comes from the button standard. The style dropdown wins; a default or
  // solid style falls back to the old colour picker (gold -> AMBER, green -> Giving).
  applyButtonStyle(button, resolveAuthoredButtonStyle(style, backgroundColor));

  return button;
}

export default async function decorate(block) {
  const isEditor = Boolean(document.querySelector('[data-aue-resource]'));
  const resourceData = await getBlockResourceData(block);
  // Read first: on a published page the appended Heading Level row is found by value and
  // removed, so the positional and flattened readers below never mistake it for text.
  const headingLevel = takeHeadingLevel(block, { resourceValue: resourceData.headingLevel });
  const picture = getImage(block);
  const fieldIndex = getFallbackIndexMap(block, isEditor);
  // A current-shape page is read by position only; the value-guessing readers are for the
  // older shapes, where empty fields dropped their rows.
  const strict = !isEditor && isCurrentShape(block);
  const flattened = strict ? {} : parseFlattenedFields(block, isEditor);
  const strictText = (name) => (strict ? getFallbackText(block, fieldIndex[name]) : '');

  // Use the selected field index map for positional live fallbacks. Author keeps using
  // data-aue-prop/resource JSON, while live can support both current and pre-tabs rows.
  const heading = getField(block, 'heading')
    || flattened.heading
    || getFieldWithFallback(block, 'heading', fieldIndex.heading, isEditor)
    || normalizeJsonFieldValue(resourceData.heading);
  const subheadingField = readRichTextField(block, 'subheading', {
    fallbackCell: isEditor ? null : getRowCells(block)[fieldIndex.subheading],
  });
  const subheadingHtml = subheadingField.html
    || flattened.subheadingHtml
    || normalizeJsonFieldValue(resourceData.subheading);
  const buttonText = normalizeButtonTextValue(
    getField(block, 'buttonText')
      || flattened.buttonText
      || getFieldWithFallback(block, 'buttonText', fieldIndex.buttonText, isEditor)
      || resourceData.buttonText,
  );
  const buttonLink = normalizeLinkValue(
    getLinkField(block, 'buttonLink')
      || flattened.buttonLink
      || getLinkFieldWithFallback(block, 'buttonLink', fieldIndex.buttonLink, isEditor)
      || resourceData.buttonLink,
  );
  const button2Text = normalizeButtonTextValue(
    getField(block, 'button2Text')
      || flattened.button2Text
      || getFieldWithFallback(block, 'button2Text', fieldIndex.button2Text, isEditor)
      || resourceData.button2Text,
  );
  const button2Link = normalizeLinkValue(
    getLinkField(block, 'button2Link')
      || flattened.button2Link
      || getLinkFieldWithFallback(block, 'button2Link', fieldIndex.button2Link, isEditor)
      || resourceData.button2Link,
  );
  const buttonStyle = normalizeOptionValue(
    getField(block, 'buttonStyle')
      || flattened.buttonStyle
      || getFieldWithFallback(block, 'buttonStyle', fieldIndex.buttonStyle, isEditor)
      || resourceData.buttonStyle,
    BUTTON_STYLE_VALUES,
    'default',
  );
  const button2Style = normalizeOptionValue(
    getField(block, 'button2Style')
      || flattened.button2Style
      || getFieldWithFallback(block, 'button2Style', fieldIndex.button2Style, isEditor)
      || resourceData.button2Style,
    BUTTON_STYLE_VALUES,
    'default',
  );
  const buttonSubtext = getField(block, 'buttonSubtext')
    || strictText('buttonSubtext')
    || normalizeJsonFieldValue(resourceData.buttonSubtext);
  const button2Subtext = getField(block, 'button2Subtext')
    || strictText('button2Subtext')
    || normalizeJsonFieldValue(resourceData.button2Subtext);
  const imageAlt = getField(block, 'imageAlt') || normalizeJsonFieldValue(resourceData.imageAlt);

  const colors = collectColorValues(block);
  const colorValues = colors.values || [];
  const hasPrimaryButton = Boolean(buttonText || buttonLink);
  const hasSecondaryButton = Boolean(button2Text || button2Link);
  // In the editor the resource JSON says exactly which colours were authored; guessing from
  // the order of the hex values painted the background colour onto the heading. Elsewhere,
  // colours by position first; the order-based guess only when positions don't fit this page.
  const authoredColorsKnown = isEditor && Object.keys(resourceData).length > 0;
  const publishedColors = (authoredColorsKnown && {})
    || readPositionalColors(block, fieldIndex, isEditor) || {
    buttonColor: hasPrimaryButton ? colorValues[0] || '' : '',
    button2Color: hasSecondaryButton ? colorValues[hasPrimaryButton ? 1 : 0] || '' : '',
    ...resolveFlattenedColors(colorValues, hasPrimaryButton, hasSecondaryButton),
  };
  const buttonColor = publishedColors.buttonColor
    || normalizeColorValue(resourceData.buttonColor);
  const button2Color = publishedColors.button2Color
    || normalizeColorValue(resourceData.button2Color);
  const backgroundColor = normalizeColorValue(getField(block, 'backgroundColor')
    || resourceData.backgroundColor) || publishedColors.backgroundColor;
  const sharedTextColor = normalizeColorValue(getField(block, 'textColor')
    || resourceData.textColor) || publishedColors.textColor;
  const fallbackTextColor = !sharedTextColor && isDarkHexColor(backgroundColor) ? '#fff' : '';
  const effectiveTextColor = sharedTextColor || fallbackTextColor;
  const headingColor = normalizeColorValue(getField(block, 'headingColor') || resourceData.headingColor)
    || publishedColors.headingColor
    || effectiveTextColor;
  const subheadingColor = normalizeColorValue(
    getField(block, 'subheadingColor') || resourceData.subheadingColor,
  ) || publishedColors.subheadingColor || effectiveTextColor;

  const contentAlign = normalizeOptionValue(
    getFieldWithFallback(block, 'contentAlign', fieldIndex.contentAlign, isEditor)
      || resourceData.contentAlign,
    CONTENT_ALIGN_VALUES,
    'left',
  );
  const imagePosition = normalizeOptionValue(
    getField(block, 'imagePosition')
      || (strict ? strictText('imagePosition') : findFallbackOptionNear(block, fieldIndex.imagePosition, IMAGE_POSITION_VALUES, 'left'))
      || resourceData.imagePosition,
    IMAGE_POSITION_VALUES,
    'left',
  );
  const maxWidth = normalizeSizeValue(
    getField(block, 'maxWidth')
      || (strict ? strictText('maxWidth') : findFallbackSizeFromEnd(block, fieldIndex.maxWidth))
      || resourceData.maxWidth,
  );
  const blockSize = normalizeOptionValue(
    getField(block, 'blockSize')
      || (strict ? strictText('blockSize') : findFallbackOptionFromEnd(block, fieldIndex.blockSize, BLOCK_SIZE_VALUES, 'normal'))
      || resourceData.blockSize,
    BLOCK_SIZE_VALUES,
    'normal',
  );
  const imageSize = normalizeOptionValue(
    getField(block, 'imageSize')
      || (strict ? strictText('imageSize') : findFallbackOptionNear(block, fieldIndex.imageSize, IMAGE_SIZE_VALUES, 'even'))
      || resourceData.imageSize,
    IMAGE_SIZE_VALUES,
    'even',
  );
  const stylingVariant = normalizeOptionValue(
    getField(block, 'stylingVariant')
      || (strict ? strictText('stylingVariant') : findFallbackOptionFromEnd(
        block,
        fieldIndex.stylingVariant,
        STYLING_VARIANT_VALUES,
        'default',
        false,
      ))
      || resourceData.stylingVariant,
    STYLING_VARIANT_VALUES,
    'default',
  );

  if (picture) {
    const img = picture.querySelector('img');
    if (img && imageAlt) img.alt = imageAlt;
  }

  block.classList.toggle('split-card-size-smaller', blockSize === 'smaller');
  block.classList.toggle('split-card-image-smaller', imageSize === 'smaller');
  block.classList.toggle('split-card-variant-2', stylingVariant === 'variant-2');

  // The block's own max-width narrows it inside the section's content column. The wrapper
  // is left alone: forcing it to `max-width: none` pushed smaller cards past the column
  // every other block aligns to (1376px at x 32 instead of 1356px at x 42 on a 1440 screen).
  if (maxWidth) {
    block.style.setProperty('--split-card-max-width', maxWidth);
  } else {
    block.style.removeProperty('--split-card-max-width');
  }

  const card = document.createElement('div');
  card.className = 'split-card-inner';
  if (imagePosition === 'right') {
    card.classList.add('split-card-image-right');
  }

  const mediaSide = document.createElement('div');
  mediaSide.className = 'split-card-media';
  if (picture) mediaSide.append(picture);
  card.append(mediaSide);

  const contentSide = document.createElement('div');
  contentSide.className = 'split-card-content';
  contentSide.style.textAlign = contentAlign;

  if (contentAlign === 'center') {
    contentSide.style.alignItems = 'center';
  } else if (contentAlign === 'right') {
    contentSide.style.alignItems = 'flex-end';
  }

  if (backgroundColor) {
    // The panel carries body copy, so it has to be a colour text can sit on: Blue Medium
    // renders as Blue Dark, since white on Blue Medium is 3.78 (AA wants 4.5).
    contentSide.style.setProperty('background-color', textSafeSurface(backgroundColor), 'important');
  }
  // Buttons take the dark form on a dark content panel. Variant 2 has no card of its
  // own, so with no authored colour its buttons sit straight on the section.
  markButtonSurface(contentSide, backgroundColor
    ? isDarkSurface(backgroundColor)
    : (stylingVariant === 'variant-2' && isOnDarkSection(block)));

  if (heading) {
    // The tag is authored (h3 by default, h2 when the card starts its own section);
    // the size is the h3 step either way.
    const headingEl = document.createElement(headingLevel);
    headingEl.className = 'split-card-heading';
    headingEl.textContent = heading;
    if (headingColor) headingEl.style.setProperty('color', headingColor, 'important');
    contentSide.append(headingEl);
  }

  if (subheadingHtml) {
    const sub = document.createElement('div');
    sub.className = 'split-card-subheading';
    sub.innerHTML = subheadingHtml;
    if (subheadingColor) sub.style.setProperty('color', subheadingColor, 'important');
    contentSide.append(sub);
  }

  const primaryButton = buildButton(buttonText, buttonLink, buttonColor, buttonStyle, isEditor);
  const secondaryButton = buildButton(
    button2Text,
    button2Link,
    button2Color,
    button2Style,
    isEditor,
  );

  const wrapButtonWithSubtext = (button, subtext) => {
    if (!button) return null;
    const group = document.createElement('div');
    group.className = 'split-card-button-group';
    group.append(button);
    if (subtext) {
      const sub = document.createElement('span');
      sub.className = 'split-card-button-subtext';
      sub.textContent = subtext;
      group.append(sub);
    }
    return group;
  };

  const primaryGroup = wrapButtonWithSubtext(primaryButton, buttonSubtext);
  const secondaryGroup = wrapButtonWithSubtext(secondaryButton, button2Subtext);

  if (primaryGroup || secondaryGroup) {
    const btnContainer = document.createElement('div');
    btnContainer.className = 'split-card-buttons';
    if (primaryButton && secondaryButton) {
      btnContainer.classList.add('split-card-buttons-duo');
    }

    if (primaryGroup) btnContainer.append(primaryGroup);
    if (secondaryGroup) btnContainer.append(secondaryGroup);
    contentSide.append(btnContainer);
  }

  card.append(contentSide);
  block.replaceChildren(card);
}
