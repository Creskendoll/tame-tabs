# Tasks

## 1. CP1 — MV3 Manifest & `_locales` Internationalization

- [x] 1.1 Add `default_locale: "en"` and `__MSG_...__` placeholders (`__MSG_extDescription__`, `__MSG_cmdGroupTabsNow__`, `__MSG_cmdToggleAutoGrouping__`, `__MSG_cmdDeduplicateTabsNow__`) to `public/manifest.json` while keeping `"name": "Tame Tabs"` and `"action.default_title": "Tame Tabs"` unchanged, and create `public/_locales/{en,de,fr,tr,it,es,pt_BR,pt_PT}/messages.json` with distinct Brazilian (`abas`) and European (`separadores`) Portuguese translations and every `extDescription` ≤ 132 characters.
  - **blockedBy:** none
  - **owned paths:** `public/manifest.json`, `public/_locales/en/messages.json`, `public/_locales/de/messages.json`, `public/_locales/fr/messages.json`, `public/_locales/tr/messages.json`, `public/_locales/it/messages.json`, `public/_locales/es/messages.json`, `public/_locales/pt_BR/messages.json`, `public/_locales/pt_PT/messages.json`
  - **verify:** `pnpm run build:store && ls dist/_locales/{en,de,fr,tr,it,es,pt_BR,pt_PT}/messages.json`

- [x] 1.2 Add unit tests in `tests/unit/cws-locales.test.ts` validating `public/manifest.json` (`default_locale === "en"`, all `__MSG_...__` keys resolve across all 8 `public/_locales/*/messages.json` files, identical key sets, non-empty strings, `extDescription.message.length <= 132`, and distinct `pt_BR` vs `pt_PT` terminology), and confirm `tests/unit/smoke.test.ts` still passes.
  - **blockedBy:** 1.1
  - **owned paths:** `tests/unit/cws-locales.test.ts`
  - **verify:** `pnpm run test -- tests/unit/cws-locales.test.ts tests/unit/smoke.test.ts`

## 2. CP2 — Source-Managed Localized CWS Descriptions & Docs

- [x] 2.1 Create plain-text localized Chrome Web Store detailed descriptions in `docs/cws-listings/{en,de,fr,tr,it,es,pt_BR,pt_PT}.txt` based on the live English listing (`jmifleienklhciahlmhhohngkfbpadof`), adding one leading emoji to each of the 6 section titles only (`🗂️`, `🧹`, `🎛️`, `⌨️`, `🔒`, `💻`), preserving `https://github.com/Creskendoll/tame-tabs`, and producing distinct Brazilian and European Portuguese translations; extend `tests/unit/cws-locales.test.ts` to enforce 1:1 locale parity between `docs/cws-listings/*.txt` and `public/_locales/`, the 6 section emojis, the repo URL, distinct `pt_BR`/`pt_PT` copy, and the 16,000-character CWS limit.
  - **blockedBy:** 1.2
  - **owned paths:** `docs/cws-listings/en.txt`, `docs/cws-listings/de.txt`, `docs/cws-listings/fr.txt`, `docs/cws-listings/tr.txt`, `docs/cws-listings/it.txt`, `docs/cws-listings/es.txt`, `docs/cws-listings/pt_BR.txt`, `docs/cws-listings/pt_PT.txt`, `tests/unit/cws-locales.test.ts`
  - **verify:** `pnpm run test -- tests/unit/cws-locales.test.ts`

- [x] 2.2 Update `docs/chrome-web-store.md` to reference `docs/cws-listings/` as the single source of truth for localized store descriptions, remove the stale inline description copy, and document what `release.yml` automates via `_locales/` vs. the Developer Dashboard paste step required by Chrome Web Store API v2 limitations.
  - **blockedBy:** 2.1
  - **owned paths:** `docs/chrome-web-store.md`
  - **verify:** `pnpm run format:check`

## 3. CP3 — Full Quality Gates & Build Verification

- [x] 3.1 Run the full repository verification suite and confirm the built `dist/` extension contains `manifest.json` with `default_locale: "en"`, all 8 `_locales/*/messages.json` files, `"tabs"` permission, and no `host_permissions`.
  - **blockedBy:** 1.2, 2.2
  - **owned paths:** *(verification only, no source edits)*
  - **verify:** `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm run test && pnpm run build:store`

## Workflow follow-up

- After implementation and review, archive `cws-localized-listings` with `/openspec-archive-change` and verify the merged main specs.
- Bump version with `version-bump.yml` and publish with `release.yml` to unlock all 8 languages in the Chrome Web Store Developer Dashboard, then paste `docs/cws-listings/<locale>.txt` for each language.
