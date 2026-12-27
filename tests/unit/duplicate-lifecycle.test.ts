import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleMessage, registerRouter } from '../../src/background/router';
import { registerLifecycleListeners } from '../../src/background/lifecycle';
import { withDuplicateLock } from '../../src/background/duplicates';
import { SETTINGS_KEY } from '../../src/background/storage';
import { DEFAULT_SETTINGS, type ExtensionSettings } from '../../src/shared/types';

type Listener = (...args: any[]) => unknown;

interface FakeTab {
  id: number;
  windowId: number;
  url?: string;
  pendingUrl?: string;
  title?: string;
  pinned: boolean;
  groupId: number;
  active: boolean;
  incognito: boolean;
  index: number;
  windowType: string;
}

function createHarness(
  settingsOverrides: Partial<ExtensionSettings> = {},
  options: { focusedWindowId?: number } = {},
) {
  const store: Record<string, unknown> = {
    [SETTINGS_KEY]: {
      ...DEFAULT_SETTINGS,
      ...settingsOverrides,
      naming: { ...DEFAULT_SETTINGS.naming, ...(settingsOverrides.naming ?? {}) },
      ai: { ...DEFAULT_SETTINGS.ai, ...(settingsOverrides.ai ?? {}) },
    },
  };
  let nextTabId = 1;
  let focusedWindowId = options.focusedWindowId ?? 1;
  const tabs: FakeTab[] = [];
  const listeners = {
    tabCreated: [] as Listener[],
    tabUpdated: [] as Listener[],
    tabRemoved: [] as Listener[],
    tabDetached: [] as Listener[],
    groupRemoved: [] as Listener[],
    command: [] as Listener[],
    message: [] as Listener[],
  };

  function addTab(input: {
    id?: number;
    windowId?: number;
    url?: string;
    pendingUrl?: string;
    title?: string;
    pinned?: boolean;
    groupId?: number;
    active?: boolean;
    incognito?: boolean;
    windowType?: string;
  }): FakeTab {
    const tab: FakeTab = {
      id: input.id ?? nextTabId++,
      windowId: input.windowId ?? 1,
      url: input.url,
      pendingUrl: input.pendingUrl,
      title: input.title ?? input.url ?? input.pendingUrl ?? '',
      pinned: input.pinned ?? false,
      groupId: input.groupId ?? -1,
      active: input.active ?? false,
      incognito: input.incognito ?? false,
      index: tabs.length,
      windowType: input.windowType ?? 'normal',
    };
    tabs.push(tab);
    if (tab.id >= nextTabId) nextTabId = tab.id + 1;
    return tab;
  }

  function findTab(tabId: number): FakeTab {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (!tab) throw new Error(`Tab ${tabId} not found`);
    return tab;
  }

  function snapshot(tab: FakeTab): FakeTab {
    return { ...tab };
  }

  function emitTabUpdatedSync(tabId: number, changeInfo: { url?: string }) {
    const tab = snapshot(findTab(tabId));
    for (const listener of listeners.tabUpdated) listener(tabId, changeInfo, tab);
  }

  const groupTabs = vi.fn<(options: unknown) => Promise<number>>(async () => {
    throw new Error('Grouping should not be called in duplicate tests.');
  });

  const removeTabs = vi.fn<(tabIds: number | number[]) => Promise<void>>(async (tabIds) => {
    const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
    for (const id of ids) {
      const index = tabs.findIndex((candidate) => candidate.id === id);
      if (index < 0) throw new Error(`Tab ${id} not found`);
      const [tab] = tabs.splice(index, 1);
      for (const listener of listeners.tabRemoved) {
        listener(id, { windowId: tab!.windowId, isWindowClosing: false });
      }
    }
  });

  const updateTab = vi.fn<
    (tabId: number, props: { active?: boolean; url?: string }) => Promise<FakeTab>
  >(async (tabId, props) => {
    const tab = findTab(tabId);
    if (props.active === true) {
      for (const candidate of tabs) {
        if (candidate.windowId === tab.windowId) candidate.active = candidate.id === tabId;
      }
    }
    if (props.url !== undefined) tab.url = props.url;
    if (props.url !== undefined) emitTabUpdatedSync(tabId, { url: props.url });
    return snapshot(tab);
  });

  const queryTabs = vi.fn<
    (query: { windowId?: number; windowType?: string; active?: boolean }) => Promise<FakeTab[]>
  >(async (query) => {
    return tabs
      .filter((tab) => query.windowId === undefined || tab.windowId === query.windowId)
      .filter((tab) => query.windowType === undefined || tab.windowType === query.windowType)
      .filter((tab) => query.active === undefined || tab.active === query.active)
      .map(snapshot);
  });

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
      get: vi.fn<(tabId: number) => Promise<FakeTab>>(async (tabId) => snapshot(findTab(tabId))),
      remove: removeTabs,
      update: updateTab,
      group: groupTabs,
      onCreated: { addListener: (fn: Listener) => listeners.tabCreated.push(fn) },
      onUpdated: { addListener: (fn: Listener) => listeners.tabUpdated.push(fn) },
      onRemoved: { addListener: (fn: Listener) => listeners.tabRemoved.push(fn) },
      onDetached: { addListener: (fn: Listener) => listeners.tabDetached.push(fn) },
    },
    tabGroups: {
      query: vi.fn<() => Promise<unknown[]>>(async () => []),
      update: vi.fn<() => Promise<object>>(async () => ({})),
      onRemoved: { addListener: (fn: Listener) => listeners.groupRemoved.push(fn) },
    },
    commands: {
      getAll: vi.fn<() => Promise<Array<{ name: string; description: string; shortcut: string }>>>(
        async () => [
          {
            name: 'deduplicate-tabs-now',
            description: 'Close duplicate tabs across open windows',
            shortcut: 'Alt+Shift+D',
          },
        ],
      ),
      onCommand: { addListener: (fn: Listener) => listeners.command.push(fn) },
    },
    runtime: { onMessage: { addListener: (fn: Listener) => listeners.message.push(fn) } },
    windows: {
      getLastFocused: vi.fn<() => Promise<{ id: number }>>(async () => ({ id: focusedWindowId })),
      getAll: vi.fn<
        (options: { windowTypes?: string[] }) => Promise<Array<{ id: number; incognito: boolean }>>
      >(async () => {
        const ids = [...new Set(tabs.map((tab) => tab.windowId))];
        return ids.map((id) => ({ id, incognito: false }));
      }),
      update: updateWindow,
    },
  };

  async function flush() {
    for (let index = 0; index < 5; index += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  async function emitTabCreated(tabId: number) {
    const tab = snapshot(findTab(tabId));
    for (const listener of listeners.tabCreated) listener(tab);
    await flush();
  }

  function emitNavigationSync(tabId: number, url: string) {
    findTab(tabId).url = url;
    emitTabUpdatedSync(tabId, { url });
  }

  async function navigateTab(tabId: number, url: string) {
    emitNavigationSync(tabId, url);
    await flush();
  }

  async function emitCommand(command: string) {
    for (const listener of listeners.command) listener(command);
    await flush();
  }

  function setFocusedWindowId(windowId: number) {
    focusedWindowId = windowId;
  }

  return {
    chrome: chromeApi,
    addTab,
    getTab: findTab,
    getTabs: () => tabs.map(snapshot),
    removeTabs,
    updateTab,
    updateWindow,
    groupTabs,
    emitTabCreated,
    emitNavigationSync,
    navigateTab,
    emitCommand,
    flush,
    setFocusedWindowId,
    store,
  };
}

function setup(
  settingsOverrides: Partial<ExtensionSettings> = {},
  options: { focusedWindowId?: number; router?: boolean } = {},
) {
  const harness = createHarness(settingsOverrides, options);
  vi.stubGlobal('chrome', harness.chrome);
  registerLifecycleListeners();
  if (options.router) registerRouter();
  return harness;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('automatic duplicate prevention', () => {
  it('closes a newly navigated duplicate and focuses the existing tab across windows', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    const existing = h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' });
    const duplicate = h.addTab({ id: 2, windowId: 20, url: 'https://start.example/' });

    await h.navigateTab(duplicate.id, 'https://foo.com/bar?baz=1');

    expect(h.getTabs().map((tab) => tab.id)).toEqual([existing.id]);
    expect(h.updateTab).toHaveBeenCalledWith(1, { active: true });
    expect(h.updateTab).not.toHaveBeenCalledWith(1, { active: true, url: expect.anything() });
    expect(h.updateWindow).toHaveBeenCalledWith(10, { focused: true });
    expect(h.removeTabs).toHaveBeenCalledWith(2);
  });

  it('closes a duplicate file:// tab opened via onCreated and scrolls to fragment', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'file:///tmp/notes.html' });
    h.addTab({ id: 2, windowId: 10, url: 'file:///tmp/notes.html#todo' });

    await h.emitTabCreated(2);

    expect(h.getTabs().map((tab) => tab.id)).toEqual([1]);
    expect(h.updateTab).toHaveBeenCalledWith(1, {
      active: true,
      url: 'file:///tmp/notes.html#todo',
    });
  });

  it('closes a duplicate opened via onCreated immediately', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar' });
    h.addTab({ id: 2, windowId: 10, url: 'https://foo.com/bar#section' });

    await h.emitTabCreated(2);

    expect(h.getTabs().map((tab) => tab.id)).toEqual([1]);
    expect(h.updateTab).toHaveBeenCalledWith(1, {
      active: true,
      url: 'https://foo.com/bar#section',
    });
  });

  it('updates the existing tab in place when the duplicate adds a fragment', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' });
    h.addTab({ id: 2, windowId: 20, url: 'https://start.example/' });

    await h.navigateTab(2, 'https://foo.com/bar?baz=1#section');

    expect(h.getTabs().map((tab) => tab.id)).toEqual([1]);
    expect(h.getTab(1).url).toBe('https://foo.com/bar?baz=1#section');
    expect(h.updateTab).toHaveBeenCalledWith(1, {
      active: true,
      url: 'https://foo.com/bar?baz=1#section',
    });
    expect(h.updateWindow).toHaveBeenCalledWith(10, { focused: true });
  });

  it('preserves the existing fragment when the duplicate has no fragment', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1#intro' });
    h.addTab({ id: 2, windowId: 10, url: 'https://start.example/' });

    await h.navigateTab(2, 'https://foo.com/bar?baz=1');

    expect(h.getTabs().map((tab) => tab.id)).toEqual([1]);
    expect(h.getTab(1).url).toBe('https://foo.com/bar?baz=1#intro');
    expect(h.updateTab).toHaveBeenCalledWith(1, { active: true });
  });

  it('keeps distinct query strings open', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' });
    h.addTab({ id: 2, windowId: 10, url: 'https://start.example/' });

    await h.navigateTab(2, 'https://foo.com/bar?baz=2');

    expect(h.getTabs()).toHaveLength(2);
    expect(h.removeTabs).not.toHaveBeenCalled();
  });

  it('never closes pinned tabs but uses an existing pinned tab as survivor', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar', pinned: true });
    h.addTab({ id: 2, windowId: 10, url: 'https://start.example/' });
    await h.navigateTab(2, 'https://foo.com/bar');
    expect(h.getTabs().map((tab) => tab.id)).toEqual([1]);
    expect(h.updateTab).toHaveBeenCalledWith(1, { active: true });

    const h2 = setup({ enabled: true, autoPreventDuplicates: true });
    h2.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar' });
    h2.addTab({ id: 2, windowId: 10, url: 'https://start.example/', pinned: true });
    await h2.navigateTab(2, 'https://foo.com/bar');
    expect(h2.getTabs().map((tab) => tab.id)).toEqual([1, 2]);
    expect(h2.removeTabs).not.toHaveBeenCalled();
  });

  it('does not close tabs when the master toggle or auto-prevention is off', async () => {
    const disabled = setup({ enabled: false, autoPreventDuplicates: true });
    disabled.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar' });
    disabled.addTab({ id: 2, windowId: 10, url: 'https://start.example/' });
    await disabled.navigateTab(2, 'https://foo.com/bar');
    expect(disabled.getTabs()).toHaveLength(2);
    expect(disabled.removeTabs).not.toHaveBeenCalled();
    expect(disabled.updateWindow).not.toHaveBeenCalled();

    const autoOff = setup({ enabled: true, autoPreventDuplicates: false });
    autoOff.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar' });
    autoOff.addTab({ id: 2, windowId: 10, url: 'https://start.example/' });
    await autoOff.navigateTab(2, 'https://foo.com/bar');
    expect(autoOff.getTabs()).toHaveLength(2);
    expect(autoOff.removeTabs).not.toHaveBeenCalled();
    expect(autoOff.updateWindow).not.toHaveBeenCalled();
  });

  it('isolates incognito tabs from regular tabs', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar', incognito: false });
    h.addTab({ id: 2, windowId: 20, url: 'https://start.example/', incognito: true });

    await h.navigateTab(2, 'https://foo.com/bar');

    expect(h.getTabs()).toHaveLength(2);
    expect(h.removeTabs).not.toHaveBeenCalled();
  });

  it('serializes simultaneous duplicate navigations so exactly one tab remains', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: 'https://start.example/a' });
    h.addTab({ id: 2, windowId: 10, url: 'https://start.example/b' });

    h.emitNavigationSync(1, 'https://foo.com/bar');
    h.emitNavigationSync(2, 'https://foo.com/bar');
    await h.flush();

    expect(h.getTabs()).toHaveLength(1);
  });

  it('deduplicates simultaneous pendingUrl opens so exactly one tab remains', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: true });
    h.addTab({ id: 1, windowId: 10, url: '', pendingUrl: 'https://foo.com/bar' });
    h.addTab({ id: 2, windowId: 10, url: '', pendingUrl: 'https://foo.com/bar' });

    await Promise.all([h.emitTabCreated(1), h.emitTabCreated(2)]);

    expect(h.getTabs()).toHaveLength(1);
    expect(h.removeTabs).toHaveBeenCalledTimes(1);
  });

  it('never closes a duplicate tab in a popup or app window', async () => {
    for (const windowType of ['popup', 'app']) {
      const h = setup({ enabled: true, autoPreventDuplicates: true });
      h.addTab({ id: 1, windowId: 10, url: 'https://accounts.example.com/login' });
      h.addTab({
        id: 2,
        windowId: 30,
        url: 'https://accounts.example.com/login',
        windowType,
      });

      await h.emitTabCreated(2);

      expect(h.getTabs()).toHaveLength(2);
      expect(h.removeTabs).not.toHaveBeenCalled();
      expect(h.updateWindow).not.toHaveBeenCalled();
    }
  });

  it('keeps processing duplicate tasks after a rejected lock task', async () => {
    await expect(
      withDuplicateLock(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(withDuplicateLock(async () => 'ok')).resolves.toBe('ok');
  });

  it('skips auto-grouping for a tab closed as a duplicate', async () => {
    const h = setup({
      enabled: true,
      autoGrouping: true,
      autoPreventDuplicates: true,
      strategy: 'domain',
      minTabsPerGroup: 2,
    });
    h.addTab({ id: 1, windowId: 10, url: 'https://foo.com/bar' });
    h.addTab({ id: 2, windowId: 10, url: 'https://start.example/' });

    await h.navigateTab(2, 'https://foo.com/bar');

    expect(h.getTabs().map((tab) => tab.id)).toEqual([1]);
    expect(h.groupTabs).not.toHaveBeenCalled();
  });
});

