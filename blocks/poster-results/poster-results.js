import {
  buildAmberPosterDetailHref,
  buildCleanPosterPath,
  buildPosterDetailHref,
  currentPosterPagePath,
} from '../../scripts/poster-link-utils.js';
import { showSkeleton, clearSkeleton } from '../../scripts/skeleton.js';
import { applyButtonStyle } from '../../scripts/button-utils.js';
import { createPaginationControls } from '../../scripts/pagination-controls.js';
import { resolveDamAssetUrl } from '../../scripts/remote-picture.js';
import { loadScript } from '../../scripts/aem.js';

// SUBMIT A TIP opens the Missing Child Quick Report form with the child's name, photo
// and poster link filled in, as the legacy poster's blue bar did
// (/gethelpnow/quickreport.html?missingName=&img=&posterUrl=). Blocks authored before
// 2026-12-09 hold the old default, the CyberTipline, which is not a tip form for a
// missing child, so that value counts as unset.
const QUICK_REPORT_PATH = '/get-help/amber-alerts/missing-child-quick-report';
const STALE_SUBMIT_TIP_URLS = ['/gethelpnow/cybertipline'];

const DEFAULTS = {
  heading: 'Poster Results',
  eyebrow: 'Poster Search',
  apiBaseUrl: 'https://stunning-dust-ntqeawud3dqy.on-vapor.com',
  submitLabel: 'Search',
  submitTipUrl: QUICK_REPORT_PATH,
  organizationLogo: new URL('./NCMEC_Heart_Logo.png', import.meta.url).href,
  organizationLogoAlt: 'National Center for Missing & Exploited Children',
  qrCodeUrl: '',
  qrCodeLabel: 'this QR Code',
};

const AMBER_NO_PHOTO_IMAGE = new URL('./no-photo.jpg', import.meta.url).href;
const AMBER_ORGANIZATION_LOGO = new URL('./ncmec-full-color-amber-alert.png', import.meta.url).href;
const AMBER_ORGANIZATION_LOGO_ALT = 'National Center for Missing & Exploited Children AMBER Alert';

const FIELD_LABELS = {
  heading: ['heading', 'title'],
  eyebrow: ['eyebrow', 'label'],
  apiBaseUrl: ['api base url', 'api url', 'backend url'],
  submitLabel: ['submit label', 'search button label', 'button label'],
  submitTipUrl: ['submit tip url', 'submit a tip button url', 'tip url'],
  organizationLogo: ['organization logo', 'detail footer logo', 'logo'],
  organizationLogoAlt: ['organization logo alt', 'detail footer logo alt', 'logo alt'],
  qrCodeUrl: ['qr code url', 'qr code pdf url'],
  qrCodeLabel: ['qr code label', 'qr code link label'],
};

const STATES = [
  ['All', 'State'],
  ['AL', 'Alabama'],
  ['AK', 'Alaska'],
  ['AZ', 'Arizona'],
  ['AR', 'Arkansas'],
  ['CA', 'California'],
  ['CO', 'Colorado'],
  ['CT', 'Connecticut'],
  ['DE', 'Delaware'],
  ['DC', 'District of Columbia'],
  ['FL', 'Florida'],
  ['GA', 'Georgia'],
  ['HI', 'Hawaii'],
  ['ID', 'Idaho'],
  ['IL', 'Illinois'],
  ['IN', 'Indiana'],
  ['IA', 'Iowa'],
  ['KS', 'Kansas'],
  ['KY', 'Kentucky'],
  ['LA', 'Louisiana'],
  ['ME', 'Maine'],
  ['MD', 'Maryland'],
  ['MA', 'Massachusetts'],
  ['MI', 'Michigan'],
  ['MN', 'Minnesota'],
  ['MS', 'Mississippi'],
  ['MO', 'Missouri'],
  ['MT', 'Montana'],
  ['NE', 'Nebraska'],
  ['NV', 'Nevada'],
  ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'],
  ['NY', 'New York'],
  ['NC', 'North Carolina'],
  ['ND', 'North Dakota'],
  ['OH', 'Ohio'],
  ['OK', 'Oklahoma'],
  ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'],
  ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'],
  ['SD', 'South Dakota'],
  ['TN', 'Tennessee'],
  ['TX', 'Texas'],
  ['UT', 'Utah'],
  ['VT', 'Vermont'],
  ['VA', 'Virginia'],
  ['WA', 'Washington'],
  ['WV', 'West Virginia'],
  ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
];

const COUNTRIES = [
  ['All', 'Country'],
  ['US', 'United States'],
  ['CA', 'Canada'],
  ['MX', 'Mexico'],
];

const RACES = [
  ['All', 'Race'],
  ['Am. Ind.', 'Am. Ind.'],
  ['Asian', 'Asian'],
  ['Biracial', 'Biracial'],
  ['Black', 'Black'],
  ['Hispanic', 'Hispanic'],
  ['Pacific Islander', 'Pacific Islander'],
  ['Unknown', 'Unknown'],
  ['White', 'White'],
];

const HAIR_COLORS = [
  ['All', 'Hair Color'],
  ['Auburn', 'Auburn'],
  ['Bald', 'Bald'],
  ['Black', 'Black'],
  ['Blonde', 'Blonde'],
  ['Brown', 'Brown'],
  ['Grey', 'Grey'],
  ['Lt. Brown', 'Lt. Brown'],
  ['Red', 'Red'],
  ['Salt Pepper', 'Salt Pepper'],
  ['Sandy', 'Sandy'],
  ['Unknown', 'Unknown'],
  ['White', 'White'],
];

const EYE_COLORS = [
  ['All', 'Eye Color'],
  ['Black', 'Black'],
  ['Blue', 'Blue'],
  ['Brown', 'Brown'],
  ['Green', 'Green'],
  ['Grey', 'Grey'],
  ['Hazel', 'Hazel'],
  ['Pink', 'Pink'],
  ['Unknown', 'Unknown'],
];

function normalizeText(value) {
  return `${value || ''}`.trim();
}

function normalizePosterHeading(value) {
  const heading = normalizeText(value);
  return heading === 'Search Missing Children Posters' ? DEFAULTS.heading : heading;
}

