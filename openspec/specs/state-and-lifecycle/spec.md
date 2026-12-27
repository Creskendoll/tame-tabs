# state-and-lifecycle Specification

## Purpose
Define the orthogonal extension state model, `chrome.storage.local` persistence, tab/group lifecycle listeners, sacred user-created group protection, auto-dissolve behavior, and keyboard shortcuts.

## Requirements

### Requirement: Orthogonal extension state model
The extension SHALL maintain four strictly independent settings in `tt_settings`:
- `enabled: boolean` (default `true`)
- `autoGrouping: boolean` (default `false`)
- `autoPreventDuplicates: boolean` (default `false`)
- `strategy: 'subdirectory' | 'domain' | 'category'` (default `'subdirectory'`)

#### Scenario: Master toggle disabled blocks all grouping
- **WHEN** `enabled === false`
- **THEN** tab navigation listeners perform no grouping or duplicate-closing mutations
- **AND** manual grouping (`GROUP_NOW` / `group-tabs-now`) and manual deduplication (`DEDUPLICATE_NOW` / `deduplicate-tabs-now`) return `{ ok: false, error: { code: 'EXTENSION_DISABLED' } }` or no-op for commands
- **AND** all existing Chrome tab groups and tabs remain untouched

#### Scenario: Auto-grouping off still permits manual grouping
- **WHEN** `enabled === true` and `autoGrouping === false`
- **THEN** tab navigations do not create or modify tab groups
- **AND** invoking `GROUP_NOW` or pressing `Alt+Shift+G` groups eligible tabs in the active window using `settings.strategy`

#### Scenario: Auto-duplicate prevention is independent of auto-grouping
- **WHEN** `enabled === true`, `autoGrouping === false`, and `autoPreventDuplicates === true`
- **THEN** duplicate tab navigations are closed and focused while non-duplicate tabs are not auto-grouped

### Requirement: Window scope, tab exclusion, and URL normalization
All grouping operations SHALL operate strictly within a single `windowId`, ignore pinned tabs and non-web/internal URLs (`chrome://`, `chrome-extension://`, `about:`, `devtools://`, `file://`, `edge://`, `brave://`, `view-source:`, empty or invalid URLs; only `http:` and `https:` are eligible), and strip query parameters (`?...`) and fragments (`#...`) before computing group keys.

#### Scenario: Pinned and internal tabs are ignored
- **WHEN** a window contains a pinned tab for `https://example.com`, an unpinned `chrome://extensions` tab, and two unpinned tabs for `https://example.com/a?x=1#top` and `https://example.com/b?y=2`
- **THEN** only the two unpinned `https://example.com` tabs are eligible for grouping
- **AND** the pinned tab and `chrome://extensions` tab are never moved into a group

### Requirement: Real-time application of settings changes
Changing settings via `UPDATE_SETTINGS` SHALL persist the new value to `chrome.storage.local` and immediately apply actual value changes to open windows: structural grouping changes SHALL regroup open windows when `enabled === true` and `autoGrouping === true`; appearance changes SHALL refresh managed group titles and colors in place when `enabled === true`; no mutations SHALL occur when `enabled === false`; unchanged values SHALL trigger no work.

#### Scenario: Enabling Local AI or overriding cache applies immediately
- **WHEN** `enabled === true`, `autoGrouping === true`, `strategy === 'category'`, and AI is enabled or an AI cache entry is overridden
- **THEN** open windows are regrouped immediately with the new classification

#### Scenario: Structural change re-groups open windows when auto-grouping is on
- **WHEN** `enabled === true`, `autoGrouping === true`, and the user changes `strategy`, `minTabsPerGroup`, `respectSubdomains`, `domainOverridesEnabled`, `domainRules`, `categories`, or enables `ai.enabled` for the `category` strategy
- **THEN** open windows are regrouped immediately with the new settings

#### Scenario: Structural change does not regroup when auto-grouping is off
- **WHEN** `enabled === true` and `autoGrouping === false`, and the user changes a structural grouping setting
- **THEN** no `chrome.tabs.group` or `chrome.tabs.ungroup` calls are triggered automatically

#### Scenario: Appearance changes refresh managed groups in place
- **WHEN** `enabled === true` and the user changes `colorMode`, `fixedColor`, a category `color`, `naming`, `locale`, or a category `customLabel`
- **THEN** already-managed groups in open windows are recolored or retitled immediately, with tabs never moved or ungrouped and user-created groups left untouched

