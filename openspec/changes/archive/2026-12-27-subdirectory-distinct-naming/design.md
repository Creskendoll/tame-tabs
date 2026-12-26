# Design

## Context

See `proposal.md` for motivation. Subdirectory grouping currently sets `pathSegment = capitalize(node.segment)` in `src/shared/strategies/subdirectory.ts` and `recomputeManagedTitles()` in `src/background/executor.ts`. Every subdirectory `ManagedGroupRecord` already persists the full normalized path in `groupKey` (`subdir:<domainKey>/<seg0>/<seg1>/...`).

## Goals / Non-Goals

**Goals:**
- Produce unique, minimal-noise `{pathSegment}` labels for colliding subdirectory groups in the same domain bucket.
- Share one pure disambiguation helper across `planSubdirectoryGroups()` and `recomputeManagedTitles()`.
- Automatically re-simplify remaining subdirectory group titles in a window whenever a managed subdirectory group is dissolved or removed, honoring `customTitle`.

**Non-Goals:**
- Changing the bottom-up deepest-first trie partitioning or `groupKey` format.
- Adding new storage keys, settings toggles, permissions, or npm dependencies.
- Disambiguating across different `domainKey` values (TLD collision handling already covers different TLDs).

## Decisions

### 1. Shared-ancestor-pruning algorithm (`disambiguateSubdirectoryPaths`)
Export a pure helper from `src/shared/strategies/subdirectory.ts`:
```ts
export interface SubdirectoryPathInput {
  domainKey: string;
  pathSegments: string[]; // lowercased non-empty segments, [] for root
}

export function resolveSubdirectoryPathSegments(
  items: SubdirectoryPathInput[],
  separator: string,
): string[]
```
Algorithm:
1. Group item indices by `(domainKey, lastSegment)` for items with `pathSegments.length > 0` (root items with `pathSegments.length === 0` always map to `""`).
2. For each bucket of indices:
   - If `indices.length === 1`, result is `capitalize(lastSegment)`.
   - If `indices.length >= 2`:
     - Let `ancestors[k] = items[idx].pathSegments.slice(0, -1)`.
     - Let `maxAncestorLen = max(ancestors[k].length)`.
     - Find all depth indices `i` in `[0, maxAncestorLen)` where `new Set(ancestors.map(a => a[i] ?? '')).size > 1`.
     - For each item in the bucket, collect `[...keptDepths.map(i => ancestors[k][i]).filter(Boolean), lastSegment]`, apply `capitalize()` to each, and join with `separator`.

**Rationale & alternatives considered:**
- *Alternative: greedy minimal subset (e.g., deepest single differing segment).* Rejected because when all ancestors differ (`Creskendoll/notefy/pull` vs `Foo/tidy-tabs/pull`), dropping one level creates arbitrary tie-breaking and hides useful owner/repo context. Keeping all differing ancestor positions is deterministic, order-independent, O(N × D), and matches all user examples.

### 2. Parsing `groupKey` in `recomputeManagedTitles()`
In `src/background/executor.ts`, for each managed record with `record.strategy === 'subdirectory'`:
- Strip the `subdir:` prefix.
- Split at the first `/`: `domainKey` is before `/`, and `pathSegments` is the non-empty segments after `/` (or `[]` if no `/`).
- Pass all subdirectory records in the window through `resolveSubdirectoryPathSegments(items, settings.naming.separator)` so live template edits and group-removal refreshes produce the exact same titles as `planSubdirectoryGroups()`.

### 3. Automatic re-simplification on group dissolution/removal
Extract an internal unlocked helper `refreshWindowManagedTitlesLocked(windowId: number, settings: ExtensionSettings): Promise<void>` in `src/background/executor.ts` (reused by `refreshManagedGroupTitles()` inside `withWindowLock`).
Call it (only when a managed subdirectory group was actually removed and `settings.enabled` is true) from:
- `dissolveSmallManagedGroups()` (covers `handleTabRemoved`, `handleTabDetached`, `handleTabNavigation`, and `UNGROUP_TAB`)
- `handleGroupRemoved()` (covers manual user removal/close of a Chrome tab group)
- `DISSOLVE_MANAGED_GROUP` in `src/background/router.ts` (export a small `refreshWindowManagedTitlesLocked` or `refreshManagedGroupTitlesForWindow` helper from `executor.ts`, keeping locking inside `withWindowLock` without nested deadlocks!)

## Risks / Trade-offs

- **Nested window lock deadlock** → Keep `refreshWindowManagedTitlesLocked()` strictly unlocked and only call it from inside an existing `withWindowLock(windowId, ...)` callback.
- **Unnecessary Chrome API churn** → Only invoke `refreshWindowManagedTitlesLocked()` when at least one `strategy === 'subdirectory'` managed group was removed, and only call `chrome.tabGroups.update()` when `!record.customTitle` and the computed title differs from the live group title.
