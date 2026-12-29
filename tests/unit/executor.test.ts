import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  handleGroupRemoved,
  handleTabDetached,
  handleTabNavigation,
  handleTabRemoved,
  refreshManagedGroupColors,
  refreshManagedGroupTitles,
} from '../../src/background/executor';
import { handleMessage } from '../../src/background/router';
import { MANAGED_GROUPS_KEY, SETTINGS_KEY } from '../../src/background/storage';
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
  status?: string;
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
      strategy: 'subdirectory',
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

  function addTab(input: {
    id?: number;
    url?: string;
    title?: string;
    status?: string;
    groupId?: number;
    windowId?: number;
  }): FakeTab {
    const tab: FakeTab = {
      id: input.id ?? nextTabId++,
      windowId: input.windowId ?? 1,
      url: input.url,
      title: input.title ?? input.url ?? '',
      status: input.status,
      pinned: false,
      groupId: input.groupId ?? -1,
      active: false,
    };
    tabs.push(tab);
    if (tab.id >= nextTabId) nextTabId = tab.id + 1;
    return tab;
  }

  function addGroup(
    input: { id?: number; title?: string; windowId?: number; color?: string } = {},
  ): FakeGroup {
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
  >(async (query) =>
    tabs
      .filter((tab) => query.windowId === undefined || tab.windowId === query.windowId)
      .filter((tab) => query.groupId === undefined || tab.groupId === query.groupId)
      .filter((tab) => query.active === undefined || tab.active === query.active)
      .map((tab) => ({ ...tab })),
  );

  const groupTabs = vi.fn<
    (options: {
      tabIds: number | number[];
      groupId?: number;
      createProperties?: { windowId?: number };
    }) => Promise<number>
  >(async (options) => {
    const ids = Array.isArray(options.tabIds) ? options.tabIds : [options.tabIds];
    let groupId = options.groupId;
    if (groupId === undefined) {
      const first = tabs.find((tab) => tab.id === ids[0]);
      groupId = nextGroupId++;
      groups.push({
        id: groupId,
        windowId: options.createProperties?.windowId ?? first?.windowId ?? 1,
        title: '',
        color: 'grey',
        collapsed: false,
        shared: false,
      });
    }
    if (!groups.some((group) => group.id === groupId)) {
      throw new Error(`No group with id: ${groupId}`);
    }
    for (const id of ids) {
      const tab = tabs.find((candidate) => candidate.id === id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      tab.groupId = groupId;
    }
    pruneEmptyGroups();
    return groupId;
  });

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
      group: groupTabs,
      ungroup: ungroupTabs,
    },
    tabGroups: {
      query: queryGroups,
      update: updateGroup,
    },
    windows: {
      getLastFocused: vi.fn<() => Promise<{ id: number }>>(async () => ({ id: 1 })),
    },
  };

  return {
    chrome: chromeApi,
    addTab,
    addGroup,
    groupTabs,
    getGroup: (groupId: number) => groups.find((group) => group.id === groupId),
    getGroups: () => groups,
    getTab: (tabId: number) => tabs.find((tab) => tab.id === tabId),
    getTabs: () => tabs,
    managedRecords: () => (store[MANAGED_GROUPS_KEY] as Record<string, ManagedGroupRecord>) ?? {},
    removeGroupFromChrome: (groupId: number) => {
      const index = groups.findIndex((group) => group.id === groupId);
      if (index >= 0) groups.splice(index, 1);
      for (const tab of tabs) {
        if (tab.groupId === groupId) tab.groupId = -1;
      }
    },
    updateGroup,
  };
}

function subdirectoryRecord(
  groupId: number,
  path: string,
  defaultTitle: string,
  extra: Partial<ManagedGroupRecord> = {},
): ManagedGroupRecord {
  return {
    groupId,
    windowId: 1,
    groupKey: `subdir:github.com/${path}`,
    strategy: 'subdirectory',
    createdAt: 1,
    defaultTitle,
    ...extra,
  };
}

function collidingManaged(): Record<string, ManagedGroupRecord> {
  return {
    '200': subdirectoryRecord(200, 'creskendoll/notefy/pull', 'Github • Notefy • Pull'),
    '201': subdirectoryRecord(201, 'creskendoll/tame-tabs/pull', 'Github • Tame-tabs • Pull'),
  };
}

