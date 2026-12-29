# Design

## Context

See `proposal.md` for motivation and `specs/` for the observable requirements. Currently:
- `src/shared/strategies/subdirectory.ts` partitions non-root tabs bottom-up deepest-first into `subdir:<domainKey>/<fullLowerPath>` groups and calls `resolveSubdirectoryPathSegments()` to produce a single right-most (ancestor-pruned) `pathSegment`.
- `src/shared/naming.ts` interpolates 7 tokens (`{domain}`, `{tld}`, `{subdomain}`, `{pathSegment}`, `{category}`, `{count}`, `{sep}`).
- `src/background/executor.ts` parses `groupKey` back into `(domainKey, pathSegments)` in `recomputeManagedTitles()` and calls `resolveSubdirectoryPathSegments()` whenever templates change or managed groups are dissolved/removed.
- `src/shared/types.ts` sets `DEFAULT_SETTINGS.naming.subdirectory = '{domain}{sep}{pathSegment}'`, which existing users have persisted in `chrome.storage.local` under `tt_settings`.

Because `ManagedGroupRecord.groupKey` already persists the full normalized path (`subdir:<domainKey>/<seg0>/<seg1>/...`), all three path representations (`{path:first}`, `{path:last}`, `{path:full}`) can be derived purely from existing keys with zero storage schema migration.

## Goals / Non-Goals

**Goals:**
- Provide deterministic, order-independent resolution for `{path:first}`, `{path:last}`, and `{path:full}` shared between `planSubdirectoryGroups()` and `recomputeManagedTitles()`.
- Default `naming.subdirectory` to `"{domain}{sep}{path:first}"` and seamlessly migrate persisted `{pathSegment}` templates to `{path:first}` on read.
- Keep `{pathSegment}` functional as an alias for `{path:first}` in `formatGroupName()` so external callers and custom templates never break.
- Update the Options Naming Templates token bar, multi-segment live preview, and all 7 UI locale catalogs.

**Non-Goals:**
- Changing the bottom-up deepest-first trie partitioning or `groupKey` format.
- Adding new storage keys, `schemaVersion` bumps, Chrome permissions, or npm dependencies.
- Site-specific hardcoded URL heuristics (e.g., special-casing GitHub or locale prefixes).

## Decisions

### 1. Path token grammar & `GroupNameContext` (`src/shared/naming.ts`)
Extend `TOKEN_REGEX` and `GroupNameContext`:
```ts
export interface GroupNameContext {
  domain?: string;
  tld?: string;
  subdomain?: string;
  pathFirst?: string;
  pathLast?: string;
  pathFull?: string;
  /** Legacy alias for pathFirst when formatting `{pathSegment}`. */
  pathSegment?: string;
  category?: string;
  count?: number | string;
}

const TOKEN_REGEX =
  /\{(domain|tld|subdomain|path:first|path:last|path:full|pathSegment|category|count|sep)\}/g;
```
Token lookup rules:
- `path:first` → `context.pathFirst ?? context.pathSegment ?? ''`
- `path:last` → `context.pathLast ?? ''`
- `path:full` → `context.pathFull ?? ''`
- `pathSegment` → `context.pathFirst ?? context.pathSegment ?? ''`

**Rationale & alternatives considered:**
- *Alternative: verbose camelCase names (`{firstPathSegment}`, `{lastPathSegment}`, `{fullPath}`).* Rejected because `{path:first}`, `{path:last}`, `{path:full}` are shorter in the template input, group cleanly under a single `path:` namespace, and leave room for future path modifiers without cluttering the token bar.
- Empty-token separator cleanup in `formatGroupName()` continues to work identically for all three `path:*` tokens because they produce normal `kind: 'token'` parts.

