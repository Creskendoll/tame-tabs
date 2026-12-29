# release-automation Specification

## Purpose

Automate SemVer version bumping across `package.json` and `public/manifest.json`, commit-targeted GitHub Release packaging with Chrome Web Store zip assets, and keyless Chrome Web Store API v2 publishing using Google Cloud Workload Identity Federation.

## Requirements

### Requirement: Manual SemVer version bump workflow
The repository SHALL provide `.github/workflows/version-bump.yml` triggered by `workflow_dispatch` with a required `bump` choice input (`patch`, `minor`, `major`). It SHALL verify `package.json` and `public/manifest.json` share the same strict `X.Y.Z` SemVer version, increment both files identically, and commit and push `chore(release): bump version to X.Y.Z` to `main`.

#### Scenario: Patch bump updates both manifests and pushes to main
- **WHEN** `version-bump.yml` is dispatched with `bump=patch` while `package.json` and `public/manifest.json` are both at `1.0.0`
- **THEN** both files are updated to `1.0.1` preserving JSON formatting
- **AND** a single commit `chore(release): bump version to 1.0.1` is pushed to `main`

#### Scenario: Minor and major bumps reset lower SemVer components
- **WHEN** `version-bump.yml` is dispatched with `bump=minor` on `1.2.3`, or `bump=major` on `1.2.3`
- **THEN** `minor` updates both files to `1.3.0` and `major` updates both files to `2.0.0`

#### Scenario: Version mismatch or non-SemVer version fails before committing
- **WHEN** `package.json` and `public/manifest.json` have different versions or a non-`X.Y.Z` version string
- **THEN** the workflow exits non-zero with a clear error message and does not commit or push

### Requirement: Commit-targeted GitHub Release workflow
The repository SHALL provide `.github/workflows/release.yml` triggered by `workflow_dispatch` with required `commit_sha` (string) and optional `draft` (boolean, default `false`) and `skip_cws` (boolean, default `false`) inputs. It SHALL validate the commit, version parity, and tag uniqueness (`vX.Y.Z`), verify and build the Chrome Web Store bundle, package `tame-tabs-vX.Y.Z.zip` with `manifest.json` at zip root, and create a GitHub Release with generated notes and the zip attached.

#### Scenario: Valid commit creates release with store zip asset
- **WHEN** `release.yml` is dispatched with a valid `commit_sha` whose `package.json` and `public/manifest.json` are both `1.0.0` and tag `v1.0.0` does not exist
- **THEN** the workflow runs `pnpm install --frozen-lockfile --ignore-scripts`, `lint`, `format:check`, `typecheck`, `test`, `pnpm run build:store`, and manifest verification (`tabs` present, `host_permissions` absent, version match)
- **AND** packages `tame-tabs-v1.0.0.zip` directly from `dist/` and creates GitHub Release `v1.0.0` titled `Tame Tabs v1.0.0` targeting the resolved full commit SHA with `tame-tabs-v1.0.0.zip` attached

#### Scenario: Existing release tag or invalid commit fails before building
- **WHEN** `release.yml` is dispatched with an unknown `commit_sha` or a commit whose `vX.Y.Z` tag already exists on `origin`
- **THEN** the `prepare` job exits non-zero and neither a GitHub Release nor a Chrome Web Store upload is performed

#### Scenario: Draft release skips Chrome Web Store publishing
- **WHEN** `release.yml` is dispatched with `draft=true`
- **THEN** the GitHub Release is created with `--draft` and the Chrome Web Store publish job is skipped

#### Scenario: Explicit skip_cws creates published GitHub Release without CWS upload
- **WHEN** `release.yml` is dispatched with `draft=false` and `skip_cws=true`
- **THEN** a non-draft GitHub Release is created with `tame-tabs-vX.Y.Z.zip` attached
- **AND** the Chrome Web Store publish job is skipped

### Requirement: Automated Chrome Web Store API v2 publishing
When `release.yml` runs with `draft=false` and `skip_cws=false`, it SHALL mint a short-lived `https://www.googleapis.com/auth/chromewebstore` access token via GitHub OIDC (`id-token: write`) and Google Cloud Workload Identity Federation (`vars.CWS_WIF_PROVIDER`, `vars.CWS_SERVICE_ACCOUNT`), upload `tame-tabs-vX.Y.Z.zip` to Chrome Web Store API v2 (`:upload`), poll `:fetchStatus` if `IN_PROGRESS`, and call `:publish` with `publishType: "DEFAULT_PUBLISH"`.

