# Chrome Web Store Release Guide

Internal checklist and store-listing copy for publishing Tame Tabs on the Chrome Web Store.

## 1. Store Listing Copy

- **Name (≤ 75 chars, recommended ≤ 45):** Localized via `public/_locales/<locale>/messages.json` (`extName`). English: `Tame Tabs — Tame the chaos, keep your flow` (`action.default_title` stays `Tame Tabs`).
- **Summary (≤ 132 chars):** Localized via `public/_locales/<locale>/messages.json` (`extDescription`). English: `Auto-group your tabs, prevent duplicates, and keep everything in order.`
- **Category:** Productivity
- **Primary language:** English (United States)
- **Privacy Policy URL:** `https://github.com/Creskendoll/tame-tabs/blob/main/PRIVACY.md`
- **Homepage / Support URL:** `https://github.com/Creskendoll/tame-tabs`

### Detailed Description

`docs/cws-listings/` is the single source of truth for the Chrome Web Store detailed descriptions in all 8 supported locales:

| Locale | File |
| --- | --- |
| `en` | `docs/cws-listings/en.txt` |
| `de` | `docs/cws-listings/de.txt` |
| `fr` | `docs/cws-listings/fr.txt` |
| `tr` | `docs/cws-listings/tr.txt` |
| `it` | `docs/cws-listings/it.txt` |
| `es` | `docs/cws-listings/es.txt` |
| `pt_BR` | `docs/cws-listings/pt_BR.txt` |
| `pt_PT` | `docs/cws-listings/pt_PT.txt` |

Copy a listing into the **Detailed description** field of the Chrome Web Store Developer Dashboard with:

```bash
pbcopy < docs/cws-listings/de.txt
```

Each file is plain text matching the 6-section layout of the live English listing (`jmifleienklhciahlmhhohngkfbpadof`) with one leading emoji on each section title (`🗂️`, `🧹`, `🎛️`, `⌨️`, `🔒`, `💻`), preserving `https://github.com/Creskendoll/tame-tabs`. Vitest checks locale parity with `public/_locales/`, the 6 emojis, distinct `pt_BR`/`pt_PT` copy, and the 16,000-character Web Store limit.

### What `release.yml` automates vs. Developer Dashboard paste

- **Automated by `release.yml` via `public/_locales/`:** The build copies `public/manifest.json` and all 8 `public/_locales/<locale>/messages.json` catalogs into `tame-tabs-vX.Y.Z.zip`. Uploading a release containing these files automatically syncs the supported languages, localized extension names (`extName`), localized extension summaries (`extDescription`), and localized keyboard shortcut descriptions (`cmdGroupTabsNow`, `cmdToggleAutoGrouping`, `cmdDeduplicateTabsNow`) to the Chrome Web Store, and unlocks those languages in the Developer Dashboard's Store listing dropdown.
- **Manual Developer Dashboard step:** Chrome Web Store API v2 has no endpoint to update Store Listing detailed descriptions (or other listing-text fields). After a release that unlocks a locale, open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) → **Store listing**, select each language (`en`, `de`, `fr`, `tr`, `it`, `es`, `pt_BR`, `pt_PT`), paste the corresponding `docs/cws-listings/<locale>.txt` into the detailed description, and save/submit.

## 2. Privacy Practices & Permission Justifications

- **Single purpose:** Automatically or manually organize open browser tabs into Chrome Tab Groups and prevent duplicate tabs.
- **Data collection:** None. Check *"This extension does not collect or use user data"* in the CWS Privacy Practices tab.
- **Permission justifications:**
  - **`tabs`**: Needed to inspect open tab URLs and titles locally so Tame Tabs can group related tabs by domain, subdirectory, or category, and detect/focus duplicate tabs across open windows.
  - **`tabGroups`**: Needed to create, rename, recolor, query, and ungroup Chrome Tab Groups.
  - **`storage`**: Needed to persist user settings, custom categories, domain rules, managed group metadata, and the optional on-device AI classification cache in `chrome.storage.local`.
- **Host permissions:** None.
- **Remote code:** None (all JavaScript and CSS are bundled in the extension package).

## 3. Packaging & Release Checklist

