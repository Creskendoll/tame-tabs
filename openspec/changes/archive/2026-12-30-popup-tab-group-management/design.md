# Design

## Context

See `proposal.md` for motivation and scope. Today, live tab group management exists exclusively in the full-page Options view (`src/options/sections/GroupedTabsSection.tsx`), while the extension popup (`src/popup/App.tsx`, `w-[340px]`) only exposes toggles, the grouping strategy selector, and `"Group Tabs Now"`. On the background side, `src/background/router.ts` currently rejects `RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, `DISSOLVE_MANAGED_GROUP`, and `UNGROUP_TAB` with `GROUP_NOT_MANAGED` whenever `groupId` is absent from `tt_managed_groups`.

Constraints from project standards:
- DaisyUI v5 components first; Tailwind spacing on the `2 / 4 / 8 / 16 / 32 / 64` px scale (`0.5 / 1 / 2 / 4 / 8 / 16`).
- Zero new npm dependencies and zero new Chrome manifest permissions.
- All 7 UI locale files (`src/shared/i18n/locales/{en-US,de,fr,tr,it,es,pt}.json`) must keep identical key sets.

## Goals / Non-Goals

**Goals:**
- Provide a compact, uncluttered, single-open accordion list of current-window tab groups inside the ~340px popup (hidden when zero groups exist).
- Reuse live window snapshot fetching, Chrome event subscriptions, debouncing, and monotonic sequence guarding across Popup and Options via a single shared hook.
- Allow explicit user-initiated rename, recolor, dissolve, and per-tab ungroup on both managed and user-created Chrome tab groups while keeping automated grouping, `GROUP_NOW`, and settings-driven refreshes strictly hands-off for user-created groups.
- Keep `ColorPicker` popovers unclipped inside scrollable containers and DaisyUI `collapse` stacking contexts.

**Non-Goals:**
- Renaming existing runtime message types (`RENAME_MANAGED_GROUP`, `RECOLOR_MANAGED_GROUP`, `DISSOLVE_MANAGED_GROUP`, `UNGROUP_TAB`) — keep existing wire contract names for compatibility.
- Drag-and-drop tab reordering, creating new groups from scratch, or managing groups in other browser windows from the popup.
- Displaying internal `groupKey` values (e.g. `subdir:...`), tab URLs, or `"User group"` / `"Tame Tabs"` badges in the popup.

## Decisions

### 1. Explicit UI Mutations on Both Managed and User-Created Groups in `src/background/router.ts`

Keep the existing `BackgroundRequest` union unchanged and resolve target groups with a shared `findLiveGroup(groupId: number)` helper using `chrome.tabGroups.query({})` (already supported in Chrome MV3 and all unit test mocks without requiring `chrome.tabGroups.get`):

- **`RENAME_MANAGED_GROUP`**:
  - Check `getManagedRecord(groupId)`.
  - If managed: acquire `withWindowLock(record.windowId)`, re-read `current = await getManagedRecord(groupId)` (if removed concurrently, fall back to `findLiveGroup(groupId)` or return `GROUP_NOT_FOUND`), compute/preserve `defaultTitle`, call `chrome.tabGroups.update(groupId, { title })`, and update `tt_managed_groups` (`defaultTitle`, `customTitle: title !== defaultTitle`).
  - If not managed: look up `live = await findLiveGroup(groupId)`. If absent, return `GROUP_NOT_FOUND`. Acquire `withWindowLock(live.windowId)`, verify the group still exists (else `GROUP_NOT_FOUND`), and call `chrome.tabGroups.update(groupId, { title })` without writing to `tt_managed_groups`.
- **`RECOLOR_MANAGED_GROUP`**:
  - Validate `request.color` against `CHROME_GROUP_COLORS` first (`INVALID_SETTINGS` if invalid).
  - Managed path: lock on `record.windowId`, update Chrome group color, persist `customColor: true`.
  - User-created path: look up `live = await findLiveGroup(groupId)` (`GROUP_NOT_FOUND` if missing), lock on `live.windowId`, update Chrome group color, do NOT write to `tt_managed_groups`.
- **`DISSOLVE_MANAGED_GROUP`**:
  - Managed path: lock on `record.windowId`, query tabs with `{ groupId }`, ungroup all tab IDs, remove from `tt_managed_groups`, and run `refreshWindowManagedTitlesLocked` if `settings.enabled && shouldRefreshTitlesAfterRemoval(...)`.
  - User-created path: look up `live = await findLiveGroup(groupId)` (`GROUP_NOT_FOUND` if missing), lock on `live.windowId`, query tabs with `{ groupId }`, ungroup all tab IDs if non-empty, do NOT touch `tt_managed_groups`.
- **`UNGROUP_TAB`**:
  - Fetch tab via `chrome.tabs.get(tabId)` (`TAB_NOT_FOUND` if missing). If `(tab.groupId ?? -1) < 0`, return `{ ok: true, data: null }`.
  - Lock on `tab.windowId ?? record?.windowId`, call `chrome.tabs.ungroup(request.tabId)`.
  - Run `dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup, [groupId])` **only** when `groupId` is tracked in `tt_managed_groups`. User-created groups are never auto-dissolved when dropping below `minTabsPerGroup`.

**Alternative considered:** Adding new `RENAME_GROUP` / `RECOLOR_GROUP` / `DISSOLVE_GROUP` message types alongside the existing `*_MANAGED_GROUP` ones. Rejected because both Popup and Options now allow explicit edits on all groups; keeping one set of message types avoids duplicate handlers and keeps existing callers and specs concise.

### 2. Shared Live Snapshot Hook (`src/ui/useWindowGroups.ts`)

Extract the snapshot lifecycle currently embedded in `src/options/sections/GroupedTabsSection.tsx` into `src/ui/useWindowGroups.ts`:
- Exports `normalizeGroupTitle`, `shouldShowReset`, `shouldRefreshForTabUpdate`, and `useWindowGroups(options?: { initialSnapshot?: WindowGroupSnapshot })`.
- Returns `{ snapshot, loading, error, setError, refresh, runAction }`.
- Subscribes to `chrome.tabs.onUpdated` (filtered via `shouldRefreshForTabUpdate`), `chrome.tabs.onRemoved`, `chrome.tabGroups.onUpdated`, `chrome.tabGroups.onRemoved`, and `chrome.tabGroups.onCreated` with a 150ms debounce and monotonic `requestSeq` guard so stale responses never overwrite newer state.
- `src/popup/App.tsx` calls `useWindowGroups()` once, passes `snapshot`, `runAction`, and `refresh` down to `PopupGroupsList`, and invokes `void refresh()` immediately after a successful `GROUP_NOW` response so newly created groups appear right away.
- `GroupedTabsSection` consumes `useWindowGroups({ initialSnapshot })` and keeps its existing draft-buffered always-visible title inputs and unmount/blur flush behavior.

### 3. Popup Accordion Layout & DaisyUI 5 Markup (`src/popup/PopupGroupsList.tsx`)

- **Placement & Visibility**: Rendered inside `src/popup/App.tsx` below the `"Group Tabs Now"` button (and any alerts). When `!snapshot || snapshot.groups.length === 0`, `PopupGroupsList` returns `null` so the popup stays compact when there are no groups.
- **Container**: A labeled section (`popup.tabGroups`) with a vertically scrollable list (`max-h-72 overflow-y-auto space-y-2`) inside the existing `w-[340px]` popup.
- **DaisyUI `collapse` with React-controlled state**:
  - Each group renders `<div className={`collapse border border-base-300 bg-base-100 ${expanded ? 'collapse-open' : 'collapse-close'}`}>`.
  - Why React-controlled `collapse-open` / `collapse-close` instead of `<input type="radio">`? DaisyUI's radio input overlays `.collapse-title` at `z-index: 1`, which intercepts clicks on sibling interactive buttons (`ColorPicker`, edit, reset, dissolve) and cannot toggle the active item back to closed. Controlling `expandedGroupId: number | null` in React preserves single-open accordion behavior, allows toggling closed, and gives every header control clean keyboard/mouse focus.
  - **Header row** (`.collapse-title` with compact padding `p-2 min-h-0 flex items-center gap-1`):
    1. Compact `ColorPicker` (`compact={true}`) on the left.
    2. When NOT editing: a `<button type="button" aria-expanded={expanded}>` taking `flex-1 min-w-0 flex items-center gap-1 text-left` displaying a chevron icon (rotates when expanded), truncated group title (`group.title || t('grouped.untitledGroup')`), and compact tab count (`badge badge-ghost badge-xs shrink-0`).
    3. When editing (`editingGroupId === group.groupId`): an auto-focused `<input type="text" className="input input-bordered input-xs flex-1 min-w-0" aria-label={t('grouped.groupTitleAria')} />`. `Enter` commits; `Escape` sets a ref flag and cancels without committing on blur; blur commits trimmed non-empty text (skipping `RENAME_MANAGED_GROUP` if unchanged) or reverts if blank.
    4. Action buttons (`shrink-0 flex items-center gap-1`):
       - Edit button (`btn btn-ghost btn-xs btn-square`, pencil SVG, `aria-label` + `title` via `grouped.renameGroupAria`) — hidden while editing that group.
       - Reset button (`btn btn-ghost btn-xs btn-square`, undo/reset SVG, `aria-label` + `title` via `grouped.resetTitleAria`) — rendered only when `group.managedByTameTabs && shouldShowReset(group.title, group.defaultTitle)`.
       - Dissolve button (`btn btn-ghost btn-xs btn-square text-error`, ungroup/X SVG, `aria-label` + `title` via `grouped.dissolveGroupAria`).
  - **Expanded body** (`.collapse-content` with `px-2 pb-2 pt-0`):
    - Renders `<ul>` of `group.tabs` (`space-y-1`).
    - Each row displays a focus button (`flex-1 min-w-0 truncate text-left text-xs`, `title={tab.url}`, showing `tab.title || tab.url || t('grouped.tabFallback', { id: tab.tabId })` with NO visible URL span) and a compact per-tab Ungroup icon/text button (`btn btn-ghost btn-xs`, `aria-label={t('grouped.ungroupTabAria', ...)}`).
    - Clicking focus sends `FOCUS_TAB` with `{ tabId: tab.tabId, windowId: snapshot.windowId }`; clicking ungroup sends `UNGROUP_TAB` with `{ tabId: tab.tabId }`.
- **Spacing scale**: All new spacing in `PopupGroupsList.tsx` and updated controls strictly uses `2 / 4 / 8 / 16 / 32 / 64` px (`0.5 / 1 / 2 / 4 / 8 / 16` Tailwind units).

### 4. Compact & Viewport-Safe `ColorPicker` (`src/ui/ColorPicker.tsx`)

- Add `compact?: boolean` (default `false`) to `ColorPickerProps`.
  - Default (`compact: false`, used in Options): retains existing `btn btn-outline btn-sm gap-2` trigger with swatch + caret.
  - Compact (`compact: true`, used in Popup): renders `btn btn-ghost btn-xs btn-square` with a `h-4 w-4 rounded-full border border-base-300` swatch and no caret.
- **Stacking/clipping fix**: DaisyUI `.collapse` applies `isolation: isolate` per item and the popup list uses `overflow-y-auto`, which clips or occludes `position: absolute` popovers. When `open === true`, compute viewport coordinates from `triggerRef.current.getBoundingClientRect()` (falling back safely to `absolute top-full left-0` in non-DOM/SSR environments where rects are zero) and render `ColorPickerPalette` with `position: fixed; z-index: 50`, flipping above the trigger if `rect.bottom + paletteHeight > window.innerHeight` and clamping `left` inside `[8, window.innerWidth - paletteWidth - 8]`. Close the palette on `scroll` (capture phase), `resize`, outside `mousedown`, or `Escape`.

### 5. Options `GroupedTabsSection.tsx` Consistency

- Remove the `managed ? ... : ...` read-only gate for `ColorPicker`, title `<input>`, `"Dissolve group"` button, and per-tab `"Ungroup"` buttons so user-created groups are editable in Options too.
- Keep the `"User group"` badge (`!managed`) in Options so users can still distinguish manual groups in the detailed view.
- Keep the `"Reset"` title button gated on `managed && shouldShowReset(displayedTitle, group.defaultTitle)`.

### 6. Localization Keys (`src/shared/i18n/locales/*.json`)

Add the following keys across all 7 locale files (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`):
- `popup.tabGroups`: `"Tab groups"`
- `grouped.renameGroupAria`: `"Rename group {title}"`
- `grouped.resetTitleAria`: `"Reset title to {title}"`
- `grouped.expandGroupAria`: `"Show tabs in {title}"`
- `grouped.collapseGroupAria`: `"Hide tabs in {title}"`
- `grouped.ungroupTabAria`: `"Ungroup {title}"`
- `grouped.dissolveGroupAria`: `"Dissolve group {title}"`

## Risks / Trade-offs

- **ColorPicker clipping inside scrollable popup / DaisyUI `collapse` stacking contexts** → Render palette with viewport-clamped `position: fixed` anchored to `triggerRef.getBoundingClientRect()`, flipping above when near the bottom edge, and closing on scroll.
- **Row crowding at 340px width when Reset button is visible alongside Edit and Dissolve** → Use compact `btn-xs btn-square` icon triggers (`24px` each), `gap-1`, and `flex-1 min-w-0 truncate` on the title button; during inline editing hide the edit icon so the input gets maximum width.
- **Updating explicit-mutation policy could weaken automated user-group protection if conflated** → Keep `tt_managed_groups` writes exclusively inside grouping executor flows (`applyPlanToWindow` / `handleTabNavigated` / `registerManagedGroup`); router handlers only update `tt_managed_groups` when a record already exists, and all automated sacred-user-group tests remain unchanged.
- **Existing unit tests assert `GROUP_NOT_MANAGED` and read-only user groups** → Update `tests/unit/router-actions.test.ts` and `tests/unit/grouped-and-category-colors.test.ts` to cover the new explicit-edit behavior plus `GROUP_NOT_FOUND` error handling.
