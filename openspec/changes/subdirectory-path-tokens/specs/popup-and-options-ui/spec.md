# Spec Delta

## MODIFIED Requirements

### Requirement: Options Page strategy, naming, and domain override sections
`src/options/index.html` SHALL render a sticky header with logo, nav links, and centered icon strategy cards (no `"Options"` pill), scoped to the active strategy (`respectSubdomains` for `subdirectory`/`domain`; Categories by Domain for `category`). `StrategySection` SHALL show an active-overrides notice and toggle when `domainRules.length > 0`. `NamingTemplatesSection` SHALL expose `{path:first}`, `{path:last}`, and `{path:full}` pills with localized tooltips and live previews.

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
- **WHEN** `NamingTemplatesSection` renders previews with separator `" • "`
- **THEN** the default `subdirectory` template (`{domain}{sep}{path:first}`) displays **`Github • Acme`**, `{domain}{sep}{path:last}` displays **`Github • Pull`**, and `{domain}{sep}{path:full}` displays **`Github • Acme • Web-app • Pull`** (with custom separators reflected in `{path:full}`)
- **AND** the default `domain` template (`{domain}`) preview displays **`YouTube`**

#### Scenario: Naming Templates exposes path:* token buttons with localized tooltips
- **WHEN** `NamingTemplatesSection` renders its token bar
- **THEN** it displays clickable buttons for `{path:first}`, `{path:last}`, and `{path:full}` with non-empty localized `title` tooltips in all 7 locale catalogs (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`)
- **AND** it does not render a `{pathSegment}` button

#### Scenario: Naming template edits update existing managed group titles without moving tabs
- **WHEN** the user edits the active strategy's template in `NamingTemplatesSection` while Tame Tabs is enabled
- **THEN** the live preview updates immediately and existing Tame Tabs-managed Chrome tab group titles refresh immediately using the new template
- **AND** open browser tabs are not moved, added, ungrouped, or dissolved, and user-created groups remain untouched