### 2. Left-most shared-prefix-skipping resolver (`resolveFirstPathSegments`)
Export pure helpers from `src/shared/strategies/subdirectory.ts`:
```ts
export interface ResolvedSubdirectoryPaths {
  pathFirst: string;
  pathLast: string;
  pathFull: string;
}

export function resolveFirstPathSegments(
  items: SubdirectoryPathInput[],
  separator: string,
): string[]

export function resolveFullPathSegments(
  items: SubdirectoryPathInput[],
  separator: string,
): string[]

export function resolveSubdirectoryPaths(
  items: SubdirectoryPathInput[],
  separator: string,
): ResolvedSubdirectoryPaths[]
```
Retain `resolveSubdirectoryPathSegments(items, separator)` as the right-most (`{path:last}`) resolver (called by `resolveSubdirectoryPaths()` for `pathLast`).

Algorithm for `resolveFirstPathSegments(items, separator)`:
1. Initialize `result = items.map(() => '')`. Group non-root item indices (`pathSegments.length > 0`) by `domainKey`.
2. Within each `domainKey`, maintain a mutable slice window `{ start: number; end: number }` per item index (inclusive indices into `item.pathSegments`).
3. Bucket non-root indices in this domain by `item.pathSegments[0]!`:
   - If `bucket.length === 1`, set `start = 0, end = 0`.
   - If `bucket.length >= 2`:
     - Compute `lcpLen`: longest prefix length shared by every item in `bucket` (`1 <= lcpLen <= min(pathSegments.length)`).
     - For each `idx` in `bucket`:
       - If `pathSegments.length === lcpLen`: set `start = lcpLen - 1, end = lcpLen - 1` (group ends at the shared prefix, so keep its final shared segment).
       - Else: set `start = lcpLen, end = lcpLen` (skip the shared leading prefix and start at the first segment after it).
     - **Within-bucket collision resolution loop**:
       - Group `bucket` indices by tuple key `pathSegments.slice(start, end + 1).join('\u0000')`.
       - For every colliding group of size >= 2:
         - For each `idx` in the colliding group:
           - If `end + 1 < pathSegments.length`, increment `end += 1` (append next segment to the right).
           - Else if `start > 0`, decrement `start -= 1` (restore one skipped prefix segment to the left — handles repeated-segment paths like `["foo"]` vs `["foo", "foo"]`).
       - Repeat while at least one colliding item changed its window.
4. **Domain-wide cross-bucket safety loop** (guards against a skipped prefix causing a collision with another bucket in the same `domainKey`, e.g. `["acme", "acme-api", "pull"]` dropping `acme` to `"acme-api"` while `["acme-api", "docs"]` also produces `"acme-api"`):
   - Group all non-root indices in the `domainKey` by tuple key `pathSegments.slice(start, end + 1).join('\u0000')`.
   - For every colliding group of size >= 2, decrement `start -= 1` for every member with `start > 0`.
   - Repeat while at least one item decremented `start`.
5. For each non-root item, format `pathSegments.slice(start, end + 1)` using `capitalize(decodePathSegment(segment))` joined by `separator`.

**Properties:**
- **Order-independent**: `lcpLen` and tuple-key collision sets are completely symmetric with respect to input order.
- **Guaranteed termination**: Every iteration strictly increases window length (`end - start + 1`) of at least one item, bounded by `pathSegments.length`.
- **Domain-wide uniqueness**: Any two distinct `pathSegments` in the same `domainKey` produce distinct `{path:first}` labels.

**Rationale & alternatives considered:**
- *Alternative: always keep `firstSegment` and append differing descendants (`Github • Acme • Acme-api`).* Rejected because in org-scoped sites (e.g., `github.com/acme/...`) every group repeats the org name, making Chrome tab group chips verbose and harder to scan.

### 3. Shared wiring in `planSubdirectoryGroups()` & `recomputeManagedTitles()`
- Both `planSubdirectoryGroups()` (`src/shared/strategies/subdirectory.ts`) and `recomputeManagedTitles()` (`src/background/executor.ts`) call `resolveSubdirectoryPaths(items, separator)` and pass `{ pathFirst, pathLast, pathFull }` into `formatGroupName()`.
- On `PlannedGroup`, keep `pathSegment` populated with `pathFirst` (for backwards compatibility with any callers/tests inspecting `group.pathSegment`) and optionally include no breaking field removals.
- In `src/shared/strategies/domain.ts`, pass `pathFirst: '', pathLast: '', pathFull: ''` (or omit them, since `formatGroupName()` defaults missing tokens to `''`).
- `shouldRefreshTitlesAfterRemoval()` in `src/background/executor.ts` already returns `true` whenever `strategy === 'subdirectory'`, so automatic re-simplification on group dissolution/removal automatically works for `{path:first}`, `{path:last}`, and `{path:full}` without new listener plumbing.

