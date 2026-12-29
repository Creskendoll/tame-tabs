# Tasks

## 1. CP0 — Baseline Screenshot Harness & Pre-Change Capture (EN + DE)

- [x] 1.1 Extend `scripts/capture-screenshots.ts` to replace legacy `{pathSegment}` with `{path:first}` and add `--mode regression --out <dir> --locales en-US,de` capturing Popup (340×620) and all Options views (`options-strategy`, `options-strategy-narrow` at 768×1000, `options-naming`, `options-domains`, `options-local-ai`, `options-duplicates`, `options-grouped-tabs`, `options-preferences-dark`) with automated DOM horizontal-overflow assertions (`scrollWidth <= clientWidth` and control bounding-box containment) while keeping default `pnpm run screenshots` writing to `docs/screenshots/`.
  - **blockedBy:** none
  - **ownedFiles:** `scripts/capture-screenshots.ts`, `AGENTS.md` (remove stale `(placeholder until CP6.3)` note)
  - **verify:** `pnpm run build && pnpm run typecheck && pnpm run lint && node --experimental-strip-types scripts/capture-screenshots.ts --mode regression --out .scratch/visual-regression/before --locales en-US,de` (produces 18 baseline PNGs in `.scratch/visual-regression/before/` with zero script errors).

## 2. CP1 — Background, Local AI, and i18n Correctness Fixes

- [x] 2.1 Fix detached WebIDL `api.create({})` invocation in `ChromeBuiltinAiProvider.classify` and add a `this === api` receiver-binding regression test.
  - **blockedBy:** none
  - **ownedFiles:** `src/background/ai/chromeBuiltin.ts`, `tests/unit/chrome-builtin-ai.test.ts`
  - **verify:** `pnpm run test -- tests/unit/chrome-builtin-ai.test.ts && pnpm run build`

- [x] 2.2 Deduplicate `createSerialQueue()` in `src/background/storage.ts`, add atomic `updateSettingsWithPrevious` returning `{ previous, next }`, fix the `CANCEL_AI_DOWNLOAD` race in `ENABLE_AI_AND_DOWNLOAD`, fix `FOCUS_TAB` to focus `updated?.windowId ?? request.windowId`, and remove redundant double `validateSettingsPatch` in `src/background/router.ts`, with unit tests for all three fixes.
  - **blockedBy:** none
  - **ownedFiles:** `src/background/storage.ts`, `src/background/router.ts`, `src/background/managedGroups.ts`, `src/background/ai/cache.ts`, `src/background/duplicates.ts`, `tests/unit/router-actions.test.ts`, `tests/unit/storage-serialization.test.ts`, `tests/unit/local-ai-integration.test.ts`
  - **verify:** `pnpm run test -- tests/unit/router-actions.test.ts tests/unit/storage-serialization.test.ts tests/unit/local-ai-integration.test.ts && pnpm run build`

- [x] 2.3 Fix `lifecycle.ts` to dissolve small managed groups on `changeInfo.groupId !== undefined` (covering tab drags directly between groups), guard `applyPlanToWindow` ungroup cleanup loops and `handleTabNavigation` in `executor.ts` with `isClosedTabOrGroupError`, and extract the duplicated group-metadata/color sync helper inside `executor.ts`, with regression tests.
  - **blockedBy:** 2.2
  - **ownedFiles:** `src/background/lifecycle.ts`, `src/background/executor.ts`, `tests/unit/lifecycle.test.ts`, `tests/unit/executor.test.ts`
  - **verify:** `pnpm run test -- tests/unit/lifecycle.test.ts tests/unit/executor.test.ts && pnpm run build`

- [x] 2.4 Align `getLocalizedCategoryLabel` in `src/shared/i18n/index.ts` to honor non-empty `customLabel` on built-in categories consistently with `getCategoryLabel` and `normalizeCategories`, share `isChromeGroupColor` / `decodePathSegment`, parse `new URL` once in `parseTabUrl`, and remove verified dead code (`ExtensionStatus`, `'PERMISSION_DENIED'`, unused `AssignGroupColorOptions` aliases, `CategoryAiInput.description`, unused `isManagedGroup`, while keeping `'GROUP_NOT_FOUND'`), updating affected tests.
  - **blockedBy:** 2.1, 2.2
  - **ownedFiles:** `src/shared/i18n/index.ts`, `src/shared/colors.ts`, `src/shared/settings.ts`, `src/shared/categories.ts`, `src/shared/strategies/subdirectory.ts`, `src/shared/types.ts`, `src/shared/messages.ts`, `src/shared/url.ts`, `src/background/ai/provider.ts`, `tests/unit/i18n.test.ts`, `tests/unit/managed-groups.test.ts`, `tests/unit/url.test.ts`, `tests/unit/naming-and-colors.test.ts`
  - **verify:** `pnpm run test -- tests/unit/i18n.test.ts tests/unit/managed-groups.test.ts tests/unit/url.test.ts tests/unit/naming-and-colors.test.ts && pnpm run typecheck && pnpm run build`

