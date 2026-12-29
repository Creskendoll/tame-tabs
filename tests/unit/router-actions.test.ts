import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleMessage, registerRouter } from '../../src/background/router';
import { MANAGED_GROUPS_KEY, SETTINGS_KEY } from '../../src/background/storage';
import type { WindowGroupSnapshot } from '../../src/shared/messages';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type ManagedGroupRecord,
} from '../../src/shared/types';

interface FakeTab {
  id: number;
  windowId: number;
  url?: string;
  title?: string;
  pinned: boolean;
  groupId: number;
  active: boolean;
}

interface FakeGroup {
  id: number;
  windowId: number;
  title: string;
  color: string;
  collapsed: boolean;
  shared: boolean;
}

function createHarness(
  settingsOverrides: Partial<ExtensionSettings> = {},
  managed: Record<string, ManagedGroupRecord> = {},
) {
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: {
      ...DEFAULT_SETTINGS,
      strategy: 'domain',
      ...settingsOverrides,
      naming: { ...DEFAULT_SETTINGS.naming, ...(settingsOverrides.naming ?? {}) },
      ai: { ...DEFAULT_SETTINGS.ai, ...(settingsOverrides.ai ?? {}) },
    },
    [MANAGED_GROUPS_KEY]: structuredClone(managed),
  };
  let nextTabId = 1;
  let nextGroupId = 100;
  const tabs: FakeTab[] = [];
  const groups: FakeGroup[] = [];
  const messageListeners: Array<
    (message: unknown, sender: unknown, sendResponse: (response: unknown) => void) => unknown
  > = [];

  function addTab(input: {
    id?: number;
    windowId?: number;
    url?: string;
    title?: string;
    pinned?: boolean;
    groupId?: number;
  }): FakeTab {
    const tab: FakeTab = {
      id: input.id ?? nextTabId++,
      windowId: input.windowId ?? 1,
      url: input.url,
      title: input.title ?? input.url ?? '',
      pinned: input.pinned ?? false,
      groupId: input.groupId ?? -1,
      active: false,
    };
    tabs.push(tab);
    if (tab.id >= nextTabId) nextTabId = tab.id + 1;
    return tab;
  }

  function addGroup(
    input: { id?: number; windowId?: number; title?: string; color?: string } = {},
  ) {
    const group: FakeGroup = {
      id: input.id ?? nextGroupId++,
      windowId: input.windowId ?? 1,
      title: input.title ?? '',
      color: input.color ?? 'grey',
      collapsed: false,
      shared: false,
    };
    groups.push(group);
    if (group.id >= nextGroupId) nextGroupId = group.id + 1;
    return group;
  }

  function pruneEmptyGroups() {
    for (let index = groups.length - 1; index >= 0; index -= 1) {
      if (!tabs.some((tab) => tab.groupId === groups[index]!.id)) groups.splice(index, 1);
    }
  }

  const queryTabs = vi.fn<
    (query: { windowId?: number; groupId?: number; active?: boolean }) => Promise<FakeTab[]>
  >(async (query) => {
    return tabs
      .filter((tab) => query.windowId === undefined || tab.windowId === query.windowId)
      .filter((tab) => query.groupId === undefined || tab.groupId === query.groupId)
      .filter((tab) => query.active === undefined || tab.active === query.active)
      .map((tab) => ({ ...tab }));
  });

  const getTabMock = vi.fn<(tabId: number) => Promise<FakeTab>>(async (tabId) => {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    return { ...tab };
  });

  const updateTab = vi.fn<(tabId: number, props: Partial<FakeTab>) => Promise<FakeTab>>(
    async (tabId, props) => {
      const tab = tabs.find((candidate) => candidate.id === tabId);
      if (!tab) throw new Error(`Tab ${tabId} not found`);
      Object.assign(tab, props);
      return { ...tab };
    },
  );

  const ungroupTabs = vi.fn<(tabIds: number | number[]) => Promise<void>>(async (tabIds) => {
    const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
    for (const id of ids) {
      const tab = tabs.find((candidate) => candidate.id === id);
      if (tab) tab.groupId = -1;
    }
    pruneEmptyGroups();
  });

  const queryGroups = vi.fn<(query: { windowId?: number }) => Promise<FakeGroup[]>>(async (query) =>
    groups
      .filter((group) => query.windowId === undefined || group.windowId === query.windowId)
      .map((group) => ({ ...group })),
  );

  const updateGroup = vi.fn<(groupId: number, props: Partial<FakeGroup>) => Promise<FakeGroup>>(
    async (groupId, props) => {
      const group = groups.find((candidate) => candidate.id === groupId);
      if (!group) throw new Error(`Group ${groupId} not found`);
      Object.assign(group, props);
      return { ...group };
    },
  );

  const updateWindow = vi.fn<(windowId: number, props: { focused?: boolean }) => Promise<object>>(
    async (windowId, props) => ({ id: windowId, ...props }),
  );

  const chromeApi = {
    storage: {
      local: {
        get: vi.fn<(key: string | string[]) => Promise<Record<string, unknown>>>(async (key) => {
          const keys = Array.isArray(key) ? key : [key];
          const result: Record<string, unknown> = {};
          for (const item of keys) {
            if (item in store) result[item] = structuredClone(store[item]);
          }
          return result;
        }),
        set: vi.fn<(values: Record<string, unknown>) => Promise<void>>(async (values) => {
          for (const [key, value] of Object.entries(values)) {
            store[key] = structuredClone(value);
          }
        }),
      },
    },
    tabs: {
      query: queryTabs,
      get: getTabMock,
      update: updateTab,
      ungroup: ungroupTabs,
    },
    tabGroups: {
      query: queryGroups,
      update: updateGroup,
    },
    windows: {
      update: updateWindow,
    },
    runtime: {
      id: 'tame-tabs-extension',
      onMessage: {
        addListener: (
          fn: (
            message: unknown,
            sender: unknown,
            sendResponse: (response: unknown) => void,
          ) => unknown,
        ) => messageListeners.push(fn),
      },
    },
  };

  function managedRecords(): Record<string, ManagedGroupRecord> {
    return (store[MANAGED_GROUPS_KEY] as Record<string, ManagedGroupRecord>) ?? {};
  }

  function findTab(tabId: number): FakeTab {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    return tab;
  }

  function sendMessage(
    message: unknown,
    sender: { id?: string } = {},
  ): Promise<{ responded: boolean; response?: unknown }> {
    return new Promise((resolve) => {
      for (const listener of messageListeners) {
        let responded = false;
        const result = listener(message, sender, (response: unknown) => {
          responded = true;
          resolve({ responded, response });
        });
        if (result === false) resolve({ responded });
      }
    });
  }

  return {
    chrome: chromeApi,
    store,
    addTab,
    addGroup,
    getTab: findTab,
    getGroup: (groupId: number) => groups.find((group) => group.id === groupId),
    getTabs: () => tabs,
    managedRecords,
    sendMessage,
    updateTab,
    ungroupTabs,
    updateGroup,
    updateWindow,
  };
}

