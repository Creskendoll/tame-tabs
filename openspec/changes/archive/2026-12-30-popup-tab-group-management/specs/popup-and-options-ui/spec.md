# Spec Delta: popup-and-options-ui

## ADDED Requirements

### Requirement: Extension Popup tab groups accordion
When the current window has one or more Chrome tab groups, `src/popup/index.html` (~340px) SHALL render a scrollable, single-open accordion list of all groups below `"Group Tabs Now"` using no new Chrome permissions; when zero groups exist, it SHALL omit the section. Each group SHALL start collapsed with a compact color picker, title, tab count, edit button, managed-only dirty Reset button, and dissolve button, omitting `groupKey` (`subdir:...`), `"Tame Tabs"`, and `"User group"` badges.

#### Scenario: Popup hides the groups section when the current window has no tab groups
- **WHEN** `GET_WINDOW_SNAPSHOT` returns `{ windowId: 1, groups: [], ungroupedEligibleCount: 3 }` in `src/popup/index.html`
- **THEN** the popup keeps its ~340px layout and renders no tab groups heading, empty-state placeholder, or accordion rows

#### Scenario: Popup renders collapsed groups without subdir keys or User group badges
- **WHEN** `GET_WINDOW_SNAPSHOT` returns a managed group (`groupId: 10`, `title: "GitHub • Issues"`, `groupKey: "subdir:github.com/org/repo"`, `managedByTameTabs: true`, 3 tabs) and a user-created group (`groupId: 11`, `title: "Trip"`, `managedByTameTabs: false`, 2 tabs)
- **THEN** both groups render collapsed by default in a scrollable container within the ~340px popup (individual tab rows are hidden until expanded)
- **AND** neither `"subdir:github.com/org/repo"`, `"Tame Tabs"`, nor `"User group"` is rendered in the popup
- **AND** each group row displays its interactive color picker, title, tab count (`3` and `2`), edit button, and dissolve button

#### Scenario: Expanding one accordion item collapses any other open item and toggles closed on second click
- **WHEN** the user clicks the toggle for group `10`, then clicks the toggle for group `11`, and then clicks the toggle for group `11` again
- **THEN** group `10` expands first, clicking group `11` expands group `11` while collapsing group `10`, and clicking group `11` again collapses group `11`

#### Scenario: Grouping tabs from the popup refreshes the popup groups list immediately
- **WHEN** the popup initially has zero groups and the user clicks `"Group Tabs Now"` which groups 2 tabs into 1 group
- **THEN** the popup refreshes `GET_WINDOW_SNAPSHOT` and displays the newly created collapsed group immediately

### Requirement: Extension Popup inline group rename, recolor, reset, and dissolve
In the popup groups list, clicking edit SHALL open a focused inline title input (`Enter`/blur commits trimmed non-empty titles via `RENAME_MANAGED_GROUP`; `Escape` or blank input reverts). Picking a color SHALL send `RECOLOR_MANAGED_GROUP`, clicking Reset (managed groups where `defaultTitle` differs from current title) SHALL restore `defaultTitle`, and clicking Dissolve SHALL send `DISSOLVE_MANAGED_GROUP`. Failed actions SHALL surface errors in the popup alert.

#### Scenario: Edit-on-click inline rename commits on Enter and reverts on Escape or blank input
- **WHEN** the user clicks the edit button on group `10` (`title: "GitHub"`), types `" Work "`, and presses `Enter`
- **THEN** the popup sends `RENAME_MANAGED_GROUP` with `{ groupId: 10, title: "Work" }` and exits edit mode
- **AND** if the user instead opens edit mode, types `"Temp"`, and presses `Escape` (or clears the input to `"   "` and blurs), no `RENAME_MANAGED_GROUP` message is sent and the displayed title remains `"GitHub"`

#### Scenario: Managed group with custom title shows Reset button while user-created group does not
- **WHEN** managed group `10` has `title: "Custom"` and `defaultTitle: "GitHub"`, and user-created group `11` has `title: "Trip"` and `defaultTitle: undefined`
- **THEN** group `10` renders a Reset title button that sends `RENAME_MANAGED_GROUP` with `{ groupId: 10, title: "GitHub" }`
- **AND** group `11` renders no Reset title button

#### Scenario: Recoloring or dissolving either a managed or user-created group succeeds from the popup
- **WHEN** the user selects `'pink'` in the compact `ColorPicker` for user-created group `11` and later clicks its Dissolve button
- **THEN** the popup sends `RECOLOR_MANAGED_GROUP` with `{ groupId: 11, color: 'pink' }` and then `DISSOLVE_MANAGED_GROUP` with `{ groupId: 11 }`
- **AND** the popup refreshes the window snapshot after each action

