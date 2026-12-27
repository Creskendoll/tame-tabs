# grouping-subdirectory Specification

## Purpose
Define the Last Common Subdirectory or Domain (`subdirectory`) grouping strategy using deterministic bottom-up deepest-first path tree partitioning.

## Requirements

### Requirement: Path normalization for subdirectory grouping
For each eligible tab, the strategy SHALL split `url.pathname` on `/`, drop empty segments, lowercase raw segments for canonical `groupKey` keys (preserving `%2f` so `/` round-trips cleanly), and safely `decodeURIComponent` segments when formatting `{pathSegment}` with `capitalize(...)`. Invalid percent sequences SHALL fall back to the raw segment without throwing, and query/fragment parts SHALL be ignored.

#### Scenario: Trailing slashes and query strings produce identical path segments
- **WHEN** tab A is `https://example.de/foo/bar/?q=1` and tab B is `https://example.de/foo/bar#section`
- **THEN** both resolve to path segments `["foo", "bar"]`

#### Scenario: Percent-encoded path segments decode cleanly for display
- **WHEN** `minTabsPerGroup === 2` and open tabs are `https://example.com/my%20docs/1` and `https://example.com/my%20docs/2`
- **THEN** the group title formats as `"Example • My docs"` instead of `"Example • My%20docs"`

#### Scenario: Malformed percent-encoding falls back safely without throwing
- **WHEN** open tabs are `https://example.com/100%ZZ/1` and `https://example.com/100%ZZ/2`
- **THEN** grouping succeeds without throwing and formats `{pathSegment}` as `"100%zz"`

### Requirement: Root-level tab bucketing
Within each domain bucket (`registrableDomain`, or full `hostname` when `respectSubdomains === true`), tabs with zero path segments SHALL form a root group (`groupKey: "subdir:<domainKey>"`, `pathSegment: ""`) only if `rootTabs.length >= minTabsPerGroup`; non-root path tabs SHALL NEVER bubble into the root bucket.

#### Scenario: Single root tab and single path tab stay ungrouped
- **WHEN** `minTabsPerGroup === 2` and a window has `https://example.de` (root) and `https://example.de/qwe/faz` (non-root)
- **THEN** both tabs remain ungrouped because non-root tabs do not bubble into the root bucket

### Requirement: Bottom-up deepest-first path tree partitioning
For non-root tabs (`segments.length >= 1`), the strategy SHALL traverse the segment trie in post-order (deepest nodes first, stopping at depth 1): at each node, combine direct tabs plus child bubbled tabs; if `>= minTabsPerGroup`, emit `groupKey: "subdir:<domainKey>/<fullLowerPath>"` with `pathSegment: capitalize(node.segment)` and return no bubbled tabs; otherwise bubble tabs to the parent (leftovers at depth 1 stay ungrouped).

#### Scenario: Reference test case (threshold = 2, default template "{domain}{sep}{pathSegment}")
- **WHEN** eligible tabs are:
  - `https://example.de`
  - `https://example.de/foo`
  - `https://example.de/foo/bar`
  - `https://example.de/foo/baz`
  - `https://example.de/qwe/faz`
  - `https://asd.com`
  - `https://asd.com`
  - `https://asd.com/bar/baz`
  - `https://asd.com/bar/baz/123`
- **THEN** the strategy outputs:
  - `subdir:example.de/foo` → 3 tabs (`/foo`, `/foo/bar`, `/foo/baz`), title **`Example • Foo`**
  - `subdir:asd.com` → 2 tabs (2 root tabs), title **`Asd`**
  - `subdir:asd.com/bar/baz` → 2 tabs (`/bar/baz`, `/bar/baz/123`), title **`Asd • Baz`**
  - `https://example.de` → ungrouped
  - `https://example.de/qwe/faz` → ungrouped

#### Scenario: Nested paths both meeting threshold split deepest-first
- **WHEN** `minTabsPerGroup === 2` and tabs are:
  - `https://example.de/foo/bar/1`
  - `https://example.de/foo/bar/2`
  - `https://example.de/foo/a`
  - `https://example.de/foo/b`
- **THEN** `/foo/bar` forms **`Example • Bar`** (2 tabs: `/foo/bar/1`, `/foo/bar/2`)
- **AND** `/foo` forms **`Example • Foo`** (2 tabs: `/foo/a`, `/foo/b`)

#### Scenario: Deepest split leaves single parent tab ungrouped
- **WHEN** `minTabsPerGroup === 2` and tabs are:
  - `https://example.de/foo/bar/1`
  - `https://example.de/foo/bar/2`
  - `https://example.de/foo/only-one`
