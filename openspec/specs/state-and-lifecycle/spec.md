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
`UPDATE_SETTINGS` SHALL persist changes to `chrome.storage.local` and apply actual changes immediately: structural changes regroup open windows when `enabled && autoGrouping`; appearance changes refresh managed group titles/colors in place when `enabled`; disabled extensions perform no mutations; unchanged values (including `naming` and `locale`) trigger no work.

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

#### Scenario: Unchanged naming or locale patch triggers no refresh
- **WHEN** `enabled === true` and `UPDATE_SETTINGS` sends `{ naming: currentNaming }` or `{ locale: currentLocale }` with identical values
- **THEN** no `chrome.tabGroups.update` calls are executed

#### Scenario: Disabled extension persists settings without mutations
- **WHEN** `enabled === false` and the user changes any setting
- **THEN** the new settings are persisted and no tab or group mutations occur

### Requirement: Auto-grouping on tab navigation
When `enabled && autoGrouping` and an eligible unpinned tab outside any user-created group navigates or attaches to a window (`tabs.onAttached`), the extension SHALL join an existing managed group or create one from matching ungrouped or managed tabs once `>= minTabsPerGroup` (dissolving emptied source groups), and refresh affected titles (`{count}` and disambiguation).

#### Scenario: Navigating tab joins existing managed group
- **WHEN** a Tame Tabs-managed group for `domain:example.de` already exists in window `W` and an ungrouped tab in `W` navigates to `https://example.de/pricing`
- **THEN** that tab is added to the existing `domain:example.de` group

#### Scenario: Joining an existing managed group refreshes count title
- **WHEN** a managed group for `domain:example.de` has 2 tabs with template `"{domain} ({count})"` and an ungrouped tab navigates to `https://example.de/pricing`
- **THEN** the tab joins the group and its title updates from `"Example (2)"` to `"Example (3)"`

#### Scenario: Navigating tab meets threshold with another ungrouped tab
- **WHEN** window `W` has one ungrouped tab at `https://asd.com/a`, `minTabsPerGroup === 2`, and another ungrouped tab navigates to `https://asd.com/b`
- **THEN** a new Tame Tabs-managed group is created containing both `asd.com` tabs

#### Scenario: Subdirectory navigation splits nested path out of an existing managed parent group
- **WHEN** `strategy === 'subdirectory'`, `autoGrouping === true`, `minTabsPerGroup === 2`, managed group `subdir:example.de/foo` contains tabs for `/foo/bar/1` and `/foo/a`, and an ungrouped tab navigates to `https://example.de/foo/bar/2`
- **THEN** `/foo/bar/1` and `/foo/bar/2` form a new managed group `subdir:example.de/foo/bar` titled `"Example • Bar"`
- **AND** the former `subdir:example.de/foo` group drops below 2 tabs and is dissolved, leaving `/foo/a` ungrouped

#### Scenario: Dragging an eligible tab into another window auto-groups it
- **WHEN** `enabled === true`, `autoGrouping === true`, window `W2` already has managed group `domain:example.de`, and an eligible `https://example.de/about` tab is dragged from window `W1` into `W2` (`tabs.onAttached`)
- **THEN** the attached tab joins `domain:example.de` in `W2`

### Requirement: Dissolving small managed groups
When a tab is closed (`tabs.onRemoved`), detached (`tabs.onDetached`), pinned (`changeInfo.pinned`), moved out of a group (`changeInfo.groupId !== undefined`, whether ungrouped to `-1` or dragged directly into another tab group), or navigates away, any managed group dropping below `minTabsPerGroup` SHALL be dissolved and deleted from `tt_managed_groups`, and managed titles in that window SHALL refresh whenever `{count}`, subdirectory, or domain collisions change.

#### Scenario: Closing a tab dissolves a 2-tab managed group
- **WHEN** a Tame Tabs-managed group has 2 tabs (`minTabsPerGroup === 2`) and 1 tab is closed
- **THEN** the remaining 1 tab is ungrouped via `chrome.tabs.ungroup` and the group ID is deleted from `tt_managed_groups`

