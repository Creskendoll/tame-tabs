import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  BUILTIN_CATEGORIES,
} from '../../src/shared/types';
import type { WindowGroupSnapshot } from '../../src/shared/messages';

let mockSettings: ExtensionSettings = DEFAULT_SETTINGS;
let mockSendBackgroundRequest: (request: unknown) => Promise<unknown> = async () => ({
  ok: false,
  error: { code: 'INTERNAL_ERROR', message: 'Extension messaging is unavailable.' },
});

const reactHooks = vi.hoisted(() => ({
  active: false,
  slots: [] as Array<{ value?: unknown; deps?: unknown[]; cleanup?: unknown }>,
  index: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();

  function depsChanged(previous: { deps?: unknown[] } | undefined, deps?: unknown[]): boolean {
    if (!previous || !deps || !previous.deps) return true;
    return deps.some((dependency, index) => dependency !== previous.deps![index]);
  }

  return {
    ...actual,
    useState: ((initial: unknown) => {
      if (!reactHooks.active) return actual.useState(initial as never);
      const index = reactHooks.index++;
      let slot = reactHooks.slots[index];
      if (!slot) {
        slot = {
          value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
        };
        reactHooks.slots[index] = slot;
      }
      const setValue = (next: unknown) => {
        slot!.value =
          typeof next === 'function' ? (next as (previous: unknown) => unknown)(slot!.value) : next;
      };
      return [slot.value, setValue];
    }) as unknown as typeof actual.useState,
    useRef: ((initial: unknown) => {
      if (!reactHooks.active) return actual.useRef(initial as never);
      const index = reactHooks.index++;
      let slot = reactHooks.slots[index];
      if (!slot) {
        slot = { value: { current: initial } };
        reactHooks.slots[index] = slot;
      }
      return slot.value as never;
    }) as unknown as typeof actual.useRef,
    useEffect: ((effect: () => void | (() => void), deps?: unknown[]) => {
      if (!reactHooks.active) return actual.useEffect(effect, deps as never);
      const index = reactHooks.index++;
      const previous = reactHooks.slots[index];
      if (!depsChanged(previous, deps)) return;
      if (typeof previous?.cleanup === 'function') (previous.cleanup as () => void)();
      reactHooks.slots[index] = { value: previous?.value, deps, cleanup: effect() };
    }) as unknown as typeof actual.useEffect,
    useCallback: ((callback: (...args: never[]) => unknown, deps?: unknown[]) => {
      if (!reactHooks.active) return actual.useCallback(callback as never, deps as never);
      const index = reactHooks.index++;
      const previous = reactHooks.slots[index];
      if (!depsChanged(previous, deps)) return previous!.value;
      reactHooks.slots[index] = { value: callback, deps };
      return callback;
    }) as unknown as typeof actual.useCallback,
    useMemo: ((factory: () => unknown, deps?: unknown[]) => {
      if (!reactHooks.active) return actual.useMemo(factory, deps as never);
      const index = reactHooks.index++;
      const previous = reactHooks.slots[index];
      if (!depsChanged(previous, deps)) return previous!.value;
      const value = factory();
      reactHooks.slots[index] = { value, deps };
      return value;
    }) as unknown as typeof actual.useMemo,
  };
});

vi.mock('../../src/ui/useSettings', () => ({
  useSettings: () => ({
    settings: mockSettings,
    loading: false,
    error: null,
    updateSettings: async (patch: Partial<ExtensionSettings>) => {
      mockSettings = { ...mockSettings, ...patch };
      return mockSettings;
    },
  }),
  sendBackgroundRequest: (request: unknown) => mockSendBackgroundRequest(request),
}));

import DomainRulesSection from '../../src/options/sections/DomainRulesSection';
import GroupedTabsSection, {
  shouldRefreshForTabUpdate,
} from '../../src/options/sections/GroupedTabsSection';

beforeEach(() => {
  mockSettings = DEFAULT_SETTINGS;
  mockSendBackgroundRequest = async () => ({
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'Extension messaging is unavailable.' },
  });
  reactHooks.active = false;
  reactHooks.slots = [];
  reactHooks.index = 0;
});

