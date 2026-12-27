# Spec Delta

## MODIFIED Requirements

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
