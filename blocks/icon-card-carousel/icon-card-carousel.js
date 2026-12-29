import { moveInstrumentation } from '../../scripts/scripts.js';
import {
  readImageField,
  readLinkField,
  readRichTextField,
  readTextField,
  setItemLabel,
} from '../../scripts/block-field-utils.js';
import attachDragScroll, {
  createCarouselArrow,
  getCarouselItemIndex,
  scrollToCarouselItem,
  setCurrentCarouselDot,
} from '../../scripts/carousel-utils.js';
import focusScrollableRegion from '../../scripts/a11y-utils.js';
import {
  applyButtonStyle,
  isDarkSurface,
  markButtonSurface,
  resolveButtonStyle,
} from '../../scripts/button-utils.js';

function getFieldText(row, colIndex, propName) {
  return readTextField(row, propName, { fallbackCell: row.children[colIndex] }).value;
}

function getFieldRich(row, colIndex, propName) {
  const field = readRichTextField(row, propName, { fallbackCell: row.children[colIndex] });
  return { html: field.html, text: field.text };
}

function getFieldLink(row, colIndex, propName) {
  return readLinkField(row, propName, { fallbackCell: row.children[colIndex] }).value;
}

function getFieldImage(row, colIndex) {
  const { picture, img } = readImageField(row, 'icon', { fallbackCell: row.children[colIndex] });
  return { picture, src: img?.src || '', alt: img?.alt || '' };
}

const BLOCK_FIELD_ORDER = ['heading', 'subtitle', 'blockBackgroundColor', 'styleVariant'];

const STYLE_VARIANTS = ['default', 'thinner', 'thinner-dynamic'];

function isSlideRow(row) {
  return row.matches?.('[data-aue-model="icon-card-carousel-item"]')
    || row.querySelector('[data-aue-model="icon-card-carousel-item"]')
    || row.querySelector('[data-aue-prop="icon"], [data-aue-prop="body"], [data-aue-prop="buttonText"]')
    || row.children.length >= 4;
}

function normalizeBlockFieldName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function getBlockFieldRowValue(row) {
  return row.children.length === 2
    ? row.children[1].textContent.trim()
    : row.textContent.trim();
}

