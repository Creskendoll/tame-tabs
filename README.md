<p align="center">
  <img src="public/icons/icon.svg" alt="Tame Tabs logo" width="96" height="96" />
</p>

# Tame Tabs

A lightweight Chrome extension that keeps your tabs in order by turning related tabs into clean Chrome Tab Groups — automatically or on demand. Everything runs locally: no accounts, no servers, no analytics.

[Watch the demo on YouTube](https://www.youtube.com/watch?v=iVjJEMNsU90)

<p align="center">
  <img src="docs/screenshots/popup.png" alt="Tame Tabs popup" />
</p>

## Features

- **Three grouping strategies**: group by **Subdirectory** (e.g. `YouTube • Watch`), **Base Domain**, or **Site Category** (12 built-in categories plus your own).
- **Auto or on-demand grouping**: group tabs automatically as you browse, or manually from the popup or a keyboard shortcut.
- **Duplicate tab prevention**: closes duplicate tabs across open windows and switches to the existing tab instead.
- **Manage groups & naming**: customize title templates and colors, rename or ungroup tabs (including groups you made yourself), and override categories per domain.
- **Optional Local AI**: off by default; uses Chrome's built-in AI to categorize unmatched sites and caches results locally.
- **Themes & languages**: System, Light, and Dark themes, plus 7 languages (EN, DE, FR, TR, IT, ES, PT).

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
