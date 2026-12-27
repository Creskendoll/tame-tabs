# Design

## Context

See `proposal.md` for motivation and scope. Both `src/popup/main.tsx` and `src/options/main.tsx` import `src/ui/styles.css` (Tailwind CSS v4 + DaisyUI v5). Tidy Tabs is a 100% local MV3 extension (`PRIVACY.md` guarantees zero external network requests), and `docs/dependencies.md` restricts npm dependencies to the vetted allowlist.

## Goals / Non-Goals

**Goals:**
- Unify popup toggle switch appearance (`toggle-primary`) and remove visual `"Enabled"`/`"ON"`/`"OFF"` clutter while keeping keyboard/screen-reader accessibility and hover state tooltips.
- Add the Tidy Tabs SVG logo to the popup header (loaded and loading states).
- Rename `"Strategy"` to `"Grouping strategy"` in the popup across all 7 locales.
- Apply **Comfortaa** globally across Popup and Options using self-hosted WOFF2 variable font assets with zero runtime network calls and zero new npm dependencies.

**Non-Goals:**
- Changing Options page toggle labels or layout outside the global font update.
- Adding external font CDN `<link>` tags or adding `@fontsource/*` npm packages.
- Modifying `public/manifest.json`, `package.json`, `pnpm-lock.yaml`, or background service worker behavior.

## Decisions

### 1. Self-hosted Comfortaa variable WOFF2 in `src/ui/fonts/`
- **Decision:** Bundle two variable WOFF2 files (SIL Open Font License 1.1, weights `300 700`) directly in `src/ui/fonts/`:
  - `src/ui/fonts/comfortaa-latin.woff2` (source: `https://fonts.gstatic.com/s/comfortaa/v47/1Ptsg8LJRfWJmhDAuUs4TYFqL_KWxQ.woff2`, `unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD`)
  - `src/ui/fonts/comfortaa-latin-ext.woff2` (source: `https://fonts.gstatic.com/s/comfortaa/v47/1Ptsg8LJRfWJmhDAuUs4Q4FqL_KWxWMT.woff2`, `unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF`)
- **Why both `latin` and `latin-ext`:** Tidy Tabs ships 7 locales including Turkish (`ğ, ı, İ, ş`), German, French, Spanish, Italian, and Portuguese; `latin-ext` ensures complete diacritic glyph coverage without fallback font mismatches.
- **CSS wiring in `src/ui/styles.css`:**
  - Declare `@font-face` rules for `Comfortaa` referencing `./fonts/comfortaa-latin-ext.woff2` and `./fonts/comfortaa-latin.woff2` with `font-weight: 300 700; font-style: normal; font-display: swap;`. Vite resolves relative URLs in `src/ui/styles.css` into hashed files under `dist/assets/` for both Popup and Options.
  - Override Tailwind v4's `--font-sans` in `@theme` and set `html, body { font-family: 'Comfortaa', ui-sans-serif, system-ui, sans-serif; }` so every element across Popup and Options uses Comfortaa.
- **Alternatives considered:**
  - Google Fonts `<link>` in HTML: rejected — violates offline/zero-network privacy guarantees in `PRIVACY.md` and risks MV3 CSP issues.
  - `@fontsource/comfortaa` npm package: rejected — unnecessary dependency outside `docs/dependencies.md` allowlist when two small WOFF2 files suffice.

### 2. Popup toggles: primary color, zero visible state text, accessible tooltips
- **Decision:** In `src/popup/App.tsx`:
  - Give all three `<input type="checkbox">` toggles `className="toggle toggle-primary toggle-sm"`.
  - Remove the `<span className="text-sm font-semibold">...</span>` status text next to each switch.
  - Keep `aria-label` on each `<input>` (`t('popup.masterEnabledAria')`, `t('popup.autoGroupingAria')`, `t('popup.autoPreventDuplicatesAria')`) and add `title={settings.enabled ? t('common.enabled') : t('common.disabled')}` (and `t('common.on')`/`t('common.off')` for the two auto toggles) so hovering displays the current state.
- **Alternatives considered:** Keeping `sr-only` spans inside `<label>`: unnecessary because `<input type="checkbox">` natively communicates checked/unchecked state to assistive technologies alongside `aria-label`.

### 3. Popup header logo & `"Grouping strategy"` label
- **Decision:**
  - Resolve `logoUrl` identically to `src/options/App.tsx`: `typeof chrome !== 'undefined' && chrome.runtime?.getURL ? chrome.runtime.getURL('icons/icon.svg') : '/icons/icon.svg'`.
  - Render `<img src={logoUrl} alt="" width={24} height={24} className="h-6 w-6 shrink-0" />` inside a `<div className="flex items-center gap-2">` with `<h1 className="text-xl font-bold">{t('app.name')}</h1>` in both loading and loaded headers of `src/popup/App.tsx`.
  - Update `popup.strategy` across all 7 locale files (`en-US`, `de`, `fr`, `tr`, `it`, `es`, `pt`) to match `strategy.title` (`"Grouping strategy"`, `"Gruppierungsstrategie"`, `"Stratégie de regroupement"`, `"Gruplama stratejisi"`, `"Strategia di raggruppamento"`, `"Estrategia de agrupación"`, `"Estratégia de agrupamento"`).

## Risks / Trade-offs

- **Slightly wider glyph metrics in Comfortaa** → Comfortaa has rounder, wider glyphs than system sans-serif; verify `w-[340px]` popup layout (especially the 3-button strategy selector) in Playwright E2E and regenerated screenshots to ensure no awkward clipping or wrapping.
- **Existing tests asserting visible `"Enabled"` / `"Disabled"` / `"ON"` / `"OFF"` in popup** → Update `tests/unit/popup.test.ts` and `tests/e2e/extension.spec.ts` to assert `title` attributes and `toBeChecked()` / `not.toBeChecked()` instead of visible status spans.
