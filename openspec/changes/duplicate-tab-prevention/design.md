# Design

## Context

See `proposal.md` for motivation and scope. Tidy Tabs is a Chrome MV3 extension with permissions `["tabGroups", "storage"]` and host permissions `["http://*/*", "https://*/*"]`. Tab lifecycle events are registered in `src/background/lifecycle.ts`, messages are routed in `src/background/router.ts`, and settings live in `chrome.storage.local` under `tt_settings` (`src/background/storage.ts`).

## Goals / Non-Goals

**Goals:**
- Pure, deterministic duplicate URL matching and survivor-selection logic in `src/shared/duplicates.ts` (unit-testable without Chrome mocks).
- Cross-window automatic duplicate closure with existing-tab focus and in-place `#fragment` navigation/scrolling using only existing Chrome APIs (`chrome.tabs.update`, `chrome.tabs.remove`, `chrome.windows.update`).
- Race-free concurrency handling between duplicate detection, fragment updates, and auto-grouping.
- Clean UI integration in Popup (`src/popup/App.tsx`) and Options (`src/options/sections/DuplicateTabsSection.tsx`), localized in all 8 locales.

**Non-Goals:**
- Adding `tabs`, `scripting`, or content script permissions.
- Deduplicating non-HTTP(S) URLs (`chrome://`, `file://`, `about:`, etc.).
- Per-domain duplicate allowlists or custom query-parameter stripping rules in v1.

## Decisions

### 1. URL Identity & Fragment Handling (`src/shared/duplicates.ts`)
- `getDuplicateUrlKey(url: string | undefined | null): string | null`:
  - Uses `isEligibleUrl(url)` (strictly `http:` / `https:` with non-empty hostname).
  - Parses via `new URL(url)`, sets `parsed.hash = ''`, returns `parsed.toString()`.
  - Because `parsed.search` is preserved, `?baz=1` and `?baz=2` produce distinct keys, while `#section` is stripped so `https://foo.com/bar?baz=1` and `https://foo.com/bar?baz=1#section` produce identical keys.
- `getNormalizedFragment(url: string | undefined | null): string`:
  - Parses via `new URL(url)`. Returns `parsed.hash` if `parsed.hash.length > 1` (e.g. `'#section'`), otherwise `''` (treats bare `'#'` as empty).
- `buildFragmentTargetUrl(existingUrl: string, incomingUrl: string): string | null`:
  - If `incomingHash` is non-empty and `incomingHash !== existingHash`, sets `existingParsed.hash = incomingHash` and returns `existingParsed.toString()`; otherwise returns `null` (caller only sets `{ active: true }` without touching `url`).
- **Alternative considered:** Injecting a content script with `chrome.scripting.executeScript` to scroll to the fragment. Rejected because it requires adding the `scripting` permission (triggering a Chrome permission warning) while `chrome.tabs.update(existingTabId, { active: true, url: nextUrl })` natively updates the fragment and scrolls same-document anchors without reloading.

### 2. Cross-Window Scope & Incognito Isolation
- Query all open normal windows (`chrome.windows.getAll({ windowTypes: ['normal'] })` or `chrome.tabs.query({ windowType: 'normal' })`).
- Only compare tabs sharing the same `Boolean(tab.incognito)` value so regular and incognito sessions never leak or cross-focus.
- Pinned tabs (`tab.pinned === true`) are **never** closed, but an existing pinned tab is preferred first as the surviving original when an unpinned tab duplicates it.

### 3. Survivor Selection (`planDeduplication` & `findDuplicateMatch`)
- **On automatic navigation (`findDuplicateMatch(navigatingTab, allTabs)`):**
  - If `navigatingTab.pinned` is `true`, return `null` (never close a pinned tab).
  - Filter `allTabs` to eligible tabs with `id !== navigatingTab.id`, same `incognito`, same `duplicateKey`.
  - Sort candidates deterministically:
    1. `pinned === true` first,
    2. Same `windowId` as `navigatingTab` first,
    3. Lowest `id` (oldest tab) first.
  - Return the first candidate (or `null`).
- **On manual / toggle-ON deduplication (`planDeduplication(allTabs, focusedWindowId)`):**
  - Group eligible tabs by `${Boolean(tab.incognito)}:${duplicateKey}`.
  - For each bucket with `>= 2` tabs:
    - Any pinned tab is always kept.
    - If there are no pinned tabs, select one survivor sorted by:
      1. `active === true && windowId === focusedWindowId`,
      2. `active === true`,
      3. Lowest `id` (oldest tab).
    - Mark all remaining unpinned tabs in the bucket for removal.
  - Return the flat list of `tabIdsToClose`.

