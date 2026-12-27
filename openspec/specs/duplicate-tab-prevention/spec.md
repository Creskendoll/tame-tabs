# duplicate-tab-prevention Specification

## Purpose
Prevent duplicate tabs across open browser windows by closing newly opened or navigated duplicates, focusing the existing tab (with in-place fragment scrolling when fragments differ), and providing manual deduplication via shortcut and UI.

## Requirements

### Requirement: Duplicate URL identity (query-sensitive, fragment-insensitive)
The extension SHALL determine duplicate tab identity for any parseable non-empty URL (`http:`, `https:`, `file:`, `chrome:`, `chrome-extension:`, etc.) with the `#fragment` stripped, while ignoring blank/new-tab pages (`about:blank`, `about:newtab`, `about:srcdoc`, `chrome://newtab`, `chrome://new-tab-page`, `edge://newtab`, `brave://newtab`, `vivaldi://newtab`, `opera://startpage`) and empty or invalid URLs.

#### Scenario: Different query strings are distinct tabs
- **WHEN** tab A is at `https://foo.com/bar?baz=1` and tab B navigates to `https://foo.com/bar?baz=2`
- **THEN** the duplicate URL keys differ (`https://foo.com/bar?baz=1` vs `https://foo.com/bar?baz=2`)
- **AND** both tabs remain open

#### Scenario: Different fragments match as duplicates
- **WHEN** tab A is at `https://foo.com/bar?baz=1` and tab B navigates to `https://foo.com/bar?baz=1#section`
- **THEN** both tabs produce the same duplicate URL key (`https://foo.com/bar?baz=1`)
- **AND** tab B is treated as a duplicate of tab A

#### Scenario: Non-HTTP(S) URLs are deduplicated while blank/new-tab pages are ignored
- **WHEN** two tabs are open at `file:///tmp/page.html` or `chrome://extensions`
- **THEN** both tabs produce the same duplicate URL key and are treated as duplicates
- **AND** when two tabs are open at `chrome://newtab` or `about:blank`, neither tab produces a duplicate URL key and neither is closed

### Requirement: Automatic duplicate tab prevention across open normal windows
When `settings.enabled` and `settings.autoPreventDuplicates` are `true`, an unpinned tab in an open `'normal'` window navigating to an eligible URL matching another tab (`pendingUrl || url`) in any `'normal'` window with the same incognito state SHALL focus the existing tab and close the duplicate. Tabs in non-`'normal'` windows (`'popup'`, `'app'`, `'devtools'`) and pinned tabs SHALL never be auto-closed, though pinned tabs qualify as surviving originals.

#### Scenario: Newly navigated duplicate tab is closed and existing tab is focused
- **WHEN** `enabled === true`, `autoPreventDuplicates === true`, tab 1 in normal window 10 is at `https://foo.com/bar?baz=1`, and unpinned tab 2 in normal window 20 navigates to `https://foo.com/bar?baz=1`
- **THEN** tab 1 is activated (`chrome.tabs.update(1, { active: true })`), window 10 is focused (`chrome.windows.update(10, { focused: true })`), and tab 2 is closed (`chrome.tabs.remove(2)`)

#### Scenario: Popup or PWA app window tab is never auto-closed as a duplicate
- **WHEN** `enabled === true`, `autoPreventDuplicates === true`, normal window 10 has tab 1 at `https://accounts.example.com/login`, and a `'popup'` or `'app'` window 30 opens tab 2 at `https://accounts.example.com/login`
- **THEN** tab 2 is NOT closed and normal window 10 does not steal focus

#### Scenario: Simultaneous pendingUrl opens deduplicate cleanly
- **WHEN** `enabled === true`, `autoPreventDuplicates === true`, and two unpinned tabs in a normal window are created in the same tick with `url: ""` and `pendingUrl: "https://foo.com/bar"`
- **THEN** duplicate matching inspects `pendingUrl || url` on all candidate tabs, closes the second tab, and leaves exactly one tab open

#### Scenario: Fragment difference updates existing tab URL in place and scrolls
- **WHEN** `enabled === true`, `autoPreventDuplicates === true`, tab 1 is at `https://foo.com/bar?baz=1`, and unpinned tab 2 navigates to `https://foo.com/bar?baz=1#section`
- **THEN** tab 1 is updated in place with `{ active: true, url: 'https://foo.com/bar?baz=1#section' }`, its window is focused, and tab 2 is closed
- **AND** no extra Chrome permissions (`scripting` or content scripts) are required

