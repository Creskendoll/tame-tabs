import type { DeduplicateNowResult } from '../shared/messages';
import {
  buildFragmentTargetUrl,
  findDuplicateMatch,
  getTabUrl,
  isDuplicateEligibleUrl,
  planDeduplication,
} from '../shared/duplicates';
import { resolveWindowId } from './executor';
import { getSettings } from './storage';

let duplicateLock: Promise<unknown> = Promise.resolve();

export function withDuplicateLock<T>(task: () => Promise<T>): Promise<T> {
  const next = duplicateLock.then(task, task);
  duplicateLock = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function handleDuplicateNavigation(tabId: number): Promise<boolean> {
  return withDuplicateLock(async () => {
    const settings = await getSettings();
    if (!settings.enabled || !settings.autoPreventDuplicates) return false;

    let tab: chrome.tabs.Tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch {
      return false;
    }
    if (tab.pinned === true) return false;
    const tabUrl = getTabUrl(tab);
    if (!isDuplicateEligibleUrl(tabUrl)) return false;

    const allTabs = await chrome.tabs.query({ windowType: 'normal' });
    if (!allTabs.some((candidate) => candidate.id === tabId)) return false;
    const existing = findDuplicateMatch({ ...tab, url: tabUrl }, allTabs);
    if (!existing || existing.id === undefined || typeof existing.windowId !== 'number') {
      return false;
    }

    const targetUrl = buildFragmentTargetUrl(getTabUrl(existing), tabUrl);
    try {
      await chrome.tabs.remove(tabId);
    } catch {
      return false;
    }
    try {
      await chrome.tabs.update(
        existing.id,
        targetUrl ? { active: true, url: targetUrl } : { active: true },
      );
      await chrome.windows.update(existing.windowId, { focused: true });
    } catch {
      // The surviving tab may have closed between lookup and focus.
    }
    return true;
  });
}

export function deduplicateAllWindowsNow(): Promise<DeduplicateNowResult> {
  return withDuplicateLock(async () => {
    const settings = await getSettings();
    if (!settings.enabled) return { closedCount: 0 };
    const tabs = await chrome.tabs.query({ windowType: 'normal' });
    const focusedWindowId = await resolveWindowId();
    const tabIdsToClose = planDeduplication(tabs, focusedWindowId);
    let closedCount = 0;
    for (const tabId of tabIdsToClose) {
      try {
        await chrome.tabs.remove(tabId);
        closedCount += 1;
      } catch {
        // The duplicate may already have been closed by Chrome or the user.
      }
    }
    return { closedCount };
  });
}
