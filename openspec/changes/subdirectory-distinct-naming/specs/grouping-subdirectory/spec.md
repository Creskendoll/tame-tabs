# Spec Delta

## ADDED Requirements

### Requirement: Distinct subdirectory path-segment disambiguation
When two or more subdirectory groups in the same domain bucket share the same final path segment, the formatter SHALL compute each colliding group's `{pathSegment}` by keeping every ancestor depth index `i` where at least two groups in the colliding set differ (treating a missing segment at depth `i` as empty), followed by the final segment, each capitalized and joined with the active `{sep}`. Non-colliding groups SHALL use only `capitalize(lastSegment)`.

#### Scenario: Shared prefix with differing repo segment (Example 1)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{pathSegment}"`, separator `" • "`, and open tabs are:
  - `https://github.com/Creskendoll/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Creskendoll/tidy-tabs/pull/1`, `/pull/2`, `/pull/3`
- **THEN** ancestor depth 0 (`creskendoll`) is identical and omitted while depth 1 differs
- **AND** the groups are titled **`Github • Notefy • Pull`** and **`Github • Tidy-tabs • Pull`**

#### Scenario: Differing owner with shared repo segment (Example 2)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{pathSegment}"`, separator `" • "`, and open tabs are:
  - `https://github.com/Creskendoll/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Foo/notefy/pull/1`, `/pull/2`, `/pull/3`
- **THEN** ancestor depth 0 differs while depth 1 (`notefy`) is identical and omitted
- **AND** the groups are titled **`Github • Creskendoll • Pull`** and **`Github • Foo • Pull`**

#### Scenario: Three-way collision requiring all ancestor segments (Example 3)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{pathSegment}"`, separator `" • "`, and open tabs are:
  - `https://github.com/Creskendoll/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Creskendoll/tidy-tabs/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Foo/notefy/pull/1`, `/pull/2`, `/pull/3`
- **THEN** both ancestor depth 0 and depth 1 differ across the colliding set
- **AND** the groups are titled **`Github • Creskendoll • Notefy • Pull`**, **`Github • Creskendoll • Tidy-tabs • Pull`**, and **`Github • Foo • Notefy • Pull`**

#### Scenario: All ancestor segments differ across colliding groups
- **WHEN** colliding groups are `https://github.com/Creskendoll/notefy/pull/*` and `https://github.com/Foo/tidy-tabs/pull/*`
- **THEN** every differing ancestor depth is kept
- **AND** the groups are titled **`Github • Creskendoll • Notefy • Pull`** and **`Github • Foo • Tidy-tabs • Pull`**

#### Scenario: Colliding groups with different path depths
- **WHEN** colliding groups are `https://example.com/a/pull/*` and `https://example.com/a/b/pull/*`
- **THEN** depth 0 (`a`) is identical and omitted while depth 1 (`""` vs `"b"`) differs
- **AND** the groups are titled **`Example • Pull`** and **`Example • B • Pull`**

#### Scenario: Non-colliding subdirectory group keeps concise single-segment title
- **WHEN** `https://github.com/Creskendoll/notefy/pull/1` and `/pull/2` are the only `pull` group on `github.com`
- **THEN** `{pathSegment}` resolves to `"Pull"` and the group is titled **`Github • Pull`**

### Requirement: Automatic subdirectory title re-simplification on group removal
When a Tidy Tabs-managed subdirectory group is dissolved or removed from a window (via tab close, tab detach, ungroup, Chrome group removal, or `DISSOLVE_MANAGED_GROUP`), the extension SHALL recompute and update the titles and `defaultTitle` of remaining managed subdirectory groups in that window using the same disambiguation algorithm, while leaving manually renamed groups (`customTitle: true`) untouched.

#### Scenario: Dissolving a colliding group simplifies the remaining group title
- **WHEN** a window has managed groups `subdir:github.com/creskendoll/notefy/pull` (`Github • Notefy • Pull`) and `subdir:github.com/creskendoll/tidy-tabs/pull` (`Github • Tidy-tabs • Pull`)
- **AND** the `tidy-tabs/pull` group is dissolved or its tabs are closed below `minTabsPerGroup`
- **THEN** the remaining `notefy/pull` group's `defaultTitle` and live Chrome group title update automatically to **`Github • Pull`**

#### Scenario: Manually renamed group is not overwritten during re-simplification
- **WHEN** the remaining `notefy/pull` group has `customTitle: true` (e.g. `"My PRs"`) and the colliding `tidy-tabs/pull` group is removed
- **THEN** `defaultTitle` updates to **`Github • Pull`** while the live Chrome group title stays `"My PRs"`
