# Spec Delta

## MODIFIED Requirements

### Requirement: Localized built-in category names in both UI and Chrome tab groups
Built-in category labels (`categories.<id>`) SHALL render in the active resolved locale across both the UI and Chrome tab group titles created by the `category` strategy or `domainRules` overrides, unless a non-empty `customLabel` is explicitly stored on the category, in which case `getLocalizedCategoryLabel` SHALL honor `customLabel` consistently with `getCategoryLabel` and `normalizeCategories`. Custom categories SHALL render their user-provided `customLabel`.

#### Scenario: German locale names Development group as Entwicklung
- **WHEN** active locale is `de`, built-in category `development` has no `customLabel`, and 2 tabs are grouped into category `development`
- **THEN** the Chrome tab group title uses the `de.json` value for `categories.development` (`"Entwicklung"`)

#### Scenario: Built-in category with explicit customLabel honors customLabel consistently
- **WHEN** built-in category `development` has `customLabel: "Engineering"` and active locale is `de`
- **THEN** both `getCategoryLabel(category)` and `getLocalizedCategoryLabel(category, 'de')` return `"Engineering"`
