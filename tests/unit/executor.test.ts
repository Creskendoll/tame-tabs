import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  handleGroupRemoved,
  handleTabRemoved,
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
    groupId?: number;
    windowId?: number;
  }): FakeTab {
    const tab: FakeTab = {
      id: input.id ?? nextTabId++,
      windowId: input.windowId ?? 1,
      url: input.url,
      title: input.url ?? '',
      pinned: false,
      groupId: input.groupId ?? -1,
      active: false,
    };
    tabs.push(tab);
    if (tab.id >= nextTabId) nextTabId = tab.id + 1;
    return tab;
  }

  function addGroup(input: { id?: number; title?: string; windowId?: number } = {}): FakeGroup {
    const group: FakeGroup = {
      id: input.id ?? nextGroupId++,
      windowId: input.windowId ?? 1,
      title: input.title ?? '',
      color: 'grey',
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
      ungroup: ungroupTabs,
    },
    tabGroups: {
      query: queryGroups,
      update: updateGroup,
    },
  };

  return {
    chrome: chromeApi,
    addTab,
    addGroup,
    getGroup: (groupId: number) => groups.find((group) => group.id === groupId),
    getGroups: () => groups,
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
    '201': subdirectoryRecord(201, 'creskendoll/tidy-tabs/pull', 'Github • Tidy-tabs • Pull'),
  };
}

function seedCollidingPair(
  h: ReturnType<typeof createHarness>,
  options: { notefyTitle?: string } = {},
) {
  h.addGroup({ id: 200, title: options.notefyTitle ?? 'Github • Notefy • Pull' });
  h.addGroup({ id: 201, title: 'Github • Tidy-tabs • Pull' });
  h.addTab({ url: 'https://github.com/Creskendoll/notefy/pull/1', groupId: 200 });
  h.addTab({ url: 'https://github.com/Creskendoll/notefy/pull/2', groupId: 200 });
  h.addTab({ url: 'https://github.com/Creskendoll/tidy-tabs/pull/1', groupId: 201 });
  h.addTab({ url: 'https://github.com/Creskendoll/tidy-tabs/pull/2', groupId: 201 });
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
  it('keeps disambiguated subdirectory titles when naming templates and separators change', async () => {
    const h = setup();
    seedCollidingPair(h);
    const settings: ExtensionSettings = {
      ...DEFAULT_SETTINGS,
      strategy: 'subdirectory',
      naming: {
        ...DEFAULT_SETTINGS.naming,
        subdirectory: '{domain}.{tld}{sep}{pathSegment} ({count})',
        separator: ' / ',
      },
    };

    await refreshManagedGroupTitles(settings);

    expect(h.getGroup(200)?.title).toBe('Github.com / Notefy / Pull (2)');
    expect(h.getGroup(201)?.title).toBe('Github.com / Tidy-tabs / Pull (2)');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github.com / Notefy / Pull (2)');
    expect(h.managedRecords()['201']?.defaultTitle).toBe('Github.com / Tidy-tabs / Pull (2)');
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
    expect(h.getGroup(200)?.title).toBe('Github • Pull');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Pull');
  });

  it('re-simplifies remaining titles when DISSOLVE_MANAGED_GROUP removes the colliding group', async () => {
    const h = setup();
    seedCollidingPair(h);

    const result = await handleMessage({ type: 'DISSOLVE_MANAGED_GROUP', groupId: 201 });

    expect(result.ok).toBe(true);
    expect(h.getGroup(201)).toBeUndefined();
    expect(h.getGroup(200)?.title).toBe('Github • Pull');
    expect(h.managedRecords()['200']?.defaultTitle).toBe('Github • Pull');
  });

  it('re-simplifies remaining titles when Chrome removes the colliding group', async () => {
    const h = setup();
    seedCollidingPair(h);
    h.removeGroupFromChrome(201);

    await handleGroupRemoved({ id: 201, windowId: 1 } as chrome.tabGroups.TabGroup);

    expect(h.managedRecords()['201']).toBeUndefined();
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
      defaultTitle: 'Github • Pull',
      customTitle: true,
    });
    expect(h.updateGroup.mock.calls.filter(([groupId]) => groupId === 200)).toEqual([]);
  });
});
