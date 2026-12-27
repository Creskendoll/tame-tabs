# Proposal

## Why

Tidy Tabs is ready for Chrome Web Store distribution, but releasing currently requires manually editing both `package.json` and `public/manifest.json`, zipping `dist/` locally, creating a GitHub release by hand, and manually uploading the zip in the Chrome Web Store Developer Dashboard. Automating version bumps, commit-targeted GitHub releases, and Chrome Web Store API v2 uploads/publishing makes releases repeatable, auditable, and one-click from GitHub Actions.

## What Changes

- Add `.github/workflows/version-bump.yml` (`workflow_dispatch` with `patch` / `minor` / `major` choice) that validates the current SemVer version in `package.json` and `public/manifest.json`, increments both files atomically, and commits/pushes `chore(release): bump version to X.Y.Z` to `main`.
- Add `.github/workflows/release.yml` (`workflow_dispatch` with `commit_sha`, `draft`, and `skip_cws` inputs) that checks out the exact commit, validates matching SemVer versions across `package.json` and `public/manifest.json` and ensures tag `vX.Y.Z` does not already exist, runs quality checks + `pnpm run build:store` + manifest verification, packages `tidy-tabs-vX.Y.Z.zip` (with `manifest.json` at zip root), creates a GitHub Release with generated notes and the zip asset, and—when `draft=false` and `skip_cws=false`—uploads and publishes the zip to the Chrome Web Store via API v2 (`DEFAULT_PUBLISH`).
- Add a zero-dependency Node.js script `scripts/cws-publish.ts` (executed via `node --experimental-strip-types`, matching `scripts/capture-screenshots.ts`) that takes a short-lived Google OAuth 2.0 access token minted by `google-github-actions/auth@v3` via Workload Identity Federation (`id-token: write`, zero CI secrets), uploads the zip to `chromewebstore.googleapis.com/upload/v2/...:upload`, polls `:fetchStatus` if `uploadState` is `IN_PROGRESS`, and calls `:publish` with `publishType: "DEFAULT_PUBLISH"`.
- Add unit tests for the version-bump helper logic and the Chrome Web Store API v2 client (`scripts/cws-publish.ts` upload/poll/publish state transitions, missing env vars, and sanitized error handling).
- Update `docs/chrome-web-store.md` with step-by-step Google Cloud Workload Identity Federation + Service Account + Chrome Web Store Developer Dashboard + GitHub Actions Variables setup instructions (zero secrets required) and workflow usage.
- **v1 non-goals (unchanged):** No cloud sync, no remote AI, Chrome/Chromium MV3 only; no new npm dependencies (zero changes to `package.json` dependencies or `pnpm-lock.yaml`, and no changes to `public/manifest.json` permissions or extension runtime behavior).

## Capabilities

### New Capabilities
- `release-automation`: Automated SemVer version bumping across `package.json` and `public/manifest.json`, commit-targeted GitHub Release packaging with store-ready zip assets, and keyless Chrome Web Store API v2 upload/publish via Google Cloud Workload Identity Federation.

### Modified Capabilities
- `extension-foundation`: Extend the `GitHub Actions CI/CD workflows` requirement to cover the new `version-bump.yml` and `release.yml` workflows alongside `verify.yml` and `build.yml`.

## Impact

- **New files:**
  - `.github/workflows/version-bump.yml`
  - `.github/workflows/release.yml`
  - `scripts/cws-publish.ts`
  - `scripts/bump-version.ts` (or pure exported helper so version bumping is cleanly unit-tested and called from `version-bump.yml`)
  - Unit tests under `tests/unit/` for version bump and Chrome Web Store v2 publishing
- **Updated files:**
  - `docs/chrome-web-store.md` (keyless Workload Identity Federation + GitHub Actions Variables setup and automated release instructions)
- **External systems & configuration (zero CI secrets):**
  - GitHub Repository Variables (non-secret): `CWS_WIF_PROVIDER`, `CWS_SERVICE_ACCOUNT`, `CWS_PUBLISHER_ID`, `CWS_ITEM_ID`.
  - GitHub Actions OIDC (`id-token: write`) + `google-github-actions/auth@v3` exchanging OIDC for a short-lived `https://www.googleapis.com/auth/chromewebstore` access token.
  - Chrome Web Store API v2 (`https://chromewebstore.googleapis.com`).
- **Untouched:** `package.json` dependencies, `pnpm-lock.yaml`, `public/manifest.json`, and all extension runtime code under `src/`.