#### Scenario: Empty fragment on duplicate preserves existing tab fragment
- **WHEN** tab 1 is at `https://foo.com/bar?baz=1#intro` and unpinned tab 2 navigates to `https://foo.com/bar?baz=1`
- **THEN** tab 1 is activated without stripping `#intro` (`chrome.tabs.update(1, { active: true })`), its window is focused, and tab 2 is closed

#### Scenario: Pinned tab is never auto-closed and serves as surviving original
- **WHEN** pinned tab 1 is at `https://foo.com/bar` and unpinned tab 2 navigates to `https://foo.com/bar`
- **THEN** tab 2 is closed and pinned tab 1 is focused
- **AND** when a pinned tab itself navigates to a URL already open in another tab, the pinned tab is not closed

#### Scenario: Disabled master toggle or disabled auto-prevention does not close tabs
- **WHEN** `enabled === false` OR `autoPreventDuplicates === false`
- **THEN** opening or navigating to a duplicate URL does not close any tab or change focus

#### Scenario: Duplicate closure skips auto-grouping for the closed tab
- **WHEN** `enabled === true`, `autoGrouping === true`, and `autoPreventDuplicates === true`, and tab 2 navigates to a duplicate URL of tab 1
- **THEN** duplicate prevention runs first, closes tab 2, and skips auto-grouping for tab 2

### Requirement: Immediate deduplication on enabling auto-duplicate prevention
When `settings.enabled === true` and `autoPreventDuplicates` transitions from `false` to `true`, the extension SHALL immediately deduplicate existing eligible tabs across all open normal windows (isolated by incognito context).

#### Scenario: Turning auto-duplicate prevention ON closes existing duplicates
- **WHEN** `enabled === true`, `autoPreventDuplicates === false`, two unpinned tabs are open at `https://foo.com/bar?baz=1`, and `UPDATE_SETTINGS` sets `{ autoPreventDuplicates: true }`
- **THEN** one surviving tab is kept and the duplicate tab is closed immediately

#### Scenario: Turning auto-duplicate prevention ON while master disabled does nothing
- **WHEN** `enabled === false` and `UPDATE_SETTINGS` sets `{ autoPreventDuplicates: true }`
- **THEN** the setting persists as `true` and no tabs are closed

### Requirement: Manual deduplication via command and message
The extension SHALL support manual deduplication across all open normal windows via the `DEDUPLICATE_NOW` background message and the `deduplicate-tabs-now` keyboard command (`Alt+Shift+D`), even when `autoPreventDuplicates === false`. For each duplicate URL group, the extension SHALL keep a single surviving tab (preferring pinned tabs, then the active tab in the focused window, then any active tab, then the lowest `tab.id`) and close all remaining unpinned duplicates.

#### Scenario: Manual deduplication via DEDUPLICATE_NOW returns closed count
- **WHEN** `enabled === true`, `autoPreventDuplicates === false`, window 1 has active tab 10 (`https://foo.com/bar?x=1`) and tab 11 (`https://foo.com/bar?x=1#top`), and window 2 has tab 20 (`https://foo.com/bar?x=1`), and `DEDUPLICATE_NOW` is invoked
- **THEN** tab 10 is kept, tabs 11 and 20 are closed, and the response is `{ ok: true, data: { closedCount: 2 } }`

#### Scenario: Manual deduplication with no duplicates returns zero
- **WHEN** `enabled === true`, all open tabs have unique duplicate URL keys, and `DEDUPLICATE_NOW` is invoked
- **THEN** no tabs are closed and the response is `{ ok: true, data: { closedCount: 0 } }`

#### Scenario: Manual deduplication blocked when extension is disabled
- **WHEN** `enabled === false` and `DEDUPLICATE_NOW` or `deduplicate-tabs-now` is invoked
- **THEN** no tabs are closed and `DEDUPLICATE_NOW` returns `{ ok: false, error: { code: 'EXTENSION_DISABLED', message: ... } }`

### Requirement: Concurrency serialization for duplicate checks
Duplicate detection and closure operations SHALL execute through an async serialization lock so simultaneous duplicate tab events or the in-place fragment update on the surviving tab cannot close both tabs or trigger duplicate removal errors.

#### Scenario: Simultaneous navigations to the same URL leave one tab open
- **WHEN** two unpinned tabs navigate to `https://foo.com/bar` within the same tick while `autoPreventDuplicates === true`
- **THEN** exactly one tab remains open and the other is closed