describe('bulk duplicate prevention settings and commands', () => {
  it('closes existing duplicates immediately when auto-prevention is toggled on', async () => {
    const h = setup(
      { enabled: true, autoPreventDuplicates: false },
      { focusedWindowId: 1, router: true },
    );
    h.addTab({ id: 10, windowId: 1, url: 'https://foo.com/bar?x=1', active: true });
    h.addTab({ id: 11, windowId: 1, url: 'https://foo.com/bar?x=1#top' });
    h.addTab({ id: 20, windowId: 2, url: 'https://foo.com/bar?x=1' });

    const result = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { autoPreventDuplicates: true },
    });

    expect(result).toMatchObject({ ok: true, data: { autoPreventDuplicates: true } });
    expect(h.getTabs().map((tab) => tab.id)).toEqual([10]);
  });

  it('persists auto-prevention when toggled on while master is disabled without closing tabs', async () => {
    const h = setup({ enabled: false, autoPreventDuplicates: false }, { router: true });
    h.addTab({ id: 1, windowId: 1, url: 'https://foo.com/bar' });
    h.addTab({ id: 2, windowId: 1, url: 'https://foo.com/bar' });

    const result = await handleMessage({
      type: 'UPDATE_SETTINGS',
      patch: { autoPreventDuplicates: true },
    });

    expect(result).toMatchObject({ ok: true, data: { autoPreventDuplicates: true } });
    expect(h.getTabs()).toHaveLength(2);
    expect(h.removeTabs).not.toHaveBeenCalled();
  });

  it('supports DEDUPLICATE_NOW with a closed count and keeps active focused tab', async () => {
    const h = setup(
      { enabled: true, autoPreventDuplicates: false },
      { focusedWindowId: 1, router: true },
    );
    h.addTab({ id: 10, windowId: 1, url: 'https://foo.com/bar?x=1', active: true });
    h.addTab({ id: 11, windowId: 1, url: 'https://foo.com/bar?x=1#top' });
    h.addTab({ id: 20, windowId: 2, url: 'https://foo.com/bar?x=1' });

    const result = await handleMessage({ type: 'DEDUPLICATE_NOW' });

    expect(result).toEqual({ ok: true, data: { closedCount: 2 } });
    expect(h.getTabs().map((tab) => tab.id)).toEqual([10]);
  });

  it('returns zero when manual deduplication finds no duplicates', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: false }, { router: true });
    h.addTab({ id: 1, windowId: 1, url: 'https://foo.com/bar?x=1' });
    h.addTab({ id: 2, windowId: 1, url: 'https://foo.com/bar?x=2' });
    h.addTab({ id: 3, windowId: 1, url: 'chrome://extensions' });

    const result = await handleMessage({ type: 'DEDUPLICATE_NOW' });

    expect(result).toEqual({ ok: true, data: { closedCount: 0 } });
    expect(h.getTabs()).toHaveLength(3);
  });

  it('blocks manual deduplication while master is disabled', async () => {
    const h = setup({ enabled: false, autoPreventDuplicates: false }, { router: true });
    h.addTab({ id: 1, windowId: 1, url: 'https://foo.com/bar' });
    h.addTab({ id: 2, windowId: 1, url: 'https://foo.com/bar' });

    const response = await handleMessage({ type: 'DEDUPLICATE_NOW' });
    expect(response).toMatchObject({
      ok: false,
      error: { code: 'EXTENSION_DISABLED' },
    });
    await h.emitCommand('deduplicate-tabs-now');
    expect(h.getTabs()).toHaveLength(2);
    expect(h.removeTabs).not.toHaveBeenCalled();
  });

  it('deduplicates across windows via the deduplicate-tabs-now command', async () => {
    const h = setup({ enabled: true, autoPreventDuplicates: false });
    h.addTab({ id: 1, windowId: 1, url: 'https://foo.com/bar', active: true });
    h.addTab({ id: 2, windowId: 2, url: 'https://foo.com/bar#top' });
    h.addTab({ id: 3, windowId: 2, url: 'https://other.com/page' });

    await h.emitCommand('deduplicate-tabs-now');

    expect(
      h
        .getTabs()
        .map((tab) => tab.id)
        .sort(),
    ).toEqual([1, 3]);
    expect(h.store[SETTINGS_KEY]).toMatchObject({ autoPreventDuplicates: false });
  });
});
