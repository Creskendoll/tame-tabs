# Design

## Context

See `proposal.md` for motivation and scope. Tame Tabs is a 100% local Chrome MV3 extension structured across three layers (`src/shared/`, `src/background/`, `src/ui/` + `src/popup/` + `src/options/`) with zero external backend and zero new dependencies allowed. All behavioral contracts live in the delta specs under `openspec/changes/audit-hardening-and-bugfixes/specs/`.

## Goals / Non-Goals

**Goals:**
- Eliminate storage read-modify-write races, stale cross-session group ID collisions, and window-lock deadlocks.
- Enforce strict runtime validation at storage/IPC boundaries and defend against oversized tab titles and non-normal window duplicate closures.
- Fix end-user functional regressions in auto-grouping (subdirectory splits, `{count}`/TLD/subdomain refresh, `customColor` preservation, cross-window drags, pin/ungroup dissolves), Local AI (download progress race, non-poisoning cache, cascade delete), and Options/Popup UI (single settings context, draft-buffered inputs, debounced/ordered snapshots, visible domain-override toggle).

**Non-Goals:**
- No schema version bump (`schemaVersion` stays `1`; `ManagedGroupRecord.customColor` is optional and backward-compatible).
- No changes to `public/manifest.json` permissions or `package.json` dependencies.
- No cloud sync, remote AI providers, or non-Chromium browser targets.

## Decisions

### 1. Shared Settings Normalizer & Strict Validation (`src/shared/settings.ts`)
- **Decision:** Move `normalizeSettings` out of `src/background/storage.ts` into a pure shared module `src/shared/settings.ts` (re-exported from `src/background/storage.ts` for backward compatibility) and add `validateSettingsPatch(patch)`.
- **Rationale:** Both `src/background/storage.ts` and `src/ui/useSettings.ts` need identical normalization (including legacy `'playful'` theme and `'en-GB'`/`'en'` locale coercion, valid `strategy`/`colorMode`/`fixedColor`, string `naming` fields, well-formed `domainRules`, and preserving all 12 `BUILTIN_CATEGORIES` while keeping user-customized colors). Sharing one pure function eliminates drift (`data-theme="undefined"` bug in UI) and makes validation unit-testable without Chrome mocks.
- **Alternatives considered:** Duplicating validation in `useSettings.ts` (drifts over time) or adding a schema validation library like Zod (violates dependency policy).

### 2. Per-Store Async Serialization Queues (`storage.ts`, `ai/cache.ts`, `managedGroups.ts`)
- **Decision:** Reuse the minimal promise-chain serialization pattern already in `src/background/managedGroups.ts` for `src/background/storage.ts` (`updateSettings`) and `src/background/ai/cache.ts` (`setAiCacheEntry`, `deleteAiCacheEntry`, `clearAiCache`, and a new `clearCategoryFromAiCache(categoryIds: string[])`). Also swallow rejected queue links via `.then(() => undefined, () => undefined)` in `withDuplicateLock` (`src/background/duplicates.ts`) so a single rejection never stalls or leaks unhandled rejections.
- **Rationale:** `chrome.storage.local` lacks atomic read-modify-write transactions; a 6-line per-module queue guarantees linearizable updates within the service worker without adding dependencies.

### 3. Session-Safe Managed Group Tracking (`managedGroups.ts`, `lifecycle.ts`, `executor.ts`)
- **Decision:** Keep `tt_managed_groups` in `chrome.storage.local` (preserving `docs/data-contracts.md`), add a `chrome.runtime.onStartup` listener that reconciles `tt_managed_groups` against live `chrome.tabGroups.query({})` across all open windows (dropping any record whose `groupId` is not live or whose `windowId` no longer matches, and clearing all records if no live groups match), replace `tabs.onRemoved(isWindowClosing)` spam with `chrome.windows.onRemoved` calling `clearManagedGroupsForWindow` once, and listen to `chrome.tabGroups.onMoved` / `chrome.tabGroups.onUpdated` to sync `record.windowId` when a user drags a managed group to another window. Wrap per-window refreshes in `refreshManagedGroupTitles` / `refreshManagedGroupColors` so a missing `windowId` prunes that window's stale records instead of rejecting `Promise.all`.
- **Rationale:** Moving `tt_managed_groups` to `chrome.storage.session` would break `docs/data-contracts.md` and existing tests asserting `tt_managed_groups` in `chrome.storage.local`. Startup reconciliation + `windows.onRemoved` + per-window pruning solves both browser-restart ID collisions and stale-window errors while staying 100% compatible with the existing storage contract.
- **Note on browser restart with session restore:** Chrome assigns new `groupId` integers on browser restart even when restoring tabs, so on `onStartup` clearing records whose `groupId` does not exist (or clearing all prior-session records on `onStartup`) ensures old IDs never collide with new user groups. Because `chrome.runtime.onStartup` only fires once per browser launch (never on MV3 service worker wakeups), clearing `tt_managed_groups` on `onStartup` is safe and exact!

