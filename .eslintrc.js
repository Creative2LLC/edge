module.exports = {
  root: true,
  extends: [
    'airbnb-base',
    'plugin:json/recommended',
    'plugin:xwalk/recommended',
  ],
  env: {
    browser: true,
  },
  parser: '@babel/eslint-parser',
  parserOptions: {
    allowImportExportEverywhere: true,
    sourceType: 'module',
    requireConfigFile: false,
  },
  rules: {
    'import/extensions': ['error', { js: 'always' }], // require js file extensions in imports
    'import/no-extraneous-dependencies': ['error', {
      devDependencies: [
        'scripts/**',
        '**/*.test.js',
        '**/*.spec.js',
      ],
    }],
    'linebreak-style': ['error', 'unix'], // enforce unix linebreaks
    'no-param-reassign': [2, { props: false }], // allow modifying properties of param
    'xwalk/max-cells': ['error', {
      '*': 21,
      'colored-button': 17,
      'colored-icon-text': 29,
      'colored-text': 17,
      'news-article': 7,
      // 11 settings + 8 "Selected Resource Page" pickers (2026-11-20)
      // + Fill With Related Resources (2026-12-31).
      resources: 20,
      // 8 + Video Link and Resource Page, appended after Link Style (2026-12-22).
      'resource-item': 10,
      // 36 + the Side Panel tab's rows (2026-12-10).
      'resource-hero': 38,
      'resources-browser': 13,
      'resources-browser-item': 9,
      'mega-nav-row': 6,
      'mega-nav-top-link': 5,
      'impact-chain-item': 5,
      'leader-card': 7,
      'leadership-profile': 8,
      'cta-card-1': 19,
      'cta-card-2': 8,
      'info-card': 30,
      'card-row-item': 9,
      'card-row-detailed-item': 14,
      'split-card': 24,
      'split-card-info': 13,
      'image-text-card-row-item': 10,
      'split-card-carousel-item': 13,
      'icon-card-carousel-item': 10,
      'card-row-compact-item': 10,
      statistics: 39,
      'job-posting-item': 10,
      'job-postings': 8,
      'internship-program': 18,
      'detailed-carousel-item': 11,
      'connect-grid-item': 34,
      'split-card-offices': 18,
      'split-card-gap': 15,
      'split-card-list-item': 10,
      'split-thin-carousel-item': 13,
      'featured-event-item': 22,
    }],
    'xwalk/no-orphan-collapsible-fields': 'off',
  },
};
