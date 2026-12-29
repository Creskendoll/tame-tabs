# grouping-subdirectory Specification

## Purpose
Define the Last Common Subdirectory or Domain (`subdirectory`) grouping strategy using deterministic bottom-up deepest-first path tree partitioning.

## Requirements

### Requirement: Path normalization for subdirectory grouping
For each eligible tab, the strategy SHALL split `url.pathname` on `/`, drop empty segments, lowercase raw segments for canonical `groupKey` keys (preserving `%2f` so `/` round-trips cleanly), and safely `decodeURIComponent` segments when formatting `{path:first}`, `{path:last}`, `{path:full}`, and legacy `{pathSegment}` with `capitalize(...)`. Invalid percent sequences SHALL fall back to the raw segment without throwing, and query/fragment parts SHALL be ignored.

#### Scenario: Trailing slashes and query strings produce identical path segments
- **WHEN** tab A is `https://example.de/foo/bar/?q=1` and tab B is `https://example.de/foo/bar#section`
- **THEN** both resolve to path segments `["foo", "bar"]`

#### Scenario: Percent-encoded path segments decode cleanly for display
- **WHEN** `minTabsPerGroup === 2` and open tabs are `https://example.com/my%20docs/1` and `https://example.com/my%20docs/2`
- **THEN** the group title formats as `"Example • My docs"` instead of `"Example • My%20docs"`

#### Scenario: Malformed percent-encoding falls back safely without throwing
- **WHEN** open tabs are `https://example.com/100%ZZ/1` and `https://example.com/100%ZZ/2`
- **THEN** grouping succeeds without throwing and formats `{path:first}` as `"100%zz"`

### Requirement: Root-level tab bucketing
Within each domain bucket (`registrableDomain`, or full `hostname` when `respectSubdomains === true`), tabs with zero path segments SHALL form a root group (`groupKey: "subdir:<domainKey>"`, `pathSegment: ""`) only if `rootTabs.length >= minTabsPerGroup`; non-root path tabs SHALL NEVER bubble into the root bucket.

#### Scenario: Single root tab and single path tab stay ungrouped
- **WHEN** `minTabsPerGroup === 2` and a window has `https://example.de` (root) and `https://example.de/qwe/faz` (non-root)
- **THEN** both tabs remain ungrouped because non-root tabs do not bubble into the root bucket

### Requirement: Bottom-up deepest-first path tree partitioning
For non-root tabs (`segments.length >= 1`), the strategy SHALL traverse the segment trie in post-order (deepest nodes first, stopping at depth 1): at each node, combine direct tabs plus child bubbled tabs; if `>= minTabsPerGroup`, emit `groupKey: "subdir:<domainKey>/<fullLowerPath>"` and return no bubbled tabs; otherwise bubble tabs to the parent (leftovers at depth 1 stay ungrouped). Titles SHALL use `naming.subdirectory` (default `"{domain}{sep}{path:first}"`).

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
- **THEN** under the default `"{domain}{sep}{path:first}"` template (and legacy alias `"{domain}{sep}{pathSegment}"`) the strategy outputs:
  - `subdir:example.de/foo` → 3 tabs (`/foo`, `/foo/bar`, `/foo/baz`), title **`Example • Foo`**
  - `subdir:asd.com` → 2 tabs (2 root tabs), title **`Asd`**
  - `subdir:asd.com/bar/baz` → 2 tabs (`/bar/baz`, `/bar/baz/123`), title **`Asd • Bar`**
  - `https://example.de` → ungrouped
  - `https://example.de/qwe/faz` → ungrouped

#### Scenario: Reference test case with "{domain}{sep}{path:last}" preserves deepest segment naming
- **WHEN** the reference tabs are grouped with template `"{domain}{sep}{path:last}"`
- **THEN** `subdir:asd.com/bar/baz` is titled **`Asd • Baz`**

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
- **THEN** `/foo/bar` forms **`Example • Foo`** (2 tabs) under default `"{domain}{sep}{path:first}"` (and **`Example • Bar`** under `"{domain}{sep}{path:last}"`)
- **AND** `https://example.de/foo/only-one` remains ungrouped (1 < 2)

### Requirement: Distinct subdirectory path-segment disambiguation
For `{path:last}`, when two or more subdirectory groups in the same domain bucket share the same final path segment, the formatter SHALL keep every ancestor depth index `i` where at least two groups in the colliding set differ (treating a missing segment at depth `i` as empty), followed by the final segment, each decoded, capitalized, and joined with `{sep}`. Non-colliding groups SHALL use only `capitalize(decodePathSegment(lastSegment))`.

