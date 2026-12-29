# Tame Tabs — Architecture

## 1. High-Level Overview

Tame Tabs is a 100% local Chrome/Chromium Manifest V3 extension organized around three strict boundaries:

1. **Pure Domain Layer (`src/shared/`)** — Framework-free, Chrome-API-free TypeScript modules for URL normalization, PSL domain parsing, grouping strategies, tokenized naming, color assignment, i18n formatting, and data contracts. Fully unit-tested in Node via Vitest without browser mocks.
2. **Background Service Worker (`src/background/`)** — MV3 event-driven orchestrator owning Chrome tab/group mutations, `chrome.storage.local` persistence, managed-group tracking, `chrome.commands` handlers, metadata extraction orchestration, local AI provider execution, and the runtime message router.
3. **UI Surfaces (`src/popup/`, `src/options/`)** — React + DaisyUI views that never mutate Chrome tab groups directly except via typed messages to the background service worker (or direct reads of `chrome.storage.local` + reactive `chrome.storage.onChanged` updates). The popup exposes quick controls (extension, auto-grouping, and auto-duplicate prevention toggles, a joined 3-button strategy selector, Group Tabs Now with inline checkmark confirmation, a collapsible Tab groups manager collapsed by default, and a header gear button that opens Advanced Settings); the options page uses a sticky header nav and renders only the sections relevant to the active strategy.

```mermaid
flowchart LR
  subgraph UI["UI Surfaces (React + DaisyUI)"]
    Popup["Popup (src/popup/)"]
    Options["Options Page (src/options/)"]
  end

  subgraph BG["Background Service Worker (src/background/)"]
    Router["Message Router"]
    Lifecycle["Tab/Group Lifecycle Listeners"]
    Engine["Grouping Executor"]
    Storage["Storage Repository"]
    Meta["Tab Signal Extractor (URL & title)"]
    AI["Local AI Provider (LanguageModel)"]
  end

  subgraph Shared["Pure Domain Layer (src/shared/)"]
    Contracts["types.ts & contracts.ts"]
    Strategies["domain / subdirectory / category"]
    Naming["Tokenized Naming & Color"]
    I18n["i18n Catalogs (7 locales)"]
  end

  Popup <-->|"chrome.runtime.sendMessage"| Router
  Options <-->|"chrome.runtime.sendMessage"| Router
  Router --> Engine
  Router --> Storage
  Router --> AI
  Lifecycle --> Engine
  Engine --> Strategies
  Engine --> Naming
  Engine --> Meta
  Engine --> AI
  Engine --> Storage
```

## 2. Repository & Module Layout

Every module path below has a clear single owner so parallel agents can work concurrently without merge conflicts:

```text
tame-tabs/
├── .github/workflows/
│   ├── verify.yml                 # PR & push: lint, format, typecheck, test
│   └── build.yml                  # main only: build & upload unpacked zip artifact
├── docs/                          # Internal technical docs (agent-facing)
│   ├── architecture.md
│   ├── data-contracts.md
│   ├── dependencies.md
│   └── checkpoints.md
├── openspec/                      # OpenSpec specifications & changes
│   ├── config.yaml
│   ├── specs/
│   └── changes/
├── public/
│   ├── manifest.json              # Chrome MV3 manifest
│   └── icons/                     # 16, 32, 48, 128 PNG extension icons
├── scripts/
│   ├── capture-screenshots.ts     # Playwright script generating docs/screenshots/*.png
│   └── node-shims.d.ts            # Type shims for running the script with Node type stripping
├── src/
│   ├── shared/
│   │   ├── types.ts               # All shared domain types & defaults
│   │   ├── messages.ts            # Typed BackgroundRequest / BackgroundResponse union
│   │   ├── url.ts                 # URL eligibility, normalization, PSL eTLD+1 via tldts
│   │   ├── strategies/
│   │   │   ├── domain.ts          # Base Domain strategy
│   │   │   ├── subdirectory.ts    # Bottom-up deepest-first Subdirectory strategy
│   │   │   ├── category.ts        # Site Category resolver & override merge
│   │   │   └── index.ts           # Strategy dispatcher + global domain override layer
│   │   ├── naming.ts              # Tokenized template parser, formatter, TLD collision logic
│   │   ├── colors.ts              # Chrome 9-color assignment (hash, round-robin, fixed)
│   │   ├── categories.ts          # 12 built-in starter categories & keyword/meta heuristics
│   │   └── i18n/
│   │       ├── index.ts           # Locale detection, fallback (en-US), translator t()
│   │       └── locales/           # en-US.json, de.json, fr.json, tr.json, it.json, es.json, pt.json
│   ├── background/
│   │   ├── index.ts               # Service worker entry: registers listeners once
│   │   ├── storage.ts             # chrome.storage.local typed read/write & schema migration
│   │   ├── managedGroups.ts       # Managed tab-group registry & reconciliation
│   │   ├── executor.ts            # Applies computed GroupPlan to chrome.tabs / chrome.tabGroups
│   │   ├── lifecycle.ts           # tabs.onUpdated, tabs.onRemoved, tabGroups.onRemoved, commands
│   │   ├── metadata.ts            # Tab URL/title signal extraction (no chrome.scripting)
│   │   ├── ai/
│   │   │   ├── provider.ts        # CategoryAiProvider interface (future BYO extensibility)
│   │   │   ├── chromeBuiltin.ts   # Chrome Built-in AI (LanguageModel) implementation
│   │   │   └── cache.ts           # eTLD+1 AI classification cache over chrome.storage.local
│   │   └── router.ts              # chrome.runtime.onMessage handler
│   ├── ui/                        # Shared React primitives & hooks for Popup + Options
│   │   ├── theme.ts               # DaisyUI theme resolver (light -> cupcake, dark -> dim, system -> prefers-color-scheme)
│   │   ├── ColorPicker.tsx        # Accessible Chrome group color palette picker
│   │   ├── useSettings.ts         # Reactive settings hook backed by background/storage
│   │   ├── useI18n.ts             # Reactive translation hook
│   │   └── styles.css             # Tailwind CSS v4 + DaisyUI v5 entry
│   ├── popup/
│   │   ├── index.html
│   │   ├── main.tsx
│   │   └── App.tsx
│   └── options/
│       ├── index.html
│       ├── main.tsx
│       ├── App.tsx
│       └── sections/
│           ├── StrategySection.tsx
│           ├── NamingTemplatesSection.tsx
│           ├── DomainRulesSection.tsx
│           ├── GroupedTabsSection.tsx
│           ├── LocalAiSection.tsx
│           └── PreferencesSection.tsx  # Theme, Language, Shortcuts
└── tests/
    ├── unit/                      # Vitest unit tests mirroring src/shared/ & src/background/
    └── e2e/                       # Playwright Chromium extension tests
```

