# i18n-and-themes Specification

## Purpose
Define the 8-locale internationalization system with browser detection and `en-US` fallback, localized built-in categories, and DaisyUI theme mapping.

## Requirements

### Requirement: Supported locales and automatic browser detection
The extension SHALL ship 8 flat JSON catalogs in `src/shared/i18n/locales/` (`en-US`, `en-GB`, `de`, `fr`, `tr`, `it`, `es`, `pt`) with identical key sets verified by Vitest. When `settings.locale === 'auto'`, `resolveLocale()` SHALL match `chrome.i18n.getUILanguage()` by exact match, then base language match, falling back to `en-US`.

#### Scenario: Browser language resolution and fallback
- **WHEN** `settings.locale === 'auto'`
- **THEN** `resolveLocale('de-DE') === 'de'`
- **AND** `resolveLocale('en-GB') === 'en-GB'`
- **AND** `resolveLocale('ja-JP') === 'en-US'`

### Requirement: Localized built-in category names in both UI and Chrome tab groups
Built-in category labels (`categories.<id>`) SHALL render in the active resolved locale across both the UI and Chrome tab group titles created by the `category` strategy or `domainRules` overrides, unless a non-empty `customLabel` is explicitly stored on the category, in which case `getLocalizedCategoryLabel` SHALL honor `customLabel` consistently with `getCategoryLabel` and `normalizeCategories`. Custom categories SHALL render their user-provided `customLabel`.

#### Scenario: German locale names Development group as Entwicklung
- **WHEN** active locale is `de`, built-in category `development` has no `customLabel`, and 2 tabs are grouped into category `development`
- **THEN** the Chrome tab group title uses the `de.json` value for `categories.development` (`"Entwicklung"`)

#### Scenario: Built-in category with explicit customLabel honors customLabel consistently
- **WHEN** built-in category `development` has `customLabel: "Engineering"` and active locale is `de`
- **THEN** both `getCategoryLabel(category)` and `getLocalizedCategoryLabel(category, 'de')` return `"Engineering"`

### Requirement: DaisyUI theme mapping
`resolveDaisyTheme(preference, prefersDark)` in `src/ui/theme.ts` SHALL set `document.documentElement.setAttribute('data-theme', theme)` on both Popup and Options pages:
- `'light'` → `'light'`
- `'dark'` → `'dark'`
- `'playful'` → `'cupcake'`
- `'system'` → `'dark'` if `window.matchMedia('(prefers-color-scheme: dark)').matches` else `'light'` (and reactively update on `matchMedia` change events).

#### Scenario: Playful theme applies DaisyUI cupcake
- **WHEN** `tt_settings.theme === 'playful'`
- **THEN** `document.documentElement.dataset.theme` is `'cupcake'` on both Popup and Options pages

### Requirement: Locally bundled Comfortaa typography
Both Popup (`src/popup/index.html`) and Options (`src/options/index.html`) SHALL render all UI text using the **Comfortaa** font family loaded from locally bundled variable WOFF2 font files (`latin` and `latin-ext` subsets, weights 300–700) with zero runtime network requests.

#### Scenario: Popup and Options render with Comfortaa font family
- **WHEN** the user opens `src/popup/index.html` or `src/options/index.html`
- **THEN** the computed `font-family` on `body` starts with `"Comfortaa"` (or `Comfortaa`)
- **AND** `document.fonts` loads Comfortaa from local extension assets without making any request to `fonts.googleapis.com` or `fonts.gstatic.com`

### Requirement: Chrome MV3 manifest internationalization via `_locales`
`public/manifest.json` SHALL declare `"default_locale": "en"` and use `__MSG_<key>__` placeholders for `name` (`__MSG_extName__`), `description` (`__MSG_extDescription__`), and all three command descriptions (`__MSG_cmdGroupTabsNow__`, `__MSG_cmdToggleAutoGrouping__`, `__MSG_cmdDeduplicateTabsNow__`), keeping `"action.default_title"` fixed as `"Tame Tabs"`. `public/_locales/<locale>/messages.json` SHALL be provided for `en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, and `pt_PT`.

#### Scenario: Manifest placeholders resolve cleanly across all 8 `_locales` catalogs
- **WHEN** `public/manifest.json` and every `public/_locales/<locale>/messages.json` (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`) are validated by Vitest
- **THEN** `public/manifest.json` has `"default_locale": "en"` and declares no new permissions or `host_permissions`
- **AND** every `__MSG_<key>__` placeholder appearing in `public/manifest.json` exists with a non-empty `message` string in all 8 `messages.json` files
- **AND** all 8 `messages.json` files have identical key sets (`extName`, `extDescription`, `cmdGroupTabsNow`, `cmdToggleAutoGrouping`, `cmdDeduplicateTabsNow`)
- **AND** `extName.message.length <= 75` and `extDescription.message.length <= 132` in every locale (Chrome Web Store limits)

#### Scenario: Production build includes `_locales` in `dist/`
- **WHEN** `pnpm run build:store` completes
- **THEN** `dist/manifest.json` has `"default_locale": "en"` and `dist/_locales/<locale>/messages.json` exists for all 8 locales (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`)
- **AND** the unpacked `dist/` directory loads in Chromium without manifest or i18n errors

#### Scenario: Distinct Brazilian and European Portuguese translations
- **WHEN** `public/_locales/pt_BR/messages.json` and `public/_locales/pt_PT/messages.json` are inspected
- **THEN** `pt_BR` uses Brazilian Portuguese terminology (e.g., `"abas"`) and `pt_PT` uses European Portuguese terminology (e.g., `"separadores"`)
