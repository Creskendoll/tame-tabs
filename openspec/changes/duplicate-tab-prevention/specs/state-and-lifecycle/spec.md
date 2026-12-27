# state-and-lifecycle Delta Specification

## MODIFIED Requirements

### Requirement: Orthogonal extension state model
The extension SHALL maintain four strictly independent settings in `tt_settings`:
- `enabled: boolean` (default `true`)
- `autoGrouping: boolean` (default `false`)
- `autoPreventDuplicates: boolean` (default `false`)
- `strategy: 'subdirectory' | 'domain' | 'category'` (default `'subdirectory'`)

#### Scenario: Master toggle disabled blocks all grouping
- **WHEN** `enabled === false`
- **THEN** tab navigation listeners perform no grouping or duplicate-closing mutations
- **AND** manual grouping (`GROUP_NOW` / `group-tabs-now`) and manual deduplication (`DEDUPLICATE_NOW` / `deduplicate-tabs-now`) return `{ ok: false, error: { code: 'EXTENSION_DISABLED' } }` or no-op for commands
- **AND** all existing Chrome tab groups and tabs remain untouched

#### Scenario: Auto-grouping off still permits manual grouping
- **WHEN** `enabled === true` and `autoGrouping === false`
- **THEN** tab navigations do not create or modify tab groups
- **AND** invoking `GROUP_NOW` or pressing `Alt+Shift+G` groups eligible tabs in the active window using `settings.strategy`

#### Scenario: Auto-duplicate prevention is independent of auto-grouping
- **WHEN** `enabled === true`, `autoGrouping === false`, and `autoPreventDuplicates === true`
- **THEN** duplicate tab navigations are closed and focused while non-duplicate tabs are not auto-grouped

### Requirement: Keyboard shortcuts via chrome.commands
The extension SHALL register three commands in `manifest.json`:
- `group-tabs-now` (suggested default `Alt+Shift+G`): executes manual grouping on the currently focused window (if `enabled === true`).
- `toggle-auto-grouping` (suggested default `Alt+Shift+A`): toggles `settings.autoGrouping` (if `enabled === true`) and groups open windows when toggled ON.
- `deduplicate-tabs-now` (suggested default `Alt+Shift+D`): closes existing duplicate tabs across open normal windows (if `enabled === true`).

#### Scenario: Pressing toggle-auto-grouping flips persisted setting
- **WHEN** `enabled === true`, `autoGrouping === false`, and `chrome.commands.onCommand` fires `'toggle-auto-grouping'`
- **THEN** `tt_settings.autoGrouping` is updated to `true` and open windows are grouped

#### Scenario: Pressing deduplicate-tabs-now closes duplicates across open windows
- **WHEN** `enabled === true`, `autoPreventDuplicates === false`, duplicate tabs exist, and `chrome.commands.onCommand` fires `'deduplicate-tabs-now'`
- **THEN** duplicate tabs are closed across open normal windows without changing `tt_settings.autoPreventDuplicates`
