# Spec Delta

## MODIFIED Requirements

### Requirement: Extension Popup quick controls
Clicking the toolbar icon SHALL open `src/popup/index.html` (~340px) with the Tidy Tabs logo beside the title, an Advanced Settings gear icon button, primary-colored toggles for Extension, Auto-Grouping, and Auto-Duplicate Prevention (no visible status text; state exposed via checkbox semantics and hover tooltips), a `"Grouping strategy"` selector, and a Group Tabs Now button with feedback toast. It SHALL wait for settings hydration before rendering live toggles.

#### Scenario: Popup header displays Tidy Tabs logo alongside the title
- **WHEN** the user opens `src/popup/index.html`
- **THEN** the popup header renders the Tidy Tabs SVG logo (`icons/icon.svg`, decorative `alt=""`) beside the `"Tidy Tabs"` heading and the Advanced Settings gear icon button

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
