# popup-and-options-ui Specification

## Purpose
Define the Extension Popup quick controls and the full-page Options Advanced Settings web UI, including interactive Currently Grouped Tabs management.

## Requirements

### Requirement: Extension Popup quick controls
Clicking the toolbar icon SHALL open `src/popup/index.html` (~340px) with the Tame Tabs logo beside the title, an Advanced Settings gear icon button, primary-colored toggles for Extension, Auto-Grouping, and Auto-Duplicate Prevention (no visible status text; state exposed via checkbox semantics and hover tooltips), a `"Grouping strategy"` selector, and a Group Tabs Now button with feedback toast. It SHALL wait for settings hydration before rendering live toggles.

#### Scenario: Popup header displays Tame Tabs logo alongside the title
- **WHEN** the user opens `src/popup/index.html`
- **THEN** the popup header renders the Tame Tabs SVG logo (`icons/icon.svg`, decorative `alt=""`) beside the `"Tame Tabs"` heading and the Advanced Settings gear icon button

#### Scenario: Popup toggles use primary styling with tooltip state and no visible status text
- **WHEN** the popup finishes loading settings
- **THEN** all three switches (Extension, Auto-Grouping, Auto-Duplicate Prevention) use DaisyUI primary toggle styling (`toggle-primary`)
- **AND** no visible `"Enabled"`, `"Disabled"`, `"ON"`, or `"OFF"` status text is rendered beside the switches
- **AND** each switch exposes its purpose via `aria-label`, its boolean state via native checkbox semantics, and its current localized state (`Enabled`/`Disabled` or `ON`/`OFF`) via a `title` hover tooltip

#### Scenario: Popup reflects disabled master state
- **WHEN** `tt_settings.enabled === false`
- **THEN** the Auto-Grouping toggle, Auto-Duplicate Prevention toggle, and Group Tabs Now button are disabled
- **AND** the master switch tooltip reflects `"Disabled"` while the strategy selector and Advanced Settings button remain clickable

#### Scenario: User switches strategy directly from the popup
- **WHEN** the user opens the popup and selects `"Base Domain"` in the `"Grouping strategy"` selector
- **THEN** the selector label and accessible group name read `"Grouping strategy"` (localized in all supported locales) rather than `"Strategy"`
- **AND** the popup sends `UPDATE_SETTINGS` with `{ strategy: 'domain' }` without a duplicate header badge

#### Scenario: Popup displays keyboard shortcuts without Current window summary
- **WHEN** the popup opens
- **THEN** no `"Current window"` grouped/ungrouped summary is rendered
- **AND** keyboard shortcuts remain accessible from the Options Preferences section

#### Scenario: Auto-Grouping toggle does not animate from OFF to ON on open
- **WHEN** `tt_settings.autoGrouping === true` in storage and the user opens the popup
- **THEN** the popup waits for initial settings hydration before rendering the live toggle inputs
- **AND** the Auto-Grouping toggle renders immediately in the ON state without a flip transition

#### Scenario: User toggles Auto-Duplicate Prevention from the popup
- **WHEN** `tt_settings.enabled === true` and the user toggles Auto-Duplicate Prevention ON in the popup
- **THEN** the popup sends `UPDATE_SETTINGS` with `{ autoPreventDuplicates: true }`

#### Scenario: Auto-Duplicate Prevention toggle does not animate on open
- **WHEN** `tt_settings.autoPreventDuplicates === true` in storage and the user opens the popup
- **THEN** the popup waits for initial settings hydration before rendering live toggle inputs
- **AND** the Auto-Duplicate Prevention toggle renders immediately in the ON state without a flip transition

