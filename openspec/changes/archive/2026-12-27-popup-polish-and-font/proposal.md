# Proposal

## Why

The extension popup currently has inconsistent switch colors (only the master toggle uses primary while Auto-Grouping and Auto-duplicate prevention use default neutral styling), redundant visible `"Enabled"` / `"ON"` / `"OFF"` text next to switches, no brand logo next to the popup title, and an inconsistent `"Strategy"` label that differs from `"Grouping strategy"` in Options. Additionally, applying **Comfortaa** as the unified typography across Popup and Options gives the extension a cohesive, friendly visual identity while staying 100% offline with locally bundled font files.

## What Changes

- **Popup toggle consistency & minimal labels:** Apply `toggle-primary` to all three popup switches (Extension, Auto-Grouping, Auto-duplicate prevention), remove visible `"Enabled"` / `"Disabled"` / `"ON"` / `"OFF"` text spans next to the switches, and expose the state via `title` hover tooltips and accessible labels (`aria-label` + native checkbox checked state).
- **Popup header logo:** Display the Tidy Tabs SVG logo (`icons/icon.svg`) alongside the `"Tidy Tabs"` heading in the popup `<header>` (including the loading skeleton header), matching the Options page header.
- **Unified strategy label:** Rename the popup strategy section label (and its `role="group"` accessible name) from `"Strategy"` to `"Grouping strategy"` across all 7 supported locales (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`).
- **Global Comfortaa typography:** Bundle the Comfortaa variable WOFF2 font (`latin` and `latin-ext` subsets, weights 300–700, SIL Open Font License 1.1) locally under `src/ui/fonts/` and configure `@font-face` + `--font-sans` in `src/ui/styles.css` so Comfortaa is used everywhere in both Popup and Options with zero runtime network requests.
- **Tests & screenshots:** Update unit tests (`tests/unit/popup.test.ts`), Playwright E2E tests (`tests/e2e/extension.spec.ts`), and regenerate `docs/screenshots/*.png` if needed to reflect the updated popup and typography.

Non-goals (v1 scope): no cloud sync, no remote AI, no external font CDN requests at runtime, Chrome/Chromium MV3 only.

## Capabilities

### New Capabilities

### Modified Capabilities
- `popup-and-options-ui`: Update Extension Popup quick controls to require primary-colored switches without visible ON/OFF/Enabled/Disabled status text (using tooltips and accessible attributes instead), the Tidy Tabs logo in the popup header, and the `"Grouping strategy"` label.
- `i18n-and-themes`: Add a requirement for globally applying locally bundled Comfortaa typography across both Popup and Options without runtime network requests.

## Impact

- `src/popup/App.tsx`: Header logo, primary switch styling on all three toggles, removal of visible state text with tooltip/a11y preservation, and `"Grouping strategy"` label.
- `src/shared/i18n/locales/*.json` (7 locales): Align `popup.strategy` with `strategy.title` (`"Grouping strategy"` and its translations).
- `src/ui/fonts/comfortaa-latin.woff2`, `src/ui/fonts/comfortaa-latin-ext.woff2`, `src/ui/styles.css`: Locally bundled Comfortaa variable font and global font-family configuration.
- `tests/unit/popup.test.ts`, `tests/e2e/extension.spec.ts`: Updated assertions for popup header logo, primary switches, no visible ON/OFF/Enabled/Disabled labels, tooltip/aria attributes, `"Grouping strategy"` label, and Comfortaa computed font family.
- No changes to `package.json`, `pnpm-lock.yaml`, `public/manifest.json`, or background logic.