### 4. Settings normalization & automatic migration (`src/shared/settings.ts`)
In `normalizeNaming(raw)`:
```ts
function migrateLegacyPathToken(template: string): string {
  return template.replaceAll('{pathSegment}', '{path:first}');
}
```
Apply `migrateLegacyPathToken()` to `subdirectory`, `domain`, and `category` template strings read in `normalizeNaming()`.
- Stored `"{domain}{sep}{pathSegment}"` normalizes to `"{domain}{sep}{path:first}"`, matching `DEFAULT_SETTINGS.naming.subdirectory` so the "Reset to default" button stays hidden.
- Stored custom templates such as `"{domain} ({pathSegment})"` normalize to `"{domain} ({path:first})"`, switching existing users to left-most naming automatically.
- `validateSettingsPatch()` needs no structural change (templates remain validated as strings).

### 5. Options Naming Templates UI & i18n (`src/options/sections/NamingTemplatesSection.tsx`)
- Replace `{ token: '{pathSegment}', hintKey: 'tokens.pathSegment' }` in `TOKENS` with:
  - `{ token: '{path:first}', hintKey: 'tokens.pathFirst' }`
  - `{ token: '{path:last}', hintKey: 'tokens.pathLast' }`
  - `{ token: '{path:full}', hintKey: 'tokens.pathFull' }`
- Update all 7 locale JSON files (`src/shared/i18n/locales/{en-US,de,fr,tr,it,es,pt}.json`): replace `"tokens.pathSegment"` with `"tokens.pathFirst"`, `"tokens.pathLast"`, and `"tokens.pathFull"` (preserving 100% key parity checked by `tests/unit/i18n.test.ts`).
- Update the `subdirectory` preview sample in `TEMPLATE_FIELDS` to represent `https://github.com/acme/web-app/pull/42`:
  - `domain: 'Github'`, `tld: 'com'`, `subdomain: 'www'`, `pathFirst: 'Acme'`, `pathLast: 'Pull'`, and compute `pathFull: ['Acme', 'Web-app', 'Pull'].join(naming.separator)` dynamically at render time so custom separator edits immediately reflect inside `{path:full}` previews too!
  - Keep `domain` preview sample as `{ domain: 'YouTube', tld: 'com', count: 3 }`.

## Risks / Trade-offs

- **Single-group leading segment on locale-prefixed sites (e.g., `/en-US/docs/api`)** → Users who prefer deepest-segment naming on such sites can switch their Subdirectory template to `{domain}{sep}{path:last}` or `{domain}{sep}{path:full}` with one click in Options → Naming Templates.
- **Existing managed groups created before extension update** → Their `defaultTitle` in `tt_managed_groups` may reflect the old right-most name until the next grouping pass, title refresh, or template edit; once refreshed or regrouped, titles update cleanly while honoring `customTitle: true`.
- **Updating existing reference unit tests** → Existing unit tests asserting right-most defaults (`tests/unit/subdirectory-strategy.test.ts`, `tests/unit/subdirectory.test.ts`, `tests/unit/options-ux.test.ts`, `tests/unit/managed-groups.test.ts`) must be updated to assert `{path:first}` defaults while retaining full `{path:last}` coverage.

## Migration Plan

- Pure read-time normalization in `normalizeSettings()` (`{pathSegment}` → `{path:first}`), plus runtime alias support in `formatGroupName()`.
- No `chrome.storage.local` schema version bump, no destructive write migration, and safe rollback (reverting settings or switching template to `{domain}{sep}{path:last}` restores previous behavior immediately).