afterEach(() => {
  reactHooks.active = false;
  reactHooks.slots = [];
  reactHooks.index = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface TestProps {
  'aria-label'?: string;
  value?: string;
  children?: ReactNode;
  onClick?: () => void;
  onChange?: (event: { target: { value?: string } }) => void;
  onBlur?: () => void;
}

type TestElement = ReactElement<TestProps>;

function findElement(
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as TestElement;
  if (predicate(element)) return element;
  return findElement(element.props.children, predicate);
}

describe('GroupedTabsSection color indicators and badges', () => {
  it('renders one left-side ColorPicker and no Tame Tabs badge for managed groups', () => {
    const snapshot: WindowGroupSnapshot = {
      windowId: 1,
      groups: [
        {
          groupId: 200,
          title: 'Example',
          color: 'blue',
          collapsed: false,
          managedByTameTabs: true,
          groupKey: 'domain:example.com',
          defaultTitle: 'Example',
          tabs: [],
        },
      ],
      ungroupedEligibleCount: 0,
    };

    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );

    const colorPickers = html.match(/aria-expanded="false"/g) ?? [];
    expect(colorPickers).toHaveLength(1);
    expect(html).not.toContain('h-3 w-3 rounded-full');
    expect(html).not.toContain('>Tame Tabs<');
    expect(html).not.toContain('badge-primary');

    const pickerIndex = html.indexOf('aria-expanded="false"');
    const titleIndex = html.indexOf('aria-label="Group title"');
    expect(pickerIndex).toBeGreaterThan(-1);
    expect(titleIndex).toBeGreaterThan(pickerIndex);
  });

  it('renders interactive controls and a User group badge for editable user-created groups', () => {
    const snapshot: WindowGroupSnapshot = {
      windowId: 1,
      groups: [
        {
          groupId: 500,
          title: 'Manual',
          color: 'grey',
          collapsed: false,
          managedByTameTabs: false,
          tabs: [
            {
              tabId: 10,
              title: 'Manual tab',
              url: 'https://example.org/a',
              active: false,
              pinned: false,
            },
          ],
        },
      ],
      ungroupedEligibleCount: 0,
    };

    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );

    expect(html.match(/aria-expanded="false"/g)).toHaveLength(1);
    expect(html).not.toContain('h-3 w-3 rounded-full');
    expect(html).toContain('aria-label="Group title"');
    expect(html).toContain('value="Manual"');
    expect(html).toContain('>Dissolve group<');
    expect(html).toContain('>Ungroup<');
    expect(html).toContain('User group');
    expect(html).not.toContain('>Reset<');
    expect(html).not.toContain('>Tame Tabs<');
    expect(html).not.toContain('badge-primary');
  });

  it('renders the window summary as groups and ungrouped counts without the window id', () => {
    const snapshot: WindowGroupSnapshot = {
      windowId: 42,
      groups: [
        {
          groupId: 200,
          title: 'Example',
          color: 'blue',
          collapsed: false,
          managedByTameTabs: true,
          tabs: [],
        },
        {
          groupId: 201,
          title: 'News',
          color: 'green',
          collapsed: false,
          managedByTameTabs: true,
          tabs: [],
        },
      ],
      ungroupedEligibleCount: 1,
    };

    const html = renderToStaticMarkup(
      createElement(GroupedTabsSection, { initialSnapshot: snapshot }),
    );

    expect(html).toContain('2 groups · 1 ungrouped eligible tabs');
    expect(html).not.toMatch(/Window \d+/);
  });
});

