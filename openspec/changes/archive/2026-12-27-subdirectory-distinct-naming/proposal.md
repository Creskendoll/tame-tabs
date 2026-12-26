# Proposal

## Why

When multiple subdirectory groups on the same domain end with the same path segment (for example, `github.com/Creskendoll/notefy/pull/*` and `github.com/Creskendoll/tidy-tabs/pull/*`), the current strategy names both groups identically (`Github • Pull`), making them indistinguishable. Users need distinct, concise subdirectory group names that include only the differing ancestor path segments required to tell colliding groups apart.

## What Changes

- Add shared-ancestor-pruning disambiguation for colliding subdirectory groups within the same domain bucket: when two or more planned subdirectory groups share the same `(domainKey, lastSegment)`, include every ancestor depth whose segment differs across the colliding set, joined with the active `{sep}` before `lastSegment`.
- Keep single (non-colliding) subdirectory groups concise as `capitalize(lastSegment)` without unnecessary ancestor segments.
- Reuse the same disambiguation logic in `refreshManagedGroupTitles()` and automatically re-simplify remaining subdirectory group titles in a window whenever a colliding managed group is dissolved or removed (unless the group has `customTitle: true`).
- Non-goals (unchanged): no cloud sync, no remote AI, Chrome/Chromium MV3 only, no storage schema migration (`groupKey` already stores `subdir:<domainKey>/<fullLowerPath>`), no manifest or dependency changes.

## Capabilities

### New Capabilities
- *(none)*

### Modified Capabilities
- `grouping-subdirectory`: Add distinct subdirectory path-segment disambiguation for colliding leaf segments within the same domain bucket, plus automatic re-simplification when colliding managed groups are dissolved or removed.

## Impact

- `src/shared/strategies/subdirectory.ts`: Export a deterministic path disambiguation helper and apply it when computing `pathSegment` for planned subdirectory groups.
- `src/background/executor.ts`: Use the shared disambiguation helper in `recomputeManagedTitles()`, and refresh remaining managed subdirectory titles in a window when a managed group is dissolved (`dissolveSmallManagedGroups`, `handleGroupRemoved`) or removed via router.
- `src/background/router.ts`: Refresh remaining window managed titles after `DISSOLVE_MANAGED_GROUP`.
- `tests/unit/`: Add unit tests covering all 3 reference collision cases, differing-depth collisions, all-ancestors-differing collisions, custom separator/templates, `refreshManagedGroupTitles()`, and automatic title re-simplification on group dissolution/removal (respecting `customTitle`).
