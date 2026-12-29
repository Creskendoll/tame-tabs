# Spec Delta

## MODIFIED Requirements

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
