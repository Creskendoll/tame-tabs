# Proposal

## Why

Under the Subdirectory grouping strategy, naming groups from the right-most (deepest) common path segment frequently surfaces generic structural segments that precede a resource ID — such as `Pull` on `github.com/acme/acme-api/pull/9349` or `D` on `docs.google.com/document/d/abc` — instead of the more descriptive leading directory or repository name. Switching the default to the left-most common directory (with shared-prefix-skipping disambiguation when sibling groups share a leading segment) while exposing `{path:first}`, `{path:last}`, and `{path:full}` template tokens gives users concise, meaningful titles out of the box and full control when their workflow favors another style.

## What Changes

- **Left-most default path naming with shared-prefix-skipping disambiguation (`{path:first}`)**:
  - Change the default `naming.subdirectory` template from `"{domain}{sep}{pathSegment}"` to `"{domain}{sep}{path:first}"`.
  - Resolve `{path:first}` to the capitalized decoded first path segment for non-colliding groups in a domain bucket.
  - When two or more subdirectory groups in the same domain bucket share their first path segment, skip their longest shared leading prefix and take the next segment (keeping a group's own final segment if it ends at the shared prefix, appending the next differing segment if a sub-group still collides, and retaining prefix segments if dropping them would collide with another group in the same domain).
- **Configurable path template tokens (`{path:*}`)**:
  - Add three path tokens to `formatGroupName()` in `src/shared/naming.ts`: `{path:first}` (left-most with shared-prefix-skipping disambiguation), `{path:last}` (right-most with existing ancestor-pruning disambiguation), and `{path:full}` (all capitalized decoded path segments joined by `{sep}`).
  - Keep `{pathSegment}` as a backwards-compatible alias for `{path:first}` in `formatGroupName()`.
  - Automatically migrate legacy `{pathSegment}` occurrences in stored `naming` templates to `{path:first}` inside `normalizeSettings()` so existing users seamlessly switch to left-most naming without triggering a spurious "Reset to default" state.
- **Options Naming Templates UI & localization**:
  - Replace the `{pathSegment}` token pill in `NamingTemplatesSection` with `{path:first}`, `{path:last}`, and `{path:full}` pills and add localized tooltip strings across all 7 UI locales (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`).
  - Update the `subdirectory` preview sample to a multi-segment path (`github.com/acme/web-app/pull` → `Github • Acme`, `Github • Pull`, `Github • Acme • Web-app • Pull`) so switching between path tokens visibly updates the live preview.
- **Non-goals (v1 constraints preserved)**:
  - No cloud sync, no remote AI, Chrome/Chromium Manifest V3 only, no new permissions or manifest changes, no new npm dependencies, no change to bottom-up deepest-first trie partitioning or `groupKey` format (`subdir:<domainKey>/<fullLowerPath>`), and no `schemaVersion` bump.

## Capabilities

### New Capabilities
- *(none)*

### Modified Capabilities
- `grouping-subdirectory`: Default subdirectory path naming to `{path:first}` with shared-prefix-skipping disambiguation, support `{path:last}` and `{path:full}` path resolution alongside `{path:first}`, and apply the active template's path resolution during automatic re-simplification on group removal.
- `naming-and-colors`: Support `{path:first}`, `{path:last}`, and `{path:full}` tokens in `formatGroupName()` (keeping `{pathSegment}` as an alias for `{path:first}`), update `DEFAULT_SETTINGS.naming.subdirectory` to `"{domain}{sep}{path:first}"`, and normalize legacy `{pathSegment}` templates to `{path:first}` on settings read.
- `popup-and-options-ui`: Display `{path:first}`, `{path:last}`, and `{path:full}` token buttons in `NamingTemplatesSection` with localized tooltips and preview a relatable multi-segment subdirectory sample (`Github • Acme` under the default template).

## Impact

- `src/shared/types.ts` & `docs/data-contracts.md`: Update `DEFAULT_SETTINGS.naming.subdirectory`, `GroupNameContext` / `PlannedGroup` docs, and token reference table.
- `src/shared/settings.ts`: Rewrite legacy `{pathSegment}` to `{path:first}` in `normalizeNaming()`.
- `src/shared/naming.ts`: Extend `TOKEN_REGEX` and `GroupNameContext` to support `{path:first}`, `{path:last}`, `{path:full}`, and legacy alias `{pathSegment}`.
- `src/shared/strategies/subdirectory.ts`: Implement deterministic left-most shared-prefix-skipping resolver (`resolveFirstPathSegments`), retain right-most resolver (`resolveLastPathSegments` / `resolveSubdirectoryPathSegments`), add full-path resolver (`resolveFullPathSegments`), and pass all three into `formatGroupName()`.
- `src/background/executor.ts`: Compute all three path token values (`pathFirst`, `pathLast`, `pathFull`) in `recomputeManagedTitles()` so live template edits and group-removal title refreshes match `planSubdirectoryGroups()`.
- `src/options/sections/NamingTemplatesSection.tsx` & `src/shared/i18n/locales/*.json`: Replace `{pathSegment}` pill with `{path:first}`, `{path:last}`, `{path:full}`, add tooltip keys across all 7 locales, and update the subdirectory live preview sample.
- `tests/unit/`: Update existing subdirectory/naming/options/settings tests and add comprehensive unit tests covering Option A disambiguation edge cases, `{path:*}` tokens, legacy `{pathSegment}` migration, and live group-removal re-simplification.