## 3. Plain Vite Multi-Entry MV3 Build

We use **Plain Vite** (`vite.config.ts`) with Rollup multi-entry inputs — **zero third-party MV3 Vite plugins** (`@crxjs/vite-plugin` is intentionally excluded to avoid Vite version lock-in and unnecessary transitive dependencies):

- **HTML entries:**
  - `src/popup/index.html` → `dist/popup/index.html`
  - `src/options/index.html` → `dist/options/index.html`
- **Script entries:**
  - `src/background/index.ts` → `dist/background.js` (ES module, `"type": "module"` in `manifest.json`)
- **Static assets (`public/`):**
  - `public/manifest.json` → `dist/manifest.json`
  - `public/icons/*.png` → `dist/icons/*.png`
- **Bundle invariant:** `dist/` is directly loadable via `chrome://extensions` → **Load unpacked** with zero post-processing.

## 4. Chrome Manifest V3 Permissions & Commands

```json
{
  "manifest_version": 3,
  "name": "Tame Tabs",
  "version": "1.0.0",
  "description": "Automatically or manually organize browser tabs into clean Chrome Tab Groups.",
  "permissions": ["tabs", "tabGroups", "storage"],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "action": {
    "default_popup": "src/popup/index.html",
    "default_title": "Tame Tabs"
  },
  "options_page": "src/options/index.html",
  "commands": {
    "group-tabs-now": {
      "suggested_key": { "default": "Alt+Shift+G" },
      "description": "Group tabs in the current window now"
    },
    "toggle-auto-grouping": {
      "suggested_key": { "default": "Alt+Shift+A" },
      "description": "Toggle automatic tab grouping"
    },
    "deduplicate-tabs-now": {
      "suggested_key": { "default": "Alt+Shift+D" },
      "description": "Close duplicate tabs across open windows"
    }
  }
}
```

### Permission Rationale
- `tabs`: Grants local read access to `tab.url`, `tab.pendingUrl`, and `tab.title` across open tabs for grouping and duplicate tab prevention (including non-HTTP(S) URLs such as `file://` and `chrome://`, excluding blank/new-tab pages) without requiring broad `host_permissions` or `scripting`.
- `tabGroups`: Query, rename, recolor, and listen to Chrome tab groups.
- `storage`: Persist settings, managed group IDs, domain rules, and local AI cache in `chrome.storage.local`.

### Restricted-Environment Dev Build (`no-tabs` Variant)
- The default build (`store`, used by CI and `pnpm run build:store`) emits `public/manifest.json` unchanged (`permissions: ["tabs", "tabGroups", "storage"]`, no `host_permissions`).
- For local development in browser environments where policy blocks the `"tabs"` permission, `vite.config.ts` supports `TAME_TABS_MANIFEST_VARIANT=no-tabs` (via `pnpm run build:dev` or a gitignored `.env.local` file containing `TAME_TABS_MANIFEST_VARIANT=no-tabs`).
- When `no-tabs` is active, the build rewrites `dist/manifest.json` to drop `"tabs"` and add `"host_permissions": ["http://*/*", "https://*/*"]`. The runtime code is shared across both builds; without `"tabs"`, Chrome simply omits `tab.url` for non-HTTP(S) tabs so duplicate prevention gracefully skips them while HTTP(S) features continue to work.

## 5. MV3 Service Worker Persistence Invariants

Because MV3 service workers terminate after ~30 seconds of idle time:
- **Never store authoritative state only in module-level memory.**
- Managed group tracking (`managedGroups` map) is persisted in `chrome.storage.local` and reconciled on service worker startup / before every grouping pass against `chrome.tabGroups.query({ windowId })`.
- All Chrome event listeners (`tabs.onUpdated`, `tabs.onRemoved`, `tabGroups.onRemoved`, `commands.onCommand`, `runtime.onMessage`) MUST be registered synchronously at top-level evaluation of `src/background/index.ts`.
- Grouping operations on the same `windowId` MUST be serialized through a per-window in-memory promise queue (`windowLocks.get(windowId)`) to prevent concurrent `tabs.onUpdated` events from creating duplicate groups for the same group key.
