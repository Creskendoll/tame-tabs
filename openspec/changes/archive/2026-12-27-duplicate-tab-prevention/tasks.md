# Tasks

## 1. Checkpoint 1 — Shared Contracts, Pure Duplicate Engine & Manifest Command

- [x] 1.1 Add `autoPreventDuplicates` setting, `DEDUPLICATE_NOW` message contract, `deduplicate-tabs-now` manifest command, and pure duplicate matching/planning module (`src/shared/duplicates.ts`) with unit tests (`tests/unit/duplicates.test.ts`).
  - **blockedBy:** none
  - **ownedFiles:** `public/manifest.json`, `src/shared/types.ts`, `src/shared/messages.ts`, `src/shared/duplicates.ts`, `src/background/storage.ts`, `tests/unit/duplicates.test.ts`
  - **verify:** `pnpm run typecheck && pnpm run test tests/unit/duplicates.test.ts`
  - **scope:**
    - Add `autoPreventDuplicates: boolean` (default `false`) to `ExtensionSettings` / `DEFAULT_SETTINGS` and normalize it in `normalizeSettings`.
    - Add `DeduplicateNowResult { closedCount: number }` and `{ type: 'DEDUPLICATE_NOW' }` to `src/shared/messages.ts`.
    - Add `commands["deduplicate-tabs-now"]` (`Alt+Shift+D`, `"Close duplicate tabs across open windows"`) to `public/manifest.json` without adding any new permissions.
    - Implement `getDuplicateUrlKey`, `getNormalizedFragment`, `buildFragmentTargetUrl`, `findDuplicateMatch`, and `planDeduplication` in `src/shared/duplicates.ts` with unit tests covering query uniqueness, fragment insensitivity, fragment target building, pinned tab preservation, cross-window & incognito isolation, and deterministic survivor tie-breakers.

## 2. Checkpoint 2 — Background Duplicate Executor, Lifecycle & Router (Track A)

- [x] 2.1 Implement serialized background duplicate prevention & bulk deduplication (`src/background/duplicates.ts`), wire tab lifecycle & shortcut command (`src/background/lifecycle.ts`), and wire `DEDUPLICATE_NOW` + toggle-ON immediate deduplication (`src/background/router.ts`), with unit tests (`tests/unit/duplicate-lifecycle.test.ts`).
  - **blockedBy:** 1.1
  - **ownedFiles:** `src/background/duplicates.ts`, `src/background/lifecycle.ts`, `src/background/router.ts`, `tests/unit/duplicate-lifecycle.test.ts`
  - **verify:** `pnpm run typecheck && pnpm run test tests/unit/duplicate-lifecycle.test.ts tests/unit/lifecycle.test.ts`
  - **scope:**
    - Implement `withDuplicateLock`, `handleDuplicateNavigation(tabId)`, and `deduplicateAllWindowsNow()` in `src/background/duplicates.ts` (cross-window normal-window scope, incognito isolation, in-place fragment update via `chrome.tabs.update(id, { active: true, url })`, `chrome.windows.update(windowId, { focused: true })`, never auto-closing pinned tabs, resilient against already-closed tabs).
    - Update `src/background/lifecycle.ts` to register `chrome.tabs.onCreated` for eligible URLs, run `handleDuplicateNavigation` before `handleTabNavigation` in `chrome.tabs.onUpdated` (skipping auto-grouping when closed), and handle `'deduplicate-tabs-now'` in `handleCommand`.
    - Update `src/background/router.ts` to handle `DEDUPLICATE_NOW` (returning `EXTENSION_DISABLED` when `!settings.enabled`) and trigger `deduplicateAllWindowsNow()` on `UPDATE_SETTINGS` when `autoPreventDuplicates` flips from `false` to `true` while `settings.enabled === true`.
    - Add unit tests in `tests/unit/duplicate-lifecycle.test.ts` covering auto-close + focus, cross-window focus, fragment update vs empty fragment, simultaneous navigation serialization, pinned tabs, toggle-ON immediate deduplication, manual shortcut, and `DEDUPLICATE_NOW` enabled/disabled cases.

## 3. Checkpoint 2 — Popup, Options Duplicate Tabs Section & i18n (Track B, parallel with Track A)

- [x] 3.1 Add localized strings across all 8 locales, add the Auto-duplicate prevention toggle to the Popup, and add the dedicated `DuplicateTabsSection` (always visible with top-bar nav link) to Options, with unit tests (`tests/unit/duplicate-ui.test.ts`).
  - **blockedBy:** 1.1
  - **ownedFiles:** `src/shared/i18n/locales/en-US.json`, `src/shared/i18n/locales/en-GB.json`, `src/shared/i18n/locales/de.json`, `src/shared/i18n/locales/fr.json`, `src/shared/i18n/locales/tr.json`, `src/shared/i18n/locales/it.json`, `src/shared/i18n/locales/es.json`, `src/shared/i18n/locales/pt.json`, `src/popup/App.tsx`, `src/options/App.tsx`, `src/options/sections/DuplicateTabsSection.tsx`, `tests/unit/duplicate-ui.test.ts`
  - **verify:** `pnpm run typecheck && pnpm run test tests/unit/duplicate-ui.test.ts tests/unit/popup.test.ts tests/unit/i18n.test.ts`
  - **scope:**
    - Add i18n keys to all 8 locale files (`nav.duplicates`, `popup.autoPreventDuplicates`, `popup.autoPreventDuplicatesAria`, `duplicates.title`, `duplicates.subtitle`, `duplicates.autoPreventLabel`, `duplicates.autoPreventHint`, `duplicates.closeNow`, `duplicates.closing`, `duplicates.closedToast`, `duplicates.noneFound`, `shortcuts.deduplicate-tabs-now`).
    - Update `src/popup/App.tsx` to render the Auto-duplicate prevention toggle under Auto-grouping (disabled when `!settings.enabled`, hydrated behind `!loading`).
    - Create `src/options/sections/DuplicateTabsSection.tsx` (`<section id="duplicates">`) with the Auto-duplicate prevention toggle and Close duplicates now button + `alert-success` / `alert-info` / `alert-error` feedback, and wire it into `src/options/App.tsx` (always visible across all strategies, with `#duplicates` nav link).
    - Add unit tests in `tests/unit/duplicate-ui.test.ts` verifying popup toggle rendering/disabled state, Options `#duplicates` visibility across all 3 strategies, toggle wiring, and Close duplicates now feedback states.

## 4. Checkpoint 3 — Integration, E2E Verification & Build Gate

- [x] 4.1 Extend Playwright E2E tests (`tests/e2e/extension.spec.ts`) to cover duplicate tab prevention (popup toggle, Options Duplicate tabs section across strategies, auto-close on duplicate navigation, and query-vs-fragment behavior) and verify full quality gates.
  - **blockedBy:** 2.1, 3.1
  - **ownedFiles:** `tests/e2e/extension.spec.ts`
  - **verify:** `openspec validate --all --strict && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test && pnpm run build && pnpm run test:e2e`
