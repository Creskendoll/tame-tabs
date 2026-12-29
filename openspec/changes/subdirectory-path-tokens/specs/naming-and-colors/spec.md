# Spec Delta

## MODIFIED Requirements

### Requirement: Tokenized naming template formatter
`formatGroupName(template, context, separator)` SHALL interpolate `{domain}`, `{tld}`, `{subdomain}`, `{path:first}`, `{path:last}`, `{path:full}`, `{category}`, `{count}`, `{sep}`, and legacy `{pathSegment}` (`pathFirst ?? pathSegment`), strip `{sep}` next to empty tokens, trim whitespace, and preserve unknown tokens. `DEFAULT_SETTINGS.naming.subdirectory` SHALL be `"{domain}{sep}{path:first}"`, and `normalizeSettings()` SHALL rewrite `{pathSegment}` to `{path:first}`.

#### Scenario: Subdirectory default template formats path and root groups cleanly
- **WHEN** `template` is `"{domain}{sep}{path:first}"` and `separator` is `" • "`
- **THEN** `{ domain: "Github", pathFirst: "Acme", pathLast: "Pull", pathFull: "Acme • Web-app • Pull" }` formats as `"Github • Acme"`
- **AND** `{ domain: "Asd", pathFirst: "" }` strips the dangling `{sep}` and formats as `"Asd"`

#### Scenario: Path tokens select first, last, or full path independently
- **WHEN** context is `{ domain: "Github", pathFirst: "Acme", pathLast: "Pull", pathFull: "Acme • Web-app • Pull" }` and separator is `" • "`
- **THEN** `"{domain}{sep}{path:first}"` formats as `"Github • Acme"`
- **AND** `"{domain}{sep}{path:last}"` formats as `"Github • Pull"`
- **AND** `"{domain}{sep}{path:full}"` formats as `"Github • Acme • Web-app • Pull"`

#### Scenario: Legacy "{pathSegment}" token aliases to left-most path and migrates on settings read
- **WHEN** `formatGroupName("{domain}{sep}{pathSegment}", { domain: "Github", pathFirst: "Acme", pathLast: "Pull" }, " • ")` is called
- **THEN** it formats as `"Github • Acme"`
- **AND** `normalizeSettings({ naming: { subdirectory: "{domain}{sep}{pathSegment}" } }).naming.subdirectory` returns `"{domain}{sep}{path:first}"`
- **AND** `normalizeSettings({ naming: { subdirectory: "{domain} ({pathSegment})" } }).naming.subdirectory` returns `"{domain} ({path:first})"`

#### Scenario: Custom template with tab count and TLD
- **WHEN** `template` is `"{domain}.{tld} ({count})"` and context is `{ domain: "Example", tld: "de", count: 3 }`
- **THEN** formatted title is `"Example.de (3)"`

#### Scenario: Empty separator cleanup handles leading, trailing, and consecutive separators
- **WHEN** `template` is `"{subdomain}{sep}{domain}{sep}{path:first}"` with `{ subdomain: "", domain: "Example", pathFirst: "" }`
- **THEN** formatted title is `"Example"` (no leading or trailing separator)