function setup(
  settingsOverrides: Partial<ExtensionSettings> = {},
  managed: Record<string, ManagedGroupRecord> = {},
) {
  const harness = createHarness(settingsOverrides, managed);
  vi.stubGlobal('chrome', harness.chrome);
  return harness;
}

function managedRecord(groupId: number, windowId = 1): ManagedGroupRecord {
  return {
    groupId,
    windowId,
    groupKey: 'domain:example.com',
    strategy: 'domain',
    createdAt: 1,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CP3.2 managed group router actions', () => {
  it('renames and recolors a managed group', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Old', color: 'grey' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });

    const rename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 200,
      title: 'Renamed',
    });
    expect(rename.ok).toBe(true);
    expect(h.updateGroup).toHaveBeenCalledWith(200, { title: 'Renamed' });
    expect(h.getGroup(200)?.title).toBe('Renamed');

    const recolor = await handleMessage({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 200,
      color: 'orange',
    });
    expect(recolor.ok).toBe(true);
    expect(h.updateGroup).toHaveBeenCalledWith(200, { color: 'orange' });
    expect(h.getGroup(200)?.color).toBe('orange');
    expect(h.managedRecords()['200']).toMatchObject({ customColor: true });
  });

  it('mutates user-created groups explicitly without adopting them', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Managed' });
    h.addGroup({ id: 500, title: 'Manual', color: 'grey' });
    const managedTab = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const userTabA = h.addTab({ url: 'https://example.org/a', groupId: 500 });
    const userTabB = h.addTab({ url: 'https://example.org/b', groupId: 500 });

    const rename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 500,
      title: 'Trip',
    });
    expect(rename).toMatchObject({ ok: true });
    expect(h.getGroup(500)?.title).toBe('Trip');
    expect(h.managedRecords()['500']).toBeUndefined();

    const recolor = await handleMessage({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 500,
      color: 'pink',
    });
    expect(recolor).toMatchObject({ ok: true });
    expect(h.getGroup(500)?.color).toBe('pink');
    expect(h.managedRecords()['500']).toBeUndefined();

    const ungroup = await handleMessage({ type: 'UNGROUP_TAB', tabId: userTabA.id });
    expect(ungroup).toMatchObject({ ok: true });
    expect(h.getTab(userTabA.id).groupId).toBe(-1);
    expect(h.getTab(userTabB.id).groupId).toBe(500);
    expect(h.getGroup(500)).toBeDefined();
    expect(h.managedRecords()['500']).toBeUndefined();

    const dissolve = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 500 });
    expect(dissolve).toMatchObject({ ok: true, data: null });
    expect(h.getTab(userTabB.id).groupId).toBe(-1);
    expect(h.getGroup(500)).toBeUndefined();
    expect(h.getTab(managedTab.id).groupId).toBe(200);
    expect(h.managedRecords()['200']).toEqual(managedRecord(200));
    expect(h.managedRecords()['500']).toBeUndefined();
  });

  it('returns GROUP_NOT_FOUND when mutating a nonexistent group', async () => {
    const h = setup({ minTabsPerGroup: 2 });
    h.addGroup({ id: 500, title: 'Manual', color: 'grey' });
    h.addTab({ url: 'https://example.org/a', groupId: 500 });

    const rename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 999,
      title: 'Missing',
    });
    expect(rename).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_FOUND', message: 'Group 999 not found.' },
    });

    const recolor = await handleMessage({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 999,
      color: 'pink',
    });
    expect(recolor).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_FOUND', message: 'Group 999 not found.' },
    });

    const dissolve = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 999 });
    expect(dissolve).toMatchObject({
      ok: false,
      error: { code: 'GROUP_NOT_FOUND', message: 'Group 999 not found.' },
    });

    expect(h.updateGroup).not.toHaveBeenCalled();
    expect(h.ungroupTabs).not.toHaveBeenCalled();
  });

  it('returns INVALID_SETTINGS for an invalid color on a user-created group', async () => {
    const h = setup({ minTabsPerGroup: 2 });
    h.addGroup({ id: 500, title: 'Manual', color: 'grey' });
    h.addTab({ url: 'https://example.org/a', groupId: 500 });

    const recolor = await handleMessage({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 500,
      color: 'magenta' as never,
    });
    expect(recolor).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SETTINGS' },
    });
    expect(h.updateGroup).not.toHaveBeenCalled();
    expect(h.managedRecords()).toEqual({});
  });

  it('dissolves a managed group and ungroups all of its tabs', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const outside = h.addTab({ url: 'https://other.org/x' });

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 200 });
    expect(result.ok).toBe(true);
    expect(h.getTab(a.id).groupId).toBe(-1);
    expect(h.getTab(b.id).groupId).toBe(-1);
    expect(h.getTab(outside.id).groupId).toBe(-1);
    expect(h.getGroup(200)).toBeUndefined();
    expect(h.managedRecords()).toEqual({});
  });

  it('ungroups a tab and auto-dissolves when the managed group drops below the minimum', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });

    const result = await handleMessage({ type: 'UNGROUP_TAB', tabId: a.id });
    expect(result.ok).toBe(true);
    expect(h.getTab(a.id).groupId).toBe(-1);
    expect(h.getTab(b.id).groupId).toBe(-1);
    expect(h.getGroup(200)).toBeUndefined();
    expect(h.managedRecords()).toEqual({});
  });

  it('keeps a managed group when ungrouping a tab leaves enough tabs', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const c = h.addTab({ url: 'https://example.com/c', groupId: 200 });

    const result = await handleMessage({ type: 'UNGROUP_TAB', tabId: a.id });
    expect(result.ok).toBe(true);
    expect(h.getTab(a.id).groupId).toBe(-1);
    expect(h.getTab(b.id).groupId).toBe(200);
    expect(h.getTab(c.id).groupId).toBe(200);
    expect(h.getGroup(200)).toBeDefined();
    expect(Object.keys(h.managedRecords())).toEqual(['200']);
  });

  it('refreshes managed group titles on naming updates without moving tabs or touching user groups', async () => {
    const h = setup(
      { minTabsPerGroup: 2, enabled: true },
      {
        '200': { ...managedRecord(200), defaultTitle: 'Example' },
        '201': {
          ...managedRecord(201),
          groupKey: 'domain:example.de',
          defaultTitle: 'Example.de',
          customTitle: true,
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example' });
    h.addGroup({ id: 201, title: 'My Custom' });
    h.addGroup({ id: 500, title: 'Manual' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const b = h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const c = h.addTab({ url: 'https://example.de/a', groupId: 201 });
    const d = h.addTab({ url: 'https://example.de/b', groupId: 201 });
    const u1 = h.addTab({ url: 'https://user.org/a', groupId: 500 });
    const u2 = h.addTab({ url: 'https://user.org/b', groupId: 500 });

    const result = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} [{count}]' } },
    });
    expect(result.ok).toBe(true);

    expect(h.getGroup(200)?.title).toBe('Example.com [2]');
    expect(h.getGroup(201)?.title).toBe('My Custom');
    expect(h.getGroup(500)?.title).toBe('Manual');
    expect(h.updateGroup).toHaveBeenCalledWith(200, { title: 'Example.com [2]' });
    expect(h.updateGroup).not.toHaveBeenCalledWith(201, expect.anything());
    expect(h.updateGroup).not.toHaveBeenCalledWith(500, expect.anything());
    expect(h.ungroupTabs).not.toHaveBeenCalled();
    expect(h.getTab(a.id).groupId).toBe(200);
    expect(h.getTab(b.id).groupId).toBe(200);
    expect(h.getTab(c.id).groupId).toBe(201);
    expect(h.getTab(d.id).groupId).toBe(201);
    expect(h.getTab(u1.id).groupId).toBe(500);
    expect(h.getTab(u2.id).groupId).toBe(500);
    expect(h.managedRecords()['200']).toMatchObject({ defaultTitle: 'Example.com [2]' });
    expect(h.managedRecords()['201']).toMatchObject({
      defaultTitle: 'Example.de [2]',
      customTitle: true,
    });
    expect(h.managedRecords()['500']).toBeUndefined();
  });

  it('skips managed group title refreshes while the extension is disabled', async () => {
    const h = setup(
      { minTabsPerGroup: 2, enabled: false },
      { '200': { ...managedRecord(200), defaultTitle: 'Example' } },
    );
    h.addGroup({ id: 200, title: 'Example' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });

    const result = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} [{count}]' } },
    });
    expect(result.ok).toBe(true);
    expect(h.getGroup(200)?.title).toBe('Example');
    expect(h.updateGroup).not.toHaveBeenCalled();
  });

  it('records defaultTitle and customTitle across manual renames and resets', async () => {
    const h = setup(
      { minTabsPerGroup: 2 },
      {
        '200': { ...managedRecord(200), defaultTitle: 'Example' },
        '201': managedRecord(201),
      },
    );
    h.addGroup({ id: 200, title: 'Example' });
    h.addGroup({ id: 201, title: 'Legacy Title' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 201 });

    const customRename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 200,
      title: 'Custom',
    });
    expect(customRename.ok).toBe(true);
    expect(h.managedRecords()['200']).toMatchObject({
      defaultTitle: 'Example',
      customTitle: true,
    });

    const reset = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 200,
      title: 'Example',
    });
    expect(reset.ok).toBe(true);
    expect(h.managedRecords()['200']).toMatchObject({
      defaultTitle: 'Example',
      customTitle: false,
    });

    const legacyRename = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 201,
      title: 'New Name',
    });
    expect(legacyRename.ok).toBe(true);
    expect(h.managedRecords()['201']).toMatchObject({
      defaultTitle: 'Legacy Title',
      customTitle: true,
    });

    const legacyReset = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 201,
      title: 'Legacy Title',
    });
    expect(legacyReset.ok).toBe(true);
    expect(h.managedRecords()['201']).toMatchObject({
      defaultTitle: 'Legacy Title',
      customTitle: false,
    });
  });

  it('does not mark a legacy group custom when renamed back to its existing live title', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '201': managedRecord(201) });
    h.addGroup({ id: 201, title: 'Legacy Title' });
    h.addTab({ url: 'https://example.com/a', groupId: 201 });
    h.addTab({ url: 'https://example.com/b', groupId: 201 });

    const sameTitle = await handleMessage({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 201,
      title: 'Legacy Title',
    });
    expect(sameTitle.ok).toBe(true);
    expect(h.managedRecords()['201']).toMatchObject({
      defaultTitle: 'Legacy Title',
      customTitle: false,
    });

    const update = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} [{count}]' } },
    });
    expect(update.ok).toBe(true);
    expect(h.updateGroup).toHaveBeenLastCalledWith(201, { title: 'Example [2]' });
    expect(h.getGroup(201)?.title).toBe('Example [2]');
    expect(h.managedRecords()['201']).toMatchObject({
      defaultTitle: 'Example [2]',
      customTitle: false,
    });
  });

  it('exposes defaultTitle on managed groups in window snapshots', async () => {
    const h = setup(
      { minTabsPerGroup: 2 },
      { '200': { ...managedRecord(200), defaultTitle: 'Example' } },
    );
    h.addGroup({ id: 200, title: 'Custom' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });

    const result = await handleMessage({ type: 'GET_WINDOW_SNAPSHOT', windowId: 1 });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected snapshot success');
    const snapshot = result.data as WindowGroupSnapshot;
    expect(snapshot.groups[0]).toMatchObject({
      groupId: 200,
      title: 'Custom',
      defaultTitle: 'Example',
    });
  });

  it('focuses a tab and its window for both managed and user-created groups', async () => {
    const h = setup({ minTabsPerGroup: 2 }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Managed' });
    h.addGroup({ id: 500, title: 'Manual' });
    const managedTab = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const userTab = h.addTab({ url: 'https://example.org/b', groupId: 500 });

    const managedFocus = await handleMessage({
      type: 'FOCUS_TAB',
      tabId: managedTab.id,
      windowId: 1,
    });
    expect(managedFocus.ok).toBe(true);
    expect(h.updateTab).toHaveBeenCalledWith(managedTab.id, { active: true });
    expect(h.updateWindow).toHaveBeenCalledWith(1, { focused: true });
    expect(h.managedRecords()).toEqual({ '200': managedRecord(200) });

    const userFocus = await handleMessage({
      type: 'FOCUS_TAB',
      tabId: userTab.id,
      windowId: 1,
    });
    expect(userFocus.ok).toBe(true);
    expect(h.updateTab).toHaveBeenCalledWith(userTab.id, { active: true });
    expect(h.updateWindow).toHaveBeenCalledTimes(2);
  });

  it('focuses the tab current window when it moved to another window', async () => {
    const h = setup({ minTabsPerGroup: 2 });
    const movedTab = h.addTab({ url: 'https://example.com/a', windowId: 2 });

    const result = await handleMessage({
      type: 'FOCUS_TAB',
      tabId: movedTab.id,
      windowId: 1,
    });

    expect(result.ok).toBe(true);
    expect(h.updateTab).toHaveBeenCalledWith(movedTab.id, { active: true });
    expect(h.updateWindow).toHaveBeenCalledWith(2, { focused: true });
  });

  it('persists concurrent settings patches without losing either field', async () => {
    const h = setup({
      enabled: true,
      autoGrouping: false,
      autoPreventDuplicates: false,
      strategy: 'domain',
    });

    const [first, second] = await Promise.all([
      handleMessage({ type: 'UPDATE_SETTINGS', patch: { autoGrouping: true } }),
      handleMessage({ type: 'UPDATE_SETTINGS', patch: { autoPreventDuplicates: true } }),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(h.store[SETTINGS_KEY]).toMatchObject({
      autoGrouping: true,
      autoPreventDuplicates: true,
    });
  });

  it('rejects invalid settings patches and leaves persisted settings unchanged', async () => {
    const h = setup({ enabled: true, autoGrouping: false, strategy: 'domain' });

    const invalidStrategy = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { strategy: 'invalid' as ExtensionSettings['strategy'] },
    });
    expect(invalidStrategy).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SETTINGS' },
    });

    const malformedRules = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: {
        domainRules: [
          { domain: 'example.com', categoryId: 'development' },
        ] as unknown as ExtensionSettings['domainRules'],
      },
    });
    expect(malformedRules).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SETTINGS' },
    });

    const persisted = h.store[SETTINGS_KEY] as ExtensionSettings;
    expect(persisted.strategy).toBe('domain');
    expect(persisted.domainRules).toEqual([]);
  });

  it('skips title refreshes when naming and locale patches are unchanged', async () => {
    const h = setup(
      {
        minTabsPerGroup: 2,
        enabled: true,
        naming: DEFAULT_SETTINGS.naming,
        locale: DEFAULT_SETTINGS.locale,
      },
      { '200': { ...managedRecord(200), defaultTitle: 'Old' } },
    );
    h.addGroup({ id: 200, title: 'Old' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    h.updateGroup.mockClear();

    const sameNaming = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { naming: DEFAULT_SETTINGS.naming },
    });
    expect(sameNaming.ok).toBe(true);
    expect(h.updateGroup).not.toHaveBeenCalled();

    const sameLocale = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { locale: DEFAULT_SETTINGS.locale },
    });
    expect(sameLocale.ok).toBe(true);
    expect(h.updateGroup).not.toHaveBeenCalled();
  });

  it('clears removed category references from the AI cache', async () => {
    const customCategory = {
      id: 'custom-gaming',
      builtIn: false,
      customLabel: 'Gaming',
      color: 'orange' as const,
    };
    const h = setup({
      strategy: 'category',
      enabled: true,
      categories: [...DEFAULT_SETTINGS.categories, customCategory],
    });
    h.store.tt_ai_cache = {
      'steam.com': {
        domain: 'steam.com',
        categoryId: 'custom-gaming',
        source: 'ai',
        updatedAt: 1,
      },
      'github.com': {
        domain: 'github.com',
        categoryId: 'development',
        source: 'ai',
        updatedAt: 2,
      },
    };

    const result = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { categories: DEFAULT_SETTINGS.categories },
    });

    expect(result.ok).toBe(true);
    expect(h.store.tt_ai_cache).toMatchObject({
      'steam.com': { categoryId: null },
      'github.com': { categoryId: 'development' },
    });
  });

  it('refreshes colliding domain titles when DISSOLVE_MANAGED_GROUP removes the other group', async () => {
    const h = setup(
      { strategy: 'domain', minTabsPerGroup: 2, enabled: true },
      {
        '200': {
          ...managedRecord(200),
          groupKey: 'domain:example.com',
          defaultTitle: 'Example.com',
        },
        '201': {
          ...managedRecord(201),
          groupKey: 'domain:example.de',
          defaultTitle: 'Example.de',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example.com' });
    h.addGroup({ id: 201, title: 'Example.de' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    h.addTab({ url: 'https://example.de/a', groupId: 201 });
    h.addTab({ url: 'https://example.de/b', groupId: 201 });

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 201 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(200)?.title).toBe('Example');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Example');
  });

  it('refreshes {count} titles when DISSOLVE_MANAGED_GROUP removes a non-domain group', async () => {
    const h = setup(
      {
        strategy: 'subdirectory',
        minTabsPerGroup: 2,
        enabled: true,
        naming: { ...DEFAULT_SETTINGS.naming, category: '{category} ({count})' },
      },
      {
        '200': {
          ...managedRecord(200),
          groupKey: 'cat:development',
          strategy: 'override',
          defaultTitle: 'Development (1)',
        },
        '201': {
          ...managedRecord(201),
          groupKey: 'cat:news',
          strategy: 'override',
          defaultTitle: 'News (1)',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Development (1)' });
    h.addGroup({ id: 201, title: 'News (1)' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    h.addTab({ url: 'https://news.example/a', groupId: 201 });

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 201 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(200)?.title).toBe('Development (2)');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Development (2)');
  });

  it('ignores messages from another extension id', async () => {
    const h = setup({ enabled: true, autoGrouping: false }, { '200': managedRecord(200) });
    h.addGroup({ id: 200, title: 'Example' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    registerRouter();

    const foreign = await h.sendMessage(
      { type: 'UPDATE_SETTINGS', patch: { autoGrouping: true } },
      { id: 'other-extension' },
    );
    expect(foreign.responded).toBe(false);
    const settingsAfterForeign = await handleMessage({ type: 'GET_SETTINGS' });
    expect(settingsAfterForeign).toMatchObject({ ok: true, data: { autoGrouping: false } });

    const own = await h.sendMessage({ type: 'GET_SETTINGS' }, { id: 'tame-tabs-extension' });
    expect(own).toMatchObject({ responded: true, response: { ok: true } });
  });
});