1. Ensure `public/manifest.json` and `package.json` have the same strict `X.Y.Z` version (e.g., `1.0.0`). Use `.github/workflows/version-bump.yml` to bump both files together.
2. Build the Web Store bundle:
   ```bash
   pnpm run build:store
   ```
   Or let `.github/workflows/release.yml` build `tame-tabs-vX.Y.Z.zip` for a specific commit.
3. Verify `dist/manifest.json`:
   - `"default_locale"` is `"en"` and `dist/_locales/<locale>/messages.json` exists for all 8 locales.
   - `"permissions"` includes `"tabs"` and `"host_permissions"` is absent.
   - `"version"` matches `package.json`.
4. Package `dist/` without a top-level wrapper folder (so `manifest.json` is at the zip root):
   ```bash
   (cd dist && zip -r ../tame-tabs-v1.0.0.zip .)
   ```
5. Store assets:
   - Store icon: `public/icons/icon-128.png` (128×128).
   - Screenshots: `docs/screenshots/*.png` (resize/pad to 1280×800 or 640×400 if required by CWS).
6. Create the initial `1.0.0` listing once in the Chrome Web Store Developer Dashboard (upload the `tame-tabs-v1.0.0.zip` from a draft release, a `skip_cws=true` release, or a manual build) and submit it for review. After that first item exists, subsequent versions can be uploaded and published by `.github/workflows/release.yml`.

## 4. Automated Version Bumps and Releases

### `version-bump.yml`

`.github/workflows/version-bump.yml` is dispatched manually from **Actions → Version Bump → Run workflow** with a required `bump` choice of `patch`, `minor`, or `major`.

It checks out `main`, installs dependencies with `pnpm install --frozen-lockfile --ignore-scripts`, runs `node --experimental-strip-types scripts/bump-version.ts "${{ inputs.bump }}"`, verifies formatting with `pnpm run format:check`, and commits `package.json` and `public/manifest.json` with:

```text
chore(release): bump version to X.Y.Z
```

The commit is pushed to `main` as `HEAD:main` using the workflow's `GITHUB_TOKEN` (`permissions: contents: write`). If `package.json` and `public/manifest.json` have different versions or either version is not strict `X.Y.Z` SemVer, the script exits non-zero before any commit or push. Because the workflow pushes directly to `main`, branch protection rules must allow GitHub Actions to push (or the workflow must be run by a maintainer who can bypass the rule).

### `release.yml`

`.github/workflows/release.yml` is dispatched manually from **Actions → Release → Run workflow** with:

| Input | Required | Default | Description |
| --- | --- | --- | --- |
| `commit_sha` | Yes | — | Commit SHA to release. |
| `draft` | No | `false` | Create a draft GitHub Release and skip Chrome Web Store publishing. |
| `skip_cws` | No | `false` | Create the GitHub Release without uploading or publishing to the Chrome Web Store. |

The workflow uses concurrency group `release-${{ inputs.commit_sha }}` with `cancel-in-progress: false` and runs four jobs:

1. **`prepare`** — checks out the exact commit, validates `commit_sha`, verifies `package.json` and `public/manifest.json` share the same strict `X.Y.Z` version, and rejects the run if tag `vX.Y.Z` already exists on `origin`.
2. **`build`** — runs `pnpm install --frozen-lockfile --ignore-scripts`, `lint`, `format:check`, `typecheck`, `test`, `pnpm run build:store`, verifies `dist/manifest.json` contains `tabs`, has no `host_permissions`, and matches the resolved version, then packages `dist/` into `tame-tabs-vX.Y.Z.zip` with `manifest.json` at the zip root and uploads it as a workflow artifact.
3. **`release`** — downloads the artifact, verifies exactly `tame-tabs-vX.Y.Z.zip` is present, and creates GitHub Release `vX.Y.Z` titled `Tame Tabs vX.Y.Z` targeting the resolved full commit SHA with generated notes and the zip attached. When `draft=true`, the release is created with `--draft` and the Chrome Web Store job is skipped.
4. **`publish-cws`** — runs only when `draft=false` and `skip_cws=false`. It checks out the released commit, downloads the zip, authenticates to Google Cloud with Workload Identity Federation (`id-token: write`), and runs `node --experimental-strip-types scripts/cws-publish.ts "tame-tabs-vX.Y.Z.zip"` with a short-lived `chromewebstore` access token. The script uploads the zip via Chrome Web Store API v2 (`:upload`), polls `:fetchStatus` while the upload state is `IN_PROGRESS`, and calls `:publish` with `publishType: "DEFAULT_PUBLISH"`. If the Chrome Web Store step fails after the GitHub Release is created, fix the configuration or Chrome Web Store state and re-run just the failed `publish-cws` job; the tag, release, and zip asset remain intact.