function collectBlockConfig(block) {
  const config = {};
  const rowsToRemove = new Set();
  const rows = [...block.querySelectorAll(':scope > div')];
  const configRows = rows.filter((row) => !isSlideRow(row));

  configRows.forEach((row) => {
    BLOCK_FIELD_ORDER.forEach((name) => {
      if (config[name]) return;
      const source = row.querySelector(`[data-aue-prop="${name}"]`);
      if (!source) return;
      config[name] = source.textContent.trim();
      rowsToRemove.add(row);
    });

    if (row.children.length !== 2) return;
    const label = normalizeBlockFieldName(row.children[0].textContent);
    const name = BLOCK_FIELD_ORDER.find(
      (fieldName) => normalizeBlockFieldName(fieldName) === label,
    );
    if (!name || config[name]) return;
    config[name] = row.children[1].textContent.trim();
    rowsToRemove.add(row);
  });

  // Rows without a field name. The style and the colour are known by their value; the title
  // and subtitle by their place, because an empty field keeps its row. Filling the first
  // free field instead printed the style ("default") as the subtitle when it was empty.
  configRows.forEach((row, index) => {
    const value = getBlockFieldRowValue(row);
    if (rowsToRemove.has(row) || !value) return;
    let name = ['heading', 'subtitle'][index];
    if (STYLE_VARIANTS.includes(value.toLowerCase())) name = 'styleVariant';
    else if (/^#[0-9a-f]{3,8}$/i.test(value)) name = 'blockBackgroundColor';
    if (name && !config[name]) config[name] = value;
    rowsToRemove.add(row);
  });

  rowsToRemove.forEach((row) => row.remove());
  return config;
}

function parseSlide(row) {
  const cols = [...row.children];
  if (cols.length < 2) return null;

  const iconData = getFieldImage(row, 0);
  return {
    iconPicture: iconData.picture,
    iconSrc: iconData.src,
    iconAlt: iconData.alt,
    iconColor: getFieldText(row, 1, 'iconColor'),
    heading: getFieldRich(row, 2, 'heading'),
    body: getFieldRich(row, 3, 'body'),
    buttonText: getFieldText(row, 4, 'buttonText'),
    buttonLink: getFieldLink(row, 5, 'buttonLink'),
    buttonColor: getFieldText(row, 6, 'buttonColor'),
    buttonTextColor: getFieldText(row, 7, 'buttonTextColor'),
    textColor: getFieldText(row, 8, 'textColor'),
    backgroundColor: getFieldText(row, 9, 'backgroundColor'),
  };
}

function buildSlide(data, row) {
  const slide = document.createElement('div');
  slide.className = 'icon-card-carousel-slide';
  if (row) moveInstrumentation(row, slide);
  setItemLabel(slide, [data.heading?.text, data.body?.text]);

  const card = document.createElement('div');
  card.className = 'icon-card-carousel-card';

  if (data.backgroundColor) {
    card.style.backgroundColor = data.backgroundColor;
  }
  markButtonSurface(card, isDarkSurface(data.backgroundColor));

  // Icon
  const iconImg = data.iconPicture
    ? data.iconPicture.querySelector('img')
    : null;
  const iconSrc = iconImg?.src || data.iconSrc;
  const hasIcon = Boolean(iconSrc || data.iconPicture);

  if (hasIcon) {
    const iconWrap = document.createElement('div');
    iconWrap.className = 'icon-card-carousel-icon';

    if (data.iconColor && iconSrc) {
      iconWrap.style.maskImage = `url(${iconSrc})`;
      iconWrap.style.webkitMaskImage = `url(${iconSrc})`;
      iconWrap.style.backgroundColor = data.iconColor;
    } else if (data.iconPicture) {
      iconWrap.append(data.iconPicture);
    } else if (data.iconSrc) {
      const img = document.createElement('img');
      img.src = data.iconSrc;
      img.alt = data.iconAlt || '';
      img.loading = 'lazy';
      iconWrap.append(img);
    }

    card.append(iconWrap);
  } else {
    card.classList.add('no-icon');
  }

  // Title
  if (data.heading?.text) {
    const h3 = document.createElement('h3');
    h3.className = 'icon-card-carousel-heading';
    h3.innerHTML = data.heading.html;
    if (data.textColor) {
      h3.style.color = data.textColor;
    }
    card.append(h3);
  }

  // Body
  if (data.body?.text) {
    const bodyEl = document.createElement('div');
    bodyEl.className = 'icon-card-carousel-body';
    bodyEl.innerHTML = data.body.html;
    if (data.textColor) {
      bodyEl.style.color = data.textColor;
    }
    card.append(bodyEl);
  }

  // Spacer to push button to bottom
  const spacer = document.createElement('div');
  spacer.className = 'icon-card-carousel-spacer';
  card.append(spacer);

  // Button
  if (data.buttonText && data.buttonLink) {
    const btn = document.createElement('a');
    btn.className = 'icon-card-carousel-button';
    btn.href = data.buttonLink;
    btn.textContent = data.buttonText;
    // The look comes from the button standard; the old colour picker only chooses the style.
    applyButtonStyle(btn, resolveButtonStyle(data.buttonColor));
    card.append(btn);
  }

  slide.append(card);
  return slide;
}

function updateDots(dots, activeIndex) {
  setCurrentCarouselDot(dots, activeIndex);
}

export default function decorate(block) {
  const blockConfig = collectBlockConfig(block);
  const sectionTitle = blockConfig.heading || '';
  const sectionSubtitle = blockConfig.subtitle || '';
  const blockBgColor = blockConfig.blockBackgroundColor || '';
  const styleVariant = blockConfig.styleVariant || '';
  if (styleVariant === 'thinner') {
    block.classList.add('icon-card-carousel-thinner');
  } else if (styleVariant === 'thinner-dynamic') {
    // Thinner Dynamic builds on the Thinner Cards sizing, then adds its own
    // centering/padding tweaks via the extra class.
    block.classList.add('icon-card-carousel-thinner');
    block.classList.add('icon-card-carousel-thinner-dynamic');
  }

  // Parse slides
  const rows = [...block.querySelectorAll(':scope > div')];
  const slides = [];
  rows.forEach((row) => {
    const data = parseSlide(row);
    if (data) slides.push({ data, row });
  });

  // Build wrapper
  const wrapper = document.createElement('div');
  wrapper.className = 'icon-card-carousel-wrapper';

  // Section title
  if (sectionTitle) {
    const h2 = document.createElement('h2');
    h2.className = 'icon-card-carousel-title';
    h2.textContent = sectionTitle;
    wrapper.append(h2);
  }

  // Section subtitle
  if (sectionSubtitle) {
    const p = document.createElement('p');
    p.className = 'icon-card-carousel-subtitle';
    p.textContent = sectionSubtitle;
    wrapper.append(p);
  }

  // Track
  const track = document.createElement('div');
  track.className = 'icon-card-carousel-track';

  slides.forEach(({ data, row }) => {
    track.append(buildSlide(data, row));
  });

  wrapper.append(track);
  focusScrollableRegion(track, 'Carousel cards');
  attachDragScroll(track);

  // Controls: dots + nav arrows
  const controls = document.createElement('div');
  controls.className = 'icon-card-carousel-controls';

  // Dots
  const dotsContainer = document.createElement('div');
  dotsContainer.className = 'icon-card-carousel-dots carousel-dots';
  const dots = [];
  slides.forEach((_, i) => {
    const dot = document.createElement('button');
    dot.className = 'icon-card-carousel-dot carousel-dot';
    dot.setAttribute('aria-label', `Go to slide ${i + 1}`);
    dot.type = 'button';
    if (i === 0) dot.setAttribute('aria-current', 'true');
    dots.push(dot);
    dotsContainer.append(dot);
  });
  controls.append(dotsContainer);

  // Nav arrows
  const nav = document.createElement('div');
  nav.className = 'icon-card-carousel-nav';

  const prevBtn = createCarouselArrow('prev', {
    className: 'icon-card-carousel-nav-btn',
    label: 'Previous slide',
  });

  const nextBtn = createCarouselArrow('next', {
    className: 'icon-card-carousel-nav-btn',
    label: 'Next slide',
  });

  nav.append(prevBtn);
  nav.append(nextBtn);
  controls.append(nav);

  wrapper.append(controls);

  // Apply block background color
  if (blockBgColor) {
    block.style.backgroundColor = blockBgColor;
  }

  // Carousel state
  let current = 0;

  // The nav owns the index. Where the slides nearly fit, ONE click reaches the
  // end stop — and getCarouselItemIndex correctly reports the LAST slide there,
  // which makes a single click jump the dots to the end. Re-sync from scroll
  // position only when the VISITOR scrolls, not while our smooth scroll settles.
  let programmaticScroll = false;
  let scrollSettleTimer;
  const beginProgrammaticScroll = () => {
    programmaticScroll = true;
    window.clearTimeout(scrollSettleTimer);
    scrollSettleTimer = window.setTimeout(() => {
      programmaticScroll = false;
    }, 500);
  };

  function goToSlide(index) {
    const total = slides.length;
    if (total === 0) return;
    current = ((index % total) + total) % total;
    const slideEl = track.children[current];
    if (slideEl) {
      beginProgrammaticScroll();
      scrollToCarouselItem(track, slideEl);
    }
    updateDots(dots, current);
  }

  prevBtn.addEventListener('click', () => goToSlide(current - 1));
  nextBtn.addEventListener('click', () => goToSlide(current + 1));
  dots.forEach((dot, i) => {
    dot.addEventListener('click', () => goToSlide(i));
  });

  // Sync dots on manual scroll
  track.addEventListener('scroll', () => {
    if (programmaticScroll) return;
    const scrollIndex = getCarouselItemIndex(track, [...track.children]);
    if (scrollIndex !== current && scrollIndex >= 0) {
      current = scrollIndex;
      updateDots(dots, current);
    }
  });

  block.replaceChildren(wrapper);
}