function normalizeSubmitTipUrl(value) {
  const url = normalizeText(value);
  const path = url
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/^\/content\/edge(?=\/)/i, '')
    .replace(/(?:\.html)?\/?(?:[?#].*)?$/i, '');
  return !url || STALE_SUBMIT_TIP_URLS.includes(path.toLowerCase())
    ? DEFAULTS.submitTipUrl
    : url;
}

function normalizeApiBaseUrl(value) {
  return normalizeText(value).replace(/\/+$/, '');
}

function joinValues(values, separator = ', ') {
  return values.map(normalizeText).filter(Boolean).join(separator);
}

function getRows(block) {
  return [...block.querySelectorAll(':scope > div')];
}

function getReferenceValue(source) {
  if (!source) return '';
  const link = source.tagName === 'A'
    ? source
    : source.querySelector('[href]') || source.closest('a[href]');
  const media = source.tagName === 'IMG' ? source : source.querySelector('img');

  return normalizeText(
    link?.getAttribute('href')
      || media?.getAttribute('src')
      || source.getAttribute('href')
      || source.getAttribute('src')
      || source.getAttribute('data-href')
      || source.getAttribute('data-src')
      || source.getAttribute('data-path')
      || source.getAttribute('data-url')
      || source.textContent,
  );
}

function getPropValue(block, name) {
  const source = block.querySelector(`[data-aue-prop="${name}"]`);
  return getReferenceValue(source);
}

function getLegacyValue(block, name, columnIndex) {
  const labels = FIELD_LABELS[name] || [];
  const labeledRow = getRows(block).find((row) => {
    if (row.children.length !== 2) return false;
    const label = normalizeText(row.children[0].textContent).toLowerCase();
    return labels.some((entry) => label === entry || label.includes(entry));
  });

  if (labeledRow) {
    return getReferenceValue(labeledRow.children[1]);
  }

  const compactRow = getRows(block)[columnIndex];
  if (compactRow) {
    const compactValue = getReferenceValue(compactRow.children[0] || compactRow);
    if (compactValue) return compactValue;
  }

  const configRow = getRows(block)[0];
  const cell = configRow ? [...configRow.children][columnIndex] : null;
  return getReferenceValue(cell);
}

function getFieldValue(block, name, columnIndex, fallback = '') {
  return getPropValue(block, name) || getLegacyValue(block, name, columnIndex) || fallback;
}

// Published row of each field. xwalk folds `organizationLogoAlt` into the logo's
// <img alt>, so it has no row of its own and every field after the logo sits one row
// earlier than its place in the model (qrCodeLabel at 8 read past the last row, so the
// authored label was never used).
const FIELD_ROWS = {
  heading: 0,
  eyebrow: 1,
  apiBaseUrl: 2,
  submitLabel: 3,
  submitTipUrl: 4,
  organizationLogo: 5,
  qrCodeUrl: 6,
  qrCodeLabel: 7,
};

function getLogoAlt(block) {
  const logo = block.querySelector('[data-aue-prop="organizationLogo"]')
    || getRows(block)[FIELD_ROWS.organizationLogo];
  const img = logo?.tagName === 'IMG' ? logo : logo?.querySelector('img');
  return normalizeText(getPropValue(block, 'organizationLogoAlt') || img?.getAttribute('alt'));
}

function getAuthoredAssetValue(block, name, columnIndex, extensionPattern) {
  const direct = getPropValue(block, name) || getLegacyValue(block, name, columnIndex);
  if (extensionPattern.test(direct)) return direct;

  const field = block.querySelector(`[data-aue-prop="${name}"]`);
  const fieldLink = getReferenceValue(field);
  if (extensionPattern.test(fieldLink)) return fieldLink;

  const legacyCell = getRows(block)[0]?.children[columnIndex];
  const legacyLink = getReferenceValue(legacyCell);
  if (extensionPattern.test(legacyLink)) return legacyLink;

  const compactCell = getRows(block)[columnIndex]?.children[0] || getRows(block)[columnIndex];
  const compactLink = getReferenceValue(compactCell);
  if (extensionPattern.test(compactLink)) return compactLink;

  const matchingLink = [...block.querySelectorAll('a[href]')]
    .map((link) => link.getAttribute('href') || '')
    .find((href) => extensionPattern.test(href));

  return matchingLink || direct || fieldLink || legacyLink;
}

function createField(labelText, name, type = 'text', placeholder = '') {
  const label = document.createElement('label');
  label.className = 'poster-results-field';

  const span = document.createElement('span');
  span.className = 'poster-results-field-label';
  span.textContent = labelText;

  const input = document.createElement('input');
  input.type = type;
  input.name = name;
  input.placeholder = placeholder;
  input.autocomplete = 'off';

  label.append(span, input);
  return input;
}

function createSelect(labelText, name, options) {
  const label = document.createElement('label');
  label.className = 'poster-results-field';

  const span = document.createElement('span');
  span.className = 'poster-results-field-label';
  span.textContent = labelText;

  const select = document.createElement('select');
  select.name = name;
  options.forEach(([value, text]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    select.append(option);
  });

  label.append(span, select);
  return select;
}

function createInfoTooltip(text) {
  const tip = document.createElement('span');
  tip.className = 'poster-results-near-me-tip';
  tip.tabIndex = 0;
  // The "i" icon is named by its tip text; a span needs a role to carry that name.
  tip.setAttribute('role', 'img');
  tip.setAttribute('aria-label', text);
  tip.append(document.createTextNode('i'));

  const tooltip = document.createElement('span');
  tooltip.className = 'poster-results-near-me-tooltip';
  tooltip.setAttribute('aria-hidden', 'true');
  tooltip.textContent = text;
  tip.append(tooltip);
  return tip;
}

function createRadioGroup(labelText, name, options) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'poster-results-radio-group';

  const legend = document.createElement('legend');
  legend.textContent = labelText;
  fieldset.append(legend);

  options.forEach(([value, text, tooltipText], index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = value;
    input.checked = index === 0;
    label.append(input, document.createTextNode(text));
    if (tooltipText) label.append(createInfoTooltip(tooltipText));
    fieldset.append(label);
  });

  return fieldset;
}
function createSortToggle(options) {
  const control = document.createElement('div');
  control.className = 'poster-results-sort-toggle';
  control.setAttribute('role', 'group');
  control.setAttribute('aria-label', 'Sort results');

  const label = document.createElement('span');
  label.className = 'poster-results-sort-label';
  label.textContent = 'Sort by';
  control.append(label);

  const buttons = document.createElement('div');
  buttons.className = 'poster-results-sort-options';
  options.forEach(([value, text], index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'poster-results-sort-option';
    button.dataset.sort = value;
    button.textContent = text;
    button.setAttribute('aria-pressed', String(index === 0));
    if (index === 0) button.classList.add('is-active');
    buttons.append(button);
  });
  control.append(buttons);
  return control;
}

function setStatus(node, message, type = '') {
  node.className = `poster-results-status${type ? ` is-${type}` : ''}`;
  node.textContent = message;
  node.hidden = !message;
}

// The poster API can take a couple of seconds to respond (photos are encoded
// server-side), so paint a poster-shaped placeholder immediately instead of
// leaving the visitor on a blank page. renderPosterDetail/renderAmberPosterDetail
// both replaceChildren() on the same container, so the bones clear themselves on
// render; clearSkeleton still runs on the error path to drop aria-busy.
//
// The three -skeleton classes below survive in poster-results.css for their
// GEOMETRY only (the 3:4 photo, the line stack, the 700px reflow). Their shimmer
// paint and keyframes were deleted when this moved onto the shared system: this
// block had the only hand-built skeleton on the site, and a second copy of the
// animation is exactly how it drifts out of sync with everything else.
function renderPosterSkeleton(container) {
  showSkeleton(container, {
    count: 1,
    item: 'poster-results-skeleton',
    media: 'poster-results-skeleton-photo',
    body: 'poster-results-skeleton-lines',
    lines: ['title', 'label', 'text:85', 'text:70', 'text:85', 'text:70'],
    label: 'Loading poster',
  });
}

function fullName(person) {
  return [person.firstName, person.middleName, person.lastName]
    .map(normalizeText)
    .filter(Boolean)
    .join(' ');
}

function displayName(person, fallback = 'Missing child poster') {
  return fullName(person) || normalizeText(person?.fullName || person?.name) || fallback;
}

function locationText(person) {
  return [
    person.missingCity || person.city || person.foundCity,
    person.missingState || person.state || person.foundState,
    person.missingCountry || person.country || person.foundCountry,
  ]
    .map(normalizeText)
    .filter(Boolean)
    .join(', ');
}

function posterReference(person) {
  return [person.orgPrefix, person.caseNumber, person.seqNumber || 1]
    .map(normalizeText)
    .filter(Boolean)
    .join('/');
}

function posterDetailUrl(person) {
  const [provider, caseNumber, seqNumber = '1'] = posterReference(person).split('/');
  const personType = person?.isChild === false ? 'related' : '';
  return buildPosterDetailHref({
    provider,
    caseNumber,
    sequenceNumber: seqNumber,
    posterPagePath: currentPosterPagePath(),
    details: {
      name: displayName(person, ''),
      image_url: normalizeText(person.image_url || person.imageUrl),
      thumbnail_url: normalizeText(person.thumbnail_url || person.thumbnailUrl),
      missing_city: normalizeText(person.missingCity || person.city),
      missing_state: normalizeText(person.missingState || person.state),
      missing_country: normalizeText(person.missingCountry || person.country),
      missing_date: normalizeText(person.missingDate || person.dateMissing || person.missingSince),
      age: normalizeText(person.age || person.ageNow),
      org_name: normalizeText(person.orgName),
      person_type: personType,
    },
  });
}

function amberCaseNumber(alert) {
  return normalizeText(
    alert?.case_number || alert?.caseNumber || alert?.amberId || alert?.amberCaseNumber,
  );
}

function canonicalPosterPath(directRequest) {
  if (!directRequest) return '';

  if (directRequest.type === 'amber') {
    return buildCleanPosterPath({
      provider: 'AMBER',
      caseNumber: directRequest.caseNumber,
      sequenceNumber: directRequest.personId || directRequest.seqNumber || '1',
    });
  }

  return buildCleanPosterPath({
    provider: directRequest.provider,
    caseNumber: directRequest.caseNumber,
    sequenceNumber: directRequest.num || '1',
  });
}

function replaceWithCanonicalPosterUrl(directRequest) {
  if (directRequest?.preview
    || (directRequest?.type === 'amber' && (directRequest.personId || directRequest.name))) return;

  const canonicalPath = canonicalPosterPath(directRequest);
  if (!canonicalPath || !window.history?.replaceState) return;

  // `print=1` survives the rewrite so the print page can be reloaded or shared.
  const query = new URLSearchParams();
  if (directRequest.personType === 'related') query.set('person_type', 'related');
  if (directRequest.printPage) query.set('print', '1');
  const search = query.toString() ? `?${query}` : '';
  const canonicalUrl = `${canonicalPath}${search}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (currentUrl !== canonicalUrl) {
    window.history.replaceState(null, '', canonicalUrl);
  }
}

function hasRenderablePosterPayload(payload) {
  const children = Array.isArray(payload?.children) ? payload.children : [];
  const child = children[0] || payload || {};
  const hasPhoto = normalizeText(
    child.image_url
      || child.thumbnail_url
      || child.imageUrl
      || child.thumbnailUrl
      || child.image?.image_url,
  ) || (Array.isArray(child.photos) && child.photos.length > 0);
  const hasLocation = normalizeText(
    child.missingCity
      || child.city
      || child.missingState
      || child.state
      || child.missingCountry
      || child.country,
  );
  const hasMissingDate = normalizeText(
    payload?.missingDate
      || payload?.dateMissing
      || payload?.missingSince
      || child.missingDate
      || child.dateMissing
      || child.missingSince,
  );
  return Boolean(
    normalizeText(payload?.caseNumber || child.caseNumber)
      || displayName(child, '')
      || hasPhoto
      || hasLocation
      || hasMissingDate,
  );
}

function computedPosterImageUrl(provider, caseNumber, seqNumber, size = '') {
  if (!provider || !caseNumber) return '';
  const suffix = size === 'thumbnail' ? 't' : '';
  return `https://api.missingkids.org/photographs/${provider}${caseNumber}c${seqNumber}${suffix}.jpg`;
}

// The public copy of a child's primary photo. A backup for when the poster API's
// photo can't be loaded - the same file the search results already show.
function publicChildPhotoUrl(payload, person) {
  const provider = normalizeText(
    person?.orgPrefix || payload?.organizationCode || payload?.orgPrefix,
  ).toUpperCase();
  const caseNumber = normalizeText(person?.caseNumber || payload?.caseNumber);
  const seq = normalizeText(person?.sequence_number || person?.seqNumber || person?.seqNum);
  return computedPosterImageUrl(provider, caseNumber, seq || '1');
}

function fallbackPosterPayload(directRequest) {
  if (!directRequest || directRequest.type !== 'poster') return {};

  const params = new URLSearchParams(window.location.search);
  const provider = normalizeText(directRequest.provider).toUpperCase();
  const caseNumber = normalizeText(directRequest.caseNumber);
  const seqNumber = normalizeText(directRequest.num) || '1';
  const imageUrl = normalizeText(params.get('image_url'))
    || computedPosterImageUrl(provider, caseNumber, seqNumber);
  const thumbnailUrl = normalizeText(params.get('thumbnail_url'))
    || computedPosterImageUrl(provider, caseNumber, seqNumber, 'thumbnail');
  const missingLocation = normalizeText(params.get('missing_location'));

  return {
    success: 1,
    version: 2,
    caseNumber,
    children: [{
      caseNumber,
      orgPrefix: provider,
      orgName: normalizeText(params.get('org_name')),
      seqNumber,
      name: normalizeText(params.get('name')),
      fullName: normalizeText(params.get('name')),
      image_url: imageUrl,
      imageUrl,
      thumbnail_url: thumbnailUrl,
      thumbnailUrl,
      missingCity: normalizeText(params.get('missing_city') || missingLocation),
      missingState: normalizeText(params.get('missing_state')),
      missingCountry: normalizeText(params.get('missing_country')),
      missingDate: normalizeText(params.get('missing_date')),
      age: normalizeText(params.get('age')),
    }],
  };
}

function posterPayloadForRender(payload, directRequest) {
  if (hasRenderablePosterPayload(payload)) return payload;

  // eslint-disable-next-line no-console
  console.warn('[poster-results] Poster detail API returned no renderable data; using fallback.', {
    directRequest,
    payload,
  });

  return fallbackPosterPayload(directRequest);
}

function sequenceNumber(person) {
  return normalizeText(person?.sequence_number || person?.seqNumber || person?.seqNum);
}

function personId(person) {
  return normalizeText(person?.personId || person?.personID || person?.id);
}

function amberPosterDetailUrl(alert, fallbackCaseNumber = '') {
  const caseNumber = amberCaseNumber(alert) || normalizeText(fallbackCaseNumber);
  if (!caseNumber) return '';

  return buildAmberPosterDetailHref({
    caseNumber,
    sequenceNumber: personId(alert) || sequenceNumber(alert) || '1',
    personId: personId(alert),
    name: displayName(alert, ''),
    posterPagePath: currentPosterPagePath(),
  });
}

function normalizedPersonName(person) {
  return displayName(person, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function matchingPerson(payload, sourcePerson = {}) {
  let people = [];
  if (Array.isArray(payload?.data)) {
    people = payload.data;
  } else if (Array.isArray(payload?.children)) {
    people = payload.children;
  }
  if (!people.length) return sourcePerson || payload || {};

  const sourceId = personId(sourcePerson);
  if (sourceId) {
    const match = people.find((person) => personId(person) === sourceId);
    if (match) return match;
  }

  const sourceSequence = sequenceNumber(sourcePerson);
  if (sourceSequence) {
    const match = people.find((person) => (
      sequenceNumber(person) === sourceSequence || personId(person) === sourceSequence
    ));
    if (match) return match;
  }

  const sourceName = normalizedPersonName(sourcePerson);
  if (sourceName) {
    const match = people.find((person) => normalizedPersonName(person) === sourceName);
    if (match) return match;
  }

  // Nothing in the link picks a person (e.g. /poster/AMBER/{case} with no person
  // id): the poster is about the missing child, so lead with the first one. Falling
  // back to the bare link details left a multi-person alert's main section blank.
  const isMissingChild = (person) => /^(?:child|missingchild)$/.test(
    normalizeText(person?.person_type || person?.personType).toLowerCase().replace(/[^a-z]/g, ''),
  );
  return people.find(isMissingChild) || people[0];
}

function firstValue(source, keys) {
  return keys.map((key) => source?.[key]).find((value) => normalizeText(value)) || '';
}

function deepFirstValue(source, keys, depth = 0) {
  if (!source || typeof source !== 'object' || depth > 4) return '';

  const direct = firstValue(source, keys);
  if (direct) return direct;

  return Object.values(source).reduce((found, value) => {
    if (found) return found;
    if (Array.isArray(value)) {
      return value.reduce((arrayFound, item) => (
        arrayFound || deepFirstValue(item, keys, depth + 1)
      ), '');
    }
    return deepFirstValue(value, keys, depth + 1);
  }, '');
}

function detailDeepValue(payload, child, keys) {
  return firstValue(child, keys)
    || firstValue(payload, keys)
    || deepFirstValue(child, keys)
    || deepFirstValue(payload, keys);
}

function firstArrayItem(...values) {
  return values.flatMap((value) => (Array.isArray(value) ? value : [])).find(Boolean) || {};
}

function firstArrayValue(value) {
  return Array.isArray(value) ? normalizeText(value[0]) : normalizeText(value);
}

function formatPhoneNumber(value) {
  const text = normalizeText(value);
  const digits = text.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return text;
}

function photoSource(photo) {
  if (!photo) return '';
  if (typeof photo === 'string') return photo;
  if (photo.base64) return `data:image/jpeg;base64,${photo.base64}`;
  // `url` is the backend photo proxy. A bare /Poster/... photoUri needs the poster
  // API's bearer token, so the browser can't load it - skip it rather than render a
  // broken image.
  const source = normalizeText(photo.url || photo.photoUrl || photo.photoUri);
  return /^(?:https?:|data:)/i.test(source) ? source : '';
}

function photoSourcesForFields(child, fields) {
  return fields
    .flatMap((key) => (Array.isArray(child?.[key]) ? child[key] : []))
    .map(photoSource)
    .map(normalizeText)
    .filter(Boolean);
}

function primaryPhotoSources(child) {
  return [
    ...photoSourcesForFields(child, ['photos']),
    child?.image_url,
    child?.thumbnail_url,
    child?.imageUrl,
    child?.thumbnailUrl,
    child?.image?.image_url,
  ].map(normalizeText).filter(Boolean);
}

function childPhotoSources(child) {
  return [
    ...photoSourcesForFields(child, ['photos', 'ageProgressionPhotos', 'extraPhotos']),
    ...primaryPhotoSources(child),
  ];
}

function vehiclePhotoSources(vehicle) {
  return [
    ...photoSourcesForFields(vehicle, ['photos', 'images']),
    vehicle?.image_url,
    vehicle?.thumbnail_url,
    vehicle?.imageUrl,
    vehicle?.thumbnailUrl,
    vehicle?.vehicleImage,
    vehicle?.vehiclePhoto,
    vehicle?.image?.image_url,
  ].map(normalizeText).filter(Boolean);
}

// `backupImages` are tried in order when the photo fails to load (e.g. the public
// api.missingkids.org copy of a poster photo); `fallbackImage` is the "no photo"
// placeholder shown last. With no placeholder, a photo that never loads drops the
// media column instead of leaving a broken image.
function createDetailMedia(image, alt, fallbackImage = '', backupImages = []) {
  const sources = [...new Set([image, ...backupImages].map(normalizeText).filter(Boolean))];
  const placeholder = normalizeText(fallbackImage);
  if (!sources.length && !placeholder) return null;

  const media = document.createElement('div');
  media.className = 'poster-results-detail-media';

  const img = document.createElement('img');
  img.alt = alt;
  img.loading = 'lazy';

  const showPlaceholder = () => {
    img.src = placeholder;
    img.alt = 'No photo submitted by investigating agency';
    media.classList.add('is-fallback-media');
  };

  let current = 0;
  if (sources.length) {
    [img.src] = sources;
  } else {
    showPlaceholder();
  }

  img.addEventListener('error', () => {
    if (media.classList.contains('is-fallback-media')) return;
    current += 1;
    if (current < sources.length) {
      img.src = sources[current];
    } else if (placeholder) {
      showPlaceholder();
    } else {
      media.closest('.poster-results-detail-layout')?.classList.add('is-no-photo');
      media.remove();
    }
  });

  media.append(img);
  return media;
}

function createDetailRow(label, value) {
  // Some fields (e.g. unidentified `races`) arrive as arrays; render them joined.
  const display = Array.isArray(value)
    ? value.map(normalizeText).filter(Boolean).join(', ')
    : normalizeText(value);
  if (!display) return null;
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = display;
  return [dt, dd];
}

function appendDetailRows(list, rows) {
  rows.forEach(([label, value]) => {
    const row = createDetailRow(label, value);
    if (row) list.append(...row);
  });
}

function arrayItems(value) {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
}

function uniqueItems(items, keyForItem) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyForItem(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function readablePersonType(person) {
  const rawType = firstValue(person, ['person_type', 'personType', 'type']);
  const normalized = rawType.toLowerCase().replace(/[^a-z]/g, '');
  if (normalized.includes('suspect')) return 'Suspect';
  if (normalized.includes('abductor')) return 'Abductor';
  if (normalized.includes('companion')) return 'Companion';
  if (normalized === 'child' || normalized.includes('missingchild')) return 'Missing Child';
  return rawType.replace(/([a-z])([A-Z])/g, '$1 $2') || 'Related Person';
}

function samePerson(a, b) {
  const aId = personId(a);
  const bId = personId(b);
  if (aId && bId && aId === bId) return true;

  const aSequence = sequenceNumber(a);
  const bSequence = sequenceNumber(b);
  if (aId && bSequence && aId === bSequence) return true;
  if (bId && aSequence && bId === aSequence) return true;
  if (aSequence && bSequence && aSequence === bSequence) return true;

  const aName = normalizedPersonName(a);
  const bName = normalizedPersonName(b);
  return Boolean(aName && bName && aName === bName);
}

function relatedAmberPeople(payload, selectedPerson) {
  const people = [
    ...arrayItems(payload?.related_people),
    ...arrayItems(payload?.companions),
    ...arrayItems(payload?.data),
    ...arrayItems(payload?.childBean?.personList),
  ].filter((person) => !samePerson(person, selectedPerson));

  return uniqueItems(people, (person) => (
    personId(person) || `${readablePersonType(person)}:${normalizedPersonName(person)}`
  ));
}

function vehicleItems(payload, selectedPerson) {
  const people = relatedAmberPeople(payload, selectedPerson);
  const vehicles = [
    ...arrayItems(payload?.vehicles),
    ...arrayItems(payload?.childBean?.vehicleList),
    ...arrayItems(selectedPerson?.vehicles),
    ...arrayItems(selectedPerson?.vehicleList),
    ...people.flatMap((person) => [
      ...arrayItems(person?.vehicles),
      ...arrayItems(person?.vehicleList),
    ]),
  ];

  return uniqueItems(vehicles, (vehicle) => (
    normalizeText(vehicle.vehicle_id || vehicle.vehicleId)
    || [vehicle.license_plate, vehicle.licensePlateText, vehicle.summary].map(normalizeText).join(':')
  ));
}

function vehicleSummary(vehicle) {
  return firstValue(vehicle, ['summary'])
    || joinValues([
      firstValue(vehicle, ['year', 'modelYear']),
      firstValue(vehicle, ['color', 'colorPrimary', 'primaryColor']),
      firstValue(vehicle, ['make']),
      firstValue(vehicle, ['model']),
      firstValue(vehicle, ['style', 'bodyStyle']),
    ], ' ');
}

function createLinkedNameElement(tagName, name, href, className = '') {
  const title = document.createElement(tagName);
  if (className) title.className = className;
  if (!href) {
    title.textContent = name;
    return title;
  }

  const link = document.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = 'poster-results-linked-name';
  link.textContent = name;
  title.append(link);
  return title;
}

function amberVehicleRows(vehicle) {
  const rows = [
    ['Make', firstValue(vehicle, ['make'])],
    ['Model', firstValue(vehicle, ['model'])],
    ['Year', firstValue(vehicle, ['year', 'modelYear'])],
    ['Color', firstValue(vehicle, ['color', 'colorPrimary', 'primaryColor'])],
    ['License plate', firstValue(vehicle, ['license_plate', 'licensePlateText', 'licensePlate'])],
    ['License state', firstValue(vehicle, ['license_state', 'licensePlateState', 'plateState'])],
    ['Description', firstValue(vehicle, ['description', 'vehicleDescription'])],
  ];

  if (!rows.some(([, value]) => normalizeText(value))) {
    rows.unshift(['Vehicle', vehicleSummary(vehicle)]);
  }

  return rows;
}

function appendPhotoGallery(container, child, name, sources = childPhotoSources(child)) {
  const photos = [...new Set(sources)];
  if (photos.length <= 1) return;

  const gallery = document.createElement('div');
  gallery.className = 'poster-results-detail-gallery';
  photos.forEach((src) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'poster-results-detail-thumb';
    const img = document.createElement('img');
    img.src = src;
    img.alt = name;
    img.loading = 'lazy';
    img.addEventListener('error', () => button.remove());
    button.append(img);
    button.addEventListener('click', () => {
      const main = container.querySelector('.poster-results-detail-media img');
      if (main) main.src = src;
    });
    gallery.append(button);
  });
  container.querySelector('.poster-results-detail-body')?.append(gallery);
}

function createSupplementaryPhotoSection(title, sources, name) {
  const photos = [...new Set(sources)];
  if (!photos.length) return null;

  const section = document.createElement('section');
  section.className = 'poster-results-participant poster-results-supplementary-photos';

  const heading = document.createElement('h4');
  heading.className = 'poster-results-participant-heading';
  heading.textContent = title;
  section.append(heading);

  const layout = document.createElement('div');
  layout.className = 'poster-results-detail-layout';
  const media = document.createElement('div');
  media.className = 'poster-results-detail-media';
  const [firstPhoto] = photos;
  const image = document.createElement('img');
  image.src = firstPhoto;
  image.alt = `${name} - ${title}`;
  image.loading = 'lazy';
  media.append(image);

  const body = document.createElement('div');
  body.className = 'poster-results-detail-body';
  appendPhotoGallery({
    querySelector: (selector) => (selector === '.poster-results-detail-media img' ? image : body),
  }, null, name, photos);

  layout.append(media, body);
  section.append(layout);
  return section;
}

function formatAgencyLine(payload, child) {
  const contact = firstArrayItem(child?.contacts, payload?.contacts);
  const agency = detailDeepValue(payload, child, [
    'investigatingAgency',
    'lawEnforcementAgency',
    'policeDepartment',
    'agencyName',
    'contactAgency',
    'policeDepartmentName',
    'investigatingAgencyName',
    'investigatingAgencyDisplayName',
    'leadAgency',
    'leadAgencyName',
    'displayAgency',
    'displayAgencyName',
    'orgName',
    'departmentName',
  ]) || normalizeText(contact.name);
  const agencyState = detailDeepValue(payload, child, [
    'investigatingAgencyState',
    'lawEnforcementAgencyState',
    'policeDepartmentState',
    'agencyState',
    'leadAgencyState',
    'orgState',
    'state',
  ]) || normalizeText(contact.state);
  const phone = detailDeepValue(payload, child, [
    'agencyPhone',
    'phone',
    'phoneNumber',
    'contactPhone',
    'lawEnforcementPhone',
    'investigatingAgencyPhone',
    'investigatingAgencyPhoneNumber',
    'policeDepartmentPhone',
    'agencyPhoneNumber',
    'leadAgencyPhone',
    'leadAgencyPhoneNumber',
    'orgPhone',
    'telephone',
    'telephoneNumber',
    'phoneNumbers',
  ]) || firstArrayValue(contact.phoneNumbers);

  const agencyWithState = agency && agencyState && !agency.includes(`(${agencyState})`)
    ? `${agency} (${agencyState})`
    : agency;

  return { agency: agencyWithState, phone: formatPhoneNumber(phone) };
}

function agencyLines(payload, child) {
  const contacts = uniqueItems([
    ...arrayItems(child?.contacts),
    ...arrayItems(payload?.contacts),
  ], (contact) => [
    normalizeText(contact.name),
    normalizeText(contact.state),
    firstArrayValue(contact.phoneNumbers),
  ].join(':')).map((contact) => {
    const name = normalizeText(contact.name);
    const state = normalizeText(contact.state);
    return {
      agency: name && state && !name.includes(`(${state})`) ? `${name} (${state})` : name,
      phone: formatPhoneNumber(firstArrayValue(contact.phoneNumbers)),
    };
  }).filter(({ agency, phone }) => agency || phone);

  if (contacts.length) return contacts;

  const fallback = formatAgencyLine(payload, child);
  return fallback.agency || fallback.phone ? [fallback] : [];
}

function posterNarrative(payload, child) {
  const keys = [
    'circumstances',
    'circumstance',
    'missingCircumstances',
    'caseCircumstances',
    'description',
    'posterDescription',
    'posterText',
    'posterCopy',
    'remarks',
    'remark',
    'caseRemarks',
    'comment',
    'comments',
    'narrative',
    'childDescription',
    'otherInfo',
    'additionalInformation',
  ];
  return detailDeepValue(payload, child, keys);
}

// The poster page's action bar keeps its own look: a named exception to the button
// standard (see BUTTONS in styles/styles.css), styled in poster-results.css.
function createActionLink(label, href) {
  const link = document.createElement('a');
  link.className = 'poster-results-detail-action';
  link.href = href;
  link.textContent = label;
  return link;
}

// eslint-disable-next-line no-unused-vars -- Retained while the action is temporarily disabled.
function createReportSightingLink(childName) {
  const url = new URL(QUICK_REPORT_PATH, window.location.origin);
  url.searchParams.set('missingName', childName);
  url.searchParams.set('posterUrl', window.location.href);

  const link = createActionLink('REPORT A SIGHTING', url.pathname + url.search);
  link.classList.add('poster-results-detail-report-sighting');

  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('stroke-width', '2');
  icon.append(path);

  const pupil = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  pupil.setAttribute('cx', '12');
  pupil.setAttribute('cy', '12');
  pupil.setAttribute('r', '2.75');
  pupil.setAttribute('fill', 'none');
  pupil.setAttribute('stroke', 'currentColor');
  pupil.setAttribute('stroke-width', '2');
  icon.append(pupil);

  link.prepend(icon);
  return link;
}
function createActionButton(label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'poster-results-detail-action';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function createShareButton() {
  return createActionButton('SHARE', () => {
    const shareData = {
      title: document.title,
      url: window.location.href,
    };

    if (navigator.share) {
      navigator.share(shareData).catch(() => {});
      return;
    }

    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
    }
  });
}

// The tip form (same site) opens with the child it is about: missingName, img and
// posterUrl are the legacy quick report's parameters, which missing-child-quick-report
// reads. A link to another site is left as authored.
function submitTipHref(config, tip = {}) {
  const url = new URL(config.submitTipUrl || DEFAULTS.submitTipUrl, window.location.origin);
  if (url.origin !== window.location.origin) return url.href;
  [['missingName', tip.name], ['img', tip.image], ['posterUrl', tip.posterUrl]]
    .forEach(([key, value]) => {
      if (normalizeText(value)) url.searchParams.set(key, normalizeText(value));
    });
  return `${url.pathname}${url.search}${url.hash}`;
}

function createActionBar(config, options = {}) {
  const {
    includePrint = true, includeTip = true, reportSightingName = '', tip = {},
  } = options;
  const actions = document.createElement('div');
  actions.className = 'poster-results-detail-actions';

  actions.append(createActionLink('CALL 911', 'tel:911'));
  if (includeTip) actions.append(createActionLink('SUBMIT A TIP', submitTipHref(config, tip)));
  if (includePrint) {
    actions.append(createActionButton('PRINT POSTER', () => window.print()));
  }
  if (reportSightingName) {
    // actions.append(createReportSightingLink(reportSightingName));
  }
  actions.append(createShareButton());

  return actions;
}

function createOrganizationMark(config) {
  const wrap = document.createElement('div');
  wrap.className = 'poster-results-detail-logo';

  if (config.organizationLogo) {
    const img = document.createElement('img');
    img.src = config.organizationLogo;
    img.alt = config.organizationLogoAlt;
    wrap.append(img);
    return wrap;
  }

  const kicker = document.createElement('span');
  kicker.textContent = 'National Center for';
  const name = document.createElement('strong');
  name.textContent = 'Missing & Exploited';
  const suffix = document.createElement('span');
  suffix.textContent = 'Children';
  wrap.append(kicker, name, suffix);
  return wrap;
}

// `showCaseNumbers: false` drops the "Alert #" and "NCMEC:" lines. AMBER posters use it:
// on an AMBER alert both lines print the same AMBER alert ID (the case number IS that ID),
// and the client asked for the alert ID to come off AMBER posters.
function createDetailFooter(config, payload, child, { showCaseNumbers = true } = {}) {
  const footer = document.createElement('div');
  footer.className = 'poster-results-detail-footer';
  footer.append(createOrganizationMark(config));

  const info = document.createElement('div');
  info.className = 'poster-results-detail-footer-info';

  const agencies = agencyLines(payload, child);
  if (agencies.length) {
    const agency = document.createElement('p');
    agency.className = 'poster-results-detail-agency';
    agencies.forEach((entry, index) => {
      if (index) agency.append(document.createTextNode(' or '));
      agency.append(document.createTextNode(entry.agency || 'Law Enforcement Agency'));
      if (entry.phone) {
        const phone = document.createElement('a');
        phone.href = `tel:${entry.phone.replace(/[^\d+]/g, '')}`;
        phone.textContent = entry.phone;
        agency.append(document.createTextNode(' '), phone);
      }
    });
    info.append(agency);
  }

  const caseNumber = payload?.caseNumber
    || payload?.case_number
    || child.caseNumber
    || child.case_number;
  const alertNumber = firstValue(child, [
    'alert_number', 'alertNumber', 'amber_alert_number', 'amberAlertNumber',
  ]) || amberCaseNumber(child);
  if (alertNumber && showCaseNumbers) {
    const alert = document.createElement('p');
    alert.className = 'poster-results-detail-alert-number';
    alert.textContent = `Alert #: ${alertNumber}`;
    info.append(alert);
  }
  if (caseNumber && showCaseNumbers) {
    const ncmec = document.createElement('p');
    ncmec.className = 'poster-results-detail-case';
    ncmec.textContent = `NCMEC: ${caseNumber}`;
    info.append(ncmec);
  }

  footer.append(info);
  return footer;
}

function createMissingChildHeading(label = 'Missing Child') {
  const heading = document.createElement('div');
  heading.className = 'poster-results-missing-child-heading';
  const start = document.createElement('span');
  const text = document.createElement('h1');
  text.textContent = label;
  const end = document.createElement('span');
  heading.append(start, text, end);
  return heading;
}

function isUnidentifiedPoster(payload, child) {
  return payload?.unidentified === true
    || Boolean(normalizeText(child?.dateFound || child?.foundCity || child?.foundState));
}

// The legacy poster's age rule (PosterService.makeParticipant): a person counts as a
// child only when their age now (ageNow, else approximateAge) is a whole number under 18.
// A blank age or an estimated range ("8-20") does not count.
function isUnderEighteen(person) {
  const age = normalizeText(firstValue(person, ['ageNow', 'age', 'approximateAge']));
  return /^[-+]?\d+$/.test(age) && Number(age) < 18;
}

// The title follows the person the poster is about: "Missing" once they are 18 or
// older (a child missing since 1978 is now an adult), "Missing Child" under 18, and
// "Missing Children" when another child on the case is also under 18 (legacy
// PosterService.parsePosterData).
function posterTypeLabel(children, unidentified) {
  if (unidentified) return 'Unidentified';
  if (!isUnderEighteen(children[0])) return 'Missing';
  return children.filter(isUnderEighteen).length > 1 ? 'Missing Children' : 'Missing Child';
}

// Each person's own heading, by the same age rule (legacy PosterService.makeParticipant):
// the poster's subject is "Missing Child" or "Missing"; anyone else on the case is an
// "Associated Child" under 18 and an "Associated Companion" otherwise (an adult sibling,
// or a sibling missing for decades). Everyone on an unidentified case is "Unidentified".
function participantHeading(person, subject, unidentified) {
  if (unidentified) return 'Unidentified';
  const child = isUnderEighteen(person);
  if (subject) return child ? 'Missing Child' : 'Missing';
  return child ? 'Associated Child' : 'Associated Companion';
}

// Simple line icons (Lucide-style) shown beside each fact, matching the legacy
// poster. stroke="currentColor" so they inherit the surrounding text color.
const POSTER_FACT_ICONS = {
  date: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  location: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  age: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 10h2"/><path d="M16 14h2"/><path d="M6.17 15a3 3 0 0 1 5.66 0"/><circle cx="9" cy="11" r="2"/>',
  gender: '<circle cx="12" cy="8" r="4"/><path d="M6 21v-1a6 6 0 0 1 12 0v1"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  vehicle: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
  id: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 7h.01"/><path d="M11 7h6"/><path d="M11 11h6"/><path d="M11 15h6"/><path d="M7 11h.01"/><path d="M7 15h.01"/>',
};

function posterFactIcon(name) {
  const icon = document.createElement('span');
  icon.className = 'poster-results-fact-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${POSTER_FACT_ICONS[name] || ''}</svg>`;
  return icon;
}

function formatPosterDate(value) {
  const text = normalizeText(value);
  if (!text) return '';

  const dateOnly = text
    .replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*(?:AM|PM)?(?:\s+[A-Za-z]+)?$/i, '')
    .trim();
  const isoDate = dateOnly.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (!isoDate) return dateOnly || text;

  const [, year, month, day] = isoDate;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)) return dateOnly;

  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatPosterLocation(value) {
  return normalizeText(value)
    .replace(/,\s*(?:US|USA|United States)$/i, '')
    .trim();
}
function capitalizeWords(value) {
  return normalizeText(value).toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

function participantFacts(person, unidentified) {
  const date = formatPosterDate(firstValue(person, ['missingDate', 'dateMissing', 'missingSince', 'dateFound', 'foundDate']));
  const location = formatPosterLocation(locationText(person));
  const age = firstValue(person, ['approximateAge', 'age', 'ageNow']);
  const gender = firstValue(person, ['sex', 'gender']);

  const facts = [];
  if (date) facts.push({ icon: 'date', label: unidentified ? 'Date Found' : 'Missing Since', value: date });
  if (location) facts.push({ icon: 'location', label: unidentified ? 'Location Found' : '', value: location });
  if (age && `${age}` !== '-1') {
    facts.push({ icon: 'age', label: unidentified ? 'Estimated Age' : 'Age Now', value: `${age} Years Old` });
  }
  if (gender) facts.push({ icon: 'gender', label: '', value: capitalizeWords(gender) });
  return facts;
}

// The value carries the weight, not the label ("Missing Since: **October 20, 2026**").
// `plain` facts are running prose (an AMBER description) and stay regular weight.
function appendFactRows(container, facts) {
  facts.forEach(({
    icon, label, value, plain = false,
  }) => {
    if (!normalizeText(value)) return;
    const row = document.createElement('p');
    row.className = 'poster-results-fact';
    row.append(posterFactIcon(icon));

    const text = document.createElement('span');
    text.className = 'poster-results-fact-text';
    if (label) {
      const labelEl = document.createElement('span');
      labelEl.className = 'poster-results-fact-label';
      labelEl.textContent = `${label}: `;
      text.append(labelEl);
    }
    const valueEl = document.createElement('span');
    valueEl.className = `poster-results-fact-value${plain ? ' is-plain' : ''}`;
    valueEl.textContent = value;
    text.append(valueEl);
    row.append(text);
    container.append(row);
  });
}

function participantPosterUrl(payload, person, isMain, personType = '') {
  if (isMain) return '';
  const provider = normalizeText(
    person.orgPrefix || payload?.organizationCode || payload?.orgPrefix,
  );
  const caseNumber = normalizeText(
    person.caseNumber || payload?.caseNumber || payload?.case_number,
  );
  const seq = normalizeText(sequenceNumber(person));
  if (!provider || !caseNumber || !seq) return '';
  const href = buildCleanPosterPath({ provider, caseNumber, sequenceNumber: seq });
  return personType === 'related' ? `${href}?person_type=related` : href;
}

function buildParticipantSection(payload, {
  person, heading, main, unidentified, facts, href, fallbackImage = '', backupImages = [],
}) {
  const section = document.createElement('section');
  section.className = `poster-results-participant${main ? ' is-main' : ''}`;

  if (heading) {
    const headingEl = document.createElement('h4');
    headingEl.className = 'poster-results-participant-heading';
    headingEl.textContent = heading;
    section.append(headingEl);
  }

  const layout = document.createElement('div');
  layout.className = 'poster-results-detail-layout';

  const name = displayName(person, heading || 'Missing Child');
  const image = childPhotoSources(person)[0];
  const media = createDetailMedia(image, name, fallbackImage, backupImages);
  if (media) {
    layout.append(media);
  } else {
    layout.classList.add('is-no-photo');
  }

  const body = document.createElement('div');
  body.className = 'poster-results-detail-body';

  const title = createLinkedNameElement(
    'h3',
    name,
    href === undefined ? participantPosterUrl(payload, person, main) : href,
    'poster-results-detail-name',
  );
  body.append(title);

  const ncic = firstValue(person, ['ncicNumber', 'ncic']);
  const namus = firstValue(person, ['namus', 'namUs', 'namusNumber', 'namUsNumber']);
  if (ncic || namus) {
    const ncicEl = document.createElement('p');
    ncicEl.className = 'poster-results-detail-ncic';
    ncicEl.textContent = [
      ncic ? `NCIC# ${ncic}` : '',
      namus ? `NamUs# ${namus}` : '',
    ].filter(Boolean).join(', ');
    body.append(ncicEl);
  }

  const factsEl = document.createElement('div');
  factsEl.className = 'poster-results-detail-facts';
  appendFactRows(factsEl, facts ?? participantFacts(person, unidentified));
  body.append(factsEl);

  if (main) {
    const narrative = posterNarrative(payload, person);
    if (narrative) {
      const copy = document.createElement('p');
      copy.className = 'poster-results-detail-copy';
      copy.textContent = narrative;
      body.append(copy);
    }
  }

  layout.append(body);
  section.append(layout);
  appendPhotoGallery(section, person, name, unidentified
    ? primaryPhotoSources(person)
    : childPhotoSources(person));
  return section;
}

/* ---------------------------------------------------------------------------
   Print flyer. "Print Poster" (and the browser's own Print) prints this one-page
   flyer instead of the web page. It mirrors the legacy poster.print.html:
   - up to two photos a person: the first photo, then the first age progression or,
     failing that, the second photo (legacy picks the same two);
   - companions and other related people under "Possible Associate(s)";
   - a QR code back to the poster plus the 1-800-THE-LOST hotline;
   - 4+ children in a grid so the whole case fits one page.
   It is display:none on screen; the print stylesheet hides everything else. */
const QR_SCRIPT_PATH = '/scripts/qrcode-generator.min.js';

function printPhotoSources(person) {
  const photos = photoSourcesForFields(person, ['photos']);
  const [progression] = photoSourcesForFields(person, ['ageProgressionPhotos']);
  const first = photos[0] || childPhotoSources(person)[0];
  return [...new Set([first, progression || photos[1]].filter(Boolean))];
}

function createPrintPerson(person, unidentified, fallbackName) {
  const card = document.createElement('div');
  card.className = 'poster-results-print-person';

  const photos = document.createElement('div');
  photos.className = 'poster-results-print-photos';
  printPhotoSources(person).forEach((src) => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.addEventListener('error', () => img.remove());
    photos.append(img);
  });
  if (photos.childElementCount) {
    card.append(photos);
  } else {
    card.classList.add('is-no-photo');
  }

  const info = document.createElement('div');
  info.className = 'poster-results-print-info';
  const name = document.createElement('div');
  name.className = 'poster-results-print-name';
  name.textContent = displayName(person, fallbackName);
  info.append(name);

  const ncic = firstValue(person, ['ncicNumber', 'ncic']);
  const namus = firstValue(person, ['namus', 'namUs', 'namusNumber', 'namUsNumber']);
  if (ncic || namus) {
    const ids = document.createElement('div');
    ids.className = 'poster-results-print-ids';
    ids.textContent = [ncic ? `NCIC# ${ncic}` : '', namus ? `NamUs# ${namus}` : '']
      .filter(Boolean).join(', ');
    info.append(ids);
  }

  appendFactRows(info, participantFacts(person, unidentified));
  card.append(info);
  return card;
}

// Children: 1 person = large photos beside the facts; 2-3 = one row each; 4 = a 2-across
// grid; 5+ = 3-across. Associates get their own compact rows (is-associates). The class
// is the only thing the print stylesheet keys off.
function printLayoutClass(count) {
  if (count <= 1) return 'is-single';
  if (count <= 3) return 'is-rows';
  return count === 4 ? 'is-grid-2' : 'is-grid-3';
}

function createPrintGroup(people, unidentified, fallbackName, layout) {
  const group = document.createElement('div');
  group.className = `poster-results-print-people ${layout}`;
  people.forEach((person) => group.append(createPrintPerson(person, unidentified, fallbackName)));
  return group;
}

function createQrSvg(text) {
  const { qrcode } = window;
  if (typeof qrcode !== 'function') return null;
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();

  const count = qr.getModuleCount();
  const quiet = 2;
  let path = '';
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${count + quiet * 2} ${count + quiet * 2}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(ns, 'path');
  shape.setAttribute('d', path);
  shape.setAttribute('fill', '#000');
  svg.append(shape);
  return svg;
}

// The QR library is only needed for printing, so it loads after the poster renders.
// If it fails, the panel keeps its text (hotline, "scan" line drops with the code).
async function attachPrintQr(slot, url) {
  try {
    await loadScript(`${window.hlx?.codeBasePath || ''}${QR_SCRIPT_PATH}`);
    const svg = createQrSvg(url);
    if (!svg) throw new Error('QR library unavailable');
    slot.append(svg);
  } catch (error) {
    slot.closest('.poster-results-print-help')?.classList.add('is-no-qr');
    slot.remove();
  }
}

function printPosterUrl(payload, mainChild) {
  const path = buildCleanPosterPath({
    provider: normalizeText(
      mainChild?.orgPrefix || payload?.organizationCode || payload?.orgPrefix,
    ),
    caseNumber: normalizeText(
      mainChild?.caseNumber || payload?.caseNumber || payload?.case_number,
    ),
    sequenceNumber: '1',
  });
  return path ? new URL(path, window.location.origin).href : window.location.href;
}

function createPrintHelpPanel(url) {
  const panel = document.createElement('div');
  panel.className = 'poster-results-print-help';

  const heading = document.createElement('div');
  heading.className = 'poster-results-print-help-title';
  heading.textContent = 'How you can help';

  const qr = document.createElement('div');
  qr.className = 'poster-results-print-qr';
  attachPrintQr(qr, url);

  const list = document.createElement('ul');
  [['is-scan', 'Scan, view & share'], ['', 'Report a sighting: call 911 or 1-800-THE-LOST']]
    .forEach(([className, text]) => {
      const item = document.createElement('li');
      if (className) item.className = className;
      item.textContent = text;
      list.append(item);
    });

  panel.append(heading, qr, list);
  return panel;
}

function createPrintFlyer(payload, config, {
  children, associates, unidentified, label,
}) {
  const mainChild = children[0] || {};
  const flyer = document.createElement('div');
  flyer.className = 'poster-results-print';
  flyer.setAttribute('aria-hidden', 'true');

  const title = document.createElement('div');
  title.className = 'poster-results-print-title';
  const titleText = document.createElement('span');
  titleText.textContent = label;
  title.append(document.createElement('span'), titleText, document.createElement('span'));

  const main = document.createElement('div');
  main.className = 'poster-results-print-main';
  main.append(createPrintGroup(
    children,
    unidentified,
    unidentified ? 'Unidentified Person' : 'Missing Child',
    printLayoutClass(children.length),
  ));

  if (associates.length) {
    const section = document.createElement('div');
    section.className = 'poster-results-print-associates';
    const heading = document.createElement('div');
    heading.className = 'poster-results-print-associates-heading';
    heading.textContent = associates.length > 1 ? 'Possible Associates' : 'Possible Associate';
    section.append(heading, createPrintGroup(
      associates,
      false,
      'Possible Associate',
      associates.length > 1 ? 'is-associates is-two-up' : 'is-associates',
    ));
    main.append(section);
  }

  const narrative = posterNarrative(payload, mainChild);
  if (narrative) {
    const copy = document.createElement('div');
    copy.className = 'poster-results-print-description';
    copy.textContent = narrative;
    main.append(copy);
  }

  const aside = document.createElement('div');
  aside.className = 'poster-results-print-aside';
  aside.append(createPrintHelpPanel(printPosterUrl(payload, mainChild)));

  const agencies = agencyLines(payload, mainChild);
  if (agencies.length) {
    const contacts = document.createElement('div');
    contacts.className = 'poster-results-print-contacts';
    agencies.forEach(({ agency, phone }) => {
      const line = document.createElement('div');
      line.className = 'poster-results-print-contact';
      line.textContent = agency || 'Law Enforcement Agency';
      if (phone) {
        const number = document.createElement('span');
        number.className = 'poster-results-print-phone';
        number.textContent = phone;
        line.append(' ', number);
      }
      contacts.append(line);
    });
    aside.append(contacts);
  }

  aside.append(createOrganizationMark(config));
  const caseNumber = normalizeText(
    payload?.caseNumber || payload?.case_number || mainChild.caseNumber,
  );
  if (caseNumber) {
    const caseLine = document.createElement('div');
    caseLine.className = 'poster-results-print-case';
    caseLine.textContent = `NCMEC: ${caseNumber}`;
    aside.append(caseLine);
  }

  const body = document.createElement('div');
  body.className = 'poster-results-print-body';
  body.append(main, aside);
  flyer.append(title, body);
  return flyer;
}

// The print page (?print=1) shows the flyer as a Letter sheet instead of the poster,
// with a screen-only bar (Print, Back to poster) that never prints.
function enterPrintPage(container, flyer, mainChild, backHref) {
  document.body.classList.add('poster-results-print-page');
  document.title = `Print Poster: ${displayName(mainChild, 'Missing Child')}`;

  const toolbar = document.createElement('div');
  toolbar.className = 'poster-results-print-toolbar';

  const print = document.createElement('button');
  print.type = 'button';
  print.textContent = 'Print';
  print.addEventListener('click', () => window.print());
  applyButtonStyle(print, 'primary');

  const back = document.createElement('a');
  back.href = backHref;
  back.textContent = 'Back to poster';
  applyButtonStyle(back, 'secondary');

  toolbar.append(print, back);
  container.insertBefore(toolbar, flyer);
}

function renderPosterDetail(container, meta, payload, config, onBack, {
  printPage = false, backHref = '',
} = {}) {
  container.replaceChildren();
  meta.textContent = '';

  const children = Array.isArray(payload?.children) && payload.children.length
    ? payload.children
    : [payload || {}];
  const companions = arrayItems(payload?.companions);
  const mainChild = children[0] || {};
  const selectedRelated = payload?.selectedPersonType === 'related' && companions.length > 0;
  const unidentified = !selectedRelated && isUnidentifiedPoster(payload, mainChild);

  const detail = document.createElement('article');
  detail.className = 'poster-results-detail';

  // A tip is always about the case's child, even on a companion's poster.
  detail.append(
    createMissingChildHeading(selectedRelated
      ? readablePersonType(companions[0])
      : posterTypeLabel(children, unidentified)),
    createActionBar(config, {
      tip: {
        name: displayName(mainChild, ''),
        image: childPhotoSources(mainChild)[0],
        posterUrl: printPosterUrl(payload, mainChild),
      },
    }),
  );

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'poster-results-detail-back';
  back.textContent = 'Back to results';
  applyButtonStyle(back, 'secondary');
  back.addEventListener('click', onBack);
  detail.append(back);

  const childEntries = children.map((person, index) => ({
    person,
    main: !selectedRelated && index === 0,
    unidentified,
    // The poster's subject is already named by the h1, so it gets no heading of its own,
    // except on a companion's poster, where the child is listed after the companion.
    heading: index === 0 && !selectedRelated
      ? ''
      : participantHeading(person, index === 0, unidentified),
    backupImages: [publicChildPhotoUrl(payload, person)],
  }));
  const companionEntries = companions.map((person, index) => ({
    person,
    main: selectedRelated && index === 0,
    unidentified: false,
    heading: capitalizeWords(firstValue(person, ['companionType']) || 'Companion'),
    href: selectedRelated && index === 0
      ? ''
      : participantPosterUrl(payload, person, false, 'related'),
  }));
  const otherRelatedEntries = [
    ...arrayItems(payload?.suspects),
    ...arrayItems(payload?.abductors),
    ...arrayItems(payload?.related_people),
    ...arrayItems(payload?.relatedPeople),
  ].map((person) => ({
    person,
    main: false,
    unidentified: false,
    heading: readablePersonType(person),
    href: participantPosterUrl(payload, person, false, 'related'),
  }));
  const entries = selectedRelated
    ? [...companionEntries, ...childEntries, ...otherRelatedEntries]
    : [...childEntries, ...companionEntries, ...otherRelatedEntries];

  uniqueItems(entries, (entry) => (
    personId(entry.person)
      || (sequenceNumber(entry.person)
        ? `${entry.main ? 'main' : entry.heading}:${sequenceNumber(entry.person)}`
        : '')
      || `${entry.heading}:${normalizedPersonName(entry.person)}`
  )).forEach((entry) => detail.append(buildParticipantSection(payload, entry)));
  // Case-level extra photos belong to the whole case, not one child, so they get
  // their own section on every poster type (the legacy poster shows them too).
  const caseExtraPhotos = photoSourcesForFields(payload, ['extraPhotos']);
  if (unidentified) {
    const ageProgressionPhotos = createSupplementaryPhotoSection(
      'Age-Progression Photos',
      photoSourcesForFields(mainChild, ['ageProgressionPhotos']),
      displayName(mainChild, 'Unidentified Person'),
    );
    const extraPhotos = createSupplementaryPhotoSection(
      'Extra Photos',
      [...photoSourcesForFields(mainChild, ['extraPhotos']), ...caseExtraPhotos],
      displayName(mainChild, 'Unidentified Person'),
    );
    if (ageProgressionPhotos) detail.append(ageProgressionPhotos);
    if (extraPhotos) detail.append(extraPhotos);
  } else {
    const extraPhotos = createSupplementaryPhotoSection(
      'Extra Photos',
      caseExtraPhotos,
      displayName(mainChild, 'Missing Child'),
    );
    if (extraPhotos) detail.append(extraPhotos);
  }
  detail.append(createDetailFooter(config, payload, mainChild));

  const flyer = createPrintFlyer(payload, config, {
    children,
    associates: uniqueItems(
      [...companions, ...otherRelatedEntries.map((entry) => entry.person)],
      (person) => personId(person)
        || `${sequenceNumber(person)}:${normalizedPersonName(person)}`,
    ),
    unidentified: isUnidentifiedPoster(payload, mainChild),
    label: posterTypeLabel(children, isUnidentifiedPoster(payload, mainChild)),
  });
  container.append(detail, flyer);
  document.body.classList.add('poster-results-printable');
  if (printPage) enterPrintPage(container, flyer, mainChild, backHref || window.location.pathname);
}

// Vehicle information is a peer section so AMBER posters follow the same
// stacked structure as missing-child posters.
function createAmberVehicleSection(payload, selectedPerson) {
  const vehicles = vehicleItems(payload, selectedPerson);
  if (!vehicles.length) return null;

  const section = document.createElement('section');
  section.className = 'poster-results-participant poster-results-amber-vehicle-section';

  const heading = document.createElement('h4');
  heading.className = 'poster-results-participant-heading';
  heading.textContent = 'Vehicle Information';
  section.append(heading);

  const list = document.createElement('div');
  list.className = 'poster-results-amber-vehicle-list';
  vehicles.forEach((vehicle) => {
    const vehicleRow = document.createElement('div');
    vehicleRow.className = 'poster-results-amber-vehicle';

    const media = createDetailMedia(
      vehiclePhotoSources(vehicle)[0],
      vehicleSummary(vehicle) || 'Vehicle',
      AMBER_NO_PHOTO_IMAGE,
    );
    if (media) vehicleRow.append(media);

    const details = document.createElement('dl');
    appendDetailRows(details, amberVehicleRows(vehicle));
    if (!details.children.length) return;
    vehicleRow.append(details);
    list.append(vehicleRow);
  });

  if (list.children.length) section.append(list);
  return list.children.length ? section : null;
}

// AMBER alert metadata, shown below the red AMBER ALERT poster heading.
// eslint-disable-next-line no-unused-vars -- Replaced by ordered poster facts.
function createAmberBanner(payload, alert) {
  const banner = document.createElement('div');
  banner.className = 'poster-results-amber-banner';

  const meta = document.createElement('div');
  meta.className = 'poster-results-amber-banner-meta';

  const issuedValue = alert.issued_for || alert.issuedFor
    || firstValue(alert, ['state', 'missing_state', 'missingState']);
  const issuedFor = document.createElement('p');
  issuedFor.className = 'poster-results-amber-banner-issued';
  const issuedStrong = document.createElement('strong');
  issuedStrong.textContent = issuedValue || 'Active alert';
  issuedFor.append('Issued for ', issuedStrong);
  meta.append(issuedFor);

  const caseNumber = payload.case_number || payload.caseNumber
    || alert.case_number || alert.caseNumber;
  if (caseNumber) {
    const caseText = document.createElement('p');
    caseText.className = 'poster-results-amber-banner-case';
    caseText.textContent = `Alert #${caseNumber}`;
    meta.append(caseText);
  }

  if (payload?.preview === true) {
    const preview = document.createElement('p');
    preview.className = 'poster-results-amber-preview-notice';
    preview.textContent = 'Archived staging preview - not an active alert';
    banner.append(preview);
  }

  banner.append(meta);
  return banner;
}

// AMBER uses the same icon-led fact rows as the other poster types. Keeping
// the physical details in this sequence avoids a separate card and lets every
// participant section share one visual language.
function amberSubjectFacts(person, alert = null) {
  const facts = [];
  // A field the feed leaves blank (no race, no hair colour...) drops its whole row; the
  // poster never prints an empty "Race:" label. The alert ID is not shown (client request).
  if (alert) {
    const issuedFor = firstValue(alert, ['issued_for', 'issuedFor'])
      || firstArrayValue(
        alert?.targetList || alert?.childBean?.targetList || alert?.targets || alert?.alertAreas,
      )
      || firstValue(alert, ['state', 'missing_state', 'missingState'])
      || firstValue(person, ['issued_for', 'issuedFor']);
    if (issuedFor) facts.push({ icon: 'location', label: 'Issued For', value: issuedFor });
  }

  const missing = formatPosterDate(firstValue(person, ['missing_date', 'missingDate', 'dateMissing', 'missingSince']));
  if (missing) facts.push({ icon: 'date', label: 'Missing Since', value: missing });
  const from = formatPosterLocation(
    firstValue(person, ['missing_location', 'missingLocation', 'missingFrom'])
      || firstValue(alert, ['missing_location', 'missingLocation', 'missingFrom'])
      || locationText(person) || locationText(alert),
  );
  if (from) facts.push({ icon: 'location', label: 'Missing From', value: from });

  const ageNow = firstValue(person, ['age', 'ageNow']);
  if (ageNow && `${ageNow}` !== '-1') {
    const age = normalizeText(ageNow);
    facts.push({
      icon: 'age',
      label: 'Age Now',
      value: /(?:year|month|week|day|old)/i.test(age) ? age : `${age} Years Old`,
    });
  }

  [
    ['Race', capitalizeWords(firstValue(person, ['race', 'skinColor']))],
    ['Hair', capitalizeWords(firstValue(person, ['hairColor']))],
    ['Eyes', capitalizeWords(firstValue(person, ['eyeColor']))],
    ['Height', joinValues([firstValue(person, ['height']), firstValue(person, ['heightTo'])], ' - ')],
    ['Weight', joinValues([firstValue(person, ['weight']), firstValue(person, ['weightTo'])], ' - ')],
    ['Description', firstValue(person, ['description', 'physicalDescription', 'pictureDescription'])],
  ].forEach(([label, value]) => {
    if (normalizeText(value)) {
      facts.push({
        icon: 'info', label, value: normalizeText(value), plain: label === 'Description',
      });
    }
  });

  return facts;
}

function createAmberSafetyNotice() {
  const notice = document.createElement('p');
  notice.className = 'poster-results-amber-safety-notice';
  notice.textContent = 'Please call 911 immediately with tips and sightings.';
  return notice;
}

// Related people and associated children deliberately use the same participant
// section as the primary subject, keeping AMBER posters consistent with missing
// child posters.
function createAmberRelatedSection(payload, person, caseNumber, heading) {
  const section = buildParticipantSection(payload, {
    person,
    heading,
    main: false,
    facts: amberSubjectFacts(person),
    href: amberPosterDetailUrl(person, caseNumber),
    fallbackImage: AMBER_NO_PHOTO_IMAGE,
  });
  section.classList.add('poster-results-amber-companion');
  return section;
}

function amberAssociatedChildren(payload, selectedPerson) {
  return uniqueItems(arrayItems(payload?.data)
    .filter((person) => readablePersonType(person) === 'Missing Child')
    .filter((person) => !samePerson(person, selectedPerson)), (person) => (
    personId(person) || sequenceNumber(person) || normalizedPersonName(person)
  ));
}

function renderAmberPosterDetail(container, meta, payload, sourceAlert, config) {
  container.replaceChildren();
  meta.textContent = '';

  const alert = matchingPerson(payload, sourceAlert);
  const caseNumber = payload.case_number || payload.caseNumber
    || alert.case_number || alert.caseNumber;

  const detail = document.createElement('article');
  detail.className = 'poster-results-detail poster-results-amber-poster';
  detail.append(
    createMissingChildHeading('AMBER Alert'),
    // No SUBMIT A TIP on AMBER posters: tips and sightings go to 911 (client request).
    createActionBar(config, {
      includePrint: false,
      includeTip: false,
      reportSightingName: displayName(alert, 'Missing Child'),
    }),
    createAmberSafetyNotice(),
  );

  if (payload?.preview === true) {
    const preview = document.createElement('p');
    preview.className = 'poster-results-amber-preview-notice';
    preview.textContent = normalizeText(payload.preview_label)
      || 'Archived staging preview - not an active alert';
    detail.insertBefore(preview, detail.firstChild);
  }

  const subject = buildParticipantSection(payload, {
    person: alert,
    heading: '',
    main: true,
    unidentified: false,
    facts: amberSubjectFacts(alert, payload),
    href: amberPosterDetailUrl(alert, caseNumber),
    fallbackImage: AMBER_NO_PHOTO_IMAGE,
  });
  subject.classList.add('poster-results-amber-subject');
  detail.append(subject);

  const vehicleSection = createAmberVehicleSection(payload, alert);
  if (vehicleSection) detail.append(vehicleSection);

  amberAssociatedChildren(payload, alert).forEach((person) => {
    detail.append(createAmberRelatedSection(payload, person, caseNumber, 'Associated Child'));
  });

  // The alert's other missing children were just listed as Associated Children; without
  // this filter a sibling showed a second time under "Missing Child".
  relatedAmberPeople(payload, alert)
    .filter((person) => readablePersonType(person) !== 'Missing Child')
    .forEach((person) => {
      detail.append(createAmberRelatedSection(
        payload,
        person,
        caseNumber,
        readablePersonType(person),
      ));
    });

  detail.append(createDetailFooter({
    ...config,
    organizationLogo: AMBER_ORGANIZATION_LOGO,
    organizationLogoAlt: AMBER_ORGANIZATION_LOGO_ALT,
  }, payload, alert, { showCaseNumbers: false }));
  container.append(detail);
}

function posterPathIndex(segments) {
  if (segments[0] === 'poster') return 0;
  if (segments[0]?.length === 2 && segments[1] === 'poster') return 1;
  return -1;
}

function legacyPosterPathRequest() {
  const normalizedPath = window.location.pathname
    .replace(/^\/content\/edge(?=\/)/, '')
    .replace(/\/+$/g, '')
    .replace(/\.html$/i, '');
  const segments = normalizedPath.split('/').filter(Boolean);
  const posterIndex = posterPathIndex(segments);

  if (posterIndex < 0) return null;

  const provider = normalizeText(segments[posterIndex + 1]).toUpperCase();
  const caseNumber = normalizeText(segments[posterIndex + 2]);
  const sequenceOrLayout = normalizeText(segments[posterIndex + 3]);
  if (!provider || !caseNumber) return null;

  const seqNumber = /^\d+$/.test(sequenceOrLayout) ? sequenceOrLayout : '1';
  const type = provider.toUpperCase() === 'AMBER' ? 'amber' : 'poster';

  if (type === 'amber') {
    return {
      type,
      caseNumber,
      seqNumber,
    };
  }

  return {
    type,
    provider,
    caseNumber,
    num: seqNumber,
  };
}

function directPosterRequest() {
  const params = new URLSearchParams(window.location.search);
  const personType = normalizeText(params.get('person_type')).toLowerCase() === 'related'
    ? 'related'
    : '';
  // ?print=1 is the print page: the one-page flyer shown on its own, like the legacy
  // poster.print.html (scripts/error-pages.js maps /poster.print.html/... here too).
  const printPage = ['1', 'true', 'yes'].includes(normalizeText(params.get('print')).toLowerCase());
  const poster = normalizeText(params.get('poster'));
  if (poster) {
    const [rawProvider, caseNumber, num = '1'] = poster.split('/').map(normalizeText);
    const provider = rawProvider.toUpperCase();
    if (provider && caseNumber) {
      if (provider.toUpperCase() === 'AMBER') {
        return {
          type: 'amber',
          caseNumber,
          seqNumber: num,
        };
      }

      return {
        type: 'poster',
        provider,
        caseNumber,
        num,
        personType,
        printPage,
      };
    }
  }

  const amberPreviewCase = normalizeText(params.get('amber_preview'));
  if (amberPreviewCase) {
    return {
      type: 'amber',
      preview: true,
      caseNumber: amberPreviewCase,
      seqNumber: normalizeText(params.get('seq')),
      personId: normalizeText(params.get('person_id')),
      name: normalizeText(params.get('name')),
    };
  }

  const amberCase = normalizeText(params.get('amber_case'));
  if (amberCase) {
    return {
      type: 'amber',
      caseNumber: amberCase,
      seqNumber: normalizeText(params.get('seq')),
      personId: normalizeText(params.get('person_id')),
      name: normalizeText(params.get('name')),
    };
  }

  const provider = normalizeText(params.get('provider'));
  const caseNumber = normalizeText(params.get('case'));
  if (provider && caseNumber) {
    return {
      type: 'poster',
      provider,
      caseNumber,
      num: normalizeText(params.get('num')) || '1',
      personType,
    };
  }

  const legacyRequest = legacyPosterPathRequest();
  return legacyRequest ? { ...legacyRequest, personType } : null;
}

function enterDirectPosterPage(block) {
  // The global block-reveal observer runs after decorate() resolves. Direct
  // poster mode hides every sibling section, so a block left at opacity: 0 by
  // that observer makes the whole page appear blank. Poster detail pages are
  // intentionally shown immediately instead of waiting for scroll reveal.
  block.classList.add('no-scroll-reveal', 'is-visible');
  block.classList.remove('scroll-reveal');
  document.body.classList.add('poster-results-direct-page');

  const section = block.closest('.section') || block.parentElement;
  section?.classList.add('poster-results-direct-section');

  const main = block.closest('main');
  if (main && section) {
    [...main.children].forEach((child) => {
      child.hidden = child !== section;
    });
  }

  if (section) {
    [...section.children].forEach((child) => {
      child.hidden = child !== block && !child.contains(block);
    });
  }
}

// The search feed sends age -1 when it has no age: always for unidentified people,
// whose estimate is in approxAge ("8-20"). The legacy results show that estimate as
// Age Now, and the poster shows the same value as Estimated Age.
function searchCardAge(person) {
  const age = normalizeText(person.age);
  if (age && age !== '-1') return age;
  return normalizeText(person.approxAge || person.approximateAge);
}

function createResultCard(person) {
  const card = document.createElement('article');
  card.className = 'poster-results-card';
  const detailUrl = posterDetailUrl(person);
  const imageUrl = normalizeText(
    person.image_url || person.imageUrl || person.thumbnail_url || person.thumbnailUrl,
  );

  if (imageUrl) {
    card.classList.add('has-photo');
    const imageLink = document.createElement('a');
    imageLink.href = detailUrl;
    imageLink.target = '_blank';
    imageLink.rel = 'noopener noreferrer';
    imageLink.className = 'poster-results-photo';

    const img = document.createElement('img');
    img.src = imageUrl;
    img.alt = fullName(person) || 'Missing child poster';
    img.loading = 'lazy';
    // Full-size photo first, then the thumbnail, then the no-photo card layout -
    // never a broken image.
    const thumbnailUrl = normalizeText(person.thumbnail_url || person.thumbnailUrl);
    img.addEventListener('error', () => {
      if (thumbnailUrl && img.getAttribute('src') !== thumbnailUrl) {
        img.src = thumbnailUrl;
        return;
      }
      imageLink.remove();
      card.classList.replace('has-photo', 'no-photo');
    });
    imageLink.append(img);
    card.append(imageLink);
  } else {
    card.classList.add('no-photo');
  }

  const body = document.createElement('div');
  body.className = 'poster-results-card-body';

  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = detailUrl;
  titleLink.target = '_blank';
  titleLink.rel = 'noopener noreferrer';
  titleLink.className = 'poster-results-card-title-link';
  titleLink.textContent = fullName(person) || 'Unidentified child';
  title.append(titleLink);
  body.append(title);

  const details = document.createElement('dl');
  [
    ['Missing Since', formatPosterDate(person.missingDate)],
    ['Missing From', formatPosterLocation(locationText(person))],
    ['Age Now', searchCardAge(person)],
  ].forEach(([label, value]) => {
    if (!normalizeText(value)) return;
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    details.append(dt, dd);
  });
  body.append(details);

  const actions = document.createElement('div');
  actions.className = 'poster-results-card-actions';
  const link = document.createElement('a');
  link.className = 'poster-results-card-link';
  applyButtonStyle(link, 'text-link');
  link.href = detailUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'View Poster';
  actions.append(link);
  body.append(actions);

  card.append(body);
  return card;
}

function renderResults(container, meta, payload) {
  container.replaceChildren();

  const people = Array.isArray(payload?.data) ? payload.data : [];
  const page = payload?.current_page || 1;
  const totalPages = payload?.total_pages || 1;
  const geo = payload?.geolocation;
  const geoText = geo?.distanceInMiles
    ? ` within ${geo.distanceInMiles} miles${geo.zip ? ` of ${geo.zip}` : ''}`
    : '';
  meta.textContent = payload?.total_records
    ? `Showing ${people.length} of ${payload.total_records} results${geoText} - Page ${page} of ${totalPages}`
    : 'Showing 0 results';

  if (!people.length) {
    const empty = document.createElement('p');
    empty.className = 'poster-results-empty';
    empty.textContent = 'No poster results found.';
    container.append(empty);
    return;
  }

  people.forEach((person) => container.append(createResultCard(person)));
}

function appendParams(url, form) {
  const formData = new FormData(form);
  [...formData.entries()].forEach(([key, value]) => {
    if (normalizeText(value) && value !== 'All') {
      url.searchParams.set(key, value);
    }
  });
}

const NEAR_ME_TOOLTIP = 'Search for children who have gone missing within 50 miles '
  + 'of your current location. (Location is estimated using your IP address.)';
const COMPANION_TOOLTIP = 'Companion or Suspect. This is someone who is believed to be with a child.';
const UNIDENTIFIED_TOOLTIP = "Cases of unidentified remains of children from NCMEC's Help ID Me program.";
const LOCATION_TOOLTIP = 'Missing location and location found.';
const DATE_TOOLTIP = 'Enter a date range when the child went missing or when the unidentified child was found.';

function appendFieldTooltip(input, text) {
  input.closest('label')?.querySelector('.poster-results-field-label')?.append(createInfoTooltip(text));
}

function createNearMeSection(onNearMe) {
  const wrap = document.createElement('div');
  wrap.className = 'poster-results-near-me';

  const divider = document.createElement('span');
  divider.className = 'poster-results-near-me-divider';
  divider.textContent = 'or';

  const action = document.createElement('div');
  action.className = 'poster-results-near-me-action';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'poster-results-near-me-button';
  button.textContent = 'Search Near Me';
  applyButtonStyle(button, 'soft');
  button.addEventListener('click', onNearMe);

  action.append(button, createInfoTooltip(NEAR_ME_TOOLTIP));
  wrap.append(divider, action);
  return { wrap, button };
}

// The Search Near Me handout. Only the link (PDF + label) is authored; with no PDF
// there is nothing to point at, so the sentence is left out.
function createQrCodeNote(config) {
  if (!config.qrCodeUrl) return null;
  const note = document.createElement('p');
  note.className = 'poster-results-qr-code';

  const link = document.createElement('a');
  // A /content/dam/ PDF lives on the AEM publish tier; on the EDS host it is a 404.
  link.href = resolveDamAssetUrl(config.qrCodeUrl);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = config.qrCodeLabel;

  note.append(
    'Download, print, and share ',
    link,
    ' handout to help people view missing children from their area.',
  );
  return note;
}

export default async function decorate(block) {
  const localApiOverride = window.location.hostname === 'localhost'
    ? normalizeApiBaseUrl(new URLSearchParams(window.location.search).get('api_base_url'))
    : '';
  // The Universal Editor writes each field's default into the block when it is added,
  // so once the block has rows an empty heading is the author's choice and shows
  // nothing. Only a block with no rows at all falls back to the default copy.
  const hasAuthoredRows = getRows(block).length > 0;
  const config = {
    heading: normalizePosterHeading(
      getFieldValue(block, 'heading', FIELD_ROWS.heading, hasAuthoredRows ? '' : DEFAULTS.heading),
    ),
    eyebrow: getFieldValue(block, 'eyebrow', FIELD_ROWS.eyebrow, hasAuthoredRows ? '' : DEFAULTS.eyebrow),
    apiBaseUrl: localApiOverride
      || normalizeApiBaseUrl(
        getFieldValue(block, 'apiBaseUrl', FIELD_ROWS.apiBaseUrl, DEFAULTS.apiBaseUrl),
      ),
    submitLabel: getFieldValue(block, 'submitLabel', FIELD_ROWS.submitLabel, DEFAULTS.submitLabel),
    submitTipUrl: normalizeSubmitTipUrl(
      getFieldValue(block, 'submitTipUrl', FIELD_ROWS.submitTipUrl, DEFAULTS.submitTipUrl),
    ),
    organizationLogo: getFieldValue(
      block,
      'organizationLogo',
      FIELD_ROWS.organizationLogo,
      DEFAULTS.organizationLogo,
    ),
    organizationLogoAlt: getLogoAlt(block) || DEFAULTS.organizationLogoAlt,
    qrCodeUrl: getAuthoredAssetValue(block, 'qrCodeUrl', FIELD_ROWS.qrCodeUrl, /\.pdf(?:[?#].*)?$/i)
      || DEFAULTS.qrCodeUrl,
    qrCodeLabel: getFieldValue(block, 'qrCodeLabel', FIELD_ROWS.qrCodeLabel, DEFAULTS.qrCodeLabel),
  };

  const directRequest = directPosterRequest();
  if (directRequest) {
    // Read before replaceWithCanonicalPosterUrl swaps the address for /poster/...:
    // the print page's "Back to poster" points at the page this block lives on.
    const posterPagePath = currentPosterPagePath();
    const existingDirectPoster = document.querySelector('.poster-results.is-poster-page');
    if (existingDirectPoster && existingDirectPoster !== block) {
      block.hidden = true;
      block.replaceChildren();
      return;
    }

    block.classList.add('is-poster-page');
    enterDirectPosterPage(block);

    const inner = document.createElement('div');
    inner.className = 'poster-results-inner';
    const status = document.createElement('p');
    status.hidden = true;
    const meta = document.createElement('p');
    meta.className = 'poster-results-meta';
    const results = document.createElement('div');
    results.className = 'poster-results-list';

    inner.append(status, meta, results);
    block.replaceChildren(inner);
    renderPosterSkeleton(results);

    try {
      if (directRequest.type === 'amber') {
        // AMBER posters render on the Missing Children Posters page, so the tab
        // would otherwise keep that page's authored title.
        document.title = 'AMBER Alert Poster';
        const url = new URL(
          `/api/amber-alerts${directRequest.preview ? '/preview' : ''}/${encodeURIComponent(directRequest.caseNumber)}`,
          `${config.apiBaseUrl}/`,
        );
        const response = await fetch(url.toString(), {
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (Number(payload?.success) === 0) throw new Error('AMBER feed failed');
        setStatus(status, '', '');
        replaceWithCanonicalPosterUrl(directRequest);
        renderAmberPosterDetail(results, meta, payload, {
          caseNumber: directRequest.caseNumber,
          seqNumber: directRequest.seqNumber,
          personId: directRequest.personId,
          name: directRequest.name,
        }, config);
        return;
      }

      const url = new URL(
        `/api/posters/${[
          directRequest.provider,
          directRequest.caseNumber,
          directRequest.num || 1,
        ].map((segment) => encodeURIComponent(segment)).join('/')}`,
        `${config.apiBaseUrl}/`,
      );
      if (directRequest.personType === 'related') {
        url.searchParams.set('person_type', 'related');
      }
      const response = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      const renderPayload = posterPayloadForRender(payload, directRequest);
      setStatus(status, '', '');
      replaceWithCanonicalPosterUrl(directRequest);
      renderPosterDetail(results, meta, renderPayload, config, () => window.history.back(), {
        printPage: directRequest.printPage,
        backHref: buildPosterDetailHref({
          provider: directRequest.provider,
          caseNumber: directRequest.caseNumber,
          sequenceNumber: directRequest.num,
          posterPagePath,
        }),
      });
      return;
    } catch (error) {
      clearSkeleton(results);
      results.replaceChildren();
      setStatus(status, 'Poster details are unavailable.', 'error');
      return;
    }
  }

  const inner = document.createElement('div');
  inner.className = 'poster-results-inner';

  const header = document.createElement('div');
  header.className = 'poster-results-header';
  // An eyebrow labels the heading, so it only renders with one. On its own it kept an
  // empty header box (eyebrows are hidden site-wide) and its margin above the form.
  if (config.heading) {
    if (config.eyebrow) {
      const eyebrow = document.createElement('p');
      eyebrow.className = 'poster-results-eyebrow';
      eyebrow.textContent = config.eyebrow;
      header.append(eyebrow);
    }
    const heading = document.createElement('h2');
    heading.className = 'poster-results-heading';
    heading.textContent = config.heading;
    header.append(heading);
  }

  const form = document.createElement('form');
  form.className = 'poster-results-form';

  const firstName = createField('First Name', 'first_name', 'text', 'First Name');
  const lastName = createField('Last Name', 'last_name', 'text', 'Last Name');
  const city = createField('City', 'city', 'text', 'City');
  const state = createSelect('State', 'state', STATES);
  const country = createSelect('Country', 'country', COUNTRIES);
  const fromDate = createField('From', 'from_date', 'date', 'mm/dd/yy');
  const toDate = createField('To', 'to_date', 'date', 'mm/dd/yy');
  const ageNowMin = createField('Age Now Min', 'age_now_min', 'number', '0');
  const ageNowMax = createField('Age Now Max', 'age_now_max', 'number', '99+');
  const ageMissingMin = createField('Age Missing Min', 'age_missing_min', 'number', '0');
  const ageMissingMax = createField('Age Missing Max', 'age_missing_max', 'number', '99+');
  const race = createSelect('Race', 'race', RACES);
  const hairColor = createSelect('Hair Color', 'hair_color', HAIR_COLORS);
  const eyeColor = createSelect('Eye Color', 'eye_color', EYE_COLORS);

  appendFieldTooltip(city, LOCATION_TOOLTIP);
  appendFieldTooltip(fromDate, DATE_TOOLTIP);

  [ageNowMin, ageNowMax, ageMissingMin, ageMissingMax].forEach((input) => {
    input.min = '0';
    input.step = '1';
  });

  const subject = createRadioGroup('Refine', 'subject', [
    ['child', 'Child'],
    ['companion', 'Companion', COMPANION_TOOLTIP],
    ['unidentified', 'Unidentified', UNIDENTIFIED_TOOLTIP],
  ]);
  const sort = createSortToggle([
    ['MostRecent', 'Most Recent'],
    ['AZ', 'A-Z'],
  ]);
  const gender = createRadioGroup('Gender', 'gender', [
    ['All', 'All'],
    ['male', 'Male'],
    ['female', 'Female'],
  ]);

  let searchPosters;

  const topControls = document.createElement('div');
  topControls.className = 'poster-results-form-top';
  topControls.append(subject);

  // Sort lives above the results (not in the form) and re-queries the API on
  // change, so it only appears once there are results to sort.
  const sortBar = document.createElement('div');
  sortBar.className = 'poster-results-sort-bar';
  sortBar.hidden = true;
  sortBar.append(sort);
  const getSortValue = () => sortBar.querySelector('.poster-results-sort-option.is-active')?.dataset.sort || '';

  const divider = document.createElement('div');
  divider.className = 'poster-results-form-divider';

  const fieldGrid = document.createElement('div');
  fieldGrid.className = 'poster-results-field-grid';

  const identityColumn = document.createElement('div');
  identityColumn.className = 'poster-results-field-column';
  identityColumn.append(
    firstName.closest('label'),
    lastName.closest('label'),
    fromDate.closest('label'),
    toDate.closest('label'),
  );

  const locationColumn = document.createElement('div');
  locationColumn.className = 'poster-results-field-column';
  locationColumn.append(
    city.closest('label'),
    state.closest('label'),
    country.closest('label'),
  );

  const ageColumn = document.createElement('div');
  ageColumn.className = 'poster-results-field-column poster-results-field-column-ages';
  ageColumn.append(
    ageNowMin.closest('label'),
    ageNowMax.closest('label'),
    ageMissingMin.closest('label'),
    ageMissingMax.closest('label'),
  );

  const appearanceColumn = document.createElement('div');
  appearanceColumn.className = 'poster-results-field-column';
  appearanceColumn.append(
    gender,
    race.closest('label'),
    hairColor.closest('label'),
    eyeColor.closest('label'),
  );

  fieldGrid.append(identityColumn, locationColumn, ageColumn, appearanceColumn);

  const submitRow = document.createElement('div');
  submitRow.className = 'poster-results-actions';
  const reset = document.createElement('button');
  reset.type = 'reset';
  reset.className = 'poster-results-reset';
  reset.textContent = 'Reset';
  applyButtonStyle(reset, 'secondary');
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'poster-results-submit';
  submit.textContent = config.submitLabel;
  applyButtonStyle(submit, 'primary');
  const nearMe = createNearMeSection(() => searchPosters(1, true));
  submitRow.append(submit, reset, nearMe.wrap);

  form.append(topControls, divider, fieldGrid, submitRow);
  const qrCodeNote = createQrCodeNote(config);
  if (qrCodeNote) form.append(qrCodeNote);

  const status = document.createElement('p');
  status.hidden = true;
  const meta = document.createElement('p');
  meta.className = 'poster-results-meta';
  const resultsToolbar = document.createElement('div');
  resultsToolbar.className = 'poster-results-results-toolbar';
  resultsToolbar.append(meta, sortBar);
  const results = document.createElement('div');
  results.className = 'poster-results-list';
  const backToSearch = document.createElement('button');
  backToSearch.type = 'button';
  backToSearch.className = 'poster-results-back-to-search';
  backToSearch.textContent = 'Top of search';
  backToSearch.hidden = true;
  backToSearch.addEventListener('click', () => {
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    firstName.focus({ preventScroll: true });
  });
  // Numbered pages (First ‹ 1 2 3 4 5 … 184 › Last) so a visitor can jump straight to
  // any page instead of stepping through one at a time. searchPosters scrolls to the
  // results itself, so the shared control's scroll-to-block-top (the search form) is off.
  const paginationControls = createPaginationControls(
    'poster-results',
    'Poster search pagination',
    { scrollOnPage: false },
  );
  const pagination = paginationControls.nav;

  let currentPage = 1;
  let totalPages = 1;
  let currentNearSearch = false;

  // Active AMBER Alerts are the amber-alerts block's job; this block is search only.
  inner.append(
    ...(header.children.length ? [header] : []),
    form,
    status,
    resultsToolbar,
    backToSearch,
    results,
    pagination,
  );
  block.replaceChildren(inner);

  const renderPagination = () => {
    paginationControls.update({
      page: currentPage,
      lastPage: totalPages,
      onPage: (page) => searchPosters(page, currentNearSearch),
    });
  };

  // Each search gets an id; a response for anything but the latest one is dropped,
  // so a slow earlier search (or a quick sort/page click) can't overwrite newer results.
  let latestSearch = 0;

  searchPosters = async (page = 1, nearCurrentLocation = false) => {
    latestSearch += 1;
    const searchId = latestSearch;
    setStatus(status, nearCurrentLocation ? 'Searching near your location...' : 'Searching posters...', 'loading');
    submit.disabled = true;
    nearMe.button.disabled = true;
    results.replaceChildren();
    meta.textContent = '';
    backToSearch.hidden = true;
    pagination.hidden = true;

    try {
      const url = new URL('/api/posters/search', `${config.apiBaseUrl}/`);
      if (nearCurrentLocation) {
        url.searchParams.set('near_me', '1');
      } else {
        appendParams(url, form);
      }
      // Sort is applied to both regular and near-me searches so it can re-query
      // on the fly (see the sortBar change handler) without re-entering filters.
      const sortValue = getSortValue();
      if (sortValue) url.searchParams.set('sort', sortValue);
      url.searchParams.set('page', String(Math.max(1, page)));
      const response = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (searchId !== latestSearch) return;
      currentPage = payload.current_page || page;
      totalPages = payload.total_pages || 1;
      currentNearSearch = nearCurrentLocation;
      setStatus(status, '', '');
      renderResults(results, meta, payload);
      backToSearch.hidden = !results.children.length;
      sortBar.hidden = !results.children.length;
      renderPagination();
      if (results.children.length) {
        meta.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      if (searchId !== latestSearch) return;
      sortBar.hidden = true;
      setStatus(status, nearCurrentLocation ? 'Search near me is unavailable.' : 'Poster search is unavailable.', 'error');
    } finally {
      if (searchId === latestSearch) {
        submit.disabled = false;
        nearMe.button.disabled = false;
      }
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    searchPosters(1);
  });

  // Changing sort re-queries the current search (page 1) on the fly. The bar is
  // only visible once results exist, so this can't fire before an initial search.
  sortBar.addEventListener('click', (event) => {
    const button = event.target.closest('.poster-results-sort-option');
    if (!button || sortBar.hidden || button.classList.contains('is-active')) return;
    sortBar.querySelectorAll('.poster-results-sort-option').forEach((option) => {
      const active = option === button;
      option.classList.toggle('is-active', active);
      option.setAttribute('aria-pressed', String(active));
    });
    searchPosters(1, currentNearSearch);
  });

  form.addEventListener('reset', () => {
    window.setTimeout(() => {
      results.replaceChildren();
      pagination.hidden = true;
      meta.textContent = '';
      backToSearch.hidden = true;
      sortBar.hidden = true;
      setStatus(status, '', '');
      currentPage = 1;
      totalPages = 1;
      currentNearSearch = false;
    }, 0);
  });
}
