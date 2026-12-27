# Chrome Web Store Release Guide

Internal checklist and store-listing copy for publishing Tidy Tabs on the Chrome Web Store.

## 1. Store Listing Copy

- **Name:** `Tidy Tabs`
- **Summary (≤ 132 chars):** `Automatically or manually organize browser tabs into clean Chrome Tab Groups and prevent duplicate tabs — 100% local.`
- **Category:** Productivity
- **Primary language:** English (United States)
- **Privacy Policy URL:** `https://github.com/Creskendoll/tidy-tabs/blob/main/PRIVACY.md`
- **Homepage / Support URL:** `https://github.com/Creskendoll/tidy-tabs`

### Detailed Description

```text
Tidy Tabs keeps your browser organized by turning related tabs into clean Chrome Tab Groups — automatically or on demand — and closing duplicate tabs before they pile up. Everything runs 100% locally with no accounts, no servers, and no tracking.

Three grouping strategies
• Subdirectory — groups tabs by their deepest shared path segment (e.g. YouTube • Watch) and automatically disambiguates sibling groups with differing parent segments.
• Base Domain — groups tabs that share the same registrable domain, with optional subdomain separation.
• Site Category — sorts tabs into 12 built-in categories using your domain rules, URL/title keywords, and optional Chrome Built-in Local AI.

Duplicate tab prevention
• Automatically closes newly opened or navigated duplicate tabs across windows and focuses the existing tab.
• Preserves distinct query strings while matching fragments and scrolling the existing tab to the incoming #fragment.
• Also available on demand via Options or Alt+Shift+D.

Full control & customization
• Tokenized group naming templates ({domain}, {tld}, {subdomain}, {pathSegment}, {category}, {count}, {sep}) with live previews.
• Custom categories, customizable colors for built-in categories, and global domain rules.
• Currently Grouped Tabs panel to rename, recolor, ungroup, or dissolve Tidy Tabs groups while leaving your own manual groups untouched.
• 7 languages (English, German, French, Turkish, Italian, Spanish, Portuguese) and 3 themes (System, Light, Dark).
```

## 2. Privacy Practices & Permission Justifications

- **Single purpose:** Automatically or manually organize open browser tabs into Chrome Tab Groups and prevent duplicate tabs.
- **Data collection:** None. Check *"This extension does not collect or use user data"* in the CWS Privacy Practices tab.
- **Permission justifications:**
  - **`tabs`**: Needed to inspect open tab URLs and titles locally so Tidy Tabs can group related tabs by domain, subdirectory, or category, and detect/focus duplicate tabs across open windows.
  - **`tabGroups`**: Needed to create, rename, recolor, query, and ungroup Chrome Tab Groups.
  - **`storage`**: Needed to persist user settings, custom categories, domain rules, managed group metadata, and the optional on-device AI classification cache in `chrome.storage.local`.
- **Host permissions:** None.
- **Remote code:** None (all JavaScript and CSS are bundled in the extension package).

## 3. Packaging & Release Checklist

1. Ensure `public/manifest.json` and `package.json` have the target release version (e.g., `1.0.0`).
2. Build the Web Store bundle:
   ```bash
   pnpm run build:store
   ```
   Or download the `tidy-tabs` artifact (`tidy-tabs.zip`) produced by `.github/workflows/build.yml` on `main`.
3. Verify `dist/manifest.json`:
   - `"permissions"` is `["tabs", "tabGroups", "storage"]`.
   - `"host_permissions"` is absent.
4. Package `dist/` (without a top-level wrapper folder):
   ```bash
   (cd dist && zip -r ../tidy-tabs.zip .)
   ```
5. Store assets:
   - Store icon: `public/icons/icon-128.png` (128×128).
   - Screenshots: `docs/screenshots/*.png` (resize/pad to 1280×800 or 640×400 if required by CWS).
6. Upload `tidy-tabs.zip` in the Chrome Web Store Developer Dashboard and submit for review.
