# Spec Delta

## MODIFIED Requirements

### Requirement: Opt-in model download with progress and cancellation
The extension SHALL NEVER download the AI model automatically. Only on `ENABLE_AI_AND_DOWNLOAD` SHALL it mark the download active immediately before awaiting availability checks, invoke `LanguageModel.create({ monitor, signal })`, emit `0..1` download progress, support cancellation via `CANCEL_AI_DOWNLOAD` (`AbortController.abort()`), and reset `ai.enabled` to `false` on cancellation or failure (`AI_DOWNLOAD_FAILED`).

#### Scenario: User cancels mid-download
- **WHEN** a model download is in progress and the user clicks Cancel
- **THEN** the `AbortController` aborts the download, `ai.enabled` remains `false`, and the UI returns to the idle `'downloadable'` state

#### Scenario: Concurrent GET_AI_STATUS poll right after ENABLE_AI_AND_DOWNLOAD does not dismiss progress UI
- **WHEN** `ENABLE_AI_AND_DOWNLOAD` is dispatched while `getAvailability()` is still pending and `GET_AI_STATUS` is polled immediately
- **THEN** `GET_AI_STATUS` returns `{ state: 'downloading', downloadProgress: 0 }` instead of `'downloadable'`, keeping the progress bar and Cancel button visible

### Requirement: Local AI cache keyed by eTLD+1 with full CRUD UI
AI results SHALL be cached in `tt_ai_cache` keyed by lowercase `registrableDomain` (`eTLD+1`). Cache hits skip inference; users can view, override (`source: 'user-override'`), delete, or clear entries. When `UPDATE_SETTINGS` removes a custom category, matching `tt_ai_cache` entries SHALL have `categoryId` set to `null`.

#### Scenario: User overrides cached AI classification
- **WHEN** `tt_ai_cache["notion.so"]` has `{ categoryId: "reference", source: "ai" }` and the user edits it to `"productivity"` in Options
- **THEN** `tt_ai_cache["notion.so"]` updates to `{ categoryId: "productivity", source: "user-override", updatedAt: <now> }`
- **AND** subsequent `category` groupings for `notion.so` use `"productivity"` without invoking AI

#### Scenario: Deleting a custom category clears matching AI cache references
- **WHEN** `tt_ai_cache["steam.com"]` has `{ categoryId: "custom-gaming", source: "ai" }` and `UPDATE_SETTINGS` removes `custom-gaming` from `categories`
- **THEN** `tt_ai_cache["steam.com"].categoryId` is updated to `null`

## ADDED Requirements

### Requirement: Bounded AI inference timeout and non-poisoning error handling
`CategoryAiProvider.classify()` SHALL enforce a per-call timeout (default 10 seconds), propagate transient execution or timeout errors rather than returning `null`, and the grouping engine SHALL catch those errors without writing `categoryId: null` to `tt_ai_cache`. Only deliberate valid or `"none"` model responses SHALL be cached.

#### Scenario: Hung model call times out without deadlocking the window lock
- **WHEN** `LanguageModel.create()` or `session.prompt()` does not resolve within the timeout window during `GROUP_NOW`
- **THEN** `classify()` aborts and rejects with a timeout error, the tab remains ungrouped, the window lock releases, and `tt_ai_cache` is NOT populated with `null`

#### Scenario: Transient inference failure does not poison cache
- **WHEN** `session.prompt()` throws a runtime error for `unmatched.example`
- **THEN** grouping completes without throwing
- **AND** `tt_ai_cache["unmatched.example"]` is NOT written so a later pass can retry

### Requirement: Completion-gated AI classification and bounded tab title sanitization
During `tabs.onUpdated` auto-grouping under `strategy === 'category'`, the extension SHALL skip invoking Local AI for tabs still in `'loading'` status without a settled page title (waiting for `status === 'complete'`). `sanitizeTabTitle` SHALL truncate sanitized titles to at most 200 characters, and heuristic keyword matching SHALL use O(1) token set lookups for single-word keywords.

#### Scenario: Loading tab defers Local AI inference until page load completes
- **WHEN** `strategy === 'category'`, `ai.enabled === true`, and `tabs.onUpdated` fires with `changeInfo.url` while `tab.status === 'loading'`
- **THEN** Local AI is NOT invoked and `tt_ai_cache` is NOT populated until `changeInfo.status === 'complete'`

#### Scenario: Oversized tab title is bounded to 200 characters
- **WHEN** a webpage sets a 50,000-character `document.title`
- **THEN** `sanitizeTabTitle` returns at most 200 characters and classification completes without overflowing the prompt or stalling the service worker