#### Scenario: Disabled extension persists settings without mutations
- **WHEN** `enabled === false` and the user changes any setting
- **THEN** the new settings are persisted and no tab or group mutations occur

### Requirement: Auto-grouping on tab navigation
When `enabled === true` and `autoGrouping === true` and an eligible unpinned tab outside any user-created group updates its URL, the extension SHALL compute its `groupKey` and either join an existing Tidy Tabs-managed group in that window or create a new managed group from matching ungrouped eligible tabs once `>= minTabsPerGroup`, without reorganizing unrelated tabs.

#### Scenario: Navigating tab joins existing managed group
- **WHEN** a Tidy Tabs-managed group for `domain:example.de` already exists in window `W` and an ungrouped tab in `W` navigates to `https://example.de/pricing`
- **THEN** that tab is added to the existing `domain:example.de` group

#### Scenario: Navigating tab meets threshold with another ungrouped tab
- **WHEN** window `W` has one ungrouped tab at `https://asd.com/a`, `minTabsPerGroup === 2`, and another ungrouped tab navigates to `https://asd.com/b`
- **THEN** a new Tidy Tabs-managed group is created containing both `asd.com` tabs

### Requirement: Dissolving small managed groups
When a tab is closed (`tabs.onRemoved`), detached (`tabs.onDetached`), or navigates to a different `groupKey` / ineligible URL, and a Tidy Tabs-managed group in that window drops strictly below `minTabsPerGroup` tabs, the extension SHALL ungroup the remaining tab(s) and remove the group record from `tt_managed_groups`.

#### Scenario: Closing a tab dissolves a 2-tab managed group
- **WHEN** a Tidy Tabs-managed group has 2 tabs (`minTabsPerGroup === 2`) and 1 tab is closed
- **THEN** the remaining 1 tab is ungrouped via `chrome.tabs.ungroup` and the group ID is deleted from `tt_managed_groups`

### Requirement: User-created groups are sacred
The extension SHALL track owned groups in `tt_managed_groups` (`chrome.storage.local`) and SHALL NEVER modify, rename, recolor, merge, add tabs to, remove tabs from, or dissolve any Chrome tab group whose `groupId` is NOT present in `tt_managed_groups` — during either auto-grouping or manual grouping.

#### Scenario: Manual grouping skips tabs inside a user-created group
- **WHEN** a window contains a user-created group `"My Research"` with 2 `example.com` tabs and 2 ungrouped `example.com` tabs, and the user triggers `GROUP_NOW`
- **THEN** `"My Research"` and its tabs remain completely untouched
- **AND** only the 2 ungrouped `example.com` tabs are grouped into a new Tidy Tabs-managed group

#### Scenario: Deleting a managed group in Chrome cleans up tracking
- **WHEN** Chrome fires `chrome.tabGroups.onRemoved` for a tracked `groupId`
- **THEN** `groupId` is removed from `tt_managed_groups`

### Requirement: Per-window concurrency serialization
All grouping mutations for a given `windowId` SHALL execute sequentially through a per-window async lock so simultaneous tab events cannot create duplicate groups for the same `groupKey`.

#### Scenario: Burst of two tabs opening simultaneously
- **WHEN** two tabs for `https://example.com` finish loading within the same tick in window `W`
- **THEN** exactly one managed group for `domain:example.com` is created containing both tabs

### Requirement: Keyboard shortcuts via chrome.commands
The extension SHALL register three commands in `manifest.json`:
- `group-tabs-now` (suggested default `Alt+Shift+G`): executes manual grouping on the currently focused window (if `enabled === true`).
- `toggle-auto-grouping` (suggested default `Alt+Shift+A`): toggles `settings.autoGrouping` (if `enabled === true`) and groups open windows when toggled ON.
- `deduplicate-tabs-now` (suggested default `Alt+Shift+D`): closes existing duplicate tabs across open normal windows (if `enabled === true`).

#### Scenario: Pressing toggle-auto-grouping flips persisted setting
- **WHEN** `enabled === true`, `autoGrouping === false`, and `chrome.commands.onCommand` fires `'toggle-auto-grouping'`
- **THEN** `tt_settings.autoGrouping` is updated to `true` and open windows are grouped

#### Scenario: Pressing deduplicate-tabs-now closes duplicates across open windows
- **WHEN** `enabled === true`, `autoPreventDuplicates === false`, duplicate tabs exist, and `chrome.commands.onCommand` fires `'deduplicate-tabs-now'`
- **THEN** duplicate tabs are closed across open normal windows without changing `tt_settings.autoPreventDuplicates`