### Requirement: Options Page strategy, naming, and domain override sections
`src/options/index.html` SHALL render a sticky top bar with the Tame Tabs logo, visible-section nav links, and centered pointer-cursor strategy buttons with icons, with no `"Options"` pill. Selecting a strategy SHALL show only relevant settings (`respectSubdomains` only for `subdirectory`/`domain`, no Site Category disclaimer, active strategy's Naming Template with `YouTube • Watch` / `YouTube` previews, and Categories by Domain only for `category`).

#### Scenario: Top bar is sticky with logo, strategy cards, and no Options pill
- **WHEN** the user opens `src/options/index.html`
- **THEN** the header is sticky at the top, displays the Tame Tabs logo and clickable strategy cards with pointer cursor affordances
- **AND** no `"Options"` badge pill is rendered

#### Scenario: Strategy buttons in the sticky top bar are centered with icons
- **WHEN** the user opens `src/options/index.html`
- **THEN** each of the three strategy buttons (`Subdirectory`, `Base Domain`, `Site Category`) renders an inline decorative SVG icon (`aria-hidden="true"`) alongside centered label text with pointer-cursor styling

#### Scenario: Selecting Subdirectory or Base Domain hides category-only settings
- **WHEN** the user selects `subdirectory` or `domain` in the sticky top bar
- **THEN** `StrategySection` shows `respectSubdomains`, `NamingTemplatesSection` shows only that strategy's template editor
- **AND** `DomainRulesSection` and `LocalAiSection` are hidden from the page and top-bar navigation

#### Scenario: Selecting Site Category shows category settings and hides subdomain toggle
- **WHEN** the user selects `category` in the sticky top bar
- **THEN** `DomainRulesSection` and `LocalAiSection` are visible, `NamingTemplatesSection` shows only the `category` template editor
- **AND** the `respectSubdomains` control is hidden

#### Scenario: Strategy & Parameters omits the Site Category disclaimer
- **WHEN** `settings.strategy === 'category'` in `src/options/index.html`
- **THEN** `StrategySection` does NOT render the `"Site Category checks your domain rules first..."` explanation paragraph

#### Scenario: Naming Templates preview uses relatable YouTube sample data
- **WHEN** `NamingTemplatesSection` renders the default `subdirectory` template (`{domain}{sep}{pathSegment}`)
- **THEN** the live preview displays `YouTube • Watch` instead of `Example • Api`
- **AND** the default `domain` template (`{domain}`) preview displays `YouTube`

#### Scenario: Naming template edits update existing managed group titles without moving tabs
- **WHEN** the user edits the active strategy's template in `NamingTemplatesSection` while Tame Tabs is enabled
- **THEN** the live preview updates immediately and existing Tame Tabs-managed Chrome tab group titles refresh immediately using the new template
- **AND** open browser tabs are not moved, added, ungrouped, or dissolved, and user-created groups remain untouched

### Requirement: Options Page Currently Grouped Tabs live view
`GroupedTabsSection` SHALL render all Chrome tab groups in the target window with one color indicator on the left per group: managed groups SHALL place the interactive `ColorPicker` on the left (no duplicate dot, no `"Tame Tabs"` pill) with inline rename, dirty-only reset, ungroup, dissolve, and focus controls; user-created groups SHALL show one static left color dot, a `"User group"` badge, and remain read-only (focus only; background enforces `GROUP_NOT_MANAGED`).

#### Scenario: Managed group renders one left-side color picker and no Tame Tabs pill
- **WHEN** `GroupedTabsSection` renders a Tame Tabs-managed group
- **THEN** the interactive `ColorPicker` appears on the left side of the group header with no second color dot
- **AND** no `"Tame Tabs"` pill badge is rendered

#### Scenario: User-created group remains read-only with one left-side color dot
- **WHEN** `GroupedTabsSection` renders a user-created group
- **THEN** a single static color dot appears on the left alongside the `"User group"` badge
- **AND** no rename, recolor, ungroup, or dissolve controls are rendered

#### Scenario: Background rejects mutation on user-created group
- **WHEN** `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, or `DISSOLVE_MANAGED_GROUP` is called with a `groupId` not in `tt_managed_groups`
- **THEN** the background router returns `{ ok: false, error: { code: 'GROUP_NOT_MANAGED', message: ... } }` and does not call Chrome tabGroups APIs

### Requirement: Options Page Local AI and Preferences sections
`src/options/index.html` SHALL show `LocalAiSection` (eligibility status, disabled-by-default toggle, download progress/cancel, searchable AI cache table with inline override, row delete, and Clear All) only when `strategy === 'category'`, and SHALL always show `PreferencesSection` (Theme selector, Language selector, live `chrome.commands` bindings, and button opening `chrome://extensions/shortcuts`).

#### Scenario: Configure shortcuts button opens Chrome shortcuts page
- **WHEN** the user clicks `"Configure in Chrome"` in `PreferencesSection`
- **THEN** the extension calls `chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })`

#### Scenario: Local AI section is hidden for non-category strategies
- **WHEN** `settings.strategy` is `'subdirectory'` or `'domain'`
- **THEN** `LocalAiSection` is not rendered in `src/options/index.html`

### Requirement: Options Page Duplicate tabs section
`src/options/index.html` SHALL always render a dedicated **Duplicate tabs** section (`#duplicates`) with a top-bar navigation link across all strategies, providing an **Auto-duplicate prevention** toggle and a **Close duplicates now** action (`DEDUPLICATE_NOW`) with inline status feedback.

#### Scenario: Duplicate tabs section is visible across all strategies
- **WHEN** `settings.strategy` is `'subdirectory'`, `'domain'`, or `'category'` in `src/options/index.html`
- **THEN** the `#duplicates` nav link and `DuplicateTabsSection` are rendered

#### Scenario: User toggles auto-duplicate prevention in Options
- **WHEN** the user toggles Auto-duplicate prevention in `DuplicateTabsSection`
- **THEN** `UPDATE_SETTINGS` is sent with `{ autoPreventDuplicates: <checked> }`

#### Scenario: User clicks Close duplicates now in Options
- **WHEN** the user clicks `"Close duplicates now"` in `DuplicateTabsSection` and `DEDUPLICATE_NOW` returns `{ ok: true, data: { closedCount: 0 } }`
- **THEN** an `alert-info` status message is displayed indicating no duplicate tabs were found
- **AND** when `closedCount > 0`, an `alert-success` message displays the number of closed duplicate tabs
