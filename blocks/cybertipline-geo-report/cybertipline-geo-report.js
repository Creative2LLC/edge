import { moveInstrumentation } from '../../scripts/scripts.js';
import { setReadableColor } from '../../scripts/color-tokens.js';
import {
  readRichTextField,
  readTextField,
} from '../../scripts/block-field-utils.js';
import { animateCountUp, animateCountUpOnVisible } from '../../scripts/count-up.js';
import { buildMap, STATE_NAMES } from '../us-map/us-map.js';

// The block's amber, kept as authored; applyReadableColors() darkens it only where it lands
// on a light surface.
const KICKER_AMBER = '#de8a2a';

const BLOCK_ROW_INDEX = {
  heading: 0,
  intro: 1,
  apiBaseUrl: 2,
  year: 3,
  datasetSlug: 4,
  geoType: 5,
  emptyMessage: 6,
  sampleDataMode: 7,
  textMode: 8,
  disclaimerText: 9,
  // Last in both models (added after pages were published, so blank on those = classic).
  mapStyle: 10,
};

const ITEM_COLUMN_INDEX = {
  label: 0,
  code: 1,
  value: 2,
  description: 3,
  color: 4,
};

const DEFAULTS = {
  heading: 'CyberTipline Reports by Geography',
  datasetSlug: 'domestic-state-reports',
  geoType: 'state',
  emptyMessage: 'No CyberTipline geography data is available.',
};

const REPORT_TYPES = {
  cybertipline: {
    ...DEFAULTS,
    endpointRoot: 'cybertipline-reports',
    dataLabel: 'CyberTipline data',
    errorMessage: 'CyberTipline data request failed.',
    errorDataAttribute: 'cybertiplineGeoReportError',
    logName: 'cybertipline-geo-report',
    sampleBreakdownKeys: ['referrals', 'informational'],
    sampleDescription: 'Sample data is enabled for block testing while the CyberTipline API has no published dataset.',
    sampleReportTitle: 'Sample CyberTipline Report',
    sourceDataAttribute: 'cybertiplineGeoReportSource',
    // The classic CyberTipline maps (2026-12-03, client request): solid navy states and
    // countries that turn orange, with a white card of the counts, and no detail panel.
    // Map Style "shaded" opts out. Styled by .is-classic-tipline, NOT the impact look.
    classicMap: true,
    classicClass: 'is-classic-tipline',
  },
  impact: {
    heading: 'Missing Children by State',
    datasetSlug: 'missing-children-by-state',
    geoType: 'state',
    emptyMessage: 'No Impact geography data is available.',
    endpointRoot: 'impact-reports',
    dataLabel: 'Impact data',
    errorMessage: 'Impact Report data request failed.',
    errorDataAttribute: 'impactGeoReportError',
    logName: 'impact-geo-report',
    sampleBreakdownKeys: ['active', 'resolved'],
    sampleDescription: 'Sample data is enabled for block testing while the Impact Report API has no published dataset.',
    sampleReportTitle: 'Sample Impact Report',
    sourceDataAttribute: 'impactGeoReportSource',
    // The classic impact map (2026-11-22, client request): state outlines that light up
    // with a card of the state's counts, and no detail panel. Map Style "shaded" opts out.
    classicMap: true,
  },
};

const STATE_CODES = new Set(Object.keys(STATE_NAMES));

const SAMPLE_STATE_ROWS = [
  ['California', 'CA', 189278, 49294],
  ['Texas', 'TX', 114980, 27780],
  ['Florida', 'FL', 94320, 25560],
  ['New York', 'NY', 67580, 16670],
  ['Pennsylvania', 'PA', 36164, 29775],
  ['Illinois', 'IL', 51420, 12370],
  ['Arizona', 'AZ', 39016, 9657],
  ['Ohio', 'OH', 42180, 9060],
  ['Georgia', 'GA', 39260, 9520],
  ['North Carolina', 'NC', 36240, 8880],
  ['Michigan', 'MI', 30940, 8900],
  ['Washington', 'WA', 27180, 6100],
  ['Alabama', 'AL', 14358, 16839],
  ['Colorado', 'CO', 22409, 7584],
  ['Connecticut', 'CT', 12719, 2655],
  ['Delaware', 'DE', 3849, 2088],
  ['District of Columbia', 'DC', 147, 0],
];

const SAMPLE_COUNTRY_ROWS = [
  ['United States', 'US', 411240, 101240],
  ['Philippines', 'PH', 116180, 29050],
  ['India', 'IN', 94890, 23730],
  ['United Kingdom', 'GB', 73950, 18490],
  ['Brazil', 'BR', 69850, 17460],
  ['Canada', 'CA', 51340, 12840],
  ['Mexico', 'MX', 46630, 11660],
  ['Australia', 'AU', 33560, 8390],
  ['Germany', 'DE', 26570, 6640],
  ['France', 'FR', 23010, 5750],
];

const COUNTRY_POINTS = {
  AR: [292, 390],
  AU: [760, 372],
  BR: [340, 330],
  CA: [215, 132],
  CN: [685, 220],
  CO: [285, 295],
  DE: [480, 178],
  ES: [448, 214],
  FR: [463, 201],
  GB: [444, 168],
  ID: [700, 318],
  IN: [626, 257],
  IT: [486, 225],
  JP: [766, 214],
  KR: [739, 219],
  MX: [205, 245],
  NG: [494, 283],
  NL: [472, 176],
  PH: [720, 275],
  PL: [504, 178],
  RU: [625, 125],
  TH: [682, 283],
  TR: [535, 220],
  US: [228, 205],
  VN: [699, 287],
  ZA: [523, 390],
};

const WORLD_MAP_ASSET = '/blocks/cybertipline-geo-report/world-map.svg';

function normalizeText(value) {
  return String(value || '').trim();
}

function normalizeApiBaseUrl(value) {
  const rawValue = normalizeText(value);
  // External-link decoration appends a visual arrow to link text before blocks
  // decorate. Keep only the actual URL when a base URL is authored as a link.
  const urlValue = rawValue.match(/https?:\/\/[^\s→]+/iu)?.[0] || rawValue;
  return urlValue.replace(/\/+$/, '');
}

