import { moveInstrumentation } from '../../scripts/scripts.js';
import {
  readImageField, readLinkField, readTextField, setItemLabel,
} from '../../scripts/block-field-utils.js';
import {
  applyButtonStyle,
  isDarkSurface,
  markButtonSurface,
  resolveButtonStyle,
} from '../../scripts/button-utils.js';
import watchImageKind from '../../scripts/image-kind.js';

function getField(row, name, index) {
  return readTextField(row, name, { fallbackCell: row.children[index] });
}

function getLinkField(row, name, index) {
  return readLinkField(row, name, { fallbackCell: row.children[index] });
}

function getImageField(row, name, index) {
  const field = readImageField(row, name, { fallbackCell: row.children[index] });
  return { source: field.source || field.cell, img: field.img };
}

function buildCard(data, variant) {
  const card = document.createElement('div');
  card.className = 'card-row-card';
  if (data.row) moveInstrumentation(data.row, card);
  setItemLabel(card, [data.titleField.value, data.bodyField.value]);

  const cardBg = data.cardBg || '#ffffff';
  card.style.setProperty('background-color', cardBg, 'important');
  markButtonSurface(card, isDarkSurface(cardBg));

  const content = document.createElement('div');
  content.className = 'card-row-card-content';

  if (data.logoField.img) {
    const logoWrap = document.createElement('div');
    logoWrap.className = 'card-row-card-logo';
    const img = data.logoField.img.cloneNode(true);
    if (data.logoField.source) moveInstrumentation(data.logoField.source, img);
    logoWrap.append(img);
    content.append(logoWrap);
    // A photo in the logo field runs edge to edge across the top of the card; a logo
    // keeps its centred box (scripts/image-kind.js tells them apart).
    watchImageKind(img, (kind) => card.classList.toggle('card-row-card-has-photo', kind === 'photo'));
  }

  if (variant === 'vertical' && (data.titleField.value || data.titleField.source)) {
    const h3 = document.createElement('h3');
    h3.className = 'card-row-card-title';
    if (data.textColor) h3.style.color = data.textColor;
    if (data.titleField.source) {
      moveInstrumentation(data.titleField.source, h3);
      while (data.titleField.source.firstChild) h3.append(data.titleField.source.firstChild);
    } else {
      h3.textContent = data.titleField.value;
    }
    content.append(h3);
  }

  if (data.bodyField.value || data.bodyField.source) {
    const p = document.createElement('p');
    p.className = 'card-row-card-body';
    if (data.textColor) p.style.color = data.textColor;
    if (data.bodyField.source) {
      moveInstrumentation(data.bodyField.source, p);
      while (data.bodyField.source.firstChild) p.append(data.bodyField.source.firstChild);
    } else {
      p.textContent = data.bodyField.value;
    }
    content.append(p);
  }

  card.append(content);

  const btnLabel = data.buttonTextField.value || 'Learn More';
  const btnHref = data.buttonLinkField.value;
  const btn = document.createElement(btnHref ? 'a' : 'button');
  btn.className = 'card-row-card-button';
  btn.textContent = btnLabel;
  if (btnHref) btn.href = btnHref;
  if (!btnHref) btn.type = 'button';
  if (data.buttonTextField.source) {
    moveInstrumentation(data.buttonTextField.source, btn);
  }

  // The look comes from the button standard. With no colour chosen this button was an
  // outline, so that stays Secondary; a chosen colour picks the nearest style.
  applyButtonStyle(btn, resolveButtonStyle(data.buttonColor, 'secondary'));

  card.append(btn);

  return card;
}

export default function decorate(block) {
  const rows = [...block.querySelectorAll(':scope > div')];

  // Published, the two settings are the leading one-cell rows (cards have many cells).
  const settingRows = rows.filter((row) => row.children.length === 1 && !row.querySelector('[data-aue-prop]'));
  const variantEl = block.querySelector('[data-aue-prop="variant"]')
    || settingRows.find((row) => ['horizontal', 'vertical'].includes(row.textContent.trim()));
  const variant = variantEl?.textContent.trim() || 'horizontal';

  const columnsEl = block.querySelector('[data-aue-prop="columns"]')
    || settingRows.find((row) => /^\d+$/.test(row.textContent.trim()));
  const defaultCols = variant === 'vertical' ? 4 : 3;
  const columns = parseInt(columnsEl?.textContent.trim(), 10) || defaultCols;

  const cards = [];
  rows.forEach((row) => {
    const cols = [...row.children];
    if (cols.length < 2) return;

    const logoField = getImageField(row, 'logo', 0);
    const titleField = getField(row, 'title', 1);
    const bodyField = getField(row, 'bodyText', 2);
    const buttonTextField = getField(row, 'buttonText', 3);
    const buttonLinkField = getLinkField(row, 'buttonLink', 4);
    const buttonColorField = getField(row, 'buttonColor', 5);
    const cardBgField = getField(row, 'cardBackgroundColor', 7);
    const textColorField = getField(row, 'textColor', 8);

    cards.push({
      logoField,
      titleField,
      bodyField,
      buttonTextField,
      buttonLinkField,
      buttonColor: buttonColorField.value,
      cardBg: cardBgField.value,
      textColor: textColorField.value,
      row,
    });
  });

  const grid = document.createElement('div');
  grid.className = 'card-row-grid';
  grid.style.setProperty('--grid-columns', columns);

  block.classList.add(`card-row-${variant}`);

  cards.forEach((data) => {
    const card = buildCard(data, variant);
    grid.appendChild(card);
  });

  block.replaceChildren(grid);
}