describe('DomainRulesSection built-in category colors', () => {
  it('renders an interactive ColorPicker for all 12 built-in categories without Delete buttons', () => {
    const html = renderToStaticMarkup(createElement(DomainRulesSection));

    expect(BUILTIN_CATEGORIES).toHaveLength(12);
    const builtInRows = html.split('<tr>').filter((row) => row.includes('>Built-in<'));
    expect(builtInRows).toHaveLength(12);
    for (const row of builtInRows) {
      expect(row).toContain('aria-expanded="false"');
      expect(row).not.toContain('>Delete<');
      expect(row).not.toContain('>Reset<');
    }
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(13);
  });

  it('shows Reset only for modified built-in categories and not for custom categories', () => {
    mockSettings = {
      ...DEFAULT_SETTINGS,
      categories: [
        ...DEFAULT_SETTINGS.categories.map((category) =>
          category.id === 'development' ? { ...category, color: 'orange' as const } : category,
        ),
        { id: 'custom-gaming', builtIn: false, customLabel: 'Gaming', color: 'orange' },
      ],
    };
    const html = renderToStaticMarkup(createElement(DomainRulesSection));
    const rows = html.split('<tr>');
    const developmentRow =
      rows.find((row) => row.includes('>Development<') && row.includes('>Built-in<')) ?? '';
    const customRow = rows.find((row) => row.includes('value="Gaming"')) ?? '';

    expect(developmentRow).toContain('>Reset<');
    expect(developmentRow).toContain('flex items-center gap-2');
    expect(customRow).not.toContain('>Reset<');
    expect(html.match(/>Reset</g)).toHaveLength(1);
  });

  it('hides Reset for every built-in category once its canonical default color is stored', () => {
    mockSettings = {
      ...DEFAULT_SETTINGS,
      categories: DEFAULT_SETTINGS.categories.map((category) =>
        category.id === 'development' ? { ...category, color: 'purple' as const } : category,
      ),
    };
    const html = renderToStaticMarkup(createElement(DomainRulesSection));
    expect(html).not.toContain('>Reset<');
  });
});

function makeSnapshot(title: string): WindowGroupSnapshot {
  return {
    windowId: 1,
    groups: [
      {
        groupId: 200,
        title,
        color: 'blue',
        collapsed: false,
        managedByTameTabs: true,
        defaultTitle: 'Old',
        tabs: [],
      },
    ],
    ungroupedEligibleCount: 0,
  };
}

