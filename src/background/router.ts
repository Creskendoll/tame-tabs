import type { BackgroundRequest, BackgroundResponse, ShortcutInfo } from '../shared/messages';
import type { AiAvailabilityStatus } from '../shared/messages';
import { validateSettingsPatch } from '../shared/settings';
import {
  CHROME_GROUP_COLORS,
  type ExtensionSettings,
  type ManagedGroupRecord,
} from '../shared/types';
import {
  clearAiCache,
  clearCategoryFromAiCache,
  deleteAiCacheEntry,
  listAiCacheEntries,
  overrideAiCacheEntry,
} from './ai/cache';
import type { CategoryAiProvider } from './ai/provider';
import { deduplicateAllWindowsNow } from './duplicates';
import {
  dissolveSmallManagedGroups,
  getAiProvider,
  getWindowSnapshot,
  groupAllWindowsNow,
  groupWindowNow,
  refreshManagedGroupColors,
  refreshManagedGroupTitles,
  refreshWindowManagedTitlesLocked,
  resetAiProvider as resetExecutorAiProvider,
  resolveWindowId,
  setAiProvider as setExecutorAiProvider,
  shouldRefreshTitlesAfterRemoval,
  withWindowLock,
} from './executor';
import { getManagedGroups, removeManagedGroup, updateManagedGroup } from './managedGroups';
import { getSettings, updateSettings } from './storage';

interface ActiveAiDownload {
  controller: AbortController;
  progress: number;
}

let activeAiDownload: ActiveAiDownload | null = null;

export function setAiProvider(provider: CategoryAiProvider): void {
  activeAiDownload?.controller.abort();
  activeAiDownload = null;
  setExecutorAiProvider(provider);
}

