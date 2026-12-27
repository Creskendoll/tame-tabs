# Privacy Policy — Tame Tabs

**Last updated:** 2026-12-27

Tame Tabs is a 100% local browser extension. Your browsing data never leaves your device.

## Data Collection

Tame Tabs does **not** collect, transmit, sell, or share any personal data, browsing history, tab URLs, tab titles, analytics, or telemetry. There are no external servers, accounts, cookies, or third-party trackers.

## Local Storage

Tame Tabs stores your preferences, custom categories, domain rules, managed tab-group metadata, and optional Local AI domain classification cache exclusively on your device using `chrome.storage.local`. You can clear the AI cache at any time from **Options → Local AI**, or remove all extension data by uninstalling Tame Tabs.

## Chrome Permissions

Tame Tabs requests only the permissions required to organize your tabs:

- **`tabs`**: Reads open tab URLs and titles locally to group related tabs, detect duplicate tabs, and focus existing tabs when closing duplicates.
- **`tabGroups`**: Creates, updates, renames, recolors, and ungroups Chrome Tab Groups.
- **`storage`**: Saves your extension settings and local caches in `chrome.storage.local`.

Tame Tabs does **not** request host permissions or inject scripts into web pages.

## Optional Local AI

If you opt in to **Local AI** in Options, Tame Tabs uses Chrome's Built-in AI (`LanguageModel` API), which runs entirely on-device inside Chrome. Local AI is off by default and never sends data to any remote API.

## Contact

If you have questions about this privacy policy, please open an issue on the [Tame Tabs GitHub repository](https://github.com/Creskendoll/tame-tabs/issues).