function normalizeToken(value) {
  return normalizeText(value).toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function normalizeSampleDataMode(value) {
  const normalized = normalizeToken(value);
  if (['always', 'alwaysusesample', 'force', 'forced', 'on'].includes(normalized)) return 'always';
  if (['when-empty', 'whenempty', 'usewhenempty', 'fallback', 'fallback-only'].includes(normalized)) return 'when-empty';
  return 'off';
}

function normalizeTextMode(value) {
  return normalizeToken(value) === 'light' ? 'light' : 'dark';
}

function normalizeGeoType(value, fallback = DEFAULTS.geoType) {
  const normalized = normalizeToken(value);
  if (['country', 'countryglobal', 'global', 'world'].includes(normalized)) return 'country';
  if (['auto'].includes(normalized)) return 'auto';
  return normalized || fallback;
}

function parseNumber(value) {
  const parsed = Number.parseFloat(String(value || '').replace(/,/g, '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatNumber(value) {
  if (!Number.isFinite(Number(value))) return '';
  return Number(value).toLocaleString('en-US', {
    maximumFractionDigits: Number(value) % 1 === 0 ? 0 : 1,
  });
}

function fieldValue(block, name, rowIndex, labels = []) {
  const field = readTextField(block, name, {
    rowIndex,
    labels,
  });

  return {
    source: field.source || field.cell,
    value: field.value,
  };
}

function richField(block, name, rowIndex, labels = []) {
  const field = readRichTextField(block, name, {
    rowIndex,
    labels,
  });

  return {
    source: field.source || field.cell,
    html: field.html,
    text: field.text,
  };
}

function moveField(field, target, fallback = '') {
  if (!target) return;

  if (field?.source) {
    moveInstrumentation(field.source, target);
    while (field.source.firstChild) target.append(field.source.firstChild);
  }

  if (!target.childNodes.length && fallback) {
    target.textContent = fallback;
  }
}

function reportConfigForBlock(block) {
  return block.classList.contains('impact-geo-report')
    ? REPORT_TYPES.impact
    : REPORT_TYPES.cybertipline;
}

function isItemRow(row) {
  const cols = [...row.children];
  return Boolean(
    row.querySelector('[data-aue-prop="label"]')
      || row.querySelector('[data-aue-prop="value"]')
      || row.querySelector('[data-aue-prop="geoCode"]')
      || cols.length >= 5,
  );
}

function itemValue(row, name, columnIndex) {
  const field = readTextField(row, name, {
    columnIndex,
    fallbackCell: row.children[columnIndex],
  });

  return field.value;
}

function normalizeRow(row, index = 0) {
  const value = parseNumber(row?.value ?? row?.count ?? row?.reports);
  const label = normalizeText(row?.label || row?.name || row?.state || row?.country);
  const rawCode = normalizeText(row?.geo_code || row?.code || row?.abbr || row?.abbreviation);
  const code = rawCode.toUpperCase();

  if (!label || !Number.isFinite(value)) return null;

  return {
    id: row?.id || `${code || label}-${index}`,
    label,
    code,
    geoType: normalizeToken(row?.geo_type || row?.geoType || ''),
    geoCode: code,
    value,
    displayValue: normalizeText(row?.display_value || row?.displayValue) || formatNumber(value),
    values: row?.values && typeof row.values === 'object' ? row.values : {},
    description: normalizeText(row?.description || row?.summary),
    color: normalizeText(row?.color),
    sortOrder: Number.isFinite(Number(row?.sort_order ?? row?.order))
      ? Number(row?.sort_order ?? row?.order)
      : index,
  };
}

function authoredRows(block) {
  return [...block.querySelectorAll(':scope > div')]
    .filter(isItemRow)
    .map((row, index) => {
      const label = itemValue(row, 'label', ITEM_COLUMN_INDEX.label);
      const code = itemValue(row, 'code', ITEM_COLUMN_INDEX.code);
      const value = parseNumber(itemValue(row, 'value', ITEM_COLUMN_INDEX.value));
      const description = itemValue(row, 'description', ITEM_COLUMN_INDEX.description);
      const color = itemValue(row, 'color', ITEM_COLUMN_INDEX.color);

      if (!label || !Number.isFinite(value)) return null;

      return normalizeRow({
        label,
        code,
        geo_code: code,
        value,
        display_value: formatNumber(value),
        description,
        color,
        sort_order: index,
      }, index);
    })
    .filter(Boolean);
}

function normalizeRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row, index) => normalizeRow(row, index))
    .filter(Boolean)
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return b.value - a.value;
    });
}

function rankRowsByValue(rows) {
  return [...rows].sort((a, b) => (
    (b.value - a.value) || a.label.localeCompare(b.label)
  ));
}

function datasetFromPayload(payload, datasetSlug) {
  const data = payload?.data || payload || {};
  const matchingDataset = data.datasets?.find?.((entry) => entry.slug === datasetSlug);
  const dataset = data.dataset || matchingDataset || data;

  return {
    report: data.report || {
      year: data.year,
      title: data.title,
    },
    dataset: {
      slug: dataset?.slug || datasetSlug,
      title: dataset?.title || '',
      description: dataset?.description || '',
      type: dataset?.type || '',
      geoScope: dataset?.geo_scope || dataset?.geoScope || '',
      columns: Array.isArray(dataset?.columns) ? dataset.columns : [],
      totals: dataset?.totals || {},
      metadata: dataset?.metadata || {},
      rows: normalizeRows(dataset?.rows || dataset?.data || []),
    },
  };
}

function sampleRows(entries, geoType, metricKeys = REPORT_TYPES.cybertipline.sampleBreakdownKeys) {
  return normalizeRows(entries.map(([label, code, firstValue, secondValue], index) => {
    const hasBreakdown = Number.isFinite(Number(secondValue));
    const firstMetric = hasBreakdown ? Number(firstValue) : null;
    const secondMetric = hasBreakdown ? Number(secondValue) : null;
    const value = hasBreakdown ? firstMetric + secondMetric : Number(firstValue);

    return {
      label,
      code,
      geo_code: code,
      geo_type: geoType,
      value,
      display_value: formatNumber(value),
      values: hasBreakdown ? {
        [metricKeys[0]]: firstMetric,
        [metricKeys[1]]: secondMetric,
      } : {},
      description: 'Sample data for map and chart testing. Replace with published report data before launch.',
      sort_order: index,
    };
  }));
}

function sampleDatasetForConfig(config) {
  const reportConfig = config.reportType || REPORT_TYPES.cybertipline;
  const isCountry = config.geoType === 'country'
    || config.datasetSlug.includes('country')
    || config.datasetSlug.includes('global');
  const rows = sampleRows(
    isCountry ? SAMPLE_COUNTRY_ROWS : SAMPLE_STATE_ROWS,
    isCountry ? 'country' : 'state',
    reportConfig.sampleBreakdownKeys,
  );
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return {
    report: {
      year: config.year || 'Sample',
      title: reportConfig.sampleReportTitle,
    },
    dataset: {
      slug: config.datasetSlug,
      title: isCountry ? 'Sample Global Reports by Country' : 'Sample Domestic Reports by State',
      description: reportConfig.sampleDescription,
      type: isCountry ? 'bar' : 'map',
      geoScope: isCountry ? 'global' : 'us',
      columns: [],
      totals: {
        value: total,
        display_value: formatNumber(total),
      },
      metadata: {
        map_caption: isCountry
          ? 'Sample data. Hover or select a country marker to test the interaction model.'
          : 'Sample data. Hover or select a state to test the interaction model.',
      },
      rows,
    },
  };
}