function seedCollidingPair(
  h: ReturnType<typeof createHarness>,
  options: { notefyTitle?: string } = {},
) {
  h.addGroup({ id: 200, title: options.notefyTitle ?? 'Github • Notefy • Pull' });
  h.addGroup({ id: 201, title: 'Github • Tame-tabs • Pull' });
  h.addTab({ url: 'https://github.com/Creskendoll/notefy/pull/1', groupId: 200 });
  h.addTab({ url: 'https://github.com/Creskendoll/notefy/pull/2', groupId: 200 });
  h.addTab({ url: 'https://github.com/Creskendoll/tame-tabs/pull/1', groupId: 201 });
  h.addTab({ url: 'https://github.com/Creskendoll/tame-tabs/pull/2', groupId: 201 });
}

function setup(
  settingsOverrides: Partial<ExtensionSettings> = {},
  managed: Record<string, ManagedGroupRecord> = collidingManaged(),
) {
  const harness = createHarness(settingsOverrides, managed);
  vi.stubGlobal('chrome', harness.chrome);
  return harness;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('subdirectory managed group title refresh', () => {
  it('refreshes titles live when switching between {path:first}, {path:last}, and {path:full}', async () => {
    const h = setup();
    seedCollidingPair(h);

    await refreshManagedGroupTitles({
      ...DEFAULT_SETTINGS,
      strategy: 'subdirectory',
      naming: {
        ...DEFAULT_SETTINGS.naming,
        subdirectory: '{domain}{sep}{path:first}',
        separator: ' • ',
      },
    });
    expect(h.getGroup(200)?.title).toBe('Github • Notefy');
    expect(h.getGroup(201)?.title).toBe('Github • Tame-tabs');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Notefy');
    expect(h.managedRecords()['201']?.defaultTitle).toBe('Github • Tame-tabs');

    await refreshManagedGroupTitles({
      ...DEFAULT_SETTINGS,
      strategy: 'subdirectory',
      naming: {
        ...DEFAULT_SETTINGS.naming,
        subdirectory: '{domain}{sep}{path:last}',
        separator: ' • ',
      },
    });
    expect(h.getGroup(200)?.title).toBe('Github • Notefy • Pull');
    expect(h.getGroup(201)?.title).toBe('Github • Tame-tabs • Pull');

    await refreshManagedGroupTitles({
      ...DEFAULT_SETTINGS,
      strategy: 'subdirectory',
      naming: {
        ...DEFAULT_SETTINGS.naming,
        subdirectory: '{domain}.{tld}{sep}{path:full} ({count})',
        separator: ' / ',
      },
    });
    expect(h.getGroup(200)?.title).toBe('Github.com / Creskendoll / Notefy / Pull (2)');
    expect(h.getGroup(201)?.title).toBe('Github.com / Creskendoll / Tame-tabs / Pull (2)');
    expect(h.managedRecords()['200']?.defaultTitle).toBe(
      'Github.com / Creskendoll / Notefy / Pull (2)',
    );
    expect(h.managedRecords()['201']?.defaultTitle).toBe(
      'Github.com / Creskendoll / Tame-tabs / Pull (2)',
    );
  });

  it('re-simplifies the remaining title when closing a tab dissolves the colliding group', async () => {
    const h = setup();
    seedCollidingPair(h);
    const closingTab = h
      .getTabs()
      .find((tab) => tab.groupId === 201 && tab.url?.endsWith('/pull/2'));
    if (!closingTab) throw new Error('Expected closing tab');
    h.getTabs().splice(h.getTabs().indexOf(closingTab), 1);

    await handleTabRemoved(1);

    expect(h.getGroup(201)).toBeUndefined();
    expect(h.managedRecords()['201']).toBeUndefined();
    expect(h.getGroup(200)?.title).toBe('Github • Creskendoll');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Creskendoll');
  });

  it('re-simplifies remaining titles when DISSOLVE_MANAGED_GROUP removes the colliding group', async () => {
    const h = setup();
    seedCollidingPair(h);

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 201 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(201)).toBeUndefined();
    expect(h.getGroup(200)?.title).toBe('Github • Creskendoll');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Creskendoll');
  });

  it('re-simplifies remaining titles when Chrome removes the colliding group', async () => {
    const h = setup();
    seedCollidingPair(h);
    h.removeGroupFromChrome(201);

    await handleGroupRemoved({ id: 201, windowId: 1 } as chrome.tabGroups.TabGroup);

    expect(h.managedRecords()['201']).toBeUndefined();
    expect(h.getGroup(200)?.title).toBe('Github • Creskendoll');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Creskendoll');
  });

  it('re-simplifies a remaining group after its colliding org bubble group is dissolved', async () => {
    const managed: Record<string, ManagedGroupRecord> = {
      '200': {
        groupId: 200,
        windowId: 1,
        groupKey: 'subdir:github.com/acme',
        strategy: 'subdirectory',
        createdAt: 1,
        defaultTitle: 'Github • Acme',
      },
      '201': subdirectoryRecord(201, 'acme/acme-api/pull', 'Github • Acme-api'),
    };
    const h = setup({}, managed);
    h.addGroup({ id: 200, title: 'Github • Acme' });
    h.addGroup({ id: 201, title: 'Github • Acme-api' });
    h.addTab({ url: 'https://github.com/acme/billing/pull/1', groupId: 200 });
    h.addTab({ url: 'https://github.com/acme/billing/pull/2', groupId: 200 });
    h.addTab({ url: 'https://github.com/acme/acme-api/pull/1', groupId: 201 });
    h.addTab({ url: 'https://github.com/acme/acme-api/pull/2', groupId: 201 });

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 200 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(200)).toBeUndefined();
    expect(h.getGroup(201)?.title).toBe('Github • Acme');
    expect(h.managedRecords()['201']?.defaultTitle).toBe('Github • Acme');
  });

  it('re-simplifies remaining titles under {path:last} when a colliding group is removed', async () => {
    const h = setup({
      naming: {
        ...DEFAULT_SETTINGS.naming,
        subdirectory: '{domain}{sep}{path:last}',
        separator: ' • ',
      },
    });
    seedCollidingPair(h);

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 201 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(201)).toBeUndefined();
    expect(h.getGroup(200)?.title).toBe('Github • Pull');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Pull');
  });

  it('preserves a custom live title while updating defaultTitle after re-simplification', async () => {
    const h = setup(
      {},
      {
        ...collidingManaged(),
        '200': subdirectoryRecord(200, 'creskendoll/notefy/pull', 'Github • Notefy • Pull', {
          customTitle: true,
        }),
      },
    );
    seedCollidingPair(h, { notefyTitle: 'My PRs' });

    await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 201 });

    expect(h.getGroup(200)?.title).toBe('My PRs');
    expect(h.managedRecords()['200']).toMatchObject({
      defaultTitle: 'Github • Creskendoll',
      customTitle: true,
    });
    expect(h.updateGroup.mock.calls.filter(([groupId]) => groupId === 200)).toEqual([]);
  });

  it('re-simplifies a domain TLD collision when the other group is removed in Chrome', async () => {
    const managed: Record<string, ManagedGroupRecord> = {
      '200': {
        groupId: 200,
        windowId: 1,
        groupKey: 'domain:example.com',
        strategy: 'domain',
        createdAt: 1,
        defaultTitle: 'Example.com',
      },
      '201': {
        groupId: 201,
        windowId: 1,
        groupKey: 'domain:example.de',
        strategy: 'domain',
        createdAt: 2,
        defaultTitle: 'Example.de',
      },
    };
    const h = setup({ strategy: 'domain', minTabsPerGroup: 2 }, managed);
    h.addGroup({ id: 200, title: 'Example.com' });
    h.addGroup({ id: 201, title: 'Example.de' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    h.addTab({ url: 'https://example.de/a', groupId: 201 });
    h.addTab({ url: 'https://example.de/b', groupId: 201 });
    h.removeGroupFromChrome(201);

    await handleGroupRemoved({ id: 201, windowId: 1 } as chrome.tabGroups.TabGroup);

    expect(h.getGroup(200)?.title).toBe('Example');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Example');
    expect(h.managedRecords()['201']).toBeUndefined();
  });

  it('refreshes a {count} title when a tab is closed from a surviving managed group', async () => {
    const h = setup(
      {
        strategy: 'domain',
        minTabsPerGroup: 2,
        naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} ({count})' },
      },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example (3)',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example (3)' });
    const a = h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    h.addTab({ url: 'https://example.com/c', groupId: 200 });
    const closing = h.getTabs().find((tab) => tab.id === a.id);
    if (!closing) throw new Error('Expected closing tab');
    h.getTabs().splice(h.getTabs().indexOf(closing), 1);

    await handleTabRemoved(1);

    expect(h.getGroup(200)?.title).toBe('Example (2)');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Example (2)');
  });

  it('refreshes a {count} title when a tab is detached from a surviving managed group', async () => {
    const h = setup(
      {
        strategy: 'domain',
        minTabsPerGroup: 2,
        naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} ({count})' },
      },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example (3)',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example (3)' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    const detached = h.addTab({ url: 'https://example.com/b', groupId: 200 });
    h.addTab({ url: 'https://example.com/c', groupId: 200 });
    detached.windowId = 2;
    detached.groupId = -1;

    await handleTabDetached(1);

    expect(h.getGroup(200)?.title).toBe('Example (2)');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Example (2)');
  });
});

