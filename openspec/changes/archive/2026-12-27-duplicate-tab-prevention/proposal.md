# Proposal

## Why

Users frequently open or navigate to a URL that is already open in another tab, cluttering their browser and splitting their context across windows. Automatically closing duplicate navigations—while focusing the existing tab and jumping to any new `#fragment`—plus offering a one-keystroke manual deduplication shortcut keeps tabs clean without adding any new Chrome permissions.

## What Changes

- Add an independent `autoPreventDuplicates: boolean` setting (default `false`) in `tt_settings` (`chrome.storage.local`), gated by the master `enabled` toggle.
- Add duplicate URL matching for eligible `http:` / `https:` tabs where query strings (`?...`) are treated as distinct and fragments (`#...`) are ignored for identity (`origin + pathname + search`).
- When `enabled && autoPreventDuplicates` and a tab opens or navigates to a URL matching an already-open tab across any open normal window (same incognito context):
  - Auto-close the newly opened/navigated duplicate tab (never auto-closing pinned tabs).
  - Focus the existing tab and its window.
  - If the closed tab has a non-empty `#fragment` that differs from the existing tab's fragment, update the existing tab's URL in place via `chrome.tabs.update(existingTabId, { active: true, url })` so Chrome appends the fragment and scrolls without reloading the page.
- Turning `autoPreventDuplicates` ON immediately deduplicates existing open normal windows (closing newer/redundant duplicates while keeping pinned/active/oldest originals).
- Add a manual deduplication keyboard shortcut (`deduplicate-tabs-now`, suggested default `Alt+Shift+D`) in `public/manifest.json` (`commands`) and a `DEDUPLICATE_NOW` background message.
- Expose an **Auto-duplicate prevention** toggle in both the Extension Popup and a new dedicated **Duplicate tabs** section in the Options page (always visible regardless of grouping strategy, with a top-bar navigation link and a manual **Close duplicates now** button).
- **Non-goals (v1):** No new Chrome permissions (`tabs`, `scripting`, or content scripts are not added), so non-HTTP(S) URLs (`chrome://`, `file://`, etc.) are out of scope; no cross-device/cloud sync, no remote AI, Chrome/Chromium MV3 only; no per-domain ignore/allowlist rules for duplicates in v1.

## Capabilities

### New Capabilities
- `duplicate-tab-prevention`: Query-sensitive / fragment-insensitive duplicate URL matching, cross-window automatic duplicate closure with existing-tab focus and in-place fragment scrolling, immediate deduplication on toggle-ON, and manual deduplication (`DEDUPLICATE_NOW` / `deduplicate-tabs-now`).

### Modified Capabilities
- `state-and-lifecycle`: Adds `autoPreventDuplicates` to `tt_settings` (respecting the master `enabled` switch) and adds the `deduplicate-tabs-now` keyboard command in `public/manifest.json`.
- `popup-and-options-ui`: Adds the Auto-duplicate prevention toggle to the Popup and a dedicated **Duplicate tabs** section (plus sticky header nav link) to the Options page.

## Impact

- **Manifest:** `public/manifest.json` adds a 3rd entry under `commands` (`deduplicate-tabs-now`, suggested default `Alt+Shift+D`). No new `permissions` or `host_permissions` are required.
- **Shared types & URL utils:** `src/shared/types.ts`, `src/shared/messages.ts`, `src/shared/url.ts`, `src/shared/duplicates.ts` (new pure helper), `src/shared/i18n/locales/*.json` (all 8 locales).
- **Background:** `src/background/storage.ts`, `src/background/duplicates.ts` (new executor), `src/background/lifecycle.ts`, `src/background/router.ts`.
- **UI:** `src/popup/App.tsx`, `src/options/App.tsx`, `src/options/sections/DuplicateTabsSection.tsx` (new section).
- **Tests:** Unit tests for duplicate URL key/matching, fragment resolution, background auto & manual deduplication, router/lifecycle, popup/options UI, and Playwright E2E coverage.
- **Dependencies:** None added (`package.json` and `pnpm-lock.yaml` unchanged).