### 4. Auto-Grouping Splits, Title/Count Refresh, and Manual Color Preservation (`executor.ts`, `router.ts`, `types.ts`)
- **Decision:**
  - Add optional `customColor?: boolean` to `ManagedGroupRecord` in `src/shared/types.ts`. `RECOLOR_MANAGED_GROUP` runs under `withWindowLock(record.windowId, ...)` and sets `customColor: true`. `applyPlanToWindow` and `handleTabNavigation` skip overwriting `live.color` when `existing.customColor === true`. `refreshManagedGroupColors` (invoked when the user changes `colorMode`, `fixedColor`, or a category's color in settings) clears `customColor: false` on updated groups.
  - In `handleTabNavigation`, allow `groupTabIds` for a newly formed `plannedGroup` to include both ungrouped tabs AND tabs currently inside *other Tame Tabs-managed groups* in the same window (never user-created groups!), and afterwards dissolve any source managed groups that dropped below `minTabsPerGroup`.
  - Refresh managed group titles (`refreshWindowManagedTitlesLocked`) whenever: (a) a tab joins an existing managed group in `handleTabNavigation` and the active template contains `{count}`, (b) any managed group dissolves or is removed in `dissolveSmallManagedGroups`, `handleGroupRemoved`, or `DISSOLVE_MANAGED_GROUP` (for both `'subdirectory'` and `'domain'` strategies, or whenever the active template contains `{count}`), and (c) a tab is removed/detached/ungrouped from a surviving managed group when the active template contains `{count}`.
  - In `applyPlanToWindow`, call `registerManagedGroup` immediately after `chrome.tabs.group` resolves (before `chrome.tabGroups.update`) and wrap each group's Chrome mutation block in a `try/catch` that skips closed-tab/closed-group errors while continuing the pass.
  - In `lifecycle.ts`, add `chrome.tabs.onAttached` (calling `handleTabNavigation(attachInfo.newWindowId, tabId)`), and in `tabs.onUpdated` also trigger `dissolveSmallManagedGroups` when `changeInfo.pinned === true` or `changeInfo.groupId === -1` (tab dragged out of a group in the same window).

### 5. Normal-Window Duplicate Guard & `pendingUrl` Parity (`src/shared/duplicates.ts`, `src/background/duplicates.ts`)
- **Decision:** Extend `DuplicateTab` with optional `pendingUrl?: string` and introduce a tiny helper `getTabUrl(tab)` returning `tab.pendingUrl || tab.url` used across `findDuplicateMatch` and `planDeduplication`. In `handleDuplicateNavigation`, after `const allTabs = await chrome.tabs.query({ windowType: 'normal' })`, verify `allTabs.some((candidate) => candidate.id === tabId)` before matching or closing — zero extra Chrome API calls and guarantees popup/app/devtools tabs are never closed.

### 6. Local AI Timeout, Non-Poisoning Cache, Completion Gate, and Download Race Fix (`chromeBuiltin.ts`, `executor.ts`, `router.ts`, `LocalAiSection.tsx`, `categories.ts`)
- **Decision:**
  - `ChromeBuiltinAiProvider.classify(input, options?: { timeoutMs?: number })` races `api.create({})` and `session.prompt(...)` against a `10_000ms` timeout (cleaning up the session in `finally` / late-resolve) and **rethrows** transient errors/timeouts instead of catching and returning `null`. Only explicit invalid/unmatched/`"none"` model text resolves to `null`.
  - `buildAiClassifier` in `executor.ts` catches thrown errors from `aiProvider.classify()` and returns `null` **without** calling `setAiCacheEntry`, while still caching valid category IDs and deliberate `null` (`"none"`) responses.
  - In `buildPlanTabs` / `handleTabNavigation`, pass `tab.status` on `StrategyTab` (optional `status?: string`) so `buildAiClassifier` skips calling AI when `tab.status === 'loading'` and `signals.title === ''` (avoiding premature classification before page load completes).
  - Cap `sanitizeTabTitle` in `src/shared/categories.ts` at 200 characters and convert single-word `hostWords` / `pathWords` / `titleWords` to `Set<string>` inside `classifyTabCategory` for O(1) lookup.
  - In `router.ts`:
    - `ENABLE_AI_AND_DOWNLOAD`: create and assign `activeAiDownload` *before* awaiting `provider.getAvailability()` (and clear it in all early-return/error paths) so immediate `GET_AI_STATUS` polls always see `{ state: 'downloading', downloadProgress: 0 }` instead of `'downloadable'`.
    - `UPDATE_SETTINGS`: detect removed category IDs (`previous.categories` minus `settings.categories`) and call `clearCategoryFromAiCache(removedIds)`.
    - `registerRouter`: ignore messages when `sender.id !== undefined && chrome.runtime?.id !== undefined && sender.id !== chrome.runtime.id`.
    - Compare `JSON.stringify(settings.naming) !== JSON.stringify(previous.naming)` and `settings.locale !== previous.locale` before triggering `refreshManagedGroupTitles`.

### 7. Subdirectory Percent Decoding & Subdomain Collision Disambiguation (`subdirectory.ts`, `domain.ts`, `naming.ts`, `executor.ts`)
- **Decision:**
  - Keep canonical lowercased raw segments (preserving `%2f` so `/` splitting in `parseSubdirectoryGroupKey` stays lossless) in `groupKey`, and apply safe `decodePathSegment(segment)` when rendering `{pathSegment}` inside `resolveSubdirectoryPathSegments`.
  - Add `getSubdomainCollidingDomains(entries)` and `applySubdomainDisambiguation(domain, subdomain, template, collidingDomains)` in `src/shared/naming.ts`, invoked in `planDomainGroups`, `planSubdirectoryGroups`, and `recomputeManagedTitles` only when `respectSubdomains === true` (or when sibling groups share a `{domain}` with distinct `{subdomain}`s under `respectSubdomains`). When both subdomain and TLD collide, output `${subdomain}.${domain}.${tld}` (omitting `${subdomain}.` when `subdomain` is empty).

### 8. Shared UI Settings Context, Draft-Buffered Inputs, Active-Overrides Notice, and Ordered Snapshots (`src/ui/`, `src/popup/`, `src/options/`)
- **Decision:**
  - Add `SettingsProvider` React context in `src/ui/useSettings.ts` wrapping `<App />` in `src/popup/main.tsx` and `src/options/main.tsx`, with a graceful fallback to local hook state if a unit test renders a section standalone without `SettingsProvider`. `useSettings()` reads from context when mounted inside `SettingsProvider`, so each page issues 1 `GET_SETTINGS` call and 1 `chrome.storage.onChanged` listener, and `useI18n()` hydrates atomically alongside `useSettings()`.
  - In `StrategySection.tsx`, when `settings.strategy !== 'category'` and `settings.domainRules.length > 0`, render a compact row inside the parameters card showing the localized count of active domain override rules and a toggle bound directly to `domainOverridesEnabled`. Add the localized key across all 7 locale files in `src/shared/i18n/locales/`.
  - Buffer user input with local draft state in:
    - `StrategySection` (`minTabsPerGroup`): string draft synced from `settings.minTabsPerGroup`, committing valid integers `>= 2` on blur/Enter (or stepper clicks) and reverting invalid drafts on blur.
    - `DomainRulesSection`: per-row domain & custom-category-label drafts committed on blur/Enter, rejecting empty values on commit, deduplicating rules by normalized domain on add/edit (replacing existing entry in place), and wrapping add forms so Enter submits.
    - `NamingTemplatesSection` & `GroupedTabsSection`: sync local drafts when external props/snapshots change (while not actively dirty), and flush pending debounced saves immediately on blur and component unmount using a ref to the latest draft.
  - In `GroupedTabsSection`, filter `tabs.onUpdated` to `url | title | status === 'complete' | pinned | groupId`, debounce event-driven refreshes by 150ms, and track a `requestSeqRef` integer so stale `GET_WINDOW_SNAPSHOT` responses are discarded.

## Risks / Trade-offs

- **[Risk] Clearing `tt_managed_groups` on `chrome.runtime.onStartup` could unmanage groups restored by Chrome session restore** → Chrome assigns fresh `groupId` integers on browser restart anyway, so prior-session IDs in `tt_managed_groups` never match restored groups regardless; clearing on `onStartup` strictly prevents accidental ID collisions with new user groups.
- **[Risk] `handleTabNavigation` pulling tabs from other managed groups under Subdirectory strategy could cause surprising churn if a group was manually customized** → Pulling is strictly limited to Tame Tabs-managed groups (`record !== undefined`), never user-created groups, and preserves `customTitle`/`customColor` on surviving groups.
- **[Risk] 10-second Local AI inference timeout could cut off very slow first-token cold starts on low-end hardware** → 10s is generous for a short classification prompt (~50 tokens) while preventing infinite window-lock deadlocks; because timeouts are NOT cached as `null`, the next pass retries automatically once the model warms up.
- **[Risk] `SettingsProvider` fallback in unit tests** → Keeping the standalone fallback inside `useSettings()` ensures existing unit tests that render individual sections without wrapping in `SettingsProvider` continue to pass unchanged.

## Migration Plan

No storage migration is required (`schemaVersion` remains `1`). Existing `ManagedGroupRecord` entries without `customColor` default to `customColor: undefined` (falsy), and existing `tt_settings` entries are safely coerced by the shared `normalizeSettings`. Rollback is a clean revert with no data-format breakage.