#### Scenario: Pinning or dragging a tab out of a 2-tab managed group dissolves it
- **WHEN** a Tame Tabs-managed group has 2 tabs (`minTabsPerGroup === 2`) and the user pins one tab or drags it out of the group into ungrouped space (`changeInfo.groupId === -1`)
- **THEN** the remaining 1 tab is ungrouped and the group ID is deleted from `tt_managed_groups`

#### Scenario: Dragging a tab directly from a 2-tab managed group into another group dissolves the source group
- **WHEN** a Tame Tabs-managed group `G1` has 2 tabs (`minTabsPerGroup === 2`) and the user drags one tab directly into another tab group `G2` so Chrome fires `tabs.onUpdated` with `changeInfo.groupId === G2` (`>= 0`)
- **THEN** `dissolveSmallManagedGroups` runs for the window, ungroups the remaining 1 tab in `G1`, and deletes `G1` from `tt_managed_groups`

#### Scenario: Dissolving a colliding domain group simplifies the remaining group title
- **WHEN** `strategy === 'domain'`, window `W` has managed groups `domain:example.com` (`"Example.com"`) and `domain:example.de` (`"Example.de"`), and `domain:example.de` dissolves or is removed
- **THEN** `domain:example.com` updates its live title and `defaultTitle` to `"Example"`

#### Scenario: Closing one tab from a 3-tab group updates count title
- **WHEN** a managed group with template `"{domain} ({count})"` has 3 tabs (`"Example (3)"`) and 1 tab is closed
- **THEN** the group remains intact with 2 tabs and its title updates to `"Example (2)"`

### Requirement: User-created groups are sacred
The extension SHALL track owned groups in `tt_managed_groups` (`chrome.storage.local`) and SHALL NEVER automatically modify, rename, recolor, merge, add tabs to, remove tabs from, or dissolve any Chrome tab group whose `groupId` is NOT present in `tt_managed_groups` — during auto-grouping, manual bulk grouping (`GROUP_NOW`), or settings-driven title/color refreshes. User-created groups MAY only be modified by explicit per-group or per-tab UI actions initiated directly by the user.

#### Scenario: Manual grouping skips tabs inside a user-created group
- **WHEN** a window contains a user-created group `"My Research"` with 2 `example.com` tabs and 2 ungrouped `example.com` tabs, and the user triggers `GROUP_NOW`
- **THEN** `"My Research"` and its tabs remain completely untouched
- **AND** only the 2 ungrouped `example.com` tabs are grouped into a new Tame Tabs-managed group

#### Scenario: Deleting a managed group in Chrome cleans up tracking
- **WHEN** Chrome fires `chrome.tabGroups.onRemoved` for a tracked `groupId`
- **THEN** `groupId` is removed from `tt_managed_groups`

