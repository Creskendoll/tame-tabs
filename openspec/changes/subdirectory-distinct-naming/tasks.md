# Tasks

## 1. Subdirectory Path Disambiguation

- [ ] 1.1 Implement and export `resolveSubdirectoryPathSegments(items, separator)` in `src/shared/strategies/subdirectory.ts` and wire it into `planSubdirectoryGroups()` so colliding `(domainKey, lastSegment)` groups keep every differing ancestor depth joined by `separator` before `lastSegment`, while non-colliding groups keep `capitalize(lastSegment)` (`blockedBy: none`; owns `src/shared/strategies/subdirectory.ts`, `tests/unit/subdirectory.test.ts`; verify with `pnpm run test -- tests/unit/subdirectory.test.ts`).
- [ ] 1.2 Add unit tests in `tests/unit/subdirectory.test.ts` covering Examples 1–3 (`Notefy • Pull` / `Tidy-tabs • Pull`, `Creskendoll • Pull` / `Foo • Pull`, 3-way full disambiguation), all-ancestors-differing, different path depths (`/a/pull` vs `/a/b/pull`), non-colliding single group, root-level groups, and custom separators/templates (`blockedBy: 1.1`; owns `tests/unit/subdirectory.test.ts`; verify with `pnpm run test -- tests/unit/subdirectory.test.ts`).

## 2. Live Refresh & Automatic Re-Simplification

- [ ] 2.1 Update `recomputeManagedTitles()` in `src/background/executor.ts` to parse full paths from subdirectory `groupKey` values and compute `{pathSegment}` via `resolveSubdirectoryPathSegments()`, and add an unlocked `refreshWindowManagedTitlesLocked(windowId, settings)` helper (`blockedBy: 1.1`; owns `src/background/executor.ts`; verify with `pnpm run typecheck && pnpm run test`).
- [ ] 2.2 Trigger `refreshWindowManagedTitlesLocked()` whenever a managed subdirectory group is dissolved or removed in `dissolveSmallManagedGroups()`, `handleGroupRemoved()`, and `DISSOLVE_MANAGED_GROUP` in `src/background/router.ts`, preserving `customTitle: true` groups while updating `defaultTitle` (`blockedBy: 2.1`; owns `src/background/executor.ts`, `src/background/router.ts`; verify with `pnpm run typecheck && pnpm run test`).
- [ ] 2.3 Add unit tests in `tests/unit/executor.test.ts` (or a dedicated test file) verifying: (a) `refreshManagedGroupTitles()` preserves disambiguated subdirectory titles when naming templates/separators change, (b) dissolving or closing a colliding group automatically simplifies the remaining group's live title and `defaultTitle` back to `Github • Pull`, and (c) a manually renamed remaining group (`customTitle: true`) keeps its custom live title while updating `defaultTitle` (`blockedBy: 2.2`; owns `tests/unit/executor.test.ts`; verify with `pnpm run test`).

## 3. Full Verification

- [ ] 3.1 Run the full verification gate: `openspec validate --all --strict && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test && pnpm run build && pnpm run test:e2e` (`blockedBy: 1.2, 2.3`; owns none; verify all commands exit 0).