describe('managed group lifecycle hardening', () => {
  it('preserves a customColor managed group during GROUP_NOW', async () => {
    const h = setup(
      {
        strategy: 'domain',
        minTabsPerGroup: 2,
        colorMode: 'fixed',
        fixedColor: 'blue',
      },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example',
          customColor: true,
        },
      },
    );
    const group = h.addGroup({ id: 200, title: 'Example', color: 'pink' });
    group.color = 'pink';
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(200)?.color).toBe('pink');
    expect(h.managedRecords()['200']?.customColor).toBe(true);
    expect(h.updateGroup).not.toHaveBeenCalledWith(200, expect.objectContaining({ color: 'blue' }));
  });

  it('clears customColor and recolors managed groups when color settings change', async () => {
    const h = setup(
      {
        strategy: 'domain',
        minTabsPerGroup: 2,
        colorMode: 'deterministic',
        fixedColor: 'blue',
      },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example',
          customColor: true,
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example', color: 'pink' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });

    const result = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { colorMode: 'fixed', fixedColor: 'orange' },
    });

    expect(result.ok).toBe(true);
    expect(h.getGroup(200)?.color).toBe('orange');
    expect(h.managedRecords()['200']?.customColor).toBe(false);
  });

  it('continues the plan when a group mutation fails with a closed-tab error', async () => {
    const h = setup(
      { strategy: 'domain', minTabsPerGroup: 2 },
      {
        '300': {
          groupId: 300,
          windowId: 1,
          groupKey: 'domain:stale.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Stale',
        },
      },
    );
    h.addGroup({ id: 300, title: 'Stale' });
    const baseGroup = h.groupTabs.getMockImplementation()!;
    let creationCount = 0;
    h.groupTabs.mockImplementation(async (options) => {
      if (options.groupId === undefined) {
        creationCount += 1;
        if (creationCount === 1) throw new Error('No tab with id: 1');
      }
      return baseGroup(options);
    });
    h.addTab({ url: 'https://example.com/a' });
    h.addTab({ url: 'https://example.com/b' });
    h.addTab({ url: 'https://other.org/a' });
    h.addTab({ url: 'https://other.org/b' });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });

    expect(result).toMatchObject({ ok: true, data: { groupCount: 2, groupedTabCount: 4 } });
    expect(creationCount).toBe(2);
    expect(h.getGroups().find((group) => group.title === 'Other')).toBeDefined();
    const records = Object.values(h.managedRecords());
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ groupKey: 'domain:other.org' });
  });

  it('registers a new group before chrome.tabGroups.update fails with a closed-group error', async () => {
    const h = setup({ strategy: 'domain', minTabsPerGroup: 2 });
    const baseUpdate = h.updateGroup.getMockImplementation()!;
    h.updateGroup.mockImplementation(async (groupId, props) => {
      if (props.title === 'Example') throw new Error(`No group with id: ${groupId}`);
      return baseUpdate(groupId, props);
    });
    h.addTab({ url: 'https://example.com/a' });
    h.addTab({ url: 'https://example.com/b' });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });

    expect(result.ok).toBe(true);
    const records = Object.values(h.managedRecords());
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ groupKey: 'domain:example.com' });
  });

  it('prunes missing-window records during title refresh instead of rejecting', async () => {
    const h = setup(
      { strategy: 'domain', minTabsPerGroup: 2 },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example',
        },
        '900': {
          groupId: 900,
          windowId: 9,
          groupKey: 'domain:example.org',
          strategy: 'domain',
          createdAt: 2,
          defaultTitle: 'Example',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const baseQueryGroups = h.chrome.tabGroups.query.getMockImplementation()!;
    h.chrome.tabGroups.query.mockImplementation(async (query) => {
      if (query.windowId === 9) throw new Error('No window with id: 9');
      return baseQueryGroups(query);
    });
    const settings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      strategy: 'domain',
      naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} ({count})' },
    };

    await refreshManagedGroupTitles(settings);

    expect(h.getGroup(200)?.title).toBe('Example (2)');
    expect(h.managedRecords()['900']).toBeUndefined();
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Example (2)');
  });

  it('prunes missing-window records during color refresh instead of rejecting', async () => {
    const h = setup(
      { strategy: 'domain', minTabsPerGroup: 2 },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.com',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example',
        },
        '900': {
          groupId: 900,
          windowId: 9,
          groupKey: 'domain:example.org',
          strategy: 'domain',
          createdAt: 2,
          defaultTitle: 'Example',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example', color: 'grey' });
    h.addTab({ url: 'https://example.com/a', groupId: 200 });
    h.addTab({ url: 'https://example.com/b', groupId: 200 });
    const baseQueryGroups = h.chrome.tabGroups.query.getMockImplementation()!;
    h.chrome.tabGroups.query.mockImplementation(async (query) => {
      if (query.windowId === 9) throw new Error('No window with id: 9');
      return baseQueryGroups(query);
    });
    const settings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      strategy: 'domain',
      colorMode: 'fixed',
      fixedColor: 'orange',
    };

    await refreshManagedGroupColors(settings);

    expect(h.getGroup(200)?.color).toBe('orange');
    expect(h.managedRecords()['900']).toBeUndefined();
  });

  it('continues ungroup cleanup when one obsolete group hits a closed-tab error', async () => {
    const h = setup(
      { strategy: 'domain', minTabsPerGroup: 3 },
      {
        '300': {
          groupId: 300,
          windowId: 1,
          groupKey: 'domain:old-one.example',
          strategy: 'domain',
          createdAt: 1,
        },
        '301': {
          groupId: 301,
          windowId: 1,
          groupKey: 'domain:old-two.example',
          strategy: 'domain',
          createdAt: 2,
        },
      },
    );
    h.addGroup({ id: 300, title: 'Old one' });
    h.addGroup({ id: 301, title: 'Old two' });
    h.addTab({ url: 'https://old-one.example/a', groupId: 300 });
    h.addTab({ url: 'https://old-one.example/b', groupId: 300 });
    const otherA = h.addTab({ url: 'https://old-two.example/a', groupId: 301 });
    const otherB = h.addTab({ url: 'https://old-two.example/b', groupId: 301 });
    const baseUngroup = h.chrome.tabs.ungroup.getMockImplementation()!;
    let failed = false;
    h.chrome.tabs.ungroup.mockImplementation(async (tabIds) => {
      if (!failed) {
        failed = true;
        throw new Error('No tab with id: 1');
      }
      return baseUngroup(tabIds);
    });

    const result = await handleMessage({ type: 'GROUP_NOW', windowId: 1 });

    expect(result.ok).toBe(true);
    expect(h.getTab(otherA.id)?.groupId).toBe(-1);
    expect(h.getTab(otherB.id)?.groupId).toBe(-1);
    expect(h.managedRecords()).toEqual({});
  });

  it('does not throw when a tab closes during auto-grouping navigation', async () => {
    const h = setup({ strategy: 'domain', autoGrouping: true, minTabsPerGroup: 2 });
    h.addTab({ url: 'https://example.com/a' });
    const closing = h.addTab({ url: 'https://example.com/b' });
    h.groupTabs.mockRejectedValueOnce(new Error(`No tab with id: ${closing.id}`));

    await expect(handleTabNavigation(1, closing.id)).resolves.toBeUndefined();
    expect(h.managedRecords()).toEqual({});
  });

  it('splits nested subdirectory paths out of another managed group and dissolves the source', async () => {
    const h = setup(
      { strategy: 'subdirectory', autoGrouping: true, minTabsPerGroup: 2 },
      {
        '200': subdirectoryRecord(200, 'example.de/foo', 'Example • Foo', {
          groupKey: 'subdir:example.de/foo',
        }),
      },
    );
    h.addGroup({ id: 200, title: 'Example • Foo' });
    const barTab = h.addTab({ url: 'https://example.de/foo/bar/1', groupId: 200 });
    const fooTab = h.addTab({ url: 'https://example.de/foo/a', groupId: 200 });
    const newTab = h.addTab({ url: 'https://example.de/foo/bar/2' });

    await handleTabNavigation(1, newTab.id);

    const groups = h.getGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0]?.title).toBe('Example • Foo');
    expect(
      h
        .getTabs()
        .filter((tab) => tab.groupId === groups[0]!.id)
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([barTab.id, newTab.id].sort());
    expect(h.getTab(fooTab.id)?.groupId).toBe(-1);
    expect(h.managedRecords()['200']).toBeUndefined();
    const records = Object.values(h.managedRecords());
    expect(records).toHaveLength(1);
    expect(records[0]?.groupKey).toBe('subdir:example.de/foo/bar');
  });

  it('never pulls tabs out of user-created groups during subdirectory navigation', async () => {
    const h = setup({ strategy: 'subdirectory', autoGrouping: true, minTabsPerGroup: 2 });
    h.addGroup({ id: 500, title: 'Manual' });
    h.addTab({ url: 'https://example.de/foo/bar/1', groupId: 500 });
    h.addTab({ url: 'https://example.de/foo/bar/2', groupId: 500 });
    const newTab = h.addTab({ url: 'https://example.de/foo/bar/3' });

    await handleTabNavigation(1, newTab.id);

    expect(h.getGroups()).toHaveLength(1);
    expect(h.getGroups()[0]?.id).toBe(500);
    expect(h.getTab(newTab.id)?.groupId).toBe(-1);
    expect(h.managedRecords()).toEqual({});
  });

  it('refreshes a {count} title when a tab joins an existing managed group on navigation', async () => {
    const h = setup(
      {
        strategy: 'domain',
        autoGrouping: true,
        minTabsPerGroup: 2,
        naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain} ({count})' },
      },
      {
        '200': {
          groupId: 200,
          windowId: 1,
          groupKey: 'domain:example.de',
          strategy: 'domain',
          createdAt: 1,
          defaultTitle: 'Example (2)',
        },
      },
    );
    h.addGroup({ id: 200, title: 'Example (2)' });
    h.addTab({ url: 'https://example.de/a', groupId: 200 });
    h.addTab({ url: 'https://example.de/b', groupId: 200 });
    const joining = h.addTab({ url: 'https://example.de/pricing' });

    await handleTabNavigation(1, joining.id);

    expect(h.getTab(joining.id)?.groupId).toBe(200);
    expect(h.getGroup(200)?.title).toBe('Example (3)');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Example (3)');
  });

  it('disambiguates colliding subdomains in recomputeManagedTitles when respectSubdomains is true', async () => {
    const managed: Record<string, ManagedGroupRecord> = {
      '200': {
        groupId: 200,
        windowId: 1,
        groupKey: 'domain:docs.google.com',
        strategy: 'domain',
        createdAt: 1,
        defaultTitle: 'Google',
      },
      '201': {
        groupId: 201,
        windowId: 1,
        groupKey: 'domain:mail.google.com',
        strategy: 'domain',
        createdAt: 2,
        defaultTitle: 'Google',
      },
    };
    const h = setup({ strategy: 'domain', respectSubdomains: true, minTabsPerGroup: 2 }, managed);
    h.addGroup({ id: 200, title: 'Google' });
    h.addGroup({ id: 201, title: 'Google' });
    h.addTab({ url: 'https://docs.google.com/a', groupId: 200 });
    h.addTab({ url: 'https://docs.google.com/b', groupId: 200 });
    h.addTab({ url: 'https://mail.google.com/a', groupId: 201 });
    h.addTab({ url: 'https://mail.google.com/b', groupId: 201 });

    await refreshManagedGroupTitles({
      ...DEFAULT_SETTINGS,
      strategy: 'domain',
      respectSubdomains: true,
      naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain}' },
    });

    expect(h.getGroup(200)?.title).toBe('docs.Google');
    expect(h.getGroup(201)?.title).toBe('mail.Google');
  });
});