export function resetAiProvider(): void {
  activeAiDownload?.controller.abort();
  activeAiDownload = null;
  resetExecutorAiProvider();
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function sortCacheEntries(
  entries: Awaited<ReturnType<typeof listAiCacheEntries>>,
): Awaited<ReturnType<typeof listAiCacheEntries>> {
  return entries.sort(
    (left, right) => right.updatedAt - left.updatedAt || left.domain.localeCompare(right.domain),
  );
}

async function getManagedRecord(groupId: number): Promise<ManagedGroupRecord | undefined> {
  const records = await getManagedGroups();
  const key = String(groupId);
  if (!Object.prototype.hasOwnProperty.call(records, key)) return undefined;
  return records[key];
}

async function findLiveGroup(groupId: number): Promise<chrome.tabGroups.TabGroup | undefined> {
  const liveGroups = await chrome.tabGroups.query({});
  return liveGroups.find((group) => group.id === groupId);
}

function groupNotFound(groupId: number): BackgroundResponse {
  return {
    ok: false,
    error: {
      code: 'GROUP_NOT_FOUND',
      message: `Group ${groupId} not found.`,
    },
  };
}

function toTabIds(ids: number[]): number | [number, ...number[]] {
  return ids.length === 1 ? ids[0]! : (ids as [number, ...number[]]);
}

function categoriesAddedOrRemoved(previous: ExtensionSettings, next: ExtensionSettings): boolean {
  const previousIds = new Set(previous.categories.map((category) => category.id));
  const nextIds = new Set(next.categories.map((category) => category.id));
  return previousIds.size !== nextIds.size || [...nextIds].some((id) => !previousIds.has(id));
}

function categoryPropertyChanged(
  previous: ExtensionSettings,
  next: ExtensionSettings,
  field: 'color' | 'customLabel',
): boolean {
  const previousById = new Map<string, string | undefined>(
    previous.categories.map((category) => [category.id, category[field]]),
  );
  return next.categories.some(
    (category) =>
      previousById.has(category.id) && previousById.get(category.id) !== category[field],
  );
}

async function groupOpenCategoryWindows(settings: ExtensionSettings): Promise<void> {
  if (settings.enabled && settings.autoGrouping && settings.strategy === 'category') {
    await groupAllWindowsNow();
  }
}

export async function handleMessage(request: BackgroundRequest): Promise<BackgroundResponse> {
  try {
    switch (request.type) {
      case 'GET_SETTINGS':
        return { ok: true, data: await getSettings() };
      case 'UPDATE_SETTINGS': {
        const patch = request.patch ?? {};
        try {
          validateSettingsPatch(patch);
        } catch (error) {
          if (error instanceof RangeError) {
            return {
              ok: false,
              error: { code: 'INVALID_SETTINGS', message: error.message },
            };
          }
          throw error;
        }
        const previous = await getSettings();
        try {
          const settings = await updateSettings(patch);
          const nextCategoryIds = new Set(settings.categories.map((category) => category.id));
          const removedCategoryIds = previous.categories
            .filter((category) => !nextCategoryIds.has(category.id))
            .map((category) => category.id);
          if (removedCategoryIds.length > 0) {
            await clearCategoryFromAiCache(removedCategoryIds);
          }
          const structuralChanged =
            settings.strategy !== previous.strategy ||
            settings.minTabsPerGroup !== previous.minTabsPerGroup ||
            settings.respectSubdomains !== previous.respectSubdomains ||
            settings.domainOverridesEnabled !== previous.domainOverridesEnabled ||
            JSON.stringify(settings.domainRules) !== JSON.stringify(previous.domainRules) ||
            categoriesAddedOrRemoved(previous, settings) ||
            (!previous.ai.enabled && settings.ai.enabled && settings.strategy === 'category') ||
            (!previous.autoGrouping && settings.autoGrouping);
          let groupedAllWindows = false;
          if (structuralChanged && settings.enabled && settings.autoGrouping) {
            await groupAllWindowsNow();
            groupedAllWindows = true;
          }
          if (
            patch.autoPreventDuplicates === true &&
            !previous.autoPreventDuplicates &&
            settings.enabled
          ) {
            await deduplicateAllWindowsNow();
          }
          const colorChanged =
            settings.colorMode !== previous.colorMode ||
            settings.fixedColor !== previous.fixedColor ||
            categoryPropertyChanged(previous, settings, 'color');
          if (!groupedAllWindows && colorChanged && settings.enabled) {
            await refreshManagedGroupColors(settings);
          }
          const namingOrLocaleChanged =
            JSON.stringify(settings.naming) !== JSON.stringify(previous.naming) ||
            settings.locale !== previous.locale;
          const titleChanged =
            namingOrLocaleChanged || categoryPropertyChanged(previous, settings, 'customLabel');
          if (!groupedAllWindows && titleChanged && settings.enabled) {
            await refreshManagedGroupTitles(settings);
          }
          return { ok: true, data: settings };
        } catch (error) {
          if (error instanceof RangeError) {
            return {
              ok: false,
              error: { code: 'INVALID_SETTINGS', message: error.message },
            };
          }
          throw error;
        }
      }
      case 'GROUP_NOW': {
        const windowId = await resolveWindowId(request.windowId);
        if (windowId === null) {
          return {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'No active window found.' },
          };
        }
        return groupWindowNow(windowId);
      }
      case 'DEDUPLICATE_NOW': {
        const settings = await getSettings();
        if (!settings.enabled) {
          return {
            ok: false,
            error: { code: 'EXTENSION_DISABLED', message: 'Tame Tabs is disabled.' },
          };
        }
        return { ok: true, data: await deduplicateAllWindowsNow() };
      }
      case 'GET_WINDOW_SNAPSHOT': {
        const windowId = await resolveWindowId(request.windowId);
        if (windowId === null) {
          return {
            ok: false,
            error: { code: 'INTERNAL_ERROR', message: 'No active window found.' },
          };
        }
        return { ok: true, data: await getWindowSnapshot(windowId) };
      }
      case 'RENAME_MANAGED_GROUP': {
        const record = await getManagedRecord(request.groupId);
        if (record) {
          return withWindowLock(record.windowId, async () => {
            const current = await getManagedRecord(request.groupId);
            if (!current) {
              if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
              const updated = await chrome.tabGroups.update(request.groupId, {
                title: request.title,
              });
              return { ok: true, data: updated };
            }
            const liveGroup = await findLiveGroup(request.groupId);
            if (!liveGroup) return groupNotFound(request.groupId);
            let defaultTitle = current.defaultTitle;
            if (defaultTitle === undefined) defaultTitle = liveGroup.title ?? '';
            const updated = await chrome.tabGroups.update(request.groupId, {
              title: request.title,
            });
            const customTitle = request.title !== defaultTitle;
            await updateManagedGroup(request.groupId, { defaultTitle, customTitle });
            return { ok: true, data: updated };
          });
        }
        const live = await findLiveGroup(request.groupId);
        if (!live) return groupNotFound(request.groupId);
        return withWindowLock(live.windowId, async () => {
          if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
          const updated = await chrome.tabGroups.update(request.groupId, { title: request.title });
          return { ok: true, data: updated };
        });
      }
      case 'RECOLOR_MANAGED_GROUP': {
        if (!(CHROME_GROUP_COLORS as readonly string[]).includes(request.color)) {
          return {
            ok: false,
            error: { code: 'INVALID_SETTINGS', message: 'Invalid group color.' },
          };
        }
        const record = await getManagedRecord(request.groupId);
        if (record) {
          return withWindowLock(record.windowId, async () => {
            const current = await getManagedRecord(request.groupId);
            if (!current) {
              if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
              const updated = await chrome.tabGroups.update(request.groupId, {
                color: request.color,
              });
              return { ok: true, data: updated };
            }
            if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
            const updated = await chrome.tabGroups.update(request.groupId, {
              color: request.color,
            });
            await updateManagedGroup(request.groupId, { customColor: true });
            return { ok: true, data: updated };
          });
        }
        const live = await findLiveGroup(request.groupId);
        if (!live) return groupNotFound(request.groupId);
        return withWindowLock(live.windowId, async () => {
          if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
          const updated = await chrome.tabGroups.update(request.groupId, { color: request.color });
          return { ok: true, data: updated };
        });
      }
      case 'UNGROUP_TAB': {
        let tab: chrome.tabs.Tab;
        try {
          tab = await chrome.tabs.get(request.tabId);
        } catch {
          return {
            ok: false,
            error: { code: 'TAB_NOT_FOUND', message: `Tab ${request.tabId} not found.` },
          };
        }
        const groupId = tab.groupId ?? -1;
        if (groupId < 0) return { ok: true, data: null };
        const record = await getManagedRecord(groupId);
        const settings = await getSettings();
        const windowId = tab.windowId ?? record?.windowId;
        return withWindowLock(windowId, async () => {
          await chrome.tabs.ungroup(request.tabId);
          if (record) {
            await dissolveSmallManagedGroups(windowId, settings.minTabsPerGroup, [groupId]);
          }
          return { ok: true, data: null };
        });
      }
      case 'DISSOLVE_MANAGED_GROUP': {
        const record = await getManagedRecord(request.groupId);
        if (record) {
          return withWindowLock(record.windowId, async () => {
            if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
            const current = await getManagedRecord(request.groupId);
            const groupTabs = await chrome.tabs.query({ groupId: request.groupId });
            const ids = groupTabs
              .map((tab) => tab.id)
              .filter((id): id is number => typeof id === 'number');
            if (ids.length > 0) await chrome.tabs.ungroup(toTabIds(ids));
            if (current) {
              await removeManagedGroup(request.groupId);
              const settings = await getSettings();
              if (settings.enabled && shouldRefreshTitlesAfterRemoval(settings, current.strategy)) {
                await refreshWindowManagedTitlesLocked(current.windowId, settings);
              }
            }
            return { ok: true, data: null };
          });
        }
        const live = await findLiveGroup(request.groupId);
        if (!live) return groupNotFound(request.groupId);
        return withWindowLock(live.windowId, async () => {
          if (!(await findLiveGroup(request.groupId))) return groupNotFound(request.groupId);
          const groupTabs = await chrome.tabs.query({ groupId: request.groupId });
          const ids = groupTabs
            .map((tab) => tab.id)
            .filter((id): id is number => typeof id === 'number');
          if (ids.length > 0) await chrome.tabs.ungroup(toTabIds(ids));
          return { ok: true, data: null };
        });
      }
      case 'FOCUS_TAB': {
        try {
          await chrome.tabs.update(request.tabId, { active: true });
        } catch {
          return {
            ok: false,
            error: { code: 'TAB_NOT_FOUND', message: `Tab ${request.tabId} not found.` },
          };
        }
        await chrome.windows.update(request.windowId, { focused: true });
        return { ok: true, data: null };
      }
      case 'GET_AI_STATUS': {
        if (activeAiDownload) {
          const status: AiAvailabilityStatus = {
            state: 'downloading',
            downloadProgress: activeAiDownload.progress,
          };
          return { ok: true, data: status };
        }
        return { ok: true, data: await getAiProvider().getAvailability() };
      }
      case 'ENABLE_AI_AND_DOWNLOAD': {
        const provider = getAiProvider();
        if (activeAiDownload) {
          const status: AiAvailabilityStatus = {
            state: 'downloading',
            downloadProgress: activeAiDownload.progress,
          };
          return { ok: true, data: status };
        }
        const download: ActiveAiDownload = { controller: new AbortController(), progress: 0 };
        activeAiDownload = download;
        try {
          const status = await provider.getAvailability();
          if (download.controller.signal.aborted) {
            throw new Error('AI model download cancelled.');
          }
          if (status.state === 'unavailable') {
            if (activeAiDownload === download) activeAiDownload = null;
            await updateSettings({ ai: { enabled: false } });
            return {
              ok: false,
              error: {
                code: 'AI_UNAVAILABLE',
                message: status.reason ?? 'Chrome Built-in AI is unavailable.',
              },
            };
          }
          if (status.state === 'available') {
            if (activeAiDownload === download) activeAiDownload = null;
            const settings = await updateSettings({ ai: { enabled: true } });
            await groupOpenCategoryWindows(settings);
            return { ok: true, data: { state: 'available' } };
          }

          await provider.ensureModelReady((progress) => {
            if (activeAiDownload === download) download.progress = clampProgress(progress);
          }, download.controller.signal);
          if (download.controller.signal.aborted) {
            throw new Error('AI model download cancelled.');
          }
          if (activeAiDownload === download) activeAiDownload = null;
          const settings = await updateSettings({ ai: { enabled: true } });
          await groupOpenCategoryWindows(settings);
          return { ok: true, data: { state: 'available' } };
        } catch (error) {
          if (activeAiDownload === download) activeAiDownload = null;
          await updateSettings({ ai: { enabled: false } });
          const message = download.controller.signal.aborted
            ? 'AI model download cancelled.'
            : error instanceof Error
              ? error.message
              : 'AI model download failed.';
          return { ok: false, error: { code: 'AI_DOWNLOAD_FAILED', message } };
        }
      }
      case 'CANCEL_AI_DOWNLOAD': {
        const download = activeAiDownload;
        activeAiDownload = null;
        download?.controller.abort();
        await updateSettings({ ai: { enabled: false } });
        const status = await getAiProvider().getAvailability();
        return { ok: true, data: status };
      }
      case 'GET_AI_CACHE': {
        return { ok: true, data: sortCacheEntries(await listAiCacheEntries()) };
      }
      case 'UPDATE_AI_CACHE_ENTRY': {
        const domain = request.domain.trim().toLowerCase();
        if (!domain) {
          return {
            ok: false,
            error: { code: 'INVALID_SETTINGS', message: 'Domain must not be empty.' },
          };
        }
        const settings = await getSettings();
        if (
          request.categoryId !== null &&
          !settings.categories.some((category) => category.id === request.categoryId)
        ) {
          return {
            ok: false,
            error: {
              code: 'INVALID_SETTINGS',
              message: `Unknown category: ${request.categoryId}`,
            },
          };
        }
        const entry = await overrideAiCacheEntry(domain, request.categoryId);
        await groupOpenCategoryWindows(settings);
        return { ok: true, data: entry };
      }
      case 'DELETE_AI_CACHE_ENTRY': {
        await deleteAiCacheEntry(request.domain);
        return { ok: true, data: null };
      }
      case 'CLEAR_AI_CACHE': {
        await clearAiCache();
        return { ok: true, data: null };
      }
      case 'GET_SHORTCUTS': {
        const commands = await chrome.commands.getAll();
        const shortcuts: ShortcutInfo[] = commands.map((command) => ({
          name: command.name ?? '',
          description: command.description ?? '',
          shortcut: command.shortcut ?? '',
        }));
        return { ok: true, data: shortcuts };
      }
      default:
        return {
          ok: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: `Unsupported request type: ${(request as { type: string }).type}`,
          },
        };
    }
  } catch (error) {
    return {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Unexpected error.',
      },
    };
  }
}

export function registerRouter(): void {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (
      sender?.id !== undefined &&
      chrome.runtime?.id !== undefined &&
      sender.id !== chrome.runtime.id
    ) {
      return false;
    }
    if (
      message === null ||
      typeof message !== 'object' ||
      typeof (message as { type?: unknown }).type !== 'string'
    ) {
      return false;
    }
    void handleMessage(message as BackgroundRequest).then(sendResponse);
    return true;
  });
}
