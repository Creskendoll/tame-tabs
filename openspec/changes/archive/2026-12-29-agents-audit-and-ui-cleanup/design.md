# Design

## Context

See `proposal.md` for motivation and audit scope. This change spans three areas of Tame Tabs:
1. **UI & Styling (`src/popup/**`, `src/options/**`, `src/ui/**`)**: Bring all React UI views into compliance with `AGENTS.md` (DaisyUI v5 first, `2 / 4 / 8 / 16 / 32 / 64` padding/margin steps with no odd numbers, DaisyUI semantic colors, minimal Tailwind utilities) while keeping German (`de`) and other long-label locales overflow-free.
2. **Background, Local AI & i18n Correctness + Lean Cleanup (`src/background/**`, `src/shared/**`)**: Fix 7 verified audit bugs and remove ~95 lines of duplicated helpers and dead code.
3. **Before/After Screenshot Regression Verification (`scripts/capture-screenshots.ts`, `tests/e2e/extension.spec.ts`)**: Capture comparable before/after screenshots across `en-US` and `de` in light (`cupcake`) and dark (`dim`) themes with automated overflow assertions.

## Goals / Non-Goals

**Goals:**
- Zero `AGENTS.md` UI rule violations across `src/popup/**`, `src/options/**`, and `src/ui/**`.
- Zero regressions in unit tests (`vitest`), E2E tests (`playwright`), typecheck (`tsc --noEmit`), lint (`oxlint`), or format (`oxfmt`).
- Deterministic before/after visual verification covering `en-US` and `de` (long German words/phrases) without adding any npm dependencies.
- Fix all 7 Must-Fix audit findings and cleanly remove verified duplication/dead code without colliding with the in-flight `popup-tab-group-management` change.

**Non-Goals:**
- No pixel-identical snapshot locking (expected visual improvements from DaisyUI v5 and `2/4/8` spacing alignment will change pixel hashes; verification checks layout integrity, overflow, and human/agent visual review of before/after pairs).
- No new npm dependencies (`docs/dependencies.md` allowlist remains unchanged).
- No changes to Chrome manifest permissions or `tt_settings` storage schema.
- Do not delete `ErrorCode` `'GROUP_NOT_FOUND'` (reserved by the in-flight `popup-tab-group-management` change).

## Decisions

### 1. DaisyUI v5 & Spacing Normalization Mapping

| File | Current Violation | Replacement |
|---|---|---|
| 6 Options section files (14 places) | `input-bordered`, `select-bordered` (dead DaisyUI v4 classes) | Remove `-bordered`; rely on DaisyUI v5 default `input` / `select`. |
| `src/popup/App.tsx` | `p-3` on `card-body`, `px-3 py-2` on strategy wrapper, `mt-1` on `join`, `px-1 py-1` + `cursor-pointer` on strategy buttons | Use `card card-border card-sm bg-base-200` (built-in DaisyUI padding) or `p-4`, `p-2` on strategy box (`fieldset`/`card-sm`), `mt-2` on `join`, and minimal `btn btn-xs join-item h-auto min-h-8 flex-1 whitespace-normal break-words py-2 px-2 leading-tight` (no `cursor-pointer`, no odd padding). |
| `src/options/App.tsx` | `px-6 py-6`, `[&>section]:scroll-mt-44` | `p-4 sm:p-8` (on the `4/8` scale) and `[&>section]:scroll-mt-32` (8rem = 128px, clears sticky header); remove duplicate `scroll-mt-44` from `StrategySection` and `NamingTemplatesSection`. |
| `src/options/sections/StrategySection.tsx` | `px-4 py-3` (5 rows), custom `card card-border` strategy buttons with `cursor-pointer` | `px-4 py-2` (or `p-4` on setting rows), DaisyUI `btn` (`btn-soft btn-primary` when active, `btn-outline` or `btn-ghost border-base-300` when inactive) with `h-auto min-h-10 py-2` so German labels (`Unterverzeichnis`, `Website-Kategorie`) wrap cleanly if needed. |
| `src/options/sections/NamingTemplatesSection.tsx` | `mr-1`, `px-4 py-3`, `px-3 py-1` preview pill, `px-4 py-2.5`, duplicate `scroll-mt-44` | Remove `mr-1` (parent flex has gap), `px-4 py-2` on rows, DaisyUI `badge badge-ghost` (or `badge bg-base-200 h-auto py-2 px-2`) for preview, `px-4 py-2` on token bar. |
| `src/options/sections/DuplicateTabsSection.tsx` | `px-4 py-3` (2 rows) | `px-4 py-2` (or `p-4`). |
| `src/options/sections/GroupedTabsSection.tsx` | `p-3`, `mt-3`, `px-2 py-1`, hardcoded `'#5f6368'` fallback | `card card-border card-sm` / `p-4`, `mt-4`, `p-2` (or DaisyUI `list` / `list-row`), and `CHROME_COLOR_HEX[group.color] ?? CHROME_COLOR_HEX.grey`. |
| `src/ui/ColorPicker.tsx` | Custom `relative inline-block` + `absolute` popover with `mt-1` | DaisyUI `dropdown` (`dropdown dropdown-open` when open) + `dropdown-content menu` / grid container with `mt-2`, preserving existing `useEffect` Escape/outside-click handlers and `aria-expanded` / `aria-pressed` so all existing unit tests and keyboard a11y continue working cleanly. |

