# Proposal

## Why

A full codebase audit of Tame Tabs uncovered functional bugs, concurrency races, input-validation/DoS gaps, and end-user UX inconsistencies across the background service worker, grouping/duplicate engines, Local AI pipeline, and Options/Popup UI. Resolving these issues before broader Chrome Web Store adoption prevents data loss, eliminates window-lock deadlocks and stale-group collisions across restarts, and fixes broken user interactions in Options and auto-grouping.

## What Changes

- **Lifecycle & Managed Group Integrity (`state-and-lifecycle`):**
  - Clear/reconcile stale `tt_managed_groups` records on `chrome.runtime.onStartup` and `chrome.windows.onRemoved`, and isolate missing-window errors per window in `refreshManagedGroupTitles`/`refreshManagedGroupColors` so stale Chrome session IDs never collide with user-created groups or crash `UPDATE_SETTINGS`.
  - Update `tt_managed_groups` when managed groups move across windows and handle `tabs.onAttached`, `changeInfo.pinned`, and `changeInfo.groupId` so tabs dragged across windows auto-group and tabs pinned or dragged out of a managed group auto-dissolve groups below `minTabsPerGroup`.
  - Serialize `chrome.storage.local` read-modify-write mutations in `src/background/storage.ts` and `src/background/ai/cache.ts` (matching `managedGroups.ts`) so concurrent updates cannot overwrite each other.
  - Harden `src/background/router.ts` and shared `normalizeSettings` to verify `sender.id === chrome.runtime.id` (when present), strictly validate/coerce all `ExtensionSettings` fields while preserving built-in categories, reject invalid `UPDATE_SETTINGS` patches, avoid redundant title refreshes when `naming`/`locale` are unchanged, lock `RENAME_MANAGED_GROUP` and `RECOLOR_MANAGED_GROUP` under `withWindowLock`, and cascade-clean `tt_ai_cache` entries to `categoryId: null` whenever a custom category is deleted.
  - Persist `customColor: true` on `ManagedGroupRecord` when users manually recolor a managed group so subsequent grouping passes respect the user's color choice until global/category color settings change.
  - Fix `handleTabNavigation` so Subdirectory auto-grouping can pull matching tabs out of other managed groups in the same window (enabling nested path splits), refresh group titles when `{count}` or `domain` TLD collisions change after membership updates or dissolution, and harden `applyPlanToWindow` to register newly created group IDs immediately and isolate per-group Chrome API errors.
- **Duplicate Tab Prevention (`duplicate-tab-prevention`):**
  - Restrict `handleDuplicateNavigation` strictly to tabs belonging to `'normal'` windows so OAuth popups and PWA/app windows are never closed as duplicates of normal-window tabs.
  - Evaluate `tab.pendingUrl || tab.url` consistently across candidate tabs in `findDuplicateMatch` and `planDeduplication` so simultaneous tab opens to the same URL are deduplicated reliably.
- **Local AI Reliability & Hardening (`local-ai`):**
  - Add a per-call timeout to `ChromeBuiltinAiProvider.classify()` so a stalled on-device model cannot permanently deadlock `withWindowLock`.
  - Propagate transient inference failures instead of caching them as `categoryId: null` in `tt_ai_cache` (cache only deliberate model outputs), and defer AI classification during `tabs.onUpdated` until `tab.status === 'complete'` (or a non-empty title is available) so loading pages are not permanently misclassified.
  - Cap `sanitizeTabTitle` length (200 chars) and use O(1) keyword set lookups in `classifyTabCategory` to prevent oversized page titles from overflowing on-device LLM context windows or causing CPU spikes.
  - Fix the `ENABLE_AI_AND_DOWNLOAD` / `GET_AI_STATUS` race by marking the download active before awaiting `getAvailability()` and preventing premature `'downloadable'` poll responses from dismissing the progress bar and Cancel button.
- **Subdirectory & Subdomain Naming (`grouping-subdirectory`, `naming-and-colors`):**
  - URL-decode percent-encoded path segments cleanly for display (preserving safe `groupKey` round-tripping for encoded slashes like `%2F`).
  - Automatically disambiguate colliding `{domain}` titles with `{subdomain}` when `respectSubdomains === true` and the active template does not already include `{subdomain}` (e.g., `docs • Google` / `mail • Google` or `docs.Google` — specified deterministically in delta specs).
