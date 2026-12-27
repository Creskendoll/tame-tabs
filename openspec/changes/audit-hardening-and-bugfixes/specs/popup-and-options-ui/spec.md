# Spec Delta

## MODIFIED Requirements

### Requirement: Options Page strategy, naming, and domain override sections
`src/options/index.html` SHALL render a sticky header with logo, nav links, and centered icon strategy cards (no `"Options"` pill), scoped to the active strategy (`respectSubdomains` for `subdirectory`/`domain`; Categories by Domain for `category`; `YouTube • Watch`/`YouTube` previews). Under `subdirectory` or `domain` when `domainRules.length > 0`, `StrategySection` SHALL show an active-overrides notice with rule count and a `domainOverridesEnabled` toggle.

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

#### Scenario: Active domain overrides notice appears under Subdirectory or Base Domain when rules exist
- **WHEN** `strategy` is `'subdirectory'` or `'domain'` and `domainRules` contains 2 rules
- **THEN** `StrategySection` displays a localized notice indicating 2 domain override rules exist with a toggle controlling `domainOverridesEnabled`
- **AND** when `domainRules` is empty, no notice is rendered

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

## ADDED Requirements

### Requirement: Single shared settings context per UI surface
Popup and Options pages SHALL share a single `SettingsProvider` context backed by shared `normalizeSettings` so each mounted page sends exactly one `GET_SETTINGS` request, registers one `chrome.storage.onChanged` listener, and hydrates `useSettings()` and `useI18n()` atomically without a flash of default locale text.

#### Scenario: Mounting Options page sends a single GET_SETTINGS message
- **WHEN** `src/options/index.html` renders with `strategy === 'category'` (including all sections and `ColorPicker` instances)
- **THEN** `chrome.runtime.sendMessage({ type: 'GET_SETTINGS' })` is called exactly once and `chrome.storage.onChanged.addListener` is registered once

#### Scenario: Popup hydrates locale and settings together without English flash
- **WHEN** `tt_settings.locale === 'de'` and `src/popup/index.html` opens
- **THEN** once `loading` transitions to `false`, all popup strings immediately render in German (`de`)

### Requirement: Draft-buffered inputs and lossless flush in Options editors
Options editors (`minTabsPerGroup`, rule domains, custom category labels, naming templates, and group titles) SHALL keep local draft state so intermediate keystrokes are never reverted or saved mid-edit, deduplicate rules by normalized domain, reject empty rule domains on commit, resync external updates when clean, and flush pending saves on blur or unmount.

#### Scenario: Typing a dotted domain in an existing rule succeeds without premature stripping
- **WHEN** a user edits an existing rule domain in `DomainRulesSection` by typing `docs.github.com` character by character and then blurs the input
- **THEN** typing `.` is preserved in the input, `UPDATE_SETTINGS` is NOT called per keystroke, and blurring commits `docs.github.com` once

#### Scenario: Clearing and typing a multi-digit minimum tab count succeeds
- **WHEN** `minTabsPerGroup` is `2` and the user selects/clears the input, types `10`, and blurs
- **THEN** the input accepts the intermediate empty and `1` states without snapping back to `2`, and commits `minTabsPerGroup: 10`

#### Scenario: Closing Options within debounce window flushes pending template and rename edits
- **WHEN** the user edits a naming template or group title and triggers blur or component unmount within 150ms
- **THEN** the pending `UPDATE_SETTINGS` or `RENAME_MANAGED_GROUP` request is flushed immediately instead of being dropped

### Requirement: Debounced and ordered live snapshots in Currently Grouped Tabs
`GroupedTabsSection` SHALL filter out irrelevant `tabs.onUpdated` changes (refreshing only on `url`, `title`, `status === 'complete'`, `pinned`, or `groupId`), debounce event-driven refreshes, and ignore out-of-order `GET_WINDOW_SNAPSHOT` responses using a monotonic request sequence guard.

#### Scenario: Stale snapshot response does not overwrite newer action state
- **WHEN** snapshot request #1 resolves after snapshot request #2 (triggered after dissolving a group)
- **THEN** `GroupedTabsSection` discards response #1 and preserves the newer snapshot from request #2
