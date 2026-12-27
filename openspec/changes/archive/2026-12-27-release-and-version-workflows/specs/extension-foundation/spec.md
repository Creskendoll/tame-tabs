# extension-foundation Delta Specification

## MODIFIED Requirements

### Requirement: GitHub Actions CI/CD workflows
The repository SHALL define four workflows on `ubuntu-latest`:
1. `verify.yml` on `push`/`pull_request` (lint, format, typecheck, test, build, manifest check).
2. `build.yml` on `push` to `main` (builds `dist/` and uploads `tame-tabs.zip`).
3. `version-bump.yml` on `workflow_dispatch` (SemVer version bump).
4. `release.yml` on `workflow_dispatch` (commit-targeted GitHub Release and Chrome Web Store v2 publish).

#### Scenario: PR triggers verification without artifact upload
- **WHEN** a pull request is opened or updated
- **THEN** `verify.yml` runs with `--ignore-scripts` and validates lint, format, typecheck, tests, and the Chrome Web Store manifest
- **AND** `build.yml`, `version-bump.yml`, and `release.yml` do not run automatically on pull requests