## 3. CP2 — UI & Styling Compliance: Shared UI, Popup, and Options Shell

- [x] 3.1 Refactor `src/ui/ColorPicker.tsx` to use DaisyUI v5 `dropdown` / `dropdown-content` with `2/4/8` spacing (`mt-2`, `p-2`) while preserving outside-click, Escape-with-focus-restore, and ARIA semantics; update `src/popup/App.tsx` and `src/options/App.tsx` to eliminate odd/off-scale padding/margins (`p-3`, `px-3`, `mt-1`, `px-1`, `py-1`, `px-6`, `py-6`, `scroll-mt-44`), redundant `cursor-pointer`, and piled-on utilities while ensuring 340px German popup strategy buttons (`Unterverzeichnis`, `Basisdomain`, `Website-Kategorie`) fit without horizontal overflow. Update affected unit tests.
  - **blockedBy:** 1.1
  - **ownedFiles:** `src/ui/ColorPicker.tsx`, `src/popup/App.tsx`, `src/options/App.tsx`, `tests/unit/popup.test.ts`, `tests/unit/options-ux.test.ts`
  - **verify:** `pnpm run test -- tests/unit/popup.test.ts tests/unit/options-ux.test.ts && pnpm run typecheck && pnpm run build`

## 4. CP3 — UI & Styling Compliance: Options Sections

- [x] 4.1 Update `StrategySection.tsx`, `NamingTemplatesSection.tsx`, and `DuplicateTabsSection.tsx` to remove dead DaisyUI v4 `input-bordered` / `select-bordered` classes, replace custom strategy card buttons with DaisyUI `btn` and preview pill with DaisyUI `badge`, normalize all padding/margin classes to `2/4/8/16/32/64` (eliminating `py-3`, `py-2.5`, `px-3`, `py-1`, `mr-1`, duplicate `scroll-mt-44`), and keep German labels overflow-free. Update affected unit tests.
  - **blockedBy:** 3.1
  - **ownedFiles:** `src/options/sections/StrategySection.tsx`, `src/options/sections/NamingTemplatesSection.tsx`, `src/options/sections/DuplicateTabsSection.tsx`, `tests/unit/options-strategy-view.test.ts`, `tests/unit/duplicate-ui.test.ts`
  - **verify:** `pnpm run test -- tests/unit/options-strategy-view.test.ts tests/unit/duplicate-ui.test.ts && pnpm run typecheck && pnpm run build`

- [x] 4.2 Update `DomainRulesSection.tsx`, `LocalAiSection.tsx`, `GroupedTabsSection.tsx`, and `PreferencesSection.tsx` to remove dead DaisyUI v4 `input-bordered` / `select-bordered` classes, normalize all padding/margin classes to `2/4/8/16/32/64` (eliminating `p-3`, `mt-3`, `py-1`), replace hardcoded `'#5f6368'` in `GroupedTabsSection.tsx` with `CHROME_COLOR_HEX.grey`, and ensure German tables/buttons wrap cleanly without overflow. Update affected unit tests.
  - **blockedBy:** 3.1
  - **ownedFiles:** `src/options/sections/DomainRulesSection.tsx`, `src/options/sections/LocalAiSection.tsx`, `src/options/sections/GroupedTabsSection.tsx`, `src/options/sections/PreferencesSection.tsx`, `tests/unit/grouped-and-category-colors.test.ts`
  - **verify:** `pnpm run test -- tests/unit/grouped-and-category-colors.test.ts && pnpm run typecheck && pnpm run build`

## 5. CP4 — Post-Change Screenshot Capture, Visual Comparison (EN + DE), and Full Verification

- [x] 5.1 Rebuild the extension, run static AGENTS.md checks (zero `input-bordered`/`select-bordered` and zero off-scale padding/margin utilities in `src/`), run full unit/E2E/lint/format/typecheck suites, capture post-change screenshots into `.scratch/visual-regression/after/` for `en-US` and `de` with automated overflow checks, visually inspect every `before/` vs `after/` PNG pair (especially German popup 340px, narrow options 768px, and dark theme) to confirm expected visual polish with no regressions, and refresh `docs/screenshots/*.png` via `pnpm run screenshots`.
  - **blockedBy:** 2.3, 2.4, 4.1, 4.2
  - **ownedFiles:** `docs/screenshots/popup.png`, `docs/screenshots/options-strategy.png`, `docs/screenshots/options-grouped-tabs.png`, `docs/screenshots/options-preferences-dark.png`, `tests/e2e/extension.spec.ts` (add German Options overflow assertion if not already covered)
  - **verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build && pnpm run test:e2e && node --experimental-strip-types scripts/capture-screenshots.ts --mode regression --out .scratch/visual-regression/after --locales en-US,de && pnpm run screenshots`