#### Scenario: Immediate upload success proceeds directly to publish
- **WHEN** `:upload` returns `uploadState: "SUCCEEDED"`
- **THEN** the publisher calls `:publish` with `{"publishType": "DEFAULT_PUBLISH"}` and exits `0`

#### Scenario: Asynchronous upload polls fetchStatus until completion
- **WHEN** `:upload` returns `uploadState: "IN_PROGRESS"`
- **THEN** the publisher polls `GET /v2/publishers/{publisherId}/items/{itemId}:fetchStatus` until `lastAsyncUploadState` becomes `"SUCCEEDED"` and then calls `:publish`
- **AND** if `lastAsyncUploadState` becomes `"FAILED"` or polling times out, the publisher fails with a non-zero exit code without calling `:publish`

#### Scenario: Missing credentials or API error fails the publish job
- **WHEN** any of `CWS_ACCESS_TOKEN`, `CWS_PUBLISHER_ID`, or `CWS_ITEM_ID` is missing, or any Chrome Web Store API call returns a non-2xx status
- **THEN** the publish job exits non-zero with a sanitized error message that does not print bearer tokens

### Requirement: Chrome Web Store CI authentication documentation
`docs/chrome-web-store.md` SHALL document keyless CI publishing setup: enabling Chrome Web Store API and IAM Service Account Credentials API in Google Cloud, creating a Service Account and GitHub OIDC Workload Identity Pool/Provider bound to the repository, linking the Service Account email in the Chrome Web Store Developer Dashboard, locating Publisher ID and Item ID, and configuring GitHub Actions Variables (`CWS_WIF_PROVIDER`, `CWS_SERVICE_ACCOUNT`, `CWS_PUBLISHER_ID`, `CWS_ITEM_ID`).

#### Scenario: Maintainer follows documentation to configure keyless CI
- **WHEN** a maintainer reads `docs/chrome-web-store.md`
- **THEN** every required Google Cloud WIF step, Chrome Web Store Developer Dashboard step, GitHub Variable name, and workflow trigger option (`version-bump.yml` and `release.yml`) is documented accurately without requiring CI secrets or exposing any local machine or organization details

### Requirement: Source-managed localized Chrome Web Store descriptions
The repository SHALL store plain-text Chrome Web Store detailed descriptions in `docs/cws-listings/<locale>.txt` for the 8 locales matching `public/_locales/` (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`). Each file SHALL mirror the 6 sections of the live English listing with one leading emoji per section title (`🗂️`, `🧹`, `🎛️`, `⌨️`, `🔒`, `💻`), include `https://github.com/Creskendoll/tame-tabs`, and stay within the 16,000-character CWS limit.

#### Scenario: Listing description files match `_locales` and format rules
- **WHEN** Vitest validates `docs/cws-listings/` against `public/_locales/`
- **THEN** the set of `<locale>.txt` basenames in `docs/cws-listings/` equals the set of directories in `public/_locales/` (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`)
- **AND** every file is non-empty, ≤ 16,000 characters, contains all 6 section title emojis (`🗂️`, `🧹`, `🎛️`, `⌨️`, `🔒`, `💻`), and contains `https://github.com/Creskendoll/tame-tabs`
- **AND** `pt_BR.txt` and `pt_PT.txt` are distinct translations adapted to Brazilian and European Portuguese respectively

#### Scenario: Release documentation explains `_locales` automation vs. Dashboard paste
- **WHEN** a maintainer reads `docs/chrome-web-store.md`
- **THEN** `docs/chrome-web-store.md` references `docs/cws-listings/` as the single source of truth for detailed store descriptions
- **AND** explicitly documents that `release.yml` automatically syncs supported languages, localized summaries (`extDescription`), and shortcut labels via `_locales/` in the uploaded zip, while detailed descriptions must be pasted into the Chrome Web Store Developer Dashboard because Chrome Web Store API v2 does not provide a store-listing mutation endpoint