async function fetchDataset(config) {
  if (!config.apiBaseUrl || !config.datasetSlug) return null;

  const requestFailed = async (response, endpoint) => {
    let body = '';
    try {
      body = await response.text();
    } catch (e) {
      body = '';
    }

    return {
      error: {
        status: response.status,
        endpoint: endpoint.toString(),
        body: body.slice(0, 500),
      },
    };
  };

  try {
    if (config.year) {
      const endpointPath = [
        '/api',
        config.endpointRoot,
        encodeURIComponent(config.year),
        'datasets',
        encodeURIComponent(config.datasetSlug),
      ].join('/');
      const endpoint = new URL(
        endpointPath,
        `${config.apiBaseUrl}/`,
      );
      if (config.geoType && config.geoType !== 'auto') {
        endpoint.searchParams.set('geo_type', config.geoType);
      }

      const response = await fetch(endpoint.toString(), {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return requestFailed(response, endpoint);

      return datasetFromPayload(await response.json(), config.datasetSlug);
    }

    const endpoint = new URL(`/api/${config.endpointRoot}/current`, `${config.apiBaseUrl}/`);
    const response = await fetch(endpoint.toString(), {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return requestFailed(response, endpoint);

    return datasetFromPayload(await response.json(), config.datasetSlug);
  } catch (error) {
    return {
      error: {
        status: 0,
        endpoint: config.apiBaseUrl,
        body: error?.message || config.errorMessage,
      },
    };
  }
}

function exposeFetchError(block, error, config) {
  if (!error) return;

  block.dataset[config.errorDataAttribute] = [
    error.status ? `status=${error.status}` : '',
    error.endpoint ? `url=${error.endpoint}` : '',
  ].filter(Boolean).join(' ');

  // eslint-disable-next-line no-console
  console.warn(`[${config.logName}] API request failed.`, error);
}

function buildHeader(
  headingField,
  introField,
  dataset,
  report,
  reportConfig = REPORT_TYPES.cybertipline,
) {
  const header = document.createElement('div');
  header.className = 'cybertipline-geo-report-header';

  const kicker = document.createElement('p');
  kicker.className = 'cybertipline-geo-report-kicker';
  // The kicker is the one amber line whose surface varies: it sits on the section, which can
  // be navy (where this amber reads 5.62) or light (2.70). The panel's amber is darkened in
  // CSS; this one is checked against the surface it actually lands on.
  setReadableColor(kicker, 'color', KICKER_AMBER, { min: 4.5 });
  kicker.textContent = report?.year
    ? `${report.year} ${reportConfig.dataLabel}`
    : reportConfig.dataLabel;

  const heading = document.createElement('h2');
  heading.className = 'cybertipline-geo-report-heading';
  moveField(headingField, heading, headingField.value || dataset.title || reportConfig.heading);

  const intro = document.createElement('div');
  intro.className = 'cybertipline-geo-report-intro';
  moveField(introField, intro, introField.text || dataset.description || '');

  header.append(kicker, heading);
  if (intro.childNodes.length) header.append(intro);

  return header;
}

const BREAKDOWN_METRICS = [
  {
    key: 'referrals',
    label: 'Referrals',
    aliases: ['referrals', 'referral', 'referralreports'],
  },
  {
    key: 'informational',
    label: 'Informational',
    aliases: ['informational', 'information', 'informationalreports', 'informationreports'],
  },
  {
    key: 'active',
    label: 'Active',
    aliases: [
      'active',
      'activecases',
      'activechildren',
      'active_missing_children',
    ],
  },
  {
    key: 'resolved',
    label: 'Resolved',
    aliases: [
      'resolved',
      'resolvedcases',
      'resolvedchildren',
      'resolved_missing_children',
    ],
  },
];

function labelFromMetricKey(key) {
  return key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function metricValue(row, metric) {
  const values = row?.values || {};
  const aliases = new Set(metric.aliases.map(normalizeToken));
  const entry = Object.entries(values).find(([key]) => aliases.has(normalizeToken(key)));
  if (!entry) return null;

  const numericValue = parseNumber(entry[1]);
  return {
    key: metric.key,
    label: metric.label,
    value: numericValue,
    displayValue: Number.isFinite(numericValue)
      ? formatNumber(numericValue)
      : normalizeText(entry[1]),
  };
}

function rowBreakdownEntries(row) {
  return BREAKDOWN_METRICS
    .map((metric) => metricValue(row, metric))
    .filter((entry) => entry && entry.displayValue !== '');
}

function rowTotalEntry(row) {
  return {
    key: 'total',
    label: 'Total',
    value: row?.value,
    displayValue: row?.displayValue || formatNumber(row?.value),
  };
}

function rowMetaEntries(row) {
  return Object.entries(row.values || {})
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '')
    .slice(0, 4)
    .map(([key, value]) => ({
      label: labelFromMetricKey(key),
      value: Number.isFinite(parseNumber(value)) ? formatNumber(parseNumber(value)) : String(value),
    }));
}

function totalDisplay(dataset) {
  const totals = dataset?.totals || {};
  const value = totals.display_value
    || totals.displayValue
    || totals.reports
    || totals.total
    || totals.value;

  return Number.isFinite(Number(value)) ? formatNumber(value) : normalizeText(value);
}

function totalMetaEntries(dataset) {
  return Object.entries(dataset?.totals || {})
    .filter(([key]) => !['display_value', 'displayValue'].includes(key))
    .slice(0, 4)
    .map(([key, value]) => ({
      label: key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
      value: Number.isFinite(Number(value)) ? formatNumber(value) : String(value),
    }));
}

function renderDetail(panel, row, dataset, animate = false) {
  panel.replaceChildren();

  const eyebrow = document.createElement('p');
  eyebrow.className = 'cybertipline-geo-report-detail-eyebrow';
  eyebrow.textContent = row ? 'Selected geography' : 'Hover or select a location';

  const title = document.createElement('h3');
  title.className = 'cybertipline-geo-report-detail-title';
  title.textContent = row?.label || dataset.title || 'Geography data';

  const value = document.createElement('strong');
  value.className = 'cybertipline-geo-report-detail-value';
  value.textContent = row?.displayValue || totalDisplay(dataset) || '';

  const body = document.createElement('p');
  body.className = 'cybertipline-geo-report-detail-body';
  body.textContent = row?.description
    || dataset.description
    || 'Select a row or map location to view the report count and supporting details.';

  panel.append(eyebrow, title);
  if (value.textContent) panel.append(value);
  panel.append(body);

  const metaEntries = row ? rowMetaEntries(row) : totalMetaEntries(dataset);
  if (metaEntries.length) {
    const meta = document.createElement('dl');
    meta.className = 'cybertipline-geo-report-detail-meta';
    metaEntries.forEach((entry) => {
      const term = document.createElement('dt');
      term.textContent = entry.label;
      const definition = document.createElement('dd');
      definition.textContent = entry.value;
      meta.append(term, definition);
    });
    panel.append(meta);
  }

  if (animate && row && value.textContent) {
    animateCountUp(value, {
      displayValue: row.displayValue,
      duration: 520,
    });
  }

  const allRows = dataset?.rows || [];
  if (allRows.length > 0) {
    const topRows = rankRowsByValue(allRows).slice(0, 5);
    const topSection = document.createElement('div');
    topSection.className = 'cybertipline-geo-report-detail-top';

    const topLabel = document.createElement('p');
    topLabel.className = 'cybertipline-geo-report-detail-top-label';
    topLabel.textContent = 'Top Locations';
    topSection.append(topLabel);

    const list = document.createElement('ul');
    list.className = 'cybertipline-geo-report-detail-top-list';

    topRows.forEach((topRow, index) => {
      const li = document.createElement('li');
      li.className = 'cybertipline-geo-report-detail-top-item';
      if (topRow.id === row?.id) li.classList.add('is-selected');

      const rank = document.createElement('span');
      rank.className = 'cybertipline-geo-report-detail-top-rank';
      rank.textContent = String(index + 1);

      const name = document.createElement('span');
      name.className = 'cybertipline-geo-report-detail-top-name';
      name.textContent = topRow.label;

      const val = document.createElement('span');
      val.className = 'cybertipline-geo-report-detail-top-value';
      val.textContent = topRow.displayValue;

      li.append(rank, name, val);
      list.append(li);
    });

    topSection.append(list);
    panel.append(topSection);
  }
}

function colorForRatio(ratio) {
  const clamped = Math.max(0, Math.min(ratio, 1));
  const start = [213, 235, 242];
  const mid = [20, 145, 191];
  const end = [17, 58, 103];
  const from = clamped < 0.65 ? start : mid;
  const to = clamped < 0.65 ? mid : end;
  const local = clamped < 0.65 ? clamped / 0.65 : (clamped - 0.65) / 0.35;
  const channels = from.map((channel, index) => (
    Math.round(channel + ((to[index] - channel) * local))
  ));

  return `rgb(${channels.join(' ')})`;
}

function svgElement(tagName, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tagName);
  Object.entries(attributes).forEach(([name, value]) => {
    element.setAttribute(name, String(value));
  });
  return element;
}

// Metrics that count a closed outcome wear a check badge on the person.
const CHECKED_METRIC_KEYS = new Set(['resolved', 'informational']);

// Each metric counts children or reports about them, so its icon is a person in the ring.
function buildMapCardIcon(key) {
  const icon = document.createElement('span');
  icon.className = 'cybertipline-geo-report-map-card-icon';
  icon.setAttribute('aria-hidden', 'true');

  const person = svgElement('svg', {
    viewBox: '0 0 24 24',
    focusable: 'false',
    class: 'cybertipline-geo-report-map-card-person',
  });
  person.append(
    svgElement('circle', { cx: 12, cy: 8, r: 3.75 }),
    svgElement('path', { d: 'M4.75 20.25c.85-3.9 3.7-6.25 7.25-6.25s6.4 2.35 7.25 6.25' }),
  );
  icon.append(person);

  if (CHECKED_METRIC_KEYS.has(key)) {
    const badge = svgElement('svg', {
      viewBox: '0 0 16 16',
      focusable: 'false',
      class: 'cybertipline-geo-report-map-card-badge',
    });
    badge.append(
      svgElement('circle', { cx: 8, cy: 8, r: 8 }),
      svgElement('path', { d: 'M4.6 8.3 7 10.6l4.4-4.9' }),
    );
    icon.append(badge);
  }

  return icon;
}

// The classic CyberTipline card's own marks, from the old ncmec.org map: the NCMEC family
// mark for referrals and a check in a circle for informational reports.
function buildClassicMapCardIcon(key) {
  if (key === 'referrals') {
    const mark = document.createElement('span');
    mark.className = 'cybertipline-geo-report-map-card-mark is-family';
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }

  if (key !== 'informational') return null;

  const check = svgElement('svg', {
    viewBox: '0 0 40 41',
    focusable: 'false',
    'aria-hidden': 'true',
    class: 'cybertipline-geo-report-map-card-mark is-check',
  });
  check.append(
    svgElement('path', { d: 'M36.3352 16.9757C37.0963 20.7112 36.5539 24.5948 34.7982 27.9787C33.0426 31.3627 30.18 34.0425 26.6877 35.5713C23.1954 37.1 19.2845 37.3854 15.6073 36.3797C11.9301 35.374 8.70882 33.1381 6.48063 30.0448C4.25243 26.9515 3.15204 23.1878 3.36294 19.3814C3.57384 15.575 5.0833 11.9559 7.63958 9.12768C10.1959 6.29948 13.6445 4.43312 17.4103 3.83982C21.1761 3.24652 25.0315 3.96216 28.3335 5.8674' }),
    svgElement('path', { d: 'M15 18.6413L20 23.6413L36.6667 6.97461' }),
  );
  return check;
}

function buildMapCardMetric(entry, classic = false) {
  const metric = document.createElement('div');
  metric.className = `cybertipline-geo-report-map-card-metric is-${entry.key}`;

  const icon = (classic && buildClassicMapCardIcon(entry.key)) || buildMapCardIcon(entry.key);

  const value = document.createElement('strong');
  value.textContent = entry.displayValue;

  const label = document.createElement('span');
  label.textContent = entry.label;

  metric.append(icon, value, label);
  return metric;
}

function positionMapCard(card, event, wrap) {
  if (!event) {
    card.style.left = '24px';
    card.style.top = '24px';
    card.classList.remove('is-flipped');
    return;
  }

  const wrapRect = wrap.getBoundingClientRect();
  const cardWidth = Math.min(430, wrapRect.width - 32);
  const rawLeft = event.clientX - wrapRect.left + 22;
  const rawTop = event.clientY - wrapRect.top - 28;
  const maxLeft = Math.max(wrapRect.width - cardWidth - 16, 16);
  const left = Math.max(16, Math.min(rawLeft, maxLeft));
  const top = Math.max(16, Math.min(rawTop, Math.max(wrapRect.height - 250, 16)));

  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  card.style.setProperty('--map-card-width', `${cardWidth}px`);
  card.classList.toggle('is-flipped', left < rawLeft);
}

function renderMapCard(card, row, event, wrap) {
  if (!row) {
    card.hidden = true;
    return;
  }

  card.replaceChildren();

  const title = document.createElement('h3');
  title.textContent = row.label;

  const classic = Boolean(card.closest('.is-classic-tipline'));
  const metrics = document.createElement('div');
  metrics.className = 'cybertipline-geo-report-map-card-metrics';
  rowBreakdownEntries(row).forEach((entry) => metrics.append(buildMapCardMetric(entry, classic)));

  const total = document.createElement('div');
  total.className = 'cybertipline-geo-report-map-card-total';
  const totalLabel = document.createElement('span');
  totalLabel.textContent = 'Total';
  const totalValue = document.createElement('strong');
  totalValue.textContent = rowTotalEntry(row).displayValue;
  total.append(totalLabel, totalValue);

  card.append(title);
  if (metrics.childElementCount) {
    card.append(metrics);
  }
  card.append(total);
  card.hidden = false;
  positionMapCard(card, event, wrap);
}

function buildMapPanel(rows, dataset, onPreview, onSelect) {
  const rowByCode = new Map(rows.map((row) => [row.geoCode, row]));
  const maxValue = Math.max(...rows.map((row) => row.value), 1);
  const wrap = document.createElement('div');
  wrap.className = 'cybertipline-geo-report-map-wrap';
  const svg = buildMap();
  const hoverCard = document.createElement('div');
  hoverCard.className = 'cybertipline-geo-report-map-card';
  hoverCard.hidden = true;

  svg.classList.add('cybertipline-geo-report-map');
  svg.querySelectorAll('path[data-state]').forEach((path) => {
    const code = path.dataset.state;
    const row = rowByCode.get(code);
    path.tabIndex = row ? 0 : -1;
    path.classList.toggle('has-data', Boolean(row));
    path.setAttribute('aria-disabled', row ? 'false' : 'true');

    if (row) {
      path.style.setProperty('--geo-fill', row.color || colorForRatio(row.value / maxValue));
      path.setAttribute('aria-label', `${row.label}: ${row.displayValue}`);
      path.addEventListener('mouseenter', (event) => {
        onPreview(row, true);
        renderMapCard(hoverCard, row, event, wrap);
      });
      path.addEventListener('mousemove', (event) => positionMapCard(hoverCard, event, wrap));
      path.addEventListener('mouseleave', () => {
        renderMapCard(hoverCard, null);
        onPreview(null, false);
      });
      path.addEventListener('focus', () => {
        onPreview(row, true);
        renderMapCard(hoverCard, row, null, wrap);
      });
      path.addEventListener('blur', () => renderMapCard(hoverCard, null));
      path.addEventListener('click', () => {
        onSelect(row);
        svg.querySelectorAll('path.is-selected').forEach((selected) => {
          selected.classList.remove('is-selected');
        });
        path.classList.add('is-selected');
      });
      path.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        path.click();
      });
    }
  });

  const caption = document.createElement('p');
  caption.className = 'cybertipline-geo-report-map-caption';
  caption.textContent = dataset.metadata?.map_caption || 'Hover or select a state to view report details.';

  wrap.append(svg, hoverCard, caption);
  return wrap;
}

function buildViewToggleIcon(type) {
  const icon = svgElement('svg', {
    class: 'cybertipline-geo-report-view-toggle-icon',
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  if (type === 'map') {
    icon.append(
      svgElement('path', {
        d: 'M14.1 5.55a2 2 0 0 0 1.8 0l3.65-1.83A1 1 0 0 1 21 4.62v12.76a1 1 0 0 1-.55.9l-4.55 2.27a2 2 0 0 1-1.8 0l-4.2-2.1a2 2 0 0 0-1.8 0l-3.65 1.83A1 1 0 0 1 3 19.38V6.62a1 1 0 0 1 .55-.9L8.1 3.45a2 2 0 0 1 1.8 0z',
      }),
      svgElement('path', { d: 'M15 5.75v15' }),
      svgElement('path', { d: 'M9 3.25v15' }),
    );
    return icon;
  }

  icon.append(
    svgElement('path', { d: 'M4 6h16' }),
    svgElement('path', { d: 'M4 12h16' }),
    svgElement('path', { d: 'M4 18h16' }),
  );

  return icon;
}

function setActiveGeoView(shell, view) {
  const activeView = view === 'table' ? 'table' : 'map';
  shell.dataset.activeView = activeView;

  shell.querySelectorAll('.cybertipline-geo-report-view-toggle-button').forEach((button) => {
    const isActive = button.dataset.view === activeView;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });

  shell.querySelectorAll('.cybertipline-geo-report-view-panel').forEach((panel) => {
    const isActive = panel.dataset.view === activeView;
    panel.hidden = !isActive;

    if (isActive && activeView === 'table') {
      panel.querySelector('.cybertipline-geo-report-rows')?.classList.add('is-visible');
    }
  });
}

function buildViewToggle(shell) {
  const toggle = document.createElement('div');
  toggle.className = 'cybertipline-geo-report-view-toggle view-toggle';
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', 'Choose geography view');

  [
    ['map', 'Show map view'],
    ['table', 'Show table view'],
  ].forEach(([view, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cybertipline-geo-report-view-toggle-button view-toggle-button';
    button.dataset.view = view;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', 'false');
    button.append(buildViewToggleIcon(view));
    button.addEventListener('click', () => setActiveGeoView(shell, view));
    toggle.append(button);
  });

  return toggle;
}

function buildViewPanel(view, content) {
  const panel = document.createElement('div');
  panel.className = `cybertipline-geo-report-view-panel is-${view}`;
  panel.dataset.view = view;
  panel.append(content);
  return panel;
}

function buildViewShell(mapPanel, rowsPanel) {
  const shell = document.createElement('div');
  shell.className = 'cybertipline-geo-report-view-shell';
  shell.append(
    buildViewToggle(shell),
    buildViewPanel('map', mapPanel),
    buildViewPanel('table', rowsPanel),
  );

  setActiveGeoView(shell, 'map');
  return shell;
}

function buildFallbackWorldBaseMap() {
  const svg = svgElement('svg', {
    viewBox: '0 0 960 500',
    // group, not img: the countries inside are focusable buttons.
    role: 'group',
    'aria-label': 'World map',
  });
  svg.classList.add('cybertipline-geo-report-map', 'cybertipline-geo-report-world-map');

  [
    'M74 144 106 113 160 92 223 103 267 126 317 139 349 174 335 211 296 222 276 252 229 250 199 226 158 213 118 185 83 174Z',
    'M290 72 356 43 429 58 415 109 358 127 304 111Z',
    'M278 254 318 260 351 279 381 277 401 296 376 313 338 299 299 283Z',
    'M346 298 386 329 399 377 382 431 352 470 322 441 309 386 321 342Z',
    'M430 165 469 135 520 138 555 166 541 199 490 201 448 184Z',
    'M501 205 557 218 596 275 579 352 538 421 494 389 467 317 476 254Z',
    'M546 141 630 116 719 130 812 157 892 205 864 264 767 254 708 282 643 252 586 219 571 178Z',
    'M603 260 635 285 642 333 616 353 596 318Z',
    'M725 335 805 320 879 364 837 419 745 400Z',
    'M762 213 783 197 806 211 795 232 773 234Z',
    'M719 267 740 258 753 278 736 295Z',
    'M820 237 842 225 861 240 849 260Z',
  ].forEach((pathData) => {
    svg.append(svgElement('path', {
      class: 'cybertipline-geo-report-world-land',
      d: pathData,
    }));
  });

  return svg;
}

async function loadWorldBaseMap() {
  try {
    const response = await fetch(`${window.hlx.codeBasePath}${WORLD_MAP_ASSET}`);
    if (!response.ok) throw new Error(`World map SVG returned ${response.status}`);

    const svgText = await response.text();
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg || svg.querySelector('parsererror')) {
      throw new Error('World map SVG could not be parsed.');
    }

    svg.removeAttribute('id');
    svg.removeAttribute('class');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'].forEach((attribute) => {
      svg.removeAttribute(attribute);
    });
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'World map');
    svg.classList.add('cybertipline-geo-report-map', 'cybertipline-geo-report-world-map');
    svg.querySelectorAll('[data-tippy-content]').forEach((element) => {
      element.removeAttribute('data-tippy-content');
    });

    return document.importNode(svg, true);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[cybertipline-geo-report] Falling back to simplified world map.', error);
    return buildFallbackWorldBaseMap();
  }
}

