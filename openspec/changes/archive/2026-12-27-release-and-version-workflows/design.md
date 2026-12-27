# Design

## Context

See `proposal.md` for motivation and scope. Currently Tame Tabs has `.github/workflows/verify.yml` and `.github/workflows/build.yml` using `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4` (Node 22), and `pnpm install --frozen-lockfile --ignore-scripts`. Extension version is stored in `package.json` (`version`) and `public/manifest.json` (`version`), and `verify.yml` enforces version parity alongside `dist/manifest.json` having `"tabs"` and no `"host_permissions"`. `@types/node` is intentionally absent (`docs/dependencies.md`), and `scripts/node-shims.d.ts` provides minimal Node ambient types for scripts under `scripts/`.

## Goals / Non-Goals

**Goals:**
- Provide deterministic, auditable, zero-dependency Node scripts (`scripts/bump-version.ts` and `scripts/cws-publish.ts`) runnable with Node 22 (`node --experimental-strip-types`) and fully unit-testable in Vitest.
- Match the ergonomics of `notefy`'s `version-bump.yml` and `release.yml` (`workflow_dispatch`, `commit_sha`, `draft`, concurrency guard, tag uniqueness check, generated release notes) while adding Chrome Web Store API v2 upload + `DEFAULT_PUBLISH`.
- Keep CI completely keyless via Google Cloud Workload Identity Federation (zero long-lived secrets) and never log short-lived bearer tokens.

**Non-Goals:**
- Adding any new npm dependencies (`googleapis`, `google-auth-library`, `chrome-webstore-upload-cli`, etc.) — `package.json` dependencies and `pnpm-lock.yaml` stay untouched.
- Creating a brand-new Chrome Web Store item via API (CWS API requires the first version to be created once in the Developer Dashboard; subsequent versions are uploaded and published by CI).
- Supporting static Service Account JSON keys, OAuth 2.0 refresh tokens, or `STAGED_PUBLISH` in v1 of the workflow (keyless WIF + `DEFAULT_PUBLISH` only, per user decision).

## Decisions

### 1. Zero-dependency Node 22 TypeScript scripts instead of inline shell/Python or third-party CWS Actions
- **Decision:** Put the version-bump logic in `scripts/bump-version.ts` and the Chrome Web Store API v2 publisher in `scripts/cws-publish.ts`, exporting pure functions for Vitest and running them via `node --experimental-strip-types`.
- **Rationale:** Matches `scripts/capture-screenshots.ts`, avoids adding unvetted npm dependencies or third-party CWS publish actions, and makes polling, error handling, and SemVer bumping directly unit-testable.
- **Alternative considered:** Third-party Chrome Web Store publish actions or inline Python in YAML (harder to unit-test).

### 2. Keyless Google Cloud Workload Identity Federation via `google-github-actions/auth@v3`
- **Decision:** In `release.yml`'s `publish-cws` job, grant `permissions: { id-token: write, contents: read }` and run `google-github-actions/auth@v3` with:
  - `workload_identity_provider: ${{ vars.CWS_WIF_PROVIDER }}`
  - `service_account: ${{ vars.CWS_SERVICE_ACCOUNT }}`
  - `token_format: access_token`
  - `access_token_scopes: https://www.googleapis.com/auth/chromewebstore`
  - `access_token_lifetime: 300s`
  - `create_credentials_file: false`
  Then pass `${{ steps.auth.outputs.access_token }}` as `CWS_ACCESS_TOKEN` to `scripts/cws-publish.ts`.
- **Rationale:** Zero long-lived CI secrets (no JSON private key to rotate or leak), short 5-minute token TTL scoped exclusively to `chromewebstore`, restricted to `Creskendoll/tame-tabs` via GCP WIF attribute condition, and removes all cryptographic JWT signing from `scripts/cws-publish.ts`.
- **TypeScript support:** Add minimal declarations for `node:fs/promises` binary `readFile` overload, `node:url` (`fileURLToPath`), and `process.argv` to `scripts/node-shims.d.ts` so `pnpm run typecheck` stays green without `@types/node`.

