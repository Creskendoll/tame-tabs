# Spec Delta

## ADDED Requirements

### Requirement: Chrome MV3 manifest internationalization via `_locales`
`public/manifest.json` SHALL declare `"default_locale": "en"` and use `__MSG_<key>__` placeholders for `description` (`__MSG_extDescription__`) and all three command descriptions (`__MSG_cmdGroupTabsNow__`, `__MSG_cmdToggleAutoGrouping__`, `__MSG_cmdDeduplicateTabsNow__`), keeping `"name"` and `"action.default_title"` fixed as `"Tame Tabs"`. `public/_locales/<locale>/messages.json` SHALL be provided for `en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, and `pt_PT`.

#### Scenario: Manifest placeholders resolve cleanly across all 8 `_locales` catalogs
- **WHEN** `public/manifest.json` and every `public/_locales/<locale>/messages.json` (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`) are validated by Vitest
- **THEN** `public/manifest.json` has `"default_locale": "en"` and declares no new permissions or `host_permissions`
- **AND** every `__MSG_<key>__` placeholder appearing in `public/manifest.json` exists with a non-empty `message` string in all 8 `messages.json` files
- **AND** all 8 `messages.json` files have identical key sets (`extDescription`, `cmdGroupTabsNow`, `cmdToggleAutoGrouping`, `cmdDeduplicateTabsNow`)
- **AND** `extDescription.message.length <= 132` in every locale (Chrome Web Store summary limit)

#### Scenario: Production build includes `_locales` in `dist/`
- **WHEN** `pnpm run build:store` completes
- **THEN** `dist/manifest.json` has `"default_locale": "en"` and `dist/_locales/<locale>/messages.json` exists for all 8 locales (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`)
- **AND** the unpacked `dist/` directory loads in Chromium without manifest or i18n errors

#### Scenario: Distinct Brazilian and European Portuguese translations
- **WHEN** `public/_locales/pt_BR/messages.json` and `public/_locales/pt_PT/messages.json` are inspected
- **THEN** `pt_BR` uses Brazilian Portuguese terminology (e.g., `"abas"`) and `pt_PT` uses European Portuguese terminology (e.g., `"separadores"`)
