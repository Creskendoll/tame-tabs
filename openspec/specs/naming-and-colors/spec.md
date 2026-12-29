# naming-and-colors Specification

## Purpose
Define the tokenized group name template formatter, empty-token separator cleanup, TLD collision override, live preview behavior, and Chrome 9-color assignment modes.

## Requirements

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

### Requirement: Automatic TLD collision disambiguation
When formatting groups for a window under `domain` or `subdirectory` strategy, if two or more groups have the same `{domain}` (case-insensitive) and different `{tld}` values, and the active template does NOT contain `{tld}`, the formatter SHALL replace `{domain}` with `{domain}.{tld}` for those colliding groups.

#### Scenario: Collision appends TLD only to colliding domain labels
- **WHEN** a window has groups for `example.com`, `example.de`, and `asd.com` with template `"{domain}"`
- **THEN** titles are `"Example.com"`, `"Example.de"`, and `"Asd"`

### Requirement: Chrome 9-color assignment modes
`assignGroupColor(groupKey, mode, options)` in `src/shared/colors.ts` SHALL select strictly from `CHROME_GROUP_COLORS` (9 colors) using `deterministic` (FNV-1a 32-bit hash mod 9, honoring `CategoryDefinition.color` when set), `round-robin` (least-used color in window, palette-order tie-break), or `fixed` (`settings.fixedColor`).

#### Scenario: Deterministic hash always maps the same key to the same color
- **WHEN** `assignGroupColor("domain:example.de", "deterministic")` is called multiple times across restarts
- **THEN** it always returns the exact same `ChromeGroupColor`

#### Scenario: Round-robin picks unused color in window
- **WHEN** `mode === "round-robin"` and the window already has groups with colors `["grey", "blue"]`
- **THEN** the next assigned color is `"red"`

### Requirement: Automatic subdomain collision disambiguation
When `respectSubdomains === true` and formatting groups for a window under `domain` or `subdirectory` strategy, if two or more groups share the same `{domain}` (case-insensitive) with different `{subdomain}` values and the active template does NOT already contain `{subdomain}`, the formatter SHALL prepend `{subdomain}.` to `{domain}` for those colliding groups (leaving the bare root domain unchanged when `subdomain` is empty).

#### Scenario: Respect subdomains disambiguates sibling subdomains on default template
- **WHEN** `strategy === 'domain'`, `respectSubdomains === true`, template is `"{domain}"`, and a window has 2 tabs on `https://docs.google.com` and 2 tabs on `https://mail.google.com`
- **THEN** the groups are titled `"docs.Google"` and `"mail.Google"` instead of two identical `"Google"` groups

#### Scenario: Explicit subdomain token disables automatic subdomain prefixing
- **WHEN** `respectSubdomains === true`, template is `"{subdomain}{sep}{domain}"`, separator is `" • "`, and a window has 2 tabs on `https://docs.google.com` and 2 tabs on `https://mail.google.com`
- **THEN** the formatter does NOT duplicate `{subdomain}` and outputs `"docs • Google"` and `"mail • Google"`

#### Scenario: Subdomain and TLD collisions combine deterministically
- **WHEN** `respectSubdomains === true`, template is `"{domain}"`, and a window has groups for `docs.example.com`, `mail.example.com`, and `docs.example.de`
- **THEN** the groups are titled `"docs.Example.com"`, `"mail.Example.com"`, and `"docs.Example.de"`
