# Spec Delta: state-and-lifecycle

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: User-created groups are sacred
The extension SHALL track owned groups in `tt_managed_groups` (`chrome.storage.local`) and SHALL NEVER automatically modify, rename, recolor, merge, add tabs to, remove tabs from, or dissolve any Chrome tab group whose `groupId` is NOT present in `tt_managed_groups` — during auto-grouping, manual bulk grouping (`GROUP_NOW`), or settings-driven title/color refreshes. User-created groups MAY only be modified by explicit per-group or per-tab UI actions initiated directly by the user.

#### Scenario: Manual grouping skips tabs inside a user-created group
- **WHEN** a window contains a user-created group `"My Research"` with 2 `example.com` tabs and 2 ungrouped `example.com` tabs, and the user triggers `GROUP_NOW`
- **THEN** `"My Research"` and its tabs remain completely untouched
- **AND** only the 2 ungrouped `example.com` tabs are grouped into a new Tame Tabs-managed group

#### Scenario: Deleting a managed group in Chrome cleans up tracking
- **WHEN** Chrome fires `chrome.tabGroups.onRemoved` for a tracked `groupId`
- **THEN** `groupId` is removed from `tt_managed_groups`