### Requirement: Explicit UI group mutations support both managed and user-created groups
Direct UI actions (`RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, `DISSOLVE_MANAGED_GROUP`, `UNGROUP_TAB`) SHALL mutate any live Chrome tab group (managed or user-created) under `withWindowLock`. Managed groups SHALL retain metadata tracking and small-group auto-dissolve; user-created groups SHALL NOT be added to `tt_managed_groups` or auto-dissolved below `minTabsPerGroup`, and missing groups SHALL return `GROUP_NOT_FOUND`.

#### Scenario: Renaming and recoloring a user-created group updates Chrome without adopting it
- **WHEN** window `1` contains a user-created group `500` (`title: "Manual"`, `color: "grey"`, not in `tt_managed_groups`), and `RENAME_MANAGED_GROUP({ groupId: 500, title: "Trip" })` followed by `RECOLOR_MANAGED_GROUP({ groupId: 500, color: "pink" })` are called
- **THEN** both requests return `{ ok: true, data: ... }` and update group `500` in Chrome to `title: "Trip"` and `color: "pink"`
- **AND** `tt_managed_groups` remains empty so subsequent `GROUP_NOW` and settings refreshes continue leaving group `500` untouched

#### Scenario: Dissolving a user-created group ungroups all of its tabs without touching managed records
- **WHEN** window `1` contains a user-created group `500` with tabs `10` and `11` alongside a managed group `200`, and `DISSOLVE_MANAGED_GROUP({ groupId: 500 })` is called
- **THEN** tabs `10` and `11` are ungrouped via `chrome.tabs.ungroup([10, 11])` and the router returns `{ ok: true, data: null }`
- **AND** `tt_managed_groups['200']` remains intact

#### Scenario: Ungrouping a tab from a 2-tab user-created group does not auto-dissolve the remaining tab
- **WHEN** `minTabsPerGroup === 2`, user-created group `500` contains tabs `10` and `11`, and `UNGROUP_TAB({ tabId: 10 })` is called
- **THEN** only tab `10` is ungrouped (`chrome.tabs.ungroup(10)`) and tab `11` remains in group `500`
- **AND** if `UNGROUP_TAB` is instead called on a tab in a 2-tab managed group `200`, the managed group still auto-dissolves per `minTabsPerGroup`

#### Scenario: Mutating a nonexistent group returns GROUP_NOT_FOUND
- **WHEN** `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, or `DISSOLVE_MANAGED_GROUP` is called with `groupId: 999` which does not exist in `chrome.tabGroups.query({})`
- **THEN** the router returns `{ ok: false, error: { code: 'GROUP_NOT_FOUND', message: ... } }` and does not call `chrome.tabGroups.update` or `chrome.tabs.ungroup`

#### Scenario: Invalid color on a user-created group still returns INVALID_SETTINGS
- **WHEN** `RECOLOR_MANAGED_GROUP` is called with `groupId: 500` and `color: 'magenta'`
- **THEN** the router returns `{ ok: false, error: { code: 'INVALID_SETTINGS', message: ... } }` before touching Chrome APIs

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

### Requirement: Session-safe managed group lifecycle and cross-window resilience
The extension SHALL clear or reconcile stale `tt_managed_groups` records on `chrome.runtime.onStartup` and `chrome.windows.onRemoved`, update `windowId` when a managed group moves across windows, and ignore missing-window errors per window during multi-window title/color refreshes.

#### Scenario: Browser restart clears stale managed group records
- **WHEN** `chrome.runtime.onStartup` fires with stale `tt_managed_groups` entries from a prior browser session
- **THEN** stale entries whose group IDs are not valid in the new session are cleared so newly created user tab groups cannot collide with old IDs

#### Scenario: Stale closed window ID does not break settings refresh
- **WHEN** `tt_managed_groups` contains a record for closed window `W_dead` alongside open window `W_live`, and the user changes `colorMode` or `naming`
- **THEN** `W_dead` records are pruned without throwing and `W_live` managed groups refresh successfully

#### Scenario: Closing a window clears managed groups once via windows.onRemoved
- **WHEN** a window with 10 tabs closes
- **THEN** `chrome.windows.onRemoved` clears that window's records from `tt_managed_groups` without queuing redundant per-tab cleanup work

### Requirement: Serialized storage writes and strict runtime payload validation
Mutations to `tt_settings` and `tt_ai_cache` SHALL run through per-store async queues, with `UPDATE_SETTINGS` computing `{ previous, next }` atomically inside the `tt_settings` queue. `UPDATE_SETTINGS` and `normalizeSettings` SHALL validate fields, preserve all 12 built-in categories, reject invalid patches with `INVALID_SETTINGS`, verify `sender.id === chrome.runtime.id` when present, and serialize `RENAME_MANAGED_GROUP`/`RECOLOR_MANAGED_GROUP` under `withWindowLock`.

#### Scenario: Concurrent UPDATE_SETTINGS calls preserve both patches
- **WHEN** `UPDATE_SETTINGS({ autoGrouping: true })` and `UPDATE_SETTINGS({ autoPreventDuplicates: true })` are dispatched concurrently in the same tick
- **THEN** both fields persist as `true` in `tt_settings` without overwriting each other
- **AND** each call diffs against the exact preceding committed state inside the queue, triggering `groupAllWindowsNow()` once and `deduplicateAllWindowsNow()` once

#### Scenario: Invalid strategy or corrupted domain rule is rejected or normalized safely
- **WHEN** `UPDATE_SETTINGS` receives `{ strategy: 'invalid' }` or malformed `domainRules` entries
- **THEN** the router returns `{ ok: false, error: { code: 'INVALID_SETTINGS', message: ... } }` and leaves persisted settings unchanged
- **AND** `normalizeSettings` falls back to valid defaults and restores missing `BUILTIN_CATEGORIES` when reading corrupted storage

#### Scenario: External message sender is rejected
- **WHEN** `chrome.runtime.onMessage` receives a message whose `sender.id` differs from `chrome.runtime.id`
- **THEN** the router ignores the message and performs no state mutation

### Requirement: Manual managed group color preservation
When a user manually recolors a managed group via `RECOLOR_MANAGED_GROUP`, the extension SHALL persist `customColor: true` on its `ManagedGroupRecord` and preserve that color across subsequent grouping passes, clearing `customColor` only when the user changes `colorMode`, `fixedColor`, or the group's category color in settings.

#### Scenario: Manual recolor survives subsequent GROUP_NOW and auto-grouping
- **WHEN** a managed group is recolored to `'pink'` via `RECOLOR_MANAGED_GROUP` and `GROUP_NOW` runs next
- **THEN** the group remains `'pink'` instead of reverting to its deterministic or round-robin color

#### Scenario: Global color mode change resets custom group colors
- **WHEN** a managed group has `customColor: true` and the user changes `colorMode` from `'deterministic'` to `'fixed'`
- **THEN** `customColor` is cleared and the group recolors to `settings.fixedColor`

### Requirement: Resilient per-group plan execution
During `applyPlanToWindow` and `handleTabNavigation`, the extension SHALL register a newly created `groupId` in `tt_managed_groups` immediately after `chrome.tabs.group` resolves and isolate per-tab / per-group closed-resource Chrome API errors (`isClosedTabOrGroupError`) across grouping, ungroup cleanup, and navigation mutations so remaining groups and cleanup still complete.

#### Scenario: Tab closed mid-pass does not abort remaining groups or orphan new groups
- **WHEN** `GROUP_NOW` plans 2 groups and a tab in group 1 closes concurrently causing `chrome.tabs.group` to reject for group 1
- **THEN** group 2 is still created and registered in `tt_managed_groups`, and stale managed groups are still cleaned up

#### Scenario: Tab closed during ungroup cleanup does not abort remaining cleanup
- **WHEN** `applyPlanToWindow` dissolves two obsolete managed groups (`G_old1`, `G_old2`) and a tab in `G_old1` closes mid-ungroup causing `chrome.tabs.ungroup` to throw `"No tab with id"`
- **THEN** `applyPlanToWindow` catches the closed-tab error, removes `G_old1` from tracking as needed, and still ungroups `G_old2` cleanly

#### Scenario: Tab closed during auto-grouping navigation does not throw unhandled errors
- **WHEN** `handleTabNavigation` attempts to group or ungroup a tab that closed during async planning
- **THEN** the closed-tab/group error is caught gracefully and remaining managed group state stays consistent

### Requirement: Cross-window accurate tab focusing
When `FOCUS_TAB` activates a tab via `chrome.tabs.update(tabId, { active: true })`, the router SHALL focus the tab's actual current `windowId` returned by `chrome.tabs.update` (falling back to `request.windowId` only when the returned tab has no `windowId`).

#### Scenario: Focusing a tab that moved to another window focuses its new window
- **WHEN** the UI sends `{ type: 'FOCUS_TAB', tabId: 42, windowId: 1 }` after tab `42` was dragged to window `2`, and `chrome.tabs.update(42, { active: true })` resolves with `{ id: 42, windowId: 2 }`
- **THEN** the router calls `chrome.windows.update(2, { focused: true })` instead of window `1`
