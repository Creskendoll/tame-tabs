# popup-and-options-ui Delta Specification

## MODIFIED Requirements

### Requirement: Extension Popup quick controls
Clicking the toolbar icon SHALL open `src/popup/index.html` (~340px) with Master Enabled, Auto-Grouping, and Auto-Duplicate Prevention toggles, an interactive strategy selector, a Group Tabs Now button with feedback toast, and an Advanced Settings gear icon button. It SHALL wait for settings hydration before rendering live toggles and omit duplicate strategy badges and `"Current window"` summaries.

#### Scenario: Popup reflects disabled master state
- **WHEN** `tt_settings.enabled === false`
- **THEN** the Auto-Grouping toggle, Auto-Duplicate Prevention toggle, and Group Tabs Now button are disabled
- **AND** the strategy selector and Advanced Settings button remain clickable

#### Scenario: User switches strategy directly from the popup
- **WHEN** the user selects `"Base Domain"` in the popup strategy selector
- **THEN** the popup sends `UPDATE_SETTINGS` with `{ strategy: 'domain' }`
- **AND** the strategy is shown once in the popup without a duplicate header badge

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

## ADDED Requirements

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