function countryRowsWithPoints(rows) {
  return rows.filter((row) => COUNTRY_POINTS[row.geoCode]);
}

function countryElementSelector(code) {
  return /^[a-z]{2}$/i.test(code) ? `#${code.toUpperCase()}` : '';
}

function dataRowsWithCountryElements(svg, rows) {
  return rows
    .map((row) => {
      const selector = countryElementSelector(row.geoCode);

      return {
        row,
        element: selector ? svg.querySelector(selector) : null,
      };
    })
    .filter((entry) => entry.element);
}

function makeSelectableCountry(element, row, svg, hoverCard, wrap, onPreview, onSelect) {
  element.classList.add('has-data');
  element.setAttribute('tabindex', '0');
  element.setAttribute('role', 'button');
  element.setAttribute('aria-label', `${row.label}: ${row.displayValue}`);

  element.addEventListener('mouseenter', (event) => {
    onPreview(row, true);
    renderMapCard(hoverCard, row, event, wrap);
  });
  element.addEventListener('mousemove', (event) => positionMapCard(hoverCard, event, wrap));
  element.addEventListener('mouseleave', () => {
    renderMapCard(hoverCard, null);
    onPreview(null, false);
  });
  element.addEventListener('focus', () => {
    onPreview(row, true);
    renderMapCard(hoverCard, row, null, wrap);
  });
  element.addEventListener('blur', () => renderMapCard(hoverCard, null));
  element.addEventListener('click', () => {
    onSelect(row);
    svg.querySelectorAll('.is-selected').forEach((selected) => {
      selected.classList.remove('is-selected');
    });
    element.classList.add('is-selected');
  });
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

async function buildWorldMapPanel(rows, dataset, onPreview, onSelect) {
  const wrap = document.createElement('div');
  wrap.className = 'cybertipline-geo-report-map-wrap';
  const svg = await loadWorldBaseMap();
  const hoverCard = document.createElement('div');
  hoverCard.className = 'cybertipline-geo-report-map-card';
  hoverCard.hidden = true;
  const dataCountryEntries = dataRowsWithCountryElements(svg, rows);

  svg.querySelectorAll('[id]').forEach((element) => {
    element.classList.add('cybertipline-geo-report-world-country');
    element.setAttribute('aria-disabled', 'true');
  });

  if (dataCountryEntries.length) {
    const maxValue = Math.max(...dataCountryEntries.map(({ row }) => row.value), 1);
    dataCountryEntries.forEach(({ row, element }) => {
      element.style.setProperty('--geo-fill', row.color || colorForRatio(row.value / maxValue));
      element.setAttribute('aria-disabled', 'false');
      makeSelectableCountry(element, row, svg, hoverCard, wrap, onPreview, onSelect);
    });
  }

  const markerRows = dataCountryEntries.length ? [] : countryRowsWithPoints(rows);
  const maxValue = Math.max(...markerRows.map((row) => row.value), 1);
  markerRows.forEach((row) => {
    const [x, y] = COUNTRY_POINTS[row.geoCode];
    const ratio = Math.max(0.14, row.value / maxValue);
    const dotRadius = Math.round(7 + (ratio * 11));
    const marker = svgElement('g', {
      class: 'cybertipline-geo-report-world-marker',
      tabindex: '0',
      role: 'button',
      'aria-label': `${row.label}: ${row.displayValue}`,
      transform: `translate(${x} ${y})`,
    });
    marker.style.setProperty('--geo-fill', row.color || colorForRatio(ratio));

    marker.append(svgElement('circle', {
      class: 'cybertipline-geo-report-world-marker-halo',
      r: dotRadius + 9,
    }));
    marker.append(svgElement('circle', {
      class: 'cybertipline-geo-report-world-marker-dot',
      r: dotRadius,
    }));

    marker.addEventListener('mouseenter', (event) => {
      onPreview(row, true);
      renderMapCard(hoverCard, row, event, wrap);
    });
    marker.addEventListener('mousemove', (event) => positionMapCard(hoverCard, event, wrap));
    marker.addEventListener('mouseleave', () => {
      renderMapCard(hoverCard, null);
      onPreview(null, false);
    });
    marker.addEventListener('focus', () => {
      onPreview(row, true);
      renderMapCard(hoverCard, row, null, wrap);
    });
    marker.addEventListener('blur', () => renderMapCard(hoverCard, null));
    marker.addEventListener('click', () => {
      onSelect(row);
      svg.querySelectorAll('.is-selected').forEach((selected) => {
        selected.classList.remove('is-selected');
      });
      marker.classList.add('is-selected');
    });
    marker.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    svg.append(marker);
  });

  const caption = document.createElement('p');
  caption.className = 'cybertipline-geo-report-map-caption';
  caption.textContent = dataset.metadata?.map_caption
    || (markerRows.length
      ? 'Hover or select a country marker to view report details.'
      : 'Hover or select a country to view report details.');

  wrap.append(svg, hoverCard, caption);
  return wrap;
}

function buildRowCell(text, className, label = '') {
  const cell = document.createElement('span');
  cell.className = className;
  cell.textContent = text;
  if (label) cell.dataset.label = label;
  return cell;
}

function buildRowButton(row, maxValue, index, onPreview, onSelect, hasBreakdown, labels = {}) {
  const item = document.createElement('li');
  item.className = 'cybertipline-geo-report-row';
  item.style.setProperty('--bar-width', `${Math.max((row.value / maxValue) * 100, 2)}%`);
  item.style.setProperty('--row-index', index);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cybertipline-geo-report-row-button';
  button.setAttribute('aria-label', `${row.label}: ${row.displayValue}`);
  button.addEventListener('mouseenter', () => onPreview(row, true));
  button.addEventListener('mouseleave', () => onPreview(null, false));
  button.addEventListener('focus', () => onPreview(row, true));
  button.addEventListener('click', () => {
    onSelect(row);
    item.parentElement?.querySelectorAll('.cybertipline-geo-report-row.is-selected').forEach((selected) => {
      selected.classList.remove('is-selected');
    });
    item.classList.add('is-selected');
  });

  const rank = document.createElement('span');
  rank.className = 'cybertipline-geo-report-row-rank';
  rank.textContent = String(index + 1).padStart(2, '0');

  const label = document.createElement('span');
  label.className = 'cybertipline-geo-report-row-label';
  label.textContent = row.label;
  if (labels.geography) label.dataset.label = labels.geography;

  const value = document.createElement('span');
  value.className = 'cybertipline-geo-report-row-value';
  value.textContent = row.displayValue;
  value.dataset.label = labels.total || 'Total';

  if (hasBreakdown) {
    const breakdownEntries = rowBreakdownEntries(row);
    const firstMetric = breakdownEntries[0]?.displayValue || '-';
    const secondMetric = breakdownEntries[1]?.displayValue || '-';

    button.classList.add('is-tabular');
    button.append(
      rank,
      label,
      buildRowCell(firstMetric, 'cybertipline-geo-report-row-referrals', labels.firstMetric),
      buildRowCell(secondMetric, 'cybertipline-geo-report-row-informational', labels.secondMetric),
      value,
    );
  } else {
    button.append(rank, label, value);
  }

  const bar = document.createElement('span');
  bar.className = 'cybertipline-geo-report-row-bar';
  bar.setAttribute('aria-hidden', 'true');

  button.append(bar);
  item.append(button);
  return item;
}

function enableBarReveal(list) {
  if (!list) return;

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    list.classList.add('is-visible');
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    list.classList.add('is-visible');
    observer.disconnect();
  }, { threshold: 0.25 });

  observer.observe(list);
}

