# Proposal

## Why

Managing open tab groups currently requires opening the full-page Advanced Settings (`Options`) view, which interrupts the user's browsing flow for quick adjustments like renaming a group, changing its color, or dissolving it. Bringing a simplified, accordion-based tab group manager directly into the extension popup lets users adjust both Tame Tabs-managed and user-created groups in place without leaving their current tab.

## What Changes

- **Popup Tab Group Management Accordion**: Add a simplified, live-updating list of the current window's tab groups directly inside the extension popup (`src/popup/App.tsx`), keeping the popup width at ~340px with a scrollable groups list container and hiding the groups section entirely when the current window has no tab groups.
  - Each group renders as a collapsed-by-default DaisyUI accordion item showing a compact interactive `ColorPicker`, group title (with compact tab count), an edit-icon toggle for inline renaming (Enter/blur commits, Escape cancels), a dirty-only Reset title button for managed groups whose title differs from `defaultTitle`, and a dissolve-group action.
  - Internal metadata such as `groupKey` (e.g., `subdir:...`), `"Tame Tabs"` badges, and `"User group"` badges are omitted from the popup to keep rows clean and uncluttered.
  - Expanding a group reveals its individual tabs (titles only, no URLs) with click-to-focus and a per-tab Ungroup button.
- **Explicit User Edits on User-Created Groups (Popup & Options)**:
  - **BREAKING (behavioral policy refinement for explicit UI actions)**: Allow direct user-initiated `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, `DISSOLVE_MANAGED_GROUP`, and `UNGROUP_TAB` requests to mutate any existing Chrome tab group (both Tame Tabs-managed and user-created) instead of rejecting user-created groups with `GROUP_NOT_MANAGED`. Missing groups return `GROUP_NOT_FOUND`.
  - Automatic grouping, `GROUP_NOW`, and settings-driven title/color refreshes remain strictly hands-off for user-created groups; explicit UI edits do not add user-created groups to `tt_managed_groups` and ungrouping a tab from a user-created group does not auto-dissolve it below `minTabsPerGroup`.
  - Update `GroupedTabsSection` in Advanced Settings (`src/options/sections/GroupedTabsSection.tsx`) to enable rename, recolor, dissolve, and per-tab ungroup controls on user-created groups while preserving its `"User group"` badge and keeping dirty-only Reset scoped to managed groups with a `defaultTitle`.
- **Shared Live Window Snapshot Hook & Localized UI Strings**: Extract the debounced, sequence-guarded `GET_WINDOW_SNAPSHOT` subscription and group action helpers into a shared React hook (`src/ui/useWindowGroups.ts`) reused by both Popup and Options, and add localized strings across all 7 UI locale catalogs (`src/shared/i18n/locales/*.json`).
- **v1 Non-Goals**: No cloud sync, no remote AI, Chrome/Chromium MV3 only; no new Chrome manifest permissions; no drag-and-drop tab reordering, group creation from scratch, or cross-window group management inside the popup.

## Capabilities

### New Capabilities

<!-- None: this change extends existing UI and lifecycle capabilities rather than introducing a separate standalone capability. -->

### Modified Capabilities

- `popup-and-options-ui`: Add simplified accordion-based tab group management to the Extension Popup (hidden when empty, ~340px width, scrollable list, edit-on-click inline rename with managed-only Reset, compact ColorPicker, dissolve group, expanded title-only tab list with focus + per-tab ungroup, no `groupKey` or `"User group"` badge), enable explicit rename/recolor/dissolve/ungroup on user-created groups in Options `GroupedTabsSection`, and share debounced/ordered live window snapshots across both UI surfaces.
- `state-and-lifecycle`: Narrow the sacred user-created group invariant to automated/bulk operations (`GROUP_NOW`, auto-grouping, and settings-driven refreshes), while allowing explicit user-initiated UI group mutations (`RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, `DISSOLVE_MANAGED_GROUP`, `UNGROUP_TAB`) on any existing live Chrome tab group serialized under `withWindowLock` without adopting user-created groups into `tt_managed_groups` or auto-dissolving them below `minTabsPerGroup`.

## Impact

- **UI**: `src/popup/App.tsx`, new `src/popup/PopupGroupsList.tsx` (or equivalent compact component), `src/ui/ColorPicker.tsx` (compact variant + viewport/stacking-safe popover positioning), new shared `src/ui/useWindowGroups.ts`, `src/options/sections/GroupedTabsSection.tsx`.
- **Background**: `src/background/router.ts` (`RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, `DISSOLVE_MANAGED_GROUP`, `UNGROUP_TAB`).
- **i18n**: All 7 locale files in `src/shared/i18n/locales/{en-US,de,fr,tr,it,es,pt}.json`.
- **Tests & Docs**: `tests/unit/router-actions.test.ts`, `tests/unit/grouped-and-category-colors.test.ts`, `tests/unit/popup.test.ts`, `tests/e2e/extension.spec.ts`, and `docs/screenshots/*.png` (if popup screenshot reflects open groups).
- **Dependencies & Permissions**: Zero new npm dependencies; zero manifest permission changes.
