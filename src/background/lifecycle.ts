import { isDuplicateEligibleUrl } from '../shared/duplicates';
import { deduplicateAllWindowsNow, handleDuplicateNavigation } from './duplicates';
import {
  dissolveSmallManagedGroups,
  groupAllWindowsNow,
  groupWindowNow,
  handleGroupRemoved,
  handleTabDetached,
  handleTabNavigation,
  handleTabRemoved,
  resolveWindowId,
  withWindowLock,
} from './executor';
import {
  clearAllManagedGroups,
  clearManagedGroupsForWindow,
  updateManagedGroupWindow,
} from './managedGroups';
import { getSettings, updateSettings } from './storage';

function reportError(context: string, error: unknown): void {
  console.error(`Tame Tabs: ${context} failed.`, error);
}

export async function handleCommand(command: string): Promise<void> {
  if (command === 'group-tabs-now') {
    const settings = await getSettings();
    if (!settings.enabled) return;
    const windowId = await resolveWindowId();
    if (windowId !== null) await groupWindowNow(windowId);
    return;
  }
  if (command === 'toggle-auto-grouping') {
    const settings = await getSettings();
    if (!settings.enabled) return;
    const nextAutoGrouping = !settings.autoGrouping;
    await updateSettings({ autoGrouping: nextAutoGrouping });
    if (nextAutoGrouping) await groupAllWindowsNow();
    return;
  }
  if (command === 'deduplicate-tabs-now') {
    const settings = await getSettings();
    if (!settings.enabled) return;
    await deduplicateAllWindowsNow();
  }
}

export function registerLifecycleListeners(): void {
  chrome.runtime.onStartup?.addListener(() => {
    void clearAllManagedGroups().catch((error) => reportError('startup handler', error));
  });

  chrome.tabs.onCreated?.addListener((tab) => {
    if (tab.id === undefined) return;
    if (!isDuplicateEligibleUrl(tab.pendingUrl || tab.url)) return;
    void handleDuplicateNavigation(tab.id).catch((error) =>
      reportError('tab creation handler', error),
    );
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const navigationChanged = changeInfo.url !== undefined || changeInfo.status === 'complete';
    const membershipChanged = changeInfo.pinned === true || changeInfo.groupId !== undefined;
    if (!navigationChanged && !membershipChanged) return;
    const windowId = tab.windowId;
    if (typeof windowId !== 'number') return;
    void (async () => {
      if (navigationChanged) {
        const closed = await handleDuplicateNavigation(tabId);
        if (!closed) await handleTabNavigation(windowId, tabId);
      }
      if (membershipChanged) {
        await withWindowLock(windowId, async () => {
          const settings = await getSettings();
          if (!settings.enabled) return;
          await dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup);
        });
      }
    })().catch((error) => reportError('tab update handler', error));
  });

  chrome.tabs.onRemoved.addListener((_tabId, removeInfo) => {
    if (removeInfo.isWindowClosing) return;
    void handleTabRemoved(removeInfo.windowId).catch((error) =>
      reportError('tab removal handler', error),
    );
  });

  chrome.tabs.onDetached.addListener((_tabId, detachInfo) => {
    void handleTabDetached(detachInfo.oldWindowId).catch((error) =>
      reportError('tab detach handler', error),
    );
  });

  chrome.tabs.onAttached?.addListener((tabId, attachInfo) => {
    void handleTabNavigation(attachInfo.newWindowId, tabId).catch((error) =>
      reportError('tab attach handler', error),
    );
  });

  chrome.tabGroups.onRemoved.addListener((group) => {
    void handleGroupRemoved(group).catch((error) => reportError('group removal handler', error));
  });

  const syncManagedGroupWindow = (group: chrome.tabGroups.TabGroup) => {
    void updateManagedGroupWindow(group.id, group.windowId).catch((error) =>
      reportError('group window sync handler', error),
    );
  };
  chrome.tabGroups.onMoved?.addListener(syncManagedGroupWindow);
  chrome.tabGroups.onUpdated?.addListener(syncManagedGroupWindow);

  chrome.windows.onRemoved?.addListener((windowId) => {
    void clearManagedGroupsForWindow(windowId).catch((error) =>
      reportError('window removal handler', error),
    );
  });

  chrome.commands.onCommand.addListener((command) => {
    void handleCommand(command).catch((error) => reportError('command handler', error));
  });
}