function geographyLabelForDataset(dataset) {
  return dataset?.geoScope === 'global' ? 'Country' : 'US State';
}

function tableTitleForDataset(dataset) {
  return dataset?.geoScope === 'global' ? 'Reports by Country' : 'Reports by State';
}

function buildRowsPanel(rows, dataset, onPreview, onSelect) {
  const shell = document.createElement('div');
  shell.className = 'cybertipline-geo-report-table';
  const hasBreakdown = rows.some((row) => rowBreakdownEntries(row).length);
  const breakdownHeaders = rows
    .map((row) => rowBreakdownEntries(row))
    .find((entries) => entries.length)
    ?.slice(0, 2) || [];

  const title = document.createElement('h3');
  title.textContent = tableTitleForDataset(dataset);
  title.className = 'cybertipline-geo-report-table-title';
  shell.append(title);

  if (hasBreakdown) {
    const header = document.createElement('div');
    header.className = 'cybertipline-geo-report-table-header';
    header.append(
      buildRowCell('', 'cybertipline-geo-report-table-heading is-rank'),
      buildRowCell(geographyLabelForDataset(dataset), 'cybertipline-geo-report-table-heading'),
      buildRowCell(
        breakdownHeaders[0]?.label || 'Metric 1',
        'cybertipline-geo-report-table-heading is-numeric',
      ),
      buildRowCell(
        breakdownHeaders[1]?.label || 'Metric 2',
        'cybertipline-geo-report-table-heading is-numeric',
      ),
      buildRowCell('Total', 'cybertipline-geo-report-table-heading is-numeric'),
    );
    shell.append(header);
  }

  const list = document.createElement('ol');
  list.className = 'cybertipline-geo-report-rows';
  const maxValue = Math.max(...rows.map((row) => row.value), 1);
  const labels = {
    geography: geographyLabelForDataset(dataset),
    firstMetric: breakdownHeaders[0]?.label || 'Metric 1',
    secondMetric: breakdownHeaders[1]?.label || 'Metric 2',
    total: 'Total',
  };

  rows.forEach((row, index) => {
    list.append(buildRowButton(
      row,
      maxValue,
      index,
      onPreview,
      onSelect,
      hasBreakdown,
      labels,
    ));
  });

  enableBarReveal(list);
  shell.append(list);
  return shell;
}

