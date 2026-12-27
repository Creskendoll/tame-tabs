# Spec Delta

## ADDED Requirements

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