**Alternative considered for `ColorPicker`**: Native HTML `<details class="dropdown">` or Popover API (`popovertarget`). Rejected because unit tests render `ColorPicker` via `renderToStaticMarkup` and assert `aria-expanded` / controlled `open` state, and `<details>` does not close on `Escape` with focus return to trigger without JS anyway. Using DaisyUI `dropdown` + `dropdown-content` + `dropdown-open` gives DaisyUI v5 positioning/styling with zero behavioral regression.

### 2. Background, AI, and i18n Fixes

- **`chromeBuiltin.ts` receiver binding**: Replace `const create = api.create; ... create({})` with `Promise.resolve().then(() => api.create({}))` so WebIDL `this === api` is preserved.
- **`router.ts` AI cancellation race**: Capture `const wasActive = activeAiDownload === download;` before clearing `activeAiDownload`, and only call `await updateSettings({ ai: { enabled: false } })` inside `catch` when `wasActive` is `true`.
- **Atomic `UPDATE_SETTINGS` diffing**: Add `updateSettingsWithPrevious(patch)` (or return `{ previous, next }` from a helper in `src/background/storage.ts`) inside `serializeMutation`. `router.ts` uses that single atomic call and removes its redundant pre-queue `getSettings()` + duplicate `validateSettingsPatch` block.
- **Tab drag between groups**: Change `changeInfo.groupId === -1` to `changeInfo.groupId !== undefined` in `src/background/lifecycle.ts`.
- **Closed-tab guards in `executor.ts`**: Extract a shared local helper `syncManagedGroup(...)` used by both `applyPlanToWindow` and `handleTabNavigation`, and wrap the ungroup cleanup loops (`applyPlanToWindow`) and tab/group mutations (`handleTabNavigation`) in `isClosedTabOrGroupError` catch blocks.
- **`FOCUS_TAB` window accuracy**: Capture `const updated = await chrome.tabs.update(request.tabId, { active: true })` and focus `updated?.windowId ?? request.windowId`.
- **Built-in `customLabel` consistency**: At the top of `getLocalizedCategoryLabel` (`src/shared/i18n/index.ts`), return `category.customLabel.trim()` when non-empty, matching `getCategoryLabel` and `normalizeCategories`.
- **Lean deduplication**:
  - Export `createSerialQueue()` from `src/background/storage.ts` and reuse in `managedGroups.ts`, `ai/cache.ts`, and `duplicates.ts`.
  - Export `isChromeGroupColor` from `src/shared/colors.ts`; share `asTabIds` and `decodePathSegment`; parse `new URL` once in `parseTabUrl`.
  - Delete `ExtensionStatus`, `'PERMISSION_DENIED'`, unused `AssignGroupColorOptions` aliases (`usedColors`, `windowColors`, `preferredColor`, `category`), `CategoryAiInput.description`, and unused `isManagedGroup`.