#### Scenario: Background error on a popup group action is surfaced to the user
- **WHEN** `DISSOLVE_MANAGED_GROUP` returns `{ ok: false, error: { code: 'GROUP_NOT_FOUND', message: 'Group 11 not found.' } }`
- **THEN** the popup renders the error message in its `role="alert"` error alert

### Requirement: Extension Popup expanded group tab rows
When a group accordion item is expanded in `src/popup/index.html`, it SHALL list the group's tabs displaying each tab's title only (omitting visible URL text, falling back to `tab.url` or localized `"Tab {id}"` when `tab.title` is empty, and exposing `tab.url` via the `title` tooltip). Clicking a tab SHALL send `FOCUS_TAB` with `{ tabId, windowId }`, and clicking a tab's Ungroup button SHALL send `UNGROUP_TAB` with `{ tabId }`.

#### Scenario: Expanded group displays tab titles without URLs and supports focus and per-tab ungroup
- **WHEN** the user expands group `10` containing tab `101` (`title: "Pull Requests"`, `url: "https://github.com/org/repo/pulls"`) and tab `102` (`title: ""`, `url: "https://github.com/org/repo/issues"`)
- **THEN** tab `101` renders `"Pull Requests"` without visible `"https://github.com/org/repo/pulls"` text (exposing the URL in its `title` attribute), and tab `102` falls back to `"https://github.com/org/repo/issues"`
- **AND** clicking tab `101` sends `FOCUS_TAB` with `{ tabId: 101, windowId: 1 }`
- **AND** clicking tab `101`'s Ungroup button sends `UNGROUP_TAB` with `{ tabId: 101 }` and refreshes the snapshot

### Requirement: Options Page Currently Grouped Tabs interactive live view
`GroupedTabsSection` SHALL render all Chrome tab groups in the target window with one interactive left-side `ColorPicker` per group (no duplicate dot, no `"Tame Tabs"` pill) and inline rename, dissolve, per-tab ungroup, and focus controls for both managed and user-created groups. Managed groups SHALL additionally show a dirty-only Reset title button when their title differs from `defaultTitle`, while user-created groups SHALL display a `"User group"` badge and no Reset button.

#### Scenario: Managed group renders one left-side color picker and no Tame Tabs pill
- **WHEN** `GroupedTabsSection` renders a Tame Tabs-managed group
- **THEN** the interactive `ColorPicker` appears on the left side of the group header with no second color dot
- **AND** no `"Tame Tabs"` pill badge is rendered

#### Scenario: User-created group renders User group badge alongside explicit edit, recolor, ungroup, and dissolve controls
- **WHEN** `GroupedTabsSection` renders a user-created group (`managedByTameTabs: false`)
- **THEN** it renders the interactive left-side `ColorPicker`, inline title input, `"User group"` badge, Dissolve group button, and per-tab Ungroup buttons
- **AND** no Reset title button is rendered because user-created groups have no `defaultTitle`

#### Scenario: Background executes explicit UI mutations on user-created groups and rejects missing groups
- **WHEN** `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, or `DISSOLVE_MANAGED_GROUP` is called with a live user-created `groupId` not in `tt_managed_groups`
- **THEN** the background router applies the requested Chrome tabGroups/tabs update and returns `{ ok: true, ... }` without adding the group to `tt_managed_groups`
- **AND** when called with a `groupId` that does not exist in Chrome, the background router returns `{ ok: false, error: { code: 'GROUP_NOT_FOUND', message: ... } }`

## MODIFIED Requirements

### Requirement: Debounced and ordered live snapshots in Currently Grouped Tabs
Both Options `GroupedTabsSection` and the Extension Popup tab groups view SHALL share a live window snapshot subscription that filters out irrelevant `tabs.onUpdated` changes (refreshing only on `url`, `title`, `status === 'complete'`, `pinned`, or `groupId`), debounces event-driven refreshes, and ignores out-of-order `GET_WINDOW_SNAPSHOT` responses using a monotonic request sequence guard.

#### Scenario: Stale snapshot response does not overwrite newer action state
- **WHEN** snapshot request #1 resolves after snapshot request #2 (triggered after dissolving a group) in either Options or Popup
- **THEN** the UI discards response #1 and preserves the newer snapshot from request #2

## REMOVED Requirements

### Requirement: Options Page Currently Grouped Tabs live view
**Reason**: Superseded by `Options Page Currently Grouped Tabs interactive live view` now that explicit user-initiated rename, recolor, dissolve, and ungroup actions are allowed on user-created groups as well as Tame Tabs-managed groups.
**Migration**: Use `Options Page Currently Grouped Tabs interactive live view` for the updated Options behavior and `Extension Popup tab groups accordion` for the popup view.