describe('GroupedTabsSection refresh filtering, sequencing, and rename flushing', () => {
  it('refreshes only on url, title, completed status, pinned, or groupId updates', () => {
    expect(shouldRefreshForTabUpdate({})).toBe(false);
    expect(shouldRefreshForTabUpdate({ audible: true, favIconUrl: 'icon.png' })).toBe(false);
    expect(shouldRefreshForTabUpdate({ status: 'loading' })).toBe(false);
    expect(shouldRefreshForTabUpdate({ url: 'https://example.com' })).toBe(true);
    expect(shouldRefreshForTabUpdate({ title: 'Example' })).toBe(true);
    expect(shouldRefreshForTabUpdate({ status: 'complete' })).toBe(true);
    expect(shouldRefreshForTabUpdate({ pinned: false })).toBe(true);
    expect(shouldRefreshForTabUpdate({ groupId: -1 })).toBe(true);
  });

  it('debounces event-driven snapshot refreshes by 150ms', async () => {
    vi.useFakeTimers();
    mockSendBackgroundRequest = vi.fn<(request: unknown) => Promise<unknown>>(async (request) => {
      if ((request as { type: string }).type === 'GET_WINDOW_SNAPSHOT') {
        return { ok: true, data: makeSnapshot('Old') };
      }
      return { ok: true, data: null };
    });
    const tabsUpdatedListeners: Array<
      (tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => void
    > = [];
    const noop = () => undefined;
    vi.stubGlobal('chrome', {
      tabs: {
        onUpdated: {
          addListener: (listener: (tabId: number, info: chrome.tabs.OnUpdatedInfo) => void) =>
            tabsUpdatedListeners.push(listener),
          removeListener: noop,
        },
        onRemoved: { addListener: noop, removeListener: noop },
      },
      tabGroups: {
        onUpdated: { addListener: noop, removeListener: noop },
        onRemoved: { addListener: noop, removeListener: noop },
        onCreated: { addListener: noop, removeListener: noop },
      },
    });
    reactHooks.active = true;
    const render = () => {
      reactHooks.index = 0;
      return GroupedTabsSection({
        initialSnapshot: makeSnapshot('Old'),
      }) as unknown as TestElement;
    };

    render();
    await Promise.resolve();
    await Promise.resolve();
    expect(mockSendBackgroundRequest).toHaveBeenCalledTimes(1);

    const listener = tabsUpdatedListeners[0]!;
    listener(1, { status: 'loading' });
    listener(1, { title: 'Changed' });
    listener(1, { title: 'Changed again' });
    expect(mockSendBackgroundRequest).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(149);
    expect(mockSendBackgroundRequest).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(mockSendBackgroundRequest).toHaveBeenCalledTimes(2);
  });

  it('discards stale GET_WINDOW_SNAPSHOT responses', async () => {
    const pending: Array<(value: unknown) => void> = [];
    mockSendBackgroundRequest = vi.fn<() => Promise<unknown>>(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );
    reactHooks.active = true;
    const render = () => {
      reactHooks.index = 0;
      return GroupedTabsSection({
        initialSnapshot: makeSnapshot('Initial'),
      }) as unknown as TestElement;
    };

    let tree = render();
    expect(mockSendBackgroundRequest).toHaveBeenCalledTimes(1);
    const refreshButton = findElement(
      tree,
      (element) => element.type === 'button' && element.props.children === 'Refresh',
    );
    refreshButton?.props.onClick?.();
    expect(mockSendBackgroundRequest).toHaveBeenCalledTimes(2);

    pending[1]?.({ ok: true, data: makeSnapshot('New') });
    await Promise.resolve();
    await Promise.resolve();
    pending[0]?.({ ok: true, data: makeSnapshot('Stale') });
    await Promise.resolve();
    await Promise.resolve();

    tree = render();
    const input = findElement(
      tree,
      (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
    );
    expect(input?.props.value).toBe('New');
  });

  it('flushes pending debounced renames immediately on blur', async () => {
    mockSendBackgroundRequest = vi.fn<(request: unknown) => Promise<unknown>>(async (request) => {
      if ((request as { type: string }).type === 'RENAME_MANAGED_GROUP') {
        return { ok: true, data: null };
      }
      return { ok: true, data: makeSnapshot('Old') };
    });
    reactHooks.active = true;
    const render = () => {
      reactHooks.index = 0;
      return GroupedTabsSection({
        initialSnapshot: makeSnapshot('Old'),
      }) as unknown as TestElement;
    };

    let tree = render();
    await Promise.resolve();
    await Promise.resolve();
    tree = render();
    let input = findElement(
      tree,
      (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
    );
    input?.props.onChange?.({ target: { value: 'Renamed' } });
    expect(mockSendBackgroundRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'RENAME_MANAGED_GROUP' }),
    );

    tree = render();
    input = findElement(
      tree,
      (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
    );
    input?.props.onBlur?.();
    expect(mockSendBackgroundRequest).toHaveBeenCalledWith({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 200,
      title: 'Renamed',
    });
  });

  it('syncs external title changes while not dirty', async () => {
    let snapshotTitle = 'Old';
    mockSendBackgroundRequest = vi.fn<(request: unknown) => Promise<unknown>>(async (request) => {
      if ((request as { type: string }).type === 'GET_WINDOW_SNAPSHOT') {
        return { ok: true, data: makeSnapshot(snapshotTitle) };
      }
      return { ok: true, data: null };
    });
    vi.useFakeTimers();
    reactHooks.active = true;
    const render = () => {
      reactHooks.index = 0;
      return GroupedTabsSection({
        initialSnapshot: makeSnapshot('Old'),
      }) as unknown as TestElement;
    };

    let tree = render();
    await Promise.resolve();
    await Promise.resolve();
    tree = render();
    let input = findElement(
      tree,
      (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
    );
    expect(input?.props.value).toBe('Old');
    input?.props.onChange?.({ target: { value: 'Draft' } });
    tree = render();
    input = findElement(
      tree,
      (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
    );
    expect(input?.props.value).toBe('Draft');

    snapshotTitle = 'External';
    const refreshButton = findElement(
      tree,
      (element) => element.type === 'button' && element.props.children === 'Refresh',
    );
    refreshButton?.props.onClick?.();
    await Promise.resolve();
    await Promise.resolve();
    tree = render();
    input = findElement(
      tree,
      (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
    );
    expect(input?.props.value).toBe('External');
  });
});
