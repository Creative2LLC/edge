# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# NCMEC Redesign: edge (EDS site)

Team notes for this project (decisions, how-tos, what is in flight) live in the private backend
repo, not here: this repo is public. With the backend cloned next to this one, read
`../ncmec-redesign-backend/docs/project-notes/HANDOFF.md` first, then `README.md` in that folder.

Do not put credentials, client data or internal notes in this repo.

## Project Overview

This is an Adobe AEM Edge Delivery Services (EDS) project using WYSIWYG authoring. Content is authored in AEM Cloud Service (`author-p171653-e1855116.adobeaemcloud.com`) and delivered via the EDS CDN. The site is for NCMEC (National Center for Missing & Exploited Children) and supports an English root and a `/es` Spanish locale.

## Commands

```sh
npm i                    # install dependencies
npm run lint             # run JS + CSS linting
npm run lint:fix         # auto-fix lint issues
npm run build:json       # merge component model JSON partials
npm run build:css        # compile Tailwind CSS via Vite (one-shot)
npm run dev:css          # compile Tailwind CSS in watch mode
aem up                   # start local dev proxy at http://localhost:3000
```

> `aem up` requires the AEM CLI: `npm install -g @adobe/aem-cli`

## Architecture

### Core framework vs. custom code

- `scripts/aem.js` — EDS core framework (Adobe-owned, do not modify)
- `scripts/scripts.js` — project entry point: `decorateMain`, auto-blocks, PDF link decoration, section background colors, `loadHeader`/`loadFooter`/`loadGetHelp`/`loadCookieConsent`
- `scripts/editor-support.js` — Universal Editor (UE) integration; applies styles and instrumentation when running inside the UE iframe

### Content mounting & URL resolution

- `fstab.yaml` mounts `/` to the AEM Cloud Service content path (`/bin/franklin.delivery/creative2llc/edge/test`)
- `paths.json` maps `/content/edge/` → `/` so author-side paths are stripped before delivery
- `scripts/link-utils.js` handles the full resolution: detects author vs. publish host, strips `/content/edge` prefixes, appends/strips `.html` extensions, and prepends the active locale prefix

### Block system

Each block lives in `blocks/<block-name>/` with `<block-name>.js`, optional `<block-name>.css`, and optional `_<block-name>.json` for UE model definition. The exported `decorate(block)` function is the entry point called by the EDS loader.

`scripts/block-field-utils.js` provides two-strategy field reading used across many blocks:

1. **UE data attributes** — reads `data-aue-prop` / `data-richtext-prop` attributes injected by the Universal Editor
2. **Positional fallback** — reads by row/column index for non-UE (published) rendering

### Component models (WYSIWYG authoring)

- Partial files live in `models/_*.json` and `blocks/*/_*.json`
- They are merged into the three root files (`component-models.json`, `component-definition.json`, `component-filters.json`) via `npm run build:json`
- The pre-commit hook (`husky/pre-commit.mjs`) auto-runs `build:json` and stages the merged files whenever a partial is staged — so never manually edit the root JSON files

### Styles

- `styles/styles.css` — global CSS custom properties (colors, fonts, breakpoints), base element styles
- `styles/tailwind.src.css` → compiled to `styles/tailwind.css` by Vite/PostCSS
- `tailwind.config.cjs` scans `blocks/**`, `scripts/**`, `styles/**`, and root HTML files for class names
- Both `styles.css` and `tailwind.css` are loaded unconditionally from `head.html`

### Search

- `scripts/search-utils.js` — URL state (`?q=`, `?types=`, `?view=`, `?page=`), API fetch
- `scripts/site-search-config.js` — config resolution: defaults < per-host overrides < `window.hlx.siteSearchConfig` < page metadata; default API at `https://stunning-dust-ntqeawud3dqy.on-vapor.com`
- `scripts/pagination-controls.js` — reusable pagination/load-more component used by `site-search` and `poster-results` blocks

### Fragments

`blocks/fragment/fragment.js` fetches `.plain.html` from a given path, runs `decorateMain` and `loadSections` on the result, and inserts it inline — used for shared content like the header nav.

### CDN rules

`config/cdn.yaml` defines redirect rules including:

- `/poster/AMBER/<id>/<seq>` → `/missing-children-posters?amber_case=…`
- `/poster/<type>/<id>/<seq>` → `/missing-children-posters?poster=…`
- `/content/edge/…` path prefix stripping
- `.html` extension removal on publish

### Navigation

- `blocks/header/header.js` builds both desktop and mobile navs from a fragment; uses a stack-based mobile navigator with CSS-transition show/hide
- `scripts/nav-link-overrides.js` hard-codes link targets for "AMBER Alerts", "Missing Children Posters", and "Case Anniversaries" — update this file when those canonical paths change

## Content backups & restores

- Content backups are AEM Package Manager packages of `/content/edge` (pages only, no DAM assets). They are kept outside the repo.
- Never install a full `/content/edge` backup as-is. The default filter mode is replace, so it deletes every page created or edited since the backup was taken. To bring back specific pages, rebuild the package with a `filter.xml` listing only those paths. Use `mode="merge"` where the parent page still exists (e.g. `/about` holds the `ncmec-news` posts).
- To check which pages exist, request each URL on `aem.live`/`aem.page` directly. `query-index.json` is incomplete (e.g. `/es/about` is live but not listed).
- EDS lowercases paths (author `/FOR-NCMEC-TEST-PAGES` is served at `/for-ncmec-test-pages`), and `/content/edge/redirects` is served as `/redirects.json`.

## Author access (who can log in to AEM author)

- Access is managed in the Adobe Admin Console, org **NCMEC**, under the AEM as a Cloud Service instance "NCMEC Program EDS-ncmec-program-eds-rde-author" (Program 171653, Environment 1855116).
- To make someone an editor, add them to the user group **"EDS - Standard Author Permissions"**. It grants the AEM Users, Sites Content Managers and Reporters profiles (author and publish), with no admin rights. `@ncmec.org` addresses are Federated IDs (SSO), and the first/last name fills in from NCMEC's directory. Creative2 staff (`@creative2.com`) are Adobe IDs and sign in with their own Adobe account. For them the form shows "This user can only be assigned to certain products", which is expected: the group still grants AEM author and publish.
- Add new people via Users → Add users: enter the email, pick "Add as a new user", then add the group under "User groups". That form refuses anyone already in the org ("This user has been added already"). Add existing users from the group's own page (User groups → the group → Add users) instead. Some NCMEC staff already have accounts for the old AMS site.
- The person must sign in once at the author URL before they appear in AEM.

## Linting rules to know

- `import/extensions` requires `.js` on all local imports
- `xwalk/max-cells` enforces per-block column count limits (see `.eslintrc.js` for overrides)
- Tailwind and `@apply` are allowed in CSS via stylelint ignore rules
