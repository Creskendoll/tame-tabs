# Spec Delta

## ADDED Requirements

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