function shouldRenderMap(rows, requestedGeoType, dataset) {
  if (requestedGeoType === 'country') return false;
  if (dataset.geoScope && dataset.geoScope !== 'us') return false;

  const stateRows = rows.filter((row) => STATE_CODES.has(row.geoCode));
  return stateRows.length >= Math.min(rows.length, 8);
}

function shouldRenderWorldMap(rows, requestedGeoType, dataset) {
  if (requestedGeoType !== 'country' && dataset.geoScope !== 'global') return false;
  return rows.some((row) => /^[a-z]{2}$/i.test(row.geoCode));
}

function buildEmpty(message, fallback = DEFAULTS.emptyMessage) {
  const empty = document.createElement('div');
  empty.className = 'cybertipline-geo-report-empty';
  empty.textContent = message || fallback;
  return empty;
}

function buildDisclaimer(field) {
  if (!field?.text && !field?.html && !field?.source) return null;

  const disclaimer = document.createElement('div');
  disclaimer.className = 'cybertipline-geo-report-disclaimer';

  if (field.source) {
    moveInstrumentation(field.source, disclaimer);
    while (field.source.firstChild) disclaimer.append(field.source.firstChild);
  } else if (field.html && /<[^>]+>/u.test(field.html)) {
    disclaimer.innerHTML = field.html;
  } else if (field.text) {
    const paragraph = document.createElement('p');
    paragraph.textContent = field.text;
    disclaimer.append(paragraph);
  }

  return disclaimer.childNodes.length ? disclaimer : null;
}

