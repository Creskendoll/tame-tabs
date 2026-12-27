# Tasks

## 1. Self-Hosted Comfortaa Typography

- [ ] 1.1 Download and commit the Comfortaa variable WOFF2 font subsets (`src/ui/fonts/comfortaa-latin.woff2` and `src/ui/fonts/comfortaa-latin-ext.woff2` from the exact Google Fonts v47 URLs in `design.md`) and configure `@font-face`, `@theme --font-sans`, and `html, body` font-family in `src/ui/styles.css`. (blockedBy: none; owns: `src/ui/fonts/comfortaa-latin.woff2`, `src/ui/fonts/comfortaa-latin-ext.woff2`, `src/ui/styles.css`; verify: `pnpm run build` emits `comfortaa` `.woff2` assets in `dist/assets/` and `src/ui/styles.css` references no remote `https://` URLs)

## 2. Popup Polish & Locale Alignment

- [ ] 2.1 Update `src/popup/App.tsx` to render the Tidy Tabs logo (`icons/icon.svg`, decorative `alt=""`, `h-6 w-6 shrink-0`) next to the `"Tidy Tabs"` heading in both loading and loaded headers, apply `toggle toggle-primary toggle-sm` to all three popup switches, remove visible `"Enabled"`/`"Disabled"`/`"ON"`/`"OFF"` text spans beside the switches while adding localized `title` hover tooltips and keeping `aria-label` on each `<input>`, and keep the strategy selector labeled via `t('popup.strategy')`. Update `popup.strategy` in all 7 locale files (`src/shared/i18n/locales/{en-US,de,fr,tr,it,es,pt}.json`) to match `strategy.title` (`"Grouping strategy"` and its translations). (blockedBy: none; owns: `src/popup/App.tsx`, `src/shared/i18n/locales/*.json`; verify: `pnpm run typecheck && pnpm run lint`)
- [ ] 2.2 Update `tests/unit/popup.test.ts` to cover the popup header logo, `toggle-primary` on all three switches, absence of visible `Enabled`/`Disabled`/`ON`/`OFF` text, `title` tooltip and `aria-label` attributes, and `"Grouping strategy"` label. (blockedBy: 2.1; owns: `tests/unit/popup.test.ts`; verify: `pnpm run test`)

## 3. E2E Verification & Screenshots

- [ ] 3.1 Update `tests/e2e/extension.spec.ts` to verify the popup header logo, primary toggles with no visible `ON`/`OFF`/`Enabled`/`Disabled` text and accurate `title` tooltips, `"Grouping strategy"` label in the popup, and `Comfortaa` computed `font-family` (loaded locally with zero external font requests) on both Popup and Options. Regenerate `docs/screenshots/*.png` with `pnpm run screenshots` so the README screenshots reflect the updated popup and Comfortaa font. (blockedBy: 1.1, 2.2; owns: `tests/e2e/extension.spec.ts`, `docs/screenshots/*.png`; verify: `openspec validate --all --strict && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm run test && pnpm run build && pnpm run screenshots && pnpm run test:e2e`)
