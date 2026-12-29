# Proposal

## Why

The published Chrome Web Store listing for Tame Tabs (`jmifleienklhciahlmhhohngkfbpadof`) only exposes **English** even though the extension already ships 7 in-app languages (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`). Because `public/manifest.json` lacks `default_locale` and `public/_locales/`, the Chrome Web Store neither localizes the extension's summary/shortcuts on release nor unlocks additional languages in the Developer Dashboard. Meanwhile, the live English detailed description is only maintained manually in the Dashboard and has drifted from `docs/chrome-web-store.md`.

## What Changes

- **MV3 manifest localization (`public/manifest.json` + `public/_locales/`)**:
  - Set `"default_locale": "en"` in `public/manifest.json` and replace `description` and all three `commands.*.description` strings with `__MSG_...__` placeholders (keeping `"name": "Tame Tabs"` unchanged across locales).
  - Add `public/_locales/<locale>/messages.json` for 8 Chrome Web Store locales: `en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, and `pt_PT`.
  - Every `release.yml` run will automatically bundle `_locales/` into `tame-tabs-vX.Y.Z.zip`, syncing localized summaries and shortcut labels to the Chrome Web Store and unlocking all 8 languages in the Developer Dashboard.
- **Source-managed localized Store Listing descriptions (`docs/cws-listings/`)**:
  - Store the Chrome Web Store detailed descriptions as plain-text files in `docs/cws-listings/{en,de,fr,tr,it,es,pt_BR,pt_PT}.txt`, derived from the live English listing with one emoji added to each of the 6 section titles for readability (`🗂️`, `🧹`, `🎛️`, `⌨️`, `🔒`, `💻`) and translated into each supported language (with distinct Brazilian and European Portuguese variants).
  - Update `docs/chrome-web-store.md` to reference `docs/cws-listings/` as the source of truth and document what `release.yml` automates via `_locales/` versus what must be pasted into the Developer Dashboard (since Chrome Web Store API v2 provides no endpoint to update Store Listing descriptions).
- **Automated validation in Vitest**:
  - Add unit tests verifying `_locales/` completeness, `manifest.json` `__MSG_...__` key resolution, Chrome Web Store summary length limits (≤ 132 characters), and `docs/cws-listings/*.txt` parity with `_locales/`.

### v1 Non-Goals

- No cloud sync, no remote AI, and Chrome/Chromium MV3 only.
- No headless browser automation against the authenticated Chrome Web Store Developer Dashboard in CI (Google's Chrome Web Store API v2 intentionally excludes listing-text mutations).
- No changes to the in-app React i18n runtime (`src/shared/i18n/`) or its `SupportedLocale` set.
- No localized screenshots or promo videos in this change.

## Capabilities

### New Capabilities

<!-- None: this change extends existing i18n and release-automation capabilities. -->

### Modified Capabilities

- `i18n-and-themes`: Add Chrome MV3 manifest internationalization (`default_locale`, `__MSG_...__` placeholders, and `public/_locales/{en,de,fr,tr,it,es,pt_BR,pt_PT}/messages.json`) with automated parity and length checks.
- `release-automation`: Add source-managed localized Chrome Web Store detailed descriptions under `docs/cws-listings/*.txt` and document the `_locales/` automation vs. Dashboard paste workflow in `docs/chrome-web-store.md`.

## Impact

- **Manifest & Build**: `public/manifest.json`, `public/_locales/*/messages.json` (automatically copied into `dist/_locales/` by Vite's `public/` handling and packaged by `release.yml`).
- **Docs**: `docs/cws-listings/*.txt`, `docs/chrome-web-store.md`.
- **Tests**: `tests/unit/smoke.test.ts` (if needed) and a new or extended test in `tests/unit/i18n.test.ts` (or `tests/unit/cws-locales.test.ts`).
- **Dependencies**: Zero new npm dependencies.
