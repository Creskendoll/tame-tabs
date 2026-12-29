# Design

## Context

See `proposal.md` for motivation. Currently:
- The extension's in-app UI uses custom flat JSON catalogs in `src/shared/i18n/locales/` (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`) so users can switch languages independently of the browser UI language.
- `public/manifest.json` has hardcoded English strings for `description` and `commands.*.description`, and no `default_locale` or `public/_locales/` directory.
- Vite copies everything under `public/` directly into `dist/`, and `.github/workflows/release.yml` zips `dist/` into `tame-tabs-vX.Y.Z.zip` and uploads it via `scripts/cws-publish.ts` using Chrome Web Store API v2.
- Chrome Web Store API v2 only supports binary upload, status polling, publishing, rollbacks, and reviews/metrics — it has no endpoint for updating Store Listing detailed descriptions. However, CWS reads `manifest.json` + `_locales/<locale>/messages.json` from the uploaded zip to populate supported languages, localized extension summaries, and unlock those languages in the Developer Dashboard's Store Listing dropdown.

## Goals / Non-Goals

**Goals:**
- Automate Chrome Web Store language registration, localized summary (`description`), and localized keyboard shortcut descriptions via standard MV3 `public/_locales/` on every `release.yml` run.
- Keep all 8 localized detailed descriptions (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`) version-controlled in source (`docs/cws-listings/<locale>.txt`) as ready-to-paste plain text with tasteful section-title emojis.
- Enforce locale parity, placeholder validity, and CWS length limits automatically in `pnpm run test`.

**Non-Goals:**
- Replacing or modifying `src/shared/i18n/` (the in-app locale switcher remains independent of `chrome.i18n.getMessage()`).
- Adding browser automation scripts to scrape or drive the authenticated Developer Dashboard UI.
- Changing any workflow YAML files (`.github/workflows/release.yml` and `verify.yml` already package `dist/` and validate `dist/manifest.json`).

## Decisions

### 1. Keep `public/_locales/` separate from `src/shared/i18n/`
- **Decision:** Put only the 4 manifest-referenced keys (`extDescription`, `cmdGroupTabsNow`, `cmdToggleAutoGrouping`, `cmdDeduplicateTabsNow`) in `public/_locales/<locale>/messages.json`, leaving `src/shared/i18n/` untouched.
- **Rationale:** `src/shared/i18n/` supports explicit user locale override (`settings.locale`) without reloading Chrome, which `chrome.i18n.getMessage()` cannot do. Duplicating ~200 UI strings into `_locales/` would bloat the zip and create drift.
- **Alternative considered:** Generating `_locales/` at build time from `src/shared/i18n/` — rejected because `pt_BR` and `pt_PT` need distinct Portuguese strings (`abas` vs `separadores`) and static JSON files under `public/_locales/` are simpler, zero-build-script, and directly inspectable.

### 2. Use `"default_locale": "en"` with 8 CWS locale directories
- **Decision:** Ship `en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, and `pt_PT` under `public/_locales/`.
- **Rationale:** `"en"` covers all English variants (`en-US`, `en-GB`, `en-AU`) in Chrome and CWS without duplicating identical English files, while `pt_BR` and `pt_PT` provide native Brazilian and European Portuguese listings as requested.
- **Alternative considered:** Using `en_US` + `pt` — rejected because `en` is the recommended fallback for all English locales and CWS explicitly distinguishes `pt_BR` and `pt_PT`.

### 3. Store detailed descriptions as plain-text files in `docs/cws-listings/<locale>.txt`
- **Decision:** Store one `.txt` file per locale in `docs/cws-listings/` (mirroring the 8 `_locales/` directories) and reference them from `docs/chrome-web-store.md`.
- **Rationale:** Chrome Web Store detailed descriptions are plain text (not Markdown). Dedicated `.txt` files allow direct copy-paste (e.g., `pbcopy < docs/cws-listings/de.txt`), clean git diffs per language, and automated parity/limit checks in Vitest.
- **Alternative considered:** Embedding all 8 descriptions inside `docs/chrome-web-store.md` — rejected because a single huge markdown file is harder to diff, copy cleanly, and validate programmatically.

### 4. Section-title emojis and copy baseline
- **Decision:** Base all 8 descriptions on the current live English listing (`jmifleienklhciahlmhhohngkfbpadof`) rather than the older draft in `docs/chrome-web-store.md`, adding one emoji to each of the 6 section titles only:
  - `🗂️ Three grouping strategies`
  - `🧹 Duplicate tab prevention`
  - `🎛️ Full control & customization`
  - `⌨️ Keyboard shortcuts`
  - `🔒 Privacy first`
  - `💻 Fully open source`
- **Rationale:** Preserves the concise, accurate copy already approved on the Chrome Web Store while improving visual scannability without cluttering bullet lines.

## Risks / Trade-offs

- **Dashboard manual step remains for detailed descriptions** → Documented clearly in `docs/chrome-web-store.md` with exact `pbcopy` / paste steps; CWS API v2 does not expose listing text endpoints.
- **Manifest `description` changes require a new uploaded zip to unlock languages** → After merging, running `version-bump.yml` + `release.yml` (or uploading a build) unlocks all 8 languages in the Developer Dashboard dropdown; until then, only English is selectable in the Dashboard.
- **Brand name consistency** → Keeping `"name": "Tame Tabs"` hardcoded (not localized) prevents accidental translation of the product name across locales.

## Migration Plan

1. Merge the implementation PR.
2. Run `version-bump.yml` (`patch`) and `release.yml` to upload the new zip containing `_locales/` to the Chrome Web Store.
3. Open the Chrome Web Store Developer Dashboard → **Store listing**, select each newly unlocked language (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`), paste the corresponding `docs/cws-listings/<locale>.txt`, and save/submit.
