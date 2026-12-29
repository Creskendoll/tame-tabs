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
Both Options `GroupedTabsSection` and the Extension Popup tab groups view SHALL share a live window snapshot subscription that filters out irrelevant `tabs.onUpdated` changes (refreshing only on `url`, `title`, `status === 'complete'`, `pinned`, or `groupId`), debounces event-driven refreshes, and ignores out-of-order `GET_WINDOW_SNAPSHOT` responses using a monotonic request sequence guard.

#### Scenario: Stale snapshot response does not overwrite newer action state
- **WHEN** snapshot request #1 resolves after snapshot request #2 (triggered after dissolving a group) in either Options or Popup
- **THEN** the UI discards response #1 and preserves the newer snapshot from request #2

### Requirement: AGENTS.md UI styling and DaisyUI v5 compliance
Popup, Options, and shared UI components SHALL use DaisyUI v5 components and semantic color utilities without dead DaisyUI v4 classes (`input-bordered`, `select-bordered`) or unnecessary Tailwind utilities, SHALL keep all padding and margin utilities on the `2 / 4 / 8 / 16 / 32 / 64` steps (no odd numbers), and SHALL reuse `CHROME_COLOR_HEX` rather than duplicating hex literals.

#### Scenario: No dead DaisyUI v4 classes or off-scale padding/margin utilities remain in UI source
- **WHEN** `src/popup/**`, `src/options/**`, and `src/ui/**` are scanned after implementation
- **THEN** zero occurrences of `input-bordered` or `select-bordered` exist
- **AND** every Tailwind padding/margin utility (`p-*`, `px-*`, `py-*`, `pt-*`, `pb-*`, `pl-*`, `pr-*`, `m-*`, `mx-*`, `my-*`, `mt-*`, `mb-*`, `ml-*`, `mr-*`, `scroll-mt-*`) uses only values from `{0, 2, 4, 8, 16, 32, 64}` (or `auto`)
- **AND** `GroupedTabsSection` references `CHROME_COLOR_HEX.grey` rather than a duplicate `'#5f6368'` literal

#### Scenario: ColorPicker and strategy controls use DaisyUI v5 components cleanly
- **WHEN** `ColorPicker` opens in Options (`StrategySection`, `DomainRulesSection`, `GroupedTabsSection`)
- **THEN** it uses DaisyUI `dropdown` / `dropdown-content` structure while preserving click-outside close, `Escape` close with focus restoration to the trigger button, and accessible `aria-expanded` / `aria-pressed` semantics
- **AND** `StrategySection` renders strategy selectors as DaisyUI buttons (`btn`) with centered icons and pointer cursor without redundant `cursor-pointer` utilities

### Requirement: Long-string locale layout resilience and before/after screenshot regression verification
Popup (~340px) and Options views SHALL render without horizontal overflow or clipped controls in both English (`en-US`) and German (`de`). Before and after UI changes, Playwright screenshot captures SHALL record paired `before/` and `after/` PNGs across Popup and Options views in `en-US` and `de` (light `cupcake` and dark `dim` themes) alongside automated DOM overflow assertions.

#### Scenario: Popup and Options have zero horizontal overflow in German locale
- **WHEN** the built unpacked extension is loaded in Chromium with `locale: 'de'`
- **THEN** `src/popup/index.html` at 340×620 viewport has `document.documentElement.scrollWidth <= document.documentElement.clientWidth` and all three strategy buttons (`Unterverzeichnis`, `Basisdomain`, `Website-Kategorie`) remain contained within the popup viewport without horizontal clipping
- **AND** `src/options/index.html` at 1200×1000 and 768×1000 viewports (across both `category` and `subdirectory` strategies, light and dark themes) has `document.documentElement.scrollWidth <= document.documentElement.clientWidth` and zero overflowing buttons or headers

#### Scenario: Before/after screenshot comparison verifies intentional changes without regressions
- **WHEN** baseline screenshots are captured into `.scratch/visual-regression/before/` prior to UI edits and post-change screenshots are captured into `.scratch/visual-regression/after/` after UI edits for both `en-US` and `de`
- **THEN** every view (`popup`, `options-strategy`, `options-naming`, `options-domains`, `options-local-ai`, `options-duplicates`, `options-grouped-tabs`, `options-preferences-dark`) has a matching `before/` and `after/` PNG pair in both `en-US` and `de`
- **AND** visual comparison confirms expected spacing/DaisyUI refinements look clean with no clipped text, overlapping controls, or broken contrast in either theme
