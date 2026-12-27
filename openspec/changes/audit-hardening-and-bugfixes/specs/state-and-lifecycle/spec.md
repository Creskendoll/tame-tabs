# Spec Delta

## MODIFIED Requirements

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
When a tab is closed (`tabs.onRemoved`), detached (`tabs.onDetached`), pinned (`changeInfo.pinned`), ungrouped (`changeInfo.groupId`), or navigates away, any managed group dropping below `minTabsPerGroup` SHALL be dissolved and deleted from `tt_managed_groups`, and managed titles in that window SHALL refresh whenever `{count}`, subdirectory, or domain collisions change.

#### Scenario: Closing a tab dissolves a 2-tab managed group
- **WHEN** a Tame Tabs-managed group has 2 tabs (`minTabsPerGroup === 2`) and 1 tab is closed
- **THEN** the remaining 1 tab is ungrouped via `chrome.tabs.ungroup` and the group ID is deleted from `tt_managed_groups`

#### Scenario: Pinning or dragging a tab out of a 2-tab managed group dissolves it
- **WHEN** a Tame Tabs-managed group has 2 tabs (`minTabsPerGroup === 2`) and the user pins one tab or drags it out of the group in the tab strip
- **THEN** the remaining 1 tab is ungrouped and the group ID is deleted from `tt_managed_groups`

#### Scenario: Dissolving a colliding domain group simplifies the remaining group title
- **WHEN** `strategy === 'domain'`, window `W` has managed groups `domain:example.com` (`"Example.com"`) and `domain:example.de` (`"Example.de"`), and `domain:example.de` dissolves or is removed
- **THEN** `domain:example.com` updates its live title and `defaultTitle` to `"Example"`

#### Scenario: Closing one tab from a 3-tab group updates count title
- **WHEN** a managed group with template `"{domain} ({count})"` has 3 tabs (`"Example (3)"`) and 1 tab is closed
- **THEN** the group remains intact with 2 tabs and its title updates to `"Example (2)"`

## ADDED Requirements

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
All read-modify-write mutations to `tt_settings` and `tt_ai_cache` SHALL execute through per-store async serialization queues. `UPDATE_SETTINGS` and `normalizeSettings` SHALL strictly validate and coerce all fields, preserve all 12 built-in categories, reject invalid patches with `INVALID_SETTINGS`, verify `sender.id === chrome.runtime.id` when `sender.id` is present, and serialize `RENAME_MANAGED_GROUP` and `RECOLOR_MANAGED_GROUP` under `withWindowLock`.

#### Scenario: Concurrent UPDATE_SETTINGS calls preserve both patches
- **WHEN** `UPDATE_SETTINGS({ autoGrouping: true })` and `UPDATE_SETTINGS({ autoPreventDuplicates: true })` are dispatched concurrently
- **THEN** both fields persist as `true` in `tt_settings` without overwriting each other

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
During `applyPlanToWindow`, the extension SHALL register a newly created `groupId` in `tt_managed_groups` immediately after `chrome.tabs.group` resolves and isolate per-group Chrome API errors (such as a tab closing mid-pass) so remaining groups and cleanup still complete.

#### Scenario: Tab closed mid-pass does not abort remaining groups or orphan new groups
- **WHEN** `GROUP_NOW` plans 2 groups and a tab in group 1 closes concurrently causing `chrome.tabs.group` to reject for group 1
- **THEN** group 2 is still created and registered in `tt_managed_groups`, and stale managed groups are still cleaned up
