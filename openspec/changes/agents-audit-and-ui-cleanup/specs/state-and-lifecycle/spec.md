# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Cross-window accurate tab focusing
When `FOCUS_TAB` activates a tab via `chrome.tabs.update(tabId, { active: true })`, the router SHALL focus the tab's actual current `windowId` returned by `chrome.tabs.update` (falling back to `request.windowId` only when the returned tab has no `windowId`).

#### Scenario: Focusing a tab that moved to another window focuses its new window
- **WHEN** the UI sends `{ type: 'FOCUS_TAB', tabId: 42, windowId: 1 }` after tab `42` was dragged to window `2`, and `chrome.tabs.update(42, { active: true })` resolves with `{ id: 42, windowId: 2 }`
- **THEN** the router calls `chrome.windows.update(2, { focused: true })` instead of window `1`