#### Scenario: Shared prefix with differing repo segment (Example 1)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:last}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/acme/tame-tabs/pull/1`, `/pull/2`, `/pull/3`
- **THEN** ancestor depth 0 (`acme`) is identical and omitted while depth 1 differs
- **AND** the groups are titled **`Github • Notefy • Pull`** and **`Github • Tame-tabs • Pull`**

#### Scenario: Differing owner with shared repo segment (Example 2)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:last}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/other/notefy/pull/1`, `/pull/2`, `/pull/3`
- **THEN** ancestor depth 0 differs while depth 1 (`notefy`) is identical and omitted
- **AND** the groups are titled **`Github • Acme • Pull`** and **`Github • Other • Pull`**

#### Scenario: Three-way collision requiring all ancestor segments (Example 3)
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:last}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/notefy/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/acme/tame-tabs/pull/1`, `/pull/2`, `/pull/3`
  - `https://github.com/other/notefy/pull/1`, `/pull/2`, `/pull/3`
- **THEN** both ancestor depth 0 and depth 1 differ across the colliding set
- **AND** the groups are titled **`Github • Acme • Notefy • Pull`**, **`Github • Acme • Tame-tabs • Pull`**, and **`Github • Other • Notefy • Pull`**

#### Scenario: All ancestor segments differ across colliding groups
- **WHEN** template is `"{domain}{sep}{path:last}"` and colliding groups are `https://github.com/acme/notefy/pull/*` and `https://github.com/other/tame-tabs/pull/*`
- **THEN** every differing ancestor depth is kept
- **AND** the groups are titled **`Github • Acme • Notefy • Pull`** and **`Github • Other • Tame-tabs • Pull`**

#### Scenario: Colliding groups with different path depths
- **WHEN** template is `"{domain}{sep}{path:last}"` and colliding groups are `https://example.com/a/pull/*` and `https://example.com/a/b/pull/*`
- **THEN** depth 0 (`a`) is identical and omitted while depth 1 (`""` vs `"b"`) differs
- **AND** the groups are titled **`Example • Pull`** and **`Example • B • Pull`**

#### Scenario: Non-colliding subdirectory group keeps concise single-segment title
- **WHEN** template is `"{domain}{sep}{path:last}"` and `https://github.com/acme/notefy/pull/1` and `/pull/2` are the only `pull` group on `github.com`
- **THEN** `{path:last}` resolves to `"Pull"` and the group is titled **`Github • Pull`**

### Requirement: Automatic subdirectory title re-simplification on group removal
When a Tame Tabs-managed subdirectory group is dissolved or removed from a window (via tab close, tab detach, ungroup, Chrome group removal, or `DISSOLVE_MANAGED_GROUP`), the extension SHALL recompute and update the titles and `defaultTitle` of remaining managed subdirectory groups in that window using the active template and path resolvers (`{path:first}`, `{path:last}`, `{path:full}`), while leaving manually renamed groups (`customTitle: true`) untouched.

#### Scenario: Dissolving a colliding group simplifies the remaining group title
- **WHEN** a window uses default template `"{domain}{sep}{path:first}"` and has managed groups `subdir:github.com/acme` (`Github • Acme`) and `subdir:github.com/acme/acme-api/pull` (`Github • Acme-api`)
- **AND** the `subdir:github.com/acme` group is dissolved or its tabs are closed below `minTabsPerGroup`
- **THEN** the remaining `subdir:github.com/acme/acme-api/pull` group's `defaultTitle` and live Chrome group title update automatically to **`Github • Acme`**

#### Scenario: Dissolving a colliding "{path:last}" group simplifies the remaining group title
- **WHEN** a window uses template `"{domain}{sep}{path:last}"` and has managed groups `subdir:github.com/acme/notefy/pull` (`Github • Notefy • Pull`) and `subdir:github.com/acme/tame-tabs/pull` (`Github • Tame-tabs • Pull`)
- **AND** the `tame-tabs/pull` group is dissolved or its tabs are closed below `minTabsPerGroup`
- **THEN** the remaining `notefy/pull` group's `defaultTitle` and live Chrome group title update automatically to **`Github • Pull`**

#### Scenario: Manually renamed group is not overwritten during re-simplification
- **WHEN** the remaining `subdir:github.com/acme/acme-api/pull` group has `customTitle: true` (e.g. `"API PRs"`) and the colliding `subdir:github.com/acme` group is removed
- **THEN** `defaultTitle` updates to **`Github • Acme`** while the live Chrome group title stays `"API PRs"`

