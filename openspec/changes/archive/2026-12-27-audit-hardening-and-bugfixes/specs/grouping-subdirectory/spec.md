# Spec Delta

## MODIFIED Requirements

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
