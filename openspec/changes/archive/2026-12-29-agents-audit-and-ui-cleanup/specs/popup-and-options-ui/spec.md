# Spec Delta

## ADDED Requirements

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