### 3. Chrome Web Store API v2 Upload → Poll → Publish Flow
- **Endpoints:**
  1. **Upload:** `POST https://chromewebstore.googleapis.com/upload/v2/publishers/${publisherId}/items/${itemId}:upload`
     - Headers: `Authorization: Bearer <accessToken>`, `Content-Type: application/zip`
     - Body: raw zip bytes (`Uint8Array`)
     - Response JSON: `{ uploadState: "SUCCEEDED" | "IN_PROGRESS" | "FAILED" | ... }`
  2. **Poll (only if `uploadState === "IN_PROGRESS"`):** `GET https://chromewebstore.googleapis.com/v2/publishers/${publisherId}/items/${itemId}:fetchStatus`
     - Poll up to a configurable limit (default: 12 attempts × 5s = 60s) until `lastAsyncUploadState === "SUCCEEDED"`. Fail immediately on `"FAILED"` or timeout.
  3. **Publish:** `POST https://chromewebstore.googleapis.com/v2/publishers/${publisherId}/items/${itemId}:publish`
     - Headers: `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
     - Body: `JSON.stringify({ publishType: "DEFAULT_PUBLISH" })`
- **Ordering in `release.yml`:**
  - `prepare` (validate `commit_sha`, verify `package.json` & `public/manifest.json` share strict SemVer `X.Y.Z`, verify `refs/tags/vX.Y.Z` does not exist on `origin`).
  - `build` (needs `prepare`; checkout exact `sha`, `pnpm install --frozen-lockfile --ignore-scripts`, `lint`, `format:check`, `typecheck`, `test`, `pnpm run build:store`, verify `dist/manifest.json` has `tabs`, no `host_permissions`, and exact version match, zip `dist/` into `tame-tabs-vX.Y.Z.zip`, upload workflow artifact).
  - `release` (needs `[prepare, build]`; `permissions: { contents: write }`; download artifact, verify exactly `tame-tabs-vX.Y.Z.zip` exists, create GitHub Release via `gh release create "$TAG" "tame-tabs-${TAG}.zip" --target "$SHA" --title "Tame Tabs ${TAG}" --generate-notes` plus `--draft` when `inputs.draft == true`).
  - `publish-cws` (needs `[prepare, release]`; `if: ${{ !inputs.draft && !inputs.skip_cws }}`; `permissions: { id-token: write, contents: read }`; checkout `sha` for `scripts/cws-publish.ts`, authenticate via `google-github-actions/auth@v3` with `vars.CWS_WIF_PROVIDER` & `vars.CWS_SERVICE_ACCOUNT`, download artifact `tame-tabs-vX.Y.Z.zip`, run `node --experimental-strip-types scripts/cws-publish.ts <zipPath>` with `CWS_ACCESS_TOKEN`, `CWS_PUBLISHER_ID`, `CWS_ITEM_ID`).
- **Concurrency:** `group: release-${{ inputs.commit_sha }}`, `cancel-in-progress: false`.

### 4. `version-bump.yml` Formatting Preservation
- **Decision:** `scripts/bump-version.ts` reads `package.json` and `public/manifest.json`, validates both have identical strict `X.Y.Z` SemVer (matching `/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/`), computes the bumped version (`patch`, `minor`, `major`), updates `"version"` in both files, and `version-bump.yml` runs `pnpm run format:check` (or preserves exact indentation/trailing newline) before committing `package.json` and `public/manifest.json` as `chore(release): bump version to X.Y.Z` and pushing to `HEAD:main`.
- **Rationale:** Updating JSON via regex on the top-level `"version"` property (or `JSON.stringify(..., null, 2) + '\n'` followed by `oxfmt` check) guarantees `format:check` passes on the bumped commit in `verify.yml`.

## Risks / Trade-offs

- **GitHub Release succeeds, then CWS publish fails** (e.g., WIF variable misconfigured, item not yet created manually in dashboard, or CWS review already pending) → The GitHub Release and zip asset remain intact and downloadable; the maintainer can fix the configuration/state and re-run just the failed `publish-cws` job in GitHub Actions without re-creating the tag/release.
- **First-ever CWS upload cannot be created by API** → Document prominently in `docs/chrome-web-store.md` that the initial `1.0.0` listing must be created once in the Chrome Web Store Developer Dashboard (using the zip from a `skip_cws=true` or `draft=true` release) to obtain `CWS_ITEM_ID` before enabling automated CWS publishing.
- **Branch protection on `main` could block `version-bump.yml` direct push** → Document in `docs/chrome-web-store.md` that `version-bump.yml` uses `GITHUB_TOKEN` with `contents: write` to push directly to `main`, matching `notefy`.
- **No accidental token exposure** → `google-github-actions/auth@v3` masks `access_token` automatically in GitHub Actions logs, and `scripts/cws-publish.ts` never prints `CWS_ACCESS_TOKEN`; error messages include only HTTP status codes and sanitized API error payloads.