### 3. Before/After Screenshot Regression Workflow (EN + DE)

Extend `scripts/capture-screenshots.ts` with optional CLI flags while keeping `pnpm run screenshots` (no args) writing the 4 canonical README PNGs to `docs/screenshots/`:
- `--out <dir>`: target output directory (e.g., `.scratch/visual-regression/before` and `.scratch/visual-regression/after`).
- `--mode regression`: captures the full regression matrix for each locale in `--locales en-US,de`:
  1. `popup-<locale>.png` (340×620, light `cupcake`)
  2. `options-strategy-<locale>.png` (1200×1000, light `cupcake`)
  3. `options-strategy-narrow-<locale>.png` (768×1000, light `cupcake`)
  4. `options-naming-<locale>.png` (1200×1000, light `cupcake`)
  5. `options-domains-<locale>.png` (1200×1000, light `cupcake`, `strategy: 'category'`, seeded with 1 domain rule so table rows + form are exercised)
  6. `options-local-ai-<locale>.png` (1200×1000, light `cupcake`, `strategy: 'category'`)
  7. `options-duplicates-<locale>.png` (1200×1000, light `cupcake`)
  8. `options-grouped-tabs-<locale>.png` (1200×1000, light `cupcake`, with grouped sample tabs)
  9. `options-preferences-dark-<locale>.png` (1200×1000, dark `dim`)
- **Automated overflow assertions during regression capture**: After `document.fonts.ready` on every page/viewport/locale, evaluate:
  - `document.documentElement.scrollWidth <= document.documentElement.clientWidth`
  - Every visible button inside popup strategy selector and options sticky nav has `rect.right <= viewportWidth` and `rect.left >= 0` (no horizontal clipping).
  - Throw immediately with the failing locale/view/selector if any overflow is detected.
- **Before/After execution order in `tasks.md`**:
  1. **CP0 (Baseline)**: Build current code (`pnpm run build`), add the regression mode to `scripts/capture-screenshots.ts`, and capture `.scratch/visual-regression/before/` BEFORE editing any UI component.
  2. **CP1–CP3**: Apply background/AI/i18n fixes, lean cleanups, and UI/styling compliance fixes.
  3. **CP4 (After & Visual Comparison)**: Rebuild (`pnpm run build`), capture `.scratch/visual-regression/after/`, verify zero overflow errors across `en-US` and `de`, visually compare paired `before/` vs `after/` PNGs (checking popup 340px German buttons, options sticky header/nav, cards, spacing rhythm, dark theme contrast), and regenerate `docs/screenshots/*.png` if README shots improved.
- `.scratch/` is already gitignored (or kept untracked) so temporary `before/` and `after/` PNGs do not pollute git history.

## Risks / Trade-offs

- **Expected visual shift in spacing (`py-3` → `py-2` or `p-4`, `p-3` → `p-4`)** → Mitigated by the before/after Playwright screenshot comparison across `en-US` and `de` in both light and dark themes before finalizing.
- **German popup strategy buttons (`Unterverzeichnis`, `Basisdomain`, `Website-Kategorie`) at 340px width** → Using `px-2 py-2` instead of `px-1 py-1` reduces inner text width by 8px per button; mitigated by testing German popup at 340px with automated bounding-box overflow checks and wrapping/font-size tuning if needed (`break-words` / `hyphens-auto` or `text-xs`).
- **Unit tests asserting specific CSS class strings (`tests/unit/popup.test.ts`, `tests/unit/options-ux.test.ts`, `tests/unit/options-strategy-view.test.ts`)** → Mitigated by updating unit test assertions alongside the UI refactors and running `pnpm run test` + `pnpm run test:e2e`.
- **In-flight `popup-tab-group-management` change** → Mitigated by preserving `'GROUP_NOT_FOUND'` in `src/shared/messages.ts` and keeping `GroupedTabsSection` / `Popup` edits cleanly scoped to styling and `AGENTS.md` compliance.
