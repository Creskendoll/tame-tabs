# Proposal

## Why

An audit of the Tame Tabs codebase against [AGENTS.md](../../../AGENTS.md) and `/ponytail-audit` quality criteria uncovered concrete UI/styling rule violations (DaisyUI v4 dead classes, odd/off-scale padding and margin utilities, custom components duplicating DaisyUI primitives, and piled-on Tailwind classes), 7 correctness/concurrency bugs in background and i18n logic (including a detached WebIDL call that breaks Chrome Built-in AI in real Chrome), and ~95 lines of duplicated or dead code. Fixing these now prevents silent runtime failures in Chrome, keeps the UI clean and maintainable under DaisyUI v5, and adds before/after screenshot regression checks (including long-string locales like German) so visual changes are verified rather than guessed.

## What Changes

- **UI & Styling Compliance (`AGENTS.md` + DaisyUI v5)**:
  - Replace all 14 dead DaisyUI v4 `input-bordered` / `select-bordered` classes with DaisyUI v5 defaults (`input`, `select`).
  - Normalize all padding and margin classes across `src/popup/**`, `src/options/**`, and `src/ui/**` to the `2 / 4 / 8 / 16 / 32 / 64` Tailwind spacing scale (eliminating all odd numbers and non-scale steps such as `p-3`, `py-3`, `px-3`, `py-1`, `px-1`, `mt-1`, `mt-3`, `mr-1`, `py-2.5`, `px-6`, `py-6`, and `scroll-mt-44`).
  - Replace custom/hand-rolled UI widgets and piled-on Tailwind utilities with DaisyUI v5 primitives (`btn` for strategy cards, `dropdown` + `dropdown-content` for `ColorPicker`, `badge` for template previews, `card`/`list` semantics where appropriate, removing redundant `cursor-pointer` and duplicate `scroll-mt-*`), and reuse `CHROME_COLOR_HEX.grey` instead of duplicating `#5f6368`.
  - Ensure long-label locales such as German (`de`) render without horizontal overflow or clipped controls across Popup and Options views.
- **Background, AI, and i18n Correctness Fixes**:
  - Fix detached `api.create({})` invocation in `src/background/ai/chromeBuiltin.ts` so Chrome Built-in AI works in real Chrome instead of throwing `TypeError: Illegal invocation`.
  - Guard the `ENABLE_AI_AND_DOWNLOAD` catch block in `src/background/router.ts` so a cancelled download cannot overwrite a subsequent AI re-enable back to `false`.
  - Compute `{ previous, next }` atomically inside `storage.ts`'s `serializeMutation` queue so concurrent `UPDATE_SETTINGS` calls never diff against stale snapshots.
  - Trigger small-group dissolution in `src/background/lifecycle.ts` on `changeInfo.groupId !== undefined` so dragging a tab from a managed group directly into another group dissolves 1-tab remnants.
  - Guard ungroup cleanup loops in `applyPlanToWindow` and tab/group mutations in `handleTabNavigation` (`src/background/executor.ts`) against `isClosedTabOrGroupError`.
  - Update `FOCUS_TAB` in `src/background/router.ts` to focus the tab's actual current `windowId` returned by `chrome.tabs.update`.
  - Align `getLocalizedCategoryLabel` in `src/shared/i18n/index.ts` with `getCategoryLabel` / `normalizeCategories` so `customLabel` on built-in categories is honored consistently.
- **Lean Code & Duplication Cleanup**:
  - Deduplicate the 4 identical promise-chain serialization queues into a shared `createSerialQueue()` helper in `src/background/storage.ts`.
  - Extract a shared local group-metadata/color helper in `src/background/executor.ts` for `applyPlanToWindow` and `handleTabNavigation`.
  - Share `isChromeGroupColor`, `asTabIds`, and `decodePathSegment`, remove redundant double `validateSettingsPatch` in `router.ts`, and parse URLs once in `parseTabUrl`.
  - Delete verified dead code (`ExtensionStatus`, `'PERMISSION_DENIED'`, unused `AssignGroupColorOptions` aliases, `CategoryAiInput.description`, unused `isManagedGroup`) while preserving `'GROUP_NOT_FOUND'` (used by the in-flight `popup-tab-group-management` change).
  - Update `scripts/capture-screenshots.ts` from legacy `{pathSegment}` to `{path:first}` and remove the stale `(placeholder until CP6.3)` note in `AGENTS.md`.
- **Before/After Screenshot Regression Verification (EN + DE)**:
  - Extend the Playwright screenshot workflow to capture comparable `before/` and `after/` screenshots of Popup and all Options views (light and dark themes) in both English (`en-US`) and German (`de`), plus automated DOM overflow assertions (`scrollWidth <= clientWidth`) so visual regressions and German text overflow are caught deterministically.
- **v1 Non-Goals**: No cloud sync, no remote AI, Chrome/Chromium MV3 only; no new npm dependencies (strictly respecting `docs/dependencies.md`); no new Chrome manifest permissions; no pixel-identical snapshot locking (intentional spacing/DaisyUI visual improvements are expected, verified via side-by-side before/after inspection plus automated layout/overflow checks).

## Capabilities

### New Capabilities

<!-- None: this change hardens and cleans up existing UI, lifecycle, AI, and i18n capabilities. -->

### Modified Capabilities

- `popup-and-options-ui`: Enforce AGENTS.md DaisyUI v5 and `2/4/8/16/32/64` padding/margin spacing rules, remove dead v4 classes and redundant utilities, ensure German (`de`) long-label layout resilience, and define the before/after screenshot regression verification workflow across `en-US` and `de`.
- `state-and-lifecycle`: Serialize `UPDATE_SETTINGS` previous/next diffing atomically inside the storage queue, dissolve small managed groups on any `changeInfo.groupId !== undefined` change, guard `applyPlanToWindow` ungroup cleanup and `handleTabNavigation` against mid-operation closed tabs/groups, and focus the tab's current `windowId` in `FOCUS_TAB`.
- `local-ai`: Preserve `api` receiver binding when calling `api.create({})` during `ChromeBuiltinAiProvider.classify` and prevent cancelled AI downloads from overwriting a newer `ai.enabled: true` state.
- `i18n-and-themes`: Honor non-empty `customLabel` on built-in categories in `getLocalizedCategoryLabel` consistently with `getCategoryLabel` and `normalizeCategories`.

## Impact

- **UI**: `src/popup/App.tsx`, `src/options/App.tsx`, `src/ui/ColorPicker.tsx`, and all 7 files under `src/options/sections/`.
- **Background & Shared**: `src/background/ai/chromeBuiltin.ts`, `src/background/ai/provider.ts`, `src/background/router.ts`, `src/background/storage.ts`, `src/background/managedGroups.ts`, `src/background/ai/cache.ts`, `src/background/duplicates.ts`, `src/background/lifecycle.ts`, `src/background/executor.ts`, `src/shared/i18n/index.ts`, `src/shared/colors.ts`, `src/shared/settings.ts`, `src/shared/categories.ts`, `src/shared/strategies/subdirectory.ts`, `src/shared/types.ts`, `src/shared/messages.ts`, `src/shared/url.ts`.
- **Scripts, Tests & Docs**: `scripts/capture-screenshots.ts`, `AGENTS.md`, `tests/unit/*.test.ts` (new regression tests + updated UI/cleanup tests), `tests/e2e/extension.spec.ts`.
- **Dependencies & Permissions**: Zero new npm dependencies; zero manifest permission changes.