export default async function decorate(block) {
  const reportConfig = reportConfigForBlock(block);
  const headingField = fieldValue(block, 'heading', BLOCK_ROW_INDEX.heading, ['heading', 'title']);
  const introField = richField(block, 'intro', BLOCK_ROW_INDEX.intro, ['intro', 'description']);
  const apiBaseUrlField = fieldValue(block, 'apiBaseUrl', BLOCK_ROW_INDEX.apiBaseUrl, ['api base url', 'backend url']);
  const yearField = fieldValue(block, 'year', BLOCK_ROW_INDEX.year, ['year']);
  const datasetSlugField = fieldValue(block, 'datasetSlug', BLOCK_ROW_INDEX.datasetSlug, ['dataset slug']);
  const geoTypeField = fieldValue(block, 'geoType', BLOCK_ROW_INDEX.geoType, ['geo type']);
  const emptyMessageField = fieldValue(block, 'emptyMessage', BLOCK_ROW_INDEX.emptyMessage, ['empty message']);
  const sampleDataModeField = fieldValue(block, 'sampleDataMode', BLOCK_ROW_INDEX.sampleDataMode, ['sample data mode']);
  const textModeField = fieldValue(block, 'textMode', BLOCK_ROW_INDEX.textMode, ['text mode']);
  const disclaimerField = richField(block, 'disclaimerText', BLOCK_ROW_INDEX.disclaimerText, ['disclaimer text', 'disclaimer']);
  const mapStyleField = reportConfig.classicMap
    ? fieldValue(block, 'mapStyle', BLOCK_ROW_INDEX.mapStyle, ['map style'])
    : { value: '' };
  const classicMap = Boolean(reportConfig.classicMap) && normalizeToken(mapStyleField.value) !== 'shaded';

  const config = {
    ...reportConfig,
    reportType: reportConfig,
    apiBaseUrl: normalizeApiBaseUrl(apiBaseUrlField.value),
    year: normalizeToken(yearField.value),
    datasetSlug: normalizeToken(datasetSlugField.value) || reportConfig.datasetSlug,
    geoType: normalizeGeoType(geoTypeField.value, reportConfig.geoType),
    sampleDataMode: normalizeSampleDataMode(sampleDataModeField.value),
  };
  const apiResult = config.sampleDataMode === 'always' ? null : await fetchDataset(config);
  exposeFetchError(block, apiResult?.error, config);
  const apiDataset = apiResult?.dataset ? apiResult : null;
  const fallbackRows = authoredRows(block);
  const shouldUseSampleData = config.sampleDataMode === 'always'
    || (config.sampleDataMode === 'when-empty' && !apiDataset?.dataset?.rows?.length && !fallbackRows.length);
  const sampleDataset = shouldUseSampleData ? sampleDatasetForConfig(config) : null;
  const dataset = sampleDataset?.dataset || apiDataset?.dataset || {
    slug: config.datasetSlug,
    title: headingField.value || reportConfig.heading,
    description: introField.text,
    geoScope: config.geoType === 'country' ? 'global' : 'us',
    totals: {},
    metadata: {},
    rows: fallbackRows,
  };
  const report = sampleDataset?.report || apiDataset?.report;
  const rows = dataset.rows?.length ? dataset.rows : fallbackRows;

  block.classList.toggle('is-sample-data', Boolean(sampleDataset));
  block.classList.toggle('cybertipline-geo-report-text-light', normalizeTextMode(textModeField.value) === 'light');
  block.classList.toggle('is-classic-map', classicMap);
  if (reportConfig.classicClass) block.classList.toggle(reportConfig.classicClass, classicMap);
  if (sampleDataset) block.dataset[config.sourceDataAttribute] = 'sample';
  else delete block.dataset[config.sourceDataAttribute];

  const inner = document.createElement('div');
  inner.className = 'cybertipline-geo-report-inner';
  inner.append(buildHeader(headingField, introField, dataset, report, reportConfig));

  if (!rows.length) {
    inner.append(buildEmpty(emptyMessageField.value, reportConfig.emptyMessage));
    block.replaceChildren(inner);
    return;
  }

  let selectedRow = rankRowsByValue(rows)[0] || rows[0];
  const detail = document.createElement('aside');
  detail.className = 'cybertipline-geo-report-detail';

  const onPreview = (row, animate) => {
    renderDetail(detail, row || selectedRow, dataset, animate);
  };
  const onSelect = (row) => {
    selectedRow = row;
    detail.classList.add('is-selected');
    renderDetail(detail, row, dataset, true);
  };

  const body = document.createElement('div');
  body.className = 'cybertipline-geo-report-body';
  const mapRows = rows.filter((row) => STATE_CODES.has(row.geoCode));
  const main = document.createElement('div');
  main.className = 'cybertipline-geo-report-main';
  const rowsPanel = buildRowsPanel(rows, dataset, onPreview, onSelect);
  let mapPanel = null;

  if (shouldRenderMap(rows, config.geoType, dataset)) {
    mapPanel = buildMapPanel(mapRows, dataset, onPreview, onSelect);
  } else if (shouldRenderWorldMap(rows, config.geoType, dataset)) {
    mapPanel = await buildWorldMapPanel(rows, dataset, onPreview, onSelect);
  }

  if (mapPanel) {
    main.append(buildViewShell(mapPanel, rowsPanel));
  } else {
    main.append(rowsPanel);
  }

  const disclaimer = buildDisclaimer(disclaimerField);
  if (disclaimer) main.append(disclaimer);

  // The classic map has no detail panel: its hover card carries each state's counts.
  if (classicMap && mapPanel) {
    body.classList.add('cybertipline-geo-report-body-list-only');
    body.append(main);
  } else {
    const side = document.createElement('div');
    side.className = 'cybertipline-geo-report-side';
    side.append(detail);
    body.append(main, side);
  }
  inner.append(body);
  block.replaceChildren(inner);

  renderDetail(detail, selectedRow, dataset, false);
  detail.querySelectorAll('.cybertipline-geo-report-detail-value').forEach((valueEl) => {
    animateCountUpOnVisible(valueEl, {
      displayValue: valueEl.textContent,
      duration: 800,
    });
  });
}