- **Popup & Options UI Performance & UX (`popup-and-options-ui`):**
  - Introduce a shared `SettingsProvider` context backed by shared `normalizeSettings` so each extension page performs a single `GET_SETTINGS` IPC call and registers a single `chrome.storage.onChanged` listener (eliminating ~28+ redundant calls/listeners on Options and the untranslated-text flash on Popup).
  - Surface a compact active domain-overrides banner and toggle under `subdirectory` and `domain` strategies whenever `domainRules.length > 0`, resolving the UX inconsistency where active domain overrides hijack tabs while `DomainRulesSection` is hidden.
  - Use local draft state with blur/Enter commit and deduplication in `DomainRulesSection` (fixing impossible `.` typing in rule domains, preventing empty/duplicate rules, and stopping per-keystroke global regrouping) and in `StrategySection` (`minTabsPerGroup` input).
  - Sync external settings changes and flush pending debounced edits on blur/unmount in `NamingTemplatesSection` and `GroupedTabsSection`.
  - Debounce and filter `tabs.onUpdated` events and discard out-of-order `GET_WINDOW_SNAPSHOT` responses in `GroupedTabsSection`.
- **v1 non-goals (unchanged):** No cloud sync, no remote AI, Chrome/Chromium MV3 only; zero new npm dependencies and zero changes to `public/manifest.json` permissions.

## Capabilities

### New Capabilities
_(none — all changes tighten and fix existing capabilities)_

### Modified Capabilities
- `state-and-lifecycle`: Add startup/window-close managed group reconciliation, serialized settings writes, strict settings/message validation and sender checks, `customColor` preservation, nested subdirectory auto-grouping splits, `{count}`/TLD title refresh on membership changes, `onAttached`/pin/ungroup lifecycle triggers, and resilient per-group execution.
- `duplicate-tab-prevention`: Restrict auto-duplicate closure strictly to tabs inside `'normal'` windows and resolve `pendingUrl || url` across candidate tabs.
- `local-ai`: Add inference timeout, non-poisoning transient error handling, completion-gated navigation classification, bounded title sanitization, cascade cleanup on custom category deletion, and race-free download status reporting.
- `grouping-subdirectory`: Decode percent-encoded path segments for display while preserving safe `groupKey` round-tripping.
- `naming-and-colors`: Add automatic same-window subdomain disambiguation when `respectSubdomains === true` and `{subdomain}` is absent from the active template.
- `popup-and-options-ui`: Share a single settings store/context per surface, surface active domain-override visibility under non-category strategies, fix draft/commit input UX in `StrategySection`, `DomainRulesSection`, `NamingTemplatesSection`, and `GroupedTabsSection`, and debounce/sequence `GroupedTabsSection` refreshes.

## Impact

- **Pure domain layer (`src/shared/`):** `types.ts` (optional `customColor` on `ManagedGroupRecord`), new/shared `normalizeSettings` helper, `categories.ts` (title cap + O(1) keyword lookup), `duplicates.ts` (`pendingUrl` support), `naming.ts` (subdomain disambiguation), `strategies/subdirectory.ts` (percent decoding), `strategies/domain.ts`.
- **Background service worker (`src/background/`):** `storage.ts`, `managedGroups.ts`, `executor.ts`, `lifecycle.ts`, `router.ts`, `duplicates.ts`, `ai/cache.ts`, `ai/chromeBuiltin.ts`.
- **UI surfaces (`src/ui/`, `src/popup/`, `src/options/`):** `useSettings.ts` (`SettingsProvider`), `useI18n.ts`, `popup/main.tsx`, `options/main.tsx`, `StrategySection.tsx`, `NamingTemplatesSection.tsx`, `DomainRulesSection.tsx`, `GroupedTabsSection.tsx`, `LocalAiSection.tsx`, and `src/shared/i18n/locales/*.json` (for the active-overrides notice string across all 7 locales).
- **Tests:** Targeted Vitest unit/integration tests covering every fixed bug, race condition, edge case, and UI behavior.
- **Untouched:** `package.json` dependencies, `pnpm-lock.yaml`, `public/manifest.json` permissions, and CI workflows.