### 4. Concurrency Serialization & Event Ordering (`src/background/duplicates.ts` + `src/background/lifecycle.ts`)
- Serialize all duplicate checks and bulk deduplication through a single module-level promise chain (`withDuplicateLock`), mirroring `withWindowLock` in `executor.ts`.
- In `handleDuplicateNavigation(tabId)`:
  - Inside `withDuplicateLock`:
    1. Re-read settings (`if (!settings.enabled || !settings.autoPreventDuplicates) return false`).
    2. Fetch the navigating tab (`chrome.tabs.get(tabId)` — catch if already closed). Check `!tab.pinned` and extract `tabUrl = tab.pendingUrl || tab.url`.
    3. Query `chrome.tabs.query({ windowType: 'normal' })`, find match via `findDuplicateMatch`.
    4. If matched:
       - Remove the duplicate tab FIRST (`await chrome.tabs.remove(tabId)`) or immediately before/after updating the survivor so when `chrome.tabs.update(existing.id, { active: true, url? })` fires `tabs.onUpdated`, the closed duplicate is already gone from Chrome's tab list and cannot trigger a reverse closure.
       - Call `await chrome.tabs.update(existing.id, targetUrl ? { active: true, url: targetUrl } : { active: true })`.
       - Call `await chrome.windows.update(existing.windowId, { focused: true })`.
       - Return `true`.
- In `src/background/lifecycle.ts`:
  - Listen to `chrome.tabs.onCreated` (when `tab.id !== undefined && (tab.pendingUrl || tab.url)` is eligible) to catch duplicates immediately on open.
  - In `chrome.tabs.onUpdated`, run `const closed = await handleDuplicateNavigation(tabId)` first; only call `handleTabNavigation(tab.windowId, tabId)` if `!closed`.
  - In `handleCommand`, handle `'deduplicate-tabs-now'` by checking `settings.enabled` and calling `deduplicateAllWindowsNow()`.

### 5. Settings, Messages, Manifest & UI Contracts
- `ExtensionSettings` (`src/shared/types.ts`): add `autoPreventDuplicates: boolean` (default `false` in `DEFAULT_SETTINGS`; normalized in `src/background/storage.ts`).
- `BackgroundRequest` (`src/shared/messages.ts`): add `{ type: 'DEDUPLICATE_NOW' }`, response type `DeduplicateNowResult = { closedCount: number }`.
- `src/background/router.ts`:
  - In `UPDATE_SETTINGS`: if `patch.autoPreventDuplicates === true && !previous.autoPreventDuplicates && settings.enabled`, call `await deduplicateAllWindowsNow()`.
  - Add `case 'DEDUPLICATE_NOW'`: if `!settings.enabled`, return `EXTENSION_DISABLED`; otherwise return `{ ok: true, data: await deduplicateAllWindowsNow() }`.
- `public/manifest.json`: add `commands["deduplicate-tabs-now"]`:
  ```json
  "deduplicate-tabs-now": {
    "suggested_key": { "default": "Alt+Shift+D" },
    "description": "Close duplicate tabs across open windows"
  }
  ```
- `src/popup/App.tsx`: add **Auto-duplicate prevention** toggle row in the top controls card below **Auto-grouping** (disabled when `!settings.enabled`, rendered after `!loading`).
- `src/options/sections/DuplicateTabsSection.tsx` + `src/options/App.tsx`:
  - Dedicated `<section id="duplicates">` always rendered and linked in the sticky header nav (`nav.duplicates`).
  - Contains the **Auto-duplicate prevention** toggle and **Close duplicates now** button with `alert-success` / `alert-info` / `alert-error` feedback.

## Risks / Trade-offs

- **Same-fragment re-scroll:** If the existing tab is ALREADY at `https://foo.com/bar?baz=1#section` and the user scrolled away, calling `chrome.tabs.update` without a fragment change focuses the tab without forcing a re-scroll. → Acceptable trade-off to avoid adding `scripting` permission.
- **SPA client-side hash routing:** Some SPAs use `#/...` for full route state rather than document anchors. → Treated consistently per the explicit requirement that fragments are not part of duplicate identity, and updating `#...` in place via `chrome.tabs.update` still navigates the SPA's hash route on the existing tab.
- **Tab already closed race:** Between `onCreated`/`onUpdated` firing and `chrome.tabs.get(tabId)` running inside `withDuplicateLock`, Chrome or the user may have closed the tab. → Wrap `chrome.tabs.get` and `chrome.tabs.remove` in targeted try/catch so stale tab IDs fail silently without unhandled rejections.