- **THEN** `/foo/bar` forms **`Example • Bar`** (2 tabs)
- **AND** `https://example.de/foo/only-one` remains ungrouped (1 < 2)

### Requirement: Distinct subdirectory path-segment disambiguation
When two or more subdirectory groups in the same domain bucket share the same final path segment, the formatter SHALL compute each colliding group's `{pathSegment}` by keeping every ancestor depth index `i` where at least two groups in the colliding set differ (treating a missing segment at depth `i` as empty), followed by the final segment, each capitalized and joined with the active `{sep}`. Non-colliding groups SHALL use only `capitalize(lastSegment)`.

#### Scenario: Shared prefix with differing repo segment (Example 1)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{pathSegment}"`, separator `" • "`, and open tabs are:
  - `https://github.com/Creskendoll/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Creskendoll/tame-tabs/pull/1`, `/pull/2`, `/pull/3`
- **THEN** ancestor depth 0 (`creskendoll`) is identical and omitted while depth 1 differs
- **AND** the groups are titled **`Github • Notefy • Pull`** and **`Github • Tame-tabs • Pull`**

#### Scenario: Differing owner with shared repo segment (Example 2)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{pathSegment}"`, separator `" • "`, and open tabs are:
  - `https://github.com/Creskendoll/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Foo/notefy/pull/1`, `/pull/2`, `/pull/3`
- **THEN** ancestor depth 0 differs while depth 1 (`notefy`) is identical and omitted
- **AND** the groups are titled **`Github • Creskendoll • Pull`** and **`Github • Foo • Pull`**

#### Scenario: Three-way collision requiring all ancestor segments (Example 3)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{pathSegment}"`, separator `" • "`, and open tabs are:
  - `https://github.com/Creskendoll/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Creskendoll/tame-tabs/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/Foo/notefy/pull/1`, `/pull/2`, `/pull/3`
- **THEN** both ancestor depth 0 and depth 1 differ across the colliding set
- **AND** the groups are titled **`Github • Creskendoll • Notefy • Pull`**, **`Github • Creskendoll • Tame-tabs • Pull`**, and **`Github • Foo • Notefy • Pull`**

#### Scenario: All ancestor segments differ across colliding groups
- **WHEN** colliding groups are `https://github.com/Creskendoll/notefy/pull/*` and `https://github.com/Foo/tame-tabs/pull/*`
- **THEN** every differing ancestor depth is kept
- **AND** the groups are titled **`Github • Creskendoll • Notefy • Pull`** and **`Github • Foo • Tame-tabs • Pull`**

#### Scenario: Colliding groups with different path depths
- **WHEN** colliding groups are `https://example.com/a/pull/*` and `https://example.com/a/b/pull/*`
- **THEN** depth 0 (`a`) is identical and omitted while depth 1 (`""` vs `"b"`) differs
- **AND** the groups are titled **`Example • Pull`** and **`Example • B • Pull`**

#### Scenario: Non-colliding subdirectory group keeps concise single-segment title
- **WHEN** `https://github.com/Creskendoll/notefy/pull/1` and `/pull/2` are the only `pull` group on `github.com`
- **THEN** `{pathSegment}` resolves to `"Pull"` and the group is titled **`Github • Pull`**

### Requirement: Automatic subdirectory title re-simplification on group removal
When a Tame Tabs-managed subdirectory group is dissolved or removed from a window (via tab close, tab detach, ungroup, Chrome group removal, or `DISSOLVE_MANAGED_GROUP`), the extension SHALL recompute and update the titles and `defaultTitle` of remaining managed subdirectory groups in that window using the same disambiguation algorithm, while leaving manually renamed groups (`customTitle: true`) untouched.

#### Scenario: Dissolving a colliding group simplifies the remaining group title
- **WHEN** a window has managed groups `subdir:github.com/creskendoll/notefy/pull` (`Github • Notefy • Pull`) and `subdir:github.com/creskendoll/tame-tabs/pull` (`Github • Tame-tabs • Pull`)
- **AND** the `tame-tabs/pull` group is dissolved or its tabs are closed below `minTabsPerGroup`
- **THEN** the remaining `notefy/pull` group's `defaultTitle` and live Chrome group title update automatically to **`Github • Pull`**

#### Scenario: Manually renamed group is not overwritten during re-simplification
- **WHEN** the remaining `notefy/pull` group has `customTitle: true` (e.g. `"My PRs"`) and the colliding `tame-tabs/pull` group is removed
- **THEN** `defaultTitle` updates to **`Github • Pull`** while the live Chrome group title stays `"My PRs"`
