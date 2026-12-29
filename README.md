<p align="center">
  <img src="public/icons/icon.svg" alt="Tame Tabs logo" width="96" height="96" />
</p>

# Tame Tabs

A lightweight Chrome extension that keeps your tabs in order by turning related tabs into clean Chrome Tab Groups — automatically or on demand. Everything runs locally: no accounts, no servers, no analytics.

![Tame Tabs popup](docs/screenshots/popup.png)

## Features

- **Three grouping strategies**:
  - **Subdirectory** — group tabs by the deepest shared path segment on a site (e.g. `YouTube • Watch`), automatically adding differing ancestor segments when sibling groups share the same leaf segment (e.g. `Github • Notefy • Pull` and `Github • Tame-tabs • Pull`).
  - **Base Domain** — group tabs that share the same registrable domain.
  - **Site Category** — group tabs into 12 built-in categories using your domain rules and URL/title keywords, with optional Chrome Built-in Local AI for unmatched sites.
- **Popup quick controls**: toggle the extension, auto-grouping, and auto-duplicate prevention, switch strategies with a joined 3-button selector (re-groups immediately when auto-grouping is on), and trigger **Group Tabs Now** on demand with an inline checkmark confirmation animation. When the current window has tab groups, a collapsible **Tab groups** section (collapsed by default) reveals hover actions to recolor, rename, reset, dissolve, expand, focus, and ungroup tabs in both Tame Tabs-managed and user-created groups. A gear icon in the top-right header opens **Advanced Settings**.
- **Options page**: sticky header navigation with strategy-scoped sections — only the settings relevant to the active strategy are shown, and changes apply to open windows immediately (regrouping when auto-grouping is on, and refreshing managed group titles/colors in place). The **Grouping strategy** card also includes the **Auto-grouping** toggle, and **Currently Grouped Tabs** summarizes group and ungrouped counts for the active window.
- **Tokenized naming templates**: customize titles with `{domain}`, `{tld}`, `{subdomain}`, `{pathSegment}`, `{category}`, `{count}`, and `{sep}`, plus live previews, automatic TLD disambiguation for colliding domains, and instant managed-group title refresh on edit.
- **Domain overrides & custom categories**: map any domain to a category (applies across every strategy), add your own color-coded categories, customize built-in category colors, and cascade-delete safely.
- **Currently Grouped Tabs**: recolor, rename (inline with debounced save), reset, ungroup, dissolve, or focus tabs in Tame Tabs-managed and user-created groups; automated grouping and settings refreshes still leave user-created groups untouched.
- **Duplicate tab prevention**: automatically close newly opened or navigated duplicate tabs across open windows, focus the existing tab (scrolling in place to `#fragment` differences while keeping distinct query strings separate), or deduplicate on demand.
- **Optional Local AI**: disabled by default; uses Chrome Built-in AI (Prompt API) when available, caches classifications locally per domain, and lets you override or clear results.
- **7 languages**: English, German, French, Turkish, Italian, Spanish, and Portuguese — with localized extension names, automatic browser-language detection, and `en-US` fallback.
- **3 DaisyUI themes**: System, Light (`cupcake`), and Dark (`dim`), applied live to both the popup and options page.

## Install (load unpacked)

1. Install dependencies and build the extension:

   ```bash
   pnpm install --ignore-scripts
   pnpm run build
   ```

2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the generated `dist/` folder.
4. Pin **Tame Tabs** to your toolbar and click its icon to open the popup.

Requirements: a Chromium-based browser with Manifest V3 support (Chrome 120+ recommended).

## Keyboard shortcuts

| Action | Default shortcut |
|---|---|
| Group tabs in the current window now | `Alt+Shift+G` |
| Toggle automatic tab grouping | `Alt+Shift+A` |
| Close duplicate tabs across open windows | `Alt+Shift+D` |

View or change shortcuts at any time from **Options → Preferences → Configure in Chrome**, which opens `chrome://extensions/shortcuts`.

## Screenshots

| Grouping strategy | Currently Grouped Tabs |
|---|---|
| ![Grouping strategy](docs/screenshots/options-strategy.png) | ![Currently grouped tabs](docs/screenshots/options-grouped-tabs.png) |

![Preferences with the Dark (dim) theme](docs/screenshots/options-preferences-dark.png)

Screenshots are generated from the built extension with `pnpm run screenshots`.

## Development

```bash
pnpm run lint          # Oxlint
pnpm run format:check  # Oxfmt
pnpm run typecheck     # TypeScript
pnpm run test          # Vitest unit tests
pnpm run build         # Vite multi-entry MV3 build -> dist/
pnpm run test:e2e      # Playwright extension E2E tests
pnpm run screenshots   # Capture docs/screenshots/*.png
```

## Documentation

- [Privacy Policy](PRIVACY.md)
- [Architecture](docs/architecture.md)
- [Data contracts](docs/data-contracts.md)
- [Dependencies & supply-chain policy](docs/dependencies.md)
- [Checkpoint plan](docs/checkpoints.md)