## 5. Keyless CI Publishing Setup

No GitHub Actions secrets are required. `release.yml` exchanges the GitHub OIDC token for a short-lived Google OAuth access token scoped to `https://www.googleapis.com/auth/chromewebstore` (300s lifetime), then calls Chrome Web Store API v2.

### Step 1: Enable Google Cloud APIs

In the Google Cloud project used for publishing, enable:

- **Chrome Web Store API** (`chromewebstore.googleapis.com`)
- **IAM Service Account Credentials API** (`iamcredentials.googleapis.com`)

You can enable them in the Google Cloud Console under **APIs & Services → Library**, or with:

```bash
gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com
```

### Step 2: Create a Service Account

Create a dedicated Service Account in that project (for example, `tame-tabs-cws-publisher`). No long-lived key or JSON credentials file is needed.

Note the Service Account email (`NAME@PROJECT_ID.iam.gserviceaccount.com`) for the next steps.

### Step 3: Create a Workload Identity Pool and GitHub OIDC Provider

In **IAM & Admin → Workload Identity Federation**:

1. Create a Workload Identity Pool (for example, `github-actions`).
2. Add an OpenID Connect (OIDC) provider for GitHub Actions (for example, `github`) with:
   - **Issuer URL:** `https://token.actions.githubusercontent.com`
   - **Attribute mapping:**
     - `google.subject = assertion.sub`
     - `attribute.actor = assertion.actor`
     - `attribute.repository = assertion.repository`
   - **Attribute condition:** `assertion.repository == "Creskendoll/tame-tabs"`
3. Grant the Service Account the Workload Identity User role (`roles/iam.workloadIdentityUser`) to the repository's principal set:

```bash
gcloud iam service-accounts add-iam-policy-binding SERVICE_ACCOUNT_EMAIL \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/attribute.repository/Creskendoll/tame-tabs"
```

Record the full provider resource name:

```text
projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID
```

### Step 4: Link the Service Account in the Chrome Web Store Developer Dashboard

1. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) and go to the **Account** page.
2. Add the Service Account email under the service account settings and save.
3. Copy the **Publisher ID** shown on the Account page.
4. Create the initial `1.0.0` item once in the Developer Dashboard by uploading a zip built from `release.yml` with `draft=true` or `skip_cws=true` (or an equivalent manual build), then copy the item's **Item ID** from the dashboard or item details. The Chrome Web Store API cannot create a brand-new item, so this first item must exist before automated uploads can succeed.

### Step 5: Configure GitHub Actions Variables

In **Settings → Secrets and variables → Actions → Variables** (repository variables, not secrets), add:

| Variable | Value |
| --- | --- |
| `CWS_WIF_PROVIDER` | `projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID` |
| `CWS_SERVICE_ACCOUNT` | Service Account email |
| `CWS_PUBLISHER_ID` | Chrome Web Store Publisher ID |
| `CWS_ITEM_ID` | Chrome Web Store Item ID |

The `publish-cws` job reads these variables automatically; `google-github-actions/auth@v3` masks the short-lived access token in workflow logs, and `scripts/cws-publish.ts` never prints it.

### Step 6: Trigger the Workflows

1. Run **Actions → Version Bump → Run workflow** with `patch`, `minor`, or `major`, then wait for the version commit to land on `main`.
2. Run **Actions → Release → Run workflow** with the commit SHA to release.
   - Use `draft=true` for a draft GitHub Release and no Chrome Web Store upload.
   - Use `skip_cws=true` to create a published GitHub Release without Chrome Web Store upload/publish (for example, for the initial `1.0.0` item).
   - Use `draft=false` and `skip_cws=false` for a full release that creates the GitHub Release and uploads/publishes to the Chrome Web Store.
