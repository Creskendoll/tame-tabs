# local-ai Specification

## Purpose
Define the local AI categorization provider interface, Chrome Built-in AI (`LanguageModel`) integration, eligibility detection, opt-in model download lifecycle, and `eTLD+1` local cache management.

## Requirements

### Requirement: Extensible CategoryAiProvider interface
All AI categorization calls SHALL go through `CategoryAiProvider` (`src/background/ai/provider.ts`) exposing:
- `getAvailability(): Promise<AiAvailabilityStatus>`
- `ensureModelReady(onProgress: (progress: number) => void, signal?: AbortSignal): Promise<void>`
- `classify(input: { domain: string; title: string; description?: string; categories: Array<{ id: string; label: string }> }): Promise<string | null>`

#### Scenario: Future providers plug in without modifying grouping engine
- **WHEN** the grouping engine invokes AI categorization
- **THEN** it depends only on `CategoryAiProvider` and never references `globalThis.LanguageModel` directly

### Requirement: Disabled by default with explicit eligibility detection
`tt_settings.ai.enabled` SHALL default to `false`. `ChromeBuiltinAiProvider.getAvailability()` SHALL probe Chrome's `LanguageModel.availability()` API and map results to `'available'`, `'downloadable'`, `'downloading'` (with progress), or `'unavailable'` (with a human-readable `reason`).

#### Scenario: Ineligible browser/hardware disables toggle with clear explanation
- **WHEN** `LanguageModel` is undefined or `LanguageModel.availability()` returns `'unavailable'`
- **THEN** the Local AI toggle in Options is disabled
- **AND** the UI renders the localized explanation of why Chrome Built-in AI is unavailable (Chrome version / hardware / flags requirements)

### Requirement: Opt-in model download with progress and cancellation
The extension SHALL NEVER download the AI model automatically. Only on `ENABLE_AI_AND_DOWNLOAD` SHALL it mark the download active before awaiting availability checks, invoke `LanguageModel.create({ monitor, signal })`, emit `0..1` progress, support `CANCEL_AI_DOWNLOAD` (`AbortController.abort()`), and reset `ai.enabled` to `false` on cancellation or failure (`AI_DOWNLOAD_FAILED`) only while that download remains active.

#### Scenario: User cancels mid-download
- **WHEN** a model download is in progress and the user clicks Cancel
- **THEN** the `AbortController` aborts the download, `ai.enabled` remains `false`, and the UI returns to the idle `'downloadable'` state

#### Scenario: Concurrent GET_AI_STATUS poll right after ENABLE_AI_AND_DOWNLOAD does not dismiss progress UI
- **WHEN** `ENABLE_AI_AND_DOWNLOAD` is dispatched while `getAvailability()` is still pending and `GET_AI_STATUS` is polled immediately
- **THEN** `GET_AI_STATUS` returns `{ state: 'downloading', downloadProgress: 0 }` instead of `'downloadable'`, keeping the progress bar and Cancel button visible

#### Scenario: Cancelled download does not overwrite a subsequent AI re-enable
- **WHEN** download #1 is cancelled via `CANCEL_AI_DOWNLOAD` and the user immediately re-enables Local AI (`ENABLE_AI_AND_DOWNLOAD` #2 succeeds and sets `ai.enabled: true`) before download #1's rejection handler finishes
- **THEN** download #1's catch block observes it is no longer the active download and does NOT write `ai.enabled: false`

### Requirement: Constrained JSON/ID output validation
When `classify()` invokes the local `LanguageModel`, it SHALL invoke `api.create(...)` with `api` bound as `this` (never as a detached function reference that triggers WebIDL `TypeError: Illegal invocation` in Chrome), pass the exact list of valid category IDs, and validate that the returned ID exists in the provided `categories` list; any invalid, hallucinated, or `"none"` response SHALL resolve to `null`.

#### Scenario: Hallucinated category ID is safely ignored
- **WHEN** the local model responds with `"crypto-trading"` which is not in `categories`
- **THEN** `classify()` returns `null` and does not throw

#### Scenario: Prompt API session creation preserves WebIDL receiver binding
- **WHEN** `ChromeBuiltinAiProvider.classify()` calls `api.create({})` on a `LanguageModel` API object whose `create` method enforces `this === api`
- **THEN** `this` inside `create` is `api`, the session is created without `Illegal invocation`, and classification resolves normally

### Requirement: Local AI cache keyed by eTLD+1 with full CRUD UI
AI results SHALL be cached in `tt_ai_cache` keyed by lowercase `registrableDomain` (`eTLD+1`). Cache hits skip inference; users can view, override (`source: 'user-override'`), delete, or clear entries. When `UPDATE_SETTINGS` removes a custom category, matching `tt_ai_cache` entries SHALL have `categoryId` set to `null`.

#### Scenario: User overrides cached AI classification
- **WHEN** `tt_ai_cache["notion.so"]` has `{ categoryId: "reference", source: "ai" }` and the user edits it to `"productivity"` in Options
- **THEN** `tt_ai_cache["notion.so"]` updates to `{ categoryId: "productivity", source: "user-override", updatedAt: <now> }`
- **AND** subsequent `category` groupings for `notion.so` use `"productivity"` without invoking AI

#### Scenario: Deleting a custom category clears matching AI cache references
- **WHEN** `tt_ai_cache["steam.com"]` has `{ categoryId: "custom-gaming", source: "ai" }` and `UPDATE_SETTINGS` removes `custom-gaming` from `categories`
- **THEN** `tt_ai_cache["steam.com"].categoryId` is updated to `null`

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