### Requirement: Left-most and full subdirectory path resolution
Within each `domainKey` bucket (empty for root groups), `{path:first}` SHALL return the decoded, capitalized first segment when unique; on first-segment collision it SHALL skip the bucket's longest common prefix `lcpLen` (keeping `lcpLen - 1` for groups ending there), extend colliding subsets right (or left if exhausted), and restore skipped prefixes for domain-wide uniqueness. `{path:full}` SHALL join all decoded, capitalized segments with `{sep}`.

#### Scenario: Mixed org-level bubble group and repo PR group under default "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/acme-ios/pull/24820`
  - `https://github.com/acme/billing/pull/279`
  - `https://github.com/acme/threads/pull/164`
  - `https://github.com/acme/acme-api/pull/9349`
  - `https://github.com/acme/acme-api/pull/9405`
  - `https://github.com/acme/acme-api/pull/9341`
  - `https://github.com/acme/acme-api/pull/9087`
- **THEN** `subdir:github.com/acme` is titled **`Github • Acme`** (3 tabs)
- **AND** `subdir:github.com/acme/acme-api/pull` skips the shared `acme` prefix and is titled **`Github • Acme-api`** (4 tabs)

#### Scenario: Two repositories in the same org under "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/acme-api/pull/1`, `/pull/2`
  - `https://github.com/acme/acme-ios/pull/1`, `/pull/2`
- **THEN** both groups skip the shared `acme` prefix
- **AND** the groups are titled **`Github • Acme-api`** and **`Github • Acme-ios`**

#### Scenario: Same repository with PRs and Issues groups under "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/acme-api/pull/1`, `/pull/2`
  - `https://github.com/acme/acme-api/issues/1`, `/issues/2`
- **THEN** both groups skip the shared `acme/acme-api` prefix
- **AND** the groups are titled **`Github • Pull`** and **`Github • Issues`**

#### Scenario: Three-way org collision with sub-collision retains distinguishing repo segment under "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/acme-ios/pull/1`, `/pull/2`
  - `https://github.com/acme/acme-api/pull/1`, `/pull/2`
  - `https://github.com/acme/acme-api/issues/1`, `/issues/2`
- **THEN** all three skip the shared `acme` prefix, `acme-ios` resolves uniquely, and the colliding `acme-api` pair appends the next segment
- **AND** the groups are titled **`Github • Acme-ios`**, **`Github • Acme-api • Pull`**, and **`Github • Acme-api • Issues`**

#### Scenario: Parent repo group and child PR group skip shared prefix under "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/acme-api/issues/1`, `https://github.com/acme/acme-api/commits/main`
  - `https://github.com/acme/acme-api/pull/1`, `https://github.com/acme/acme-api/pull/2`
- **THEN** `subdir:github.com/acme/acme-api` is titled **`Github • Acme-api`**
- **AND** `subdir:github.com/acme/acme-api/pull` is titled **`Github • Pull`**

#### Scenario: Cross-bucket collision guard preserves prefix to keep domain titles unique under "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs form groups for:
  - `subdir:github.com/acme/acme-api/pull`
  - `subdir:github.com/acme/acme-ios/pull`
  - `subdir:github.com/acme-api/docs`
- **THEN** `subdir:github.com/acme/acme-api/pull` restores its `acme` prefix to avoid colliding with `subdir:github.com/acme-api/docs`
- **AND** the groups are titled **`Github • Acme • Acme-api`**, **`Github • Acme-ios`**, and **`Github • Acme-api`**

#### Scenario: Repeated-segment paths disambiguate without colliding under "{path:first}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:first}"`, separator `" • "`, and open tabs form `subdir:example.com/foo` and `subdir:example.com/foo/foo`
- **THEN** the groups are titled **`Example • Foo`** and **`Example • Foo • Foo`**

#### Scenario: Non-colliding single group uses first segment under "{path:first}"
- **WHEN** `https://docs.google.com/document/d/1` and `/d/2` are the only subdirectory group on `google.com`
- **THEN** `{path:first}` resolves to `"Document"` and the group is titled **`Google • Document`**

#### Scenario: Full common path is available via "{path:full}"
- **WHEN** `minTabsPerGroup === 2`, template `"{domain}{sep}{path:full}"`, separator `" • "`, and open tabs are:
  - `https://github.com/acme/acme-api/pull/1`, `/pull/2`
- **THEN** `{path:full}` resolves to `"Acme • Acme-api • Pull"` and the group is titled **`Github • Acme • Acme-api • Pull`**
