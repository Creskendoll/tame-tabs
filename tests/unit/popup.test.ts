import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PopupApp from '../../src/popup/App';
import PopupGroupsList from '../../src/popup/PopupGroupsList';
import type { BackgroundRequest, WindowGroupSnapshot } from '../../src/shared/messages';
import { DEFAULT_SETTINGS } from '../../src/shared/types';
import { ColorPicker } from '../../src/ui/ColorPicker';
import { SettingsProvider, type UseSettingsResult } from '../../src/ui/useSettings';

const mockSettings = vi.hoisted(() => ({
  current: null as unknown as UseSettingsResult,
}));

const mockWindowGroups = vi.hoisted(() => ({
  snapshot: null as WindowGroupSnapshot | null,
  error: null as string | null,
  refresh: vi.fn<() => Promise<void>>(async () => undefined),
  runAction: vi.fn<(request: BackgroundRequest) => Promise<boolean>>(async () => true),
}));

const reactState = vi.hoisted(() => ({
  feedbackOverride: null as { kind: 'info'; message: string } | null,
  feedbackOverrideConsumed: false,
  useRealSettings: false,
}));

const hookHarness = vi.hoisted(() => ({
  active: false,
  slots: [] as Array<{ value?: unknown; deps?: unknown[]; cleanup?: unknown }>,
  index: 0,
  contextValue: null as unknown,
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
      if (hookHarness.active) {
        const index = hookHarness.index++;
        let slot = hookHarness.slots[index];
        if (!slot) {
          slot = {
            value: typeof initial === 'function' ? (initial as () => unknown)() : initial,
          };
          hookHarness.slots[index] = slot;
        }
        const setValue = (next: unknown) => {
          slot!.value =
            typeof next === 'function'
              ? (next as (previous: unknown) => unknown)(slot!.value)
              : next;
        };
        return [slot.value, setValue];
      }
      if (initial === null && reactState.feedbackOverride && !reactState.feedbackOverrideConsumed) {
        reactState.feedbackOverrideConsumed = true;
        return [reactState.feedbackOverride, () => undefined];
      }
      return actual.useState(initial as never);
    }) as unknown as typeof actual.useState,
    useRef: ((initial: unknown) => {
      if (!hookHarness.active) return actual.useRef(initial as never);
      const index = hookHarness.index++;
      let slot = hookHarness.slots[index];
      if (!slot) {
        slot = { value: { current: initial } };
        hookHarness.slots[index] = slot;
      }
      return slot.value as never;
    }) as unknown as typeof actual.useRef,
    useEffect: ((effect: () => void | (() => void), deps?: unknown[]) => {
      if (!hookHarness.active) return actual.useEffect(effect, deps as never);
      const index = hookHarness.index++;
      const previous = hookHarness.slots[index];
      if (!depsChanged(previous, deps)) return;
      if (typeof previous?.cleanup === 'function') (previous.cleanup as () => void)();
      hookHarness.slots[index] = { value: previous?.value, deps, cleanup: effect() };
    }) as unknown as typeof actual.useEffect,
    useCallback: ((callback: (...args: never[]) => unknown, deps?: unknown[]) => {
      if (!hookHarness.active) return actual.useCallback(callback as never, deps as never);
      const index = hookHarness.index++;
      const previous = hookHarness.slots[index];
      if (!depsChanged(previous, deps)) return previous!.value;
      hookHarness.slots[index] = { value: callback, deps };
      return callback;
    }) as unknown as typeof actual.useCallback,
    useMemo: ((factory: () => unknown, deps?: unknown[]) => {
      if (!hookHarness.active) return actual.useMemo(factory, deps as never);
      const index = hookHarness.index++;
      const previous = hookHarness.slots[index];
      if (!depsChanged(previous, deps)) return previous!.value;
      const value = factory();
      hookHarness.slots[index] = { value, deps };
      return value;
    }) as unknown as typeof actual.useMemo,
    useContext: ((context: unknown) => {
      if (!hookHarness.active) return actual.useContext(context as never);
      hookHarness.index++;
      return hookHarness.contextValue;
    }) as unknown as typeof actual.useContext,
  };
});

vi.mock('../../src/ui/useSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ui/useSettings')>();
  return {
    ...actual,
    useSettings: () => (reactState.useRealSettings ? actual.useSettings() : mockSettings.current),
  };
});

vi.mock('../../src/ui/useWindowGroups', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ui/useWindowGroups')>();
  return {
    ...actual,
    useWindowGroups: () => ({
      snapshot: mockWindowGroups.snapshot,
      loading: false,
      error: mockWindowGroups.error,
      setError: vi.fn<(message: string | null) => void>(),
      refresh: mockWindowGroups.refresh,
      runAction: mockWindowGroups.runAction,
    }),
  };
});

function renderPopup() {
  reactState.feedbackOverrideConsumed = false;
  return renderToStaticMarkup(createElement(PopupApp));
}

afterEach(() => {
  hookHarness.active = false;
  hookHarness.slots = [];
  hookHarness.index = 0;
  hookHarness.contextValue = null;
  reactState.useRealSettings = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CP2 popup UI', () => {
  beforeEach(() => {
    reactState.feedbackOverride = null;
    reactState.feedbackOverrideConsumed = false;
    reactState.useRealSettings = false;
    mockWindowGroups.snapshot = null;
    mockWindowGroups.error = null;
    mockWindowGroups.refresh = vi.fn<() => Promise<void>>(async () => undefined);
    mockWindowGroups.runAction = vi.fn<(request: BackgroundRequest) => Promise<boolean>>(
      async () => true,
    );
    mockSettings.current = {
      settings: DEFAULT_SETTINGS,
      loading: false,
      error: null,
      updateSettings: async () => null,
    };
  });

  it('renders quick controls safely without a chrome global', () => {
    const html = renderPopup();
    expect(html).toContain('Tame Tabs');
    expect(html).toContain('Auto-Grouping');
    expect(html).toContain('Auto-duplicate prevention');
    expect(html).toContain('Group Tabs Now');
    expect(html).toContain('Subdirectory');
  });

  it('renders the logo in the header in loaded and loading states', () => {
    const loadedHtml = renderPopup();
    const loadedHeader = loadedHtml.slice(
      loadedHtml.indexOf('<header'),
      loadedHtml.indexOf('</header>'),
    );
    expect(loadedHeader).toContain('<img');
    expect(loadedHeader).toContain('src="/icons/icon.svg"');
    expect(loadedHeader).toContain('alt=""');
    expect(loadedHeader).toContain('width="24"');
    expect(loadedHeader).toContain('height="24"');
    expect(loadedHeader).toContain('h-6 w-6 shrink-0');

    mockSettings.current = { ...mockSettings.current, loading: true };
    const loadingHtml = renderPopup();
    const loadingHeader = loadingHtml.slice(
      loadingHtml.indexOf('<header'),
      loadingHtml.indexOf('</header>'),
    );
    expect(loadingHeader).toContain('<img');
    expect(loadingHeader).toContain('src="/icons/icon.svg"');
    expect(loadingHeader).toContain('alt=""');
  });

  it('styles all three switches with toggle-primary and hides visible state text', () => {
    const html = renderPopup();
    expect(html.match(/class="toggle toggle-primary toggle-sm"/g)).toHaveLength(3);
    expect(html).not.toContain('>Enabled<');
    expect(html).not.toContain('>Disabled<');
    expect(html).not.toContain('>ON<');
    expect(html).not.toContain('>OFF<');
  });

  it('keeps aria-labels and adds state tooltips on all three switches', () => {
    const html = renderPopup();
    expect(html).toContain('aria-label="Master enabled"');
    expect(html).toContain('aria-label="Auto-grouping"');
    expect(html).toContain('aria-label="Auto-duplicate prevention"');
    expect(html).toContain('title="Enabled"');
    expect(html.match(/title="OFF"/g)).toHaveLength(2);

    mockSettings.current = {
      ...mockSettings.current,
      settings: {
        ...DEFAULT_SETTINGS,
        enabled: false,
        autoGrouping: true,
        autoPreventDuplicates: true,
      },
    };
    const toggledHtml = renderPopup();
    expect(toggledHtml).toContain('aria-label="Master enabled"');
    expect(toggledHtml).toContain('title="Disabled"');
    expect(toggledHtml).toContain('aria-label="Auto-grouping"');
    expect(toggledHtml).toContain('aria-label="Auto-duplicate prevention"');
    expect(toggledHtml.match(/title="ON"/g)).toHaveLength(2);
  });

  it('labels the strategy selector as Grouping strategy', () => {
    const html = renderPopup();
    expect(html).toContain('>Grouping strategy<');
    expect(html).toContain('aria-label="Grouping strategy"');
    expect(html).not.toContain('>Strategy<');
    expect(html).not.toContain('aria-label="Strategy"');
  });

  it('renders the Advanced Settings gear icon in the header with no bottom text button', () => {
    const html = renderPopup();
    const headerHtml = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    expect(headerHtml).toContain('aria-label="Advanced Settings"');
    expect(headerHtml).toContain('title="Advanced Settings"');
    expect(headerHtml).toContain('aria-hidden="true"');
    expect(headerHtml).toContain('<svg');
    expect(html.slice(html.indexOf('</header>'))).not.toContain('Advanced Settings');
    expect(html).not.toContain('>Advanced Settings<');
  });

  it('renders strategy once as an interactive selector with no header badge', () => {
    const html = renderPopup();
    expect(html.match(/>Subdirectory</g)).toHaveLength(1);
    expect(html.match(/>Base Domain</g)).toHaveLength(1);
    expect(html.match(/>Site Category</g)).toHaveLength(1);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
    expect(html).toContain('class="join w-full"');
    expect(html.match(/join-item btn /g)).toHaveLength(3);
    expect(html).not.toContain('card-border');
    expect(html).not.toContain('border-base-300');
    expect(html).not.toContain('cursor-pointer');
    expect(html).not.toContain('badge');
  });

  it('omits the Current window summary and keyboard shortcuts section', () => {
    const html = renderPopup();
    expect(html).not.toContain('Current window');
    expect(html).not.toContain('Keyboard Shortcuts');
    expect(html).not.toContain('preferences.shortcuts');
  });

  it('orders strategy selector before Group Tabs Now', () => {
    const html = renderPopup();
    const strategyIndex = html.indexOf('Subdirectory');
    const groupNowIndex = html.indexOf('Group Tabs Now');
    expect(strategyIndex).toBeGreaterThanOrEqual(0);
    expect(groupNowIndex).toBeGreaterThan(strategyIndex);
  });

  it('renders info feedback with alert-info when nothing was grouped', () => {
    reactState.feedbackOverride = { kind: 'info', message: 'Nothing to group.' };
    const html = renderPopup();
    const groupNowIndex = html.indexOf('Group Tabs Now');
    const infoIndex = html.indexOf('Nothing to group.');
    expect(groupNowIndex).toBeGreaterThan(-1);
    expect(infoIndex).toBeGreaterThan(groupNowIndex);
    expect(html).toContain('alert-info');
    expect(html).not.toContain('alert-success');
  });

  it('renders error feedback after Group Tabs Now', () => {
    mockSettings.current = {
      ...mockSettings.current,
      error: 'Something went wrong.',
    };
    const html = renderPopup();
    const groupNowIndex = html.indexOf('Group Tabs Now');
    const errorIndex = html.indexOf('Something went wrong.');
    expect(groupNowIndex).toBeGreaterThan(-1);
    expect(errorIndex).toBeGreaterThan(groupNowIndex);
  });

  it('keeps strategy selector and Advanced Settings enabled when master is off', () => {
    mockSettings.current = {
      ...mockSettings.current,
      settings: { ...DEFAULT_SETTINGS, enabled: false, autoGrouping: false },
    };
    const html = renderPopup();
    expect(html).toContain('title="Disabled"');
    expect(html.match(/disabled=""/g)).toHaveLength(3);
    expect(html).toMatch(/<input[^>]*aria-label="Auto-duplicate prevention"[^>]*disabled=""/);
    expect(html.match(/aria-pressed=/g)).toHaveLength(3);
    const headerHtml = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    expect(headerHtml).toContain('aria-label="Advanced Settings"');
    expect(headerHtml).not.toContain('disabled=""');
  });

  it('waits for settings hydration before mounting live toggle inputs', () => {
    mockSettings.current = {
      ...mockSettings.current,
      loading: true,
      settings: { ...DEFAULT_SETTINGS, autoGrouping: true },
    };
    const html = renderPopup();
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Loading');
    expect(html).not.toContain('type="checkbox"');
  });

  it('hydrates SettingsProvider once and renders the hydrated locale atomically', async () => {
    const sendMessage = vi.fn<(request: { type: string }) => Promise<unknown>>(async (request) => {
      if (request.type === 'GET_SETTINGS') {
        return {
          ok: true,
          data: {
            ...DEFAULT_SETTINGS,
            locale: 'de',
            theme: 'playful',
          },
        };
      }
      return { ok: true, data: null };
    });
    const addListener = vi.fn<() => void>();
    const removeListener = vi.fn<() => void>();
    vi.stubGlobal('chrome', {
      runtime: { sendMessage },
      storage: { onChanged: { addListener, removeListener } },
    });
    hookHarness.active = true;
    reactState.useRealSettings = true;

    SettingsProvider({ children: null });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'GET_SETTINGS' });
    expect(addListener).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 0));

    hookHarness.index = 0;
    const hydrated = SettingsProvider({ children: null }) as ReactElement<{
      value: UseSettingsResult;
    }>;
    const value = hydrated.props.value;
    expect(value.loading).toBe(false);
    expect(value.settings.locale).toBe('de');
    expect(value.settings.theme).toBe('light');

    hookHarness.contextValue = value;
    hookHarness.slots = [];
    hookHarness.index = 0;
    const html = renderToStaticMarkup(PopupApp() as ReactElement);
    expect(html).toContain('Automatische Gruppierung');
    expect(html).toContain('Tabs jetzt gruppieren');
    expect(html).not.toContain('Auto-Grouping');
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(addListener).toHaveBeenCalledTimes(1);
  });
});

interface TestProps {
  'aria-label'?: string;
  'aria-expanded'?: boolean;
  ariaLabel?: string;
  className?: string;
  value?: string;
  title?: string;
  children?: ReactNode;
  onClick?: (event?: unknown) => void;
  onChange?: (event: { target: { value?: string } }) => void;
  onBlur?: () => void;
  onKeyDown?: (event: { key: string; preventDefault: () => void }) => void;
}

type TestElement = ReactElement<TestProps>;

function collectElements(
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
  found: TestElement[] = [],
): TestElement[] {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, predicate, found);
    return found;
  }
  if (!isValidElement(node)) return found;
  const element = node as TestElement;
  if (predicate(element)) found.push(element);
  collectElements(element.props.children, predicate, found);
  return found;
}

function findElement(
  node: ReactNode,
  predicate: (element: TestElement) => boolean,
): TestElement | null {
  return collectElements(node, predicate)[0] ?? null;
}

function makeGroupSnapshot(): WindowGroupSnapshot {
  return {
    windowId: 1,
    groups: [
      {
        groupId: 10,
        title: 'GitHub • Issues',
        color: 'blue',
        collapsed: false,
        managedByTameTabs: true,
        groupKey: 'subdir:github.com/org/repo',
        tabs: [
          {
            tabId: 101,
            title: 'Pull Requests',
            url: 'https://github.com/org/repo/pulls',
            active: false,
            pinned: false,
          },
          {
            tabId: 102,
            title: 'Issues',
            url: 'https://github.com/org/repo/issues',
            active: false,
            pinned: false,
          },
          {
            tabId: 103,
            title: '',
            url: 'https://github.com/org/repo/actions',
            active: false,
            pinned: false,
          },
        ],
      },
      {
        groupId: 11,
        title: 'Trip',
        color: 'green',
        collapsed: false,
        managedByTameTabs: false,
        tabs: [
          {
            tabId: 201,
            title: 'Hotels',
            url: 'https://example.com/hotels',
            active: false,
            pinned: false,
          },
          {
            tabId: 202,
            title: '',
            url: 'https://example.com/maps',
            active: false,
            pinned: false,
          },
        ],
      },
    ],
    ungroupedEligibleCount: 0,
  };
}

function renderGroups(snapshot: WindowGroupSnapshot) {
  hookHarness.active = true;
  return () => {
    hookHarness.index = 0;
    return PopupGroupsList({
      snapshot,
      runAction: mockWindowGroups.runAction,
    }) as unknown as TestElement;
  };
}

function openGroups(render: () => TestElement) {
  let tree = render();
  const toggle = findElement(
    tree,
    (element) => element.type === 'button' && element.props['aria-expanded'] === false,
  );
  toggle?.props.onClick?.({});
  tree = render();
  return tree;
}

describe('popup tab group management', () => {
  it('omits the groups section when the current window has no tab groups', () => {
    mockWindowGroups.snapshot = { windowId: 1, groups: [], ungroupedEligibleCount: 3 };
    const html = renderPopup();
    expect(html).toContain('w-[340px]');
    expect(html).not.toContain('Tab groups');
    expect(html).not.toContain('data-group-id');
    expect(html).not.toContain('Untitled group');
  });

  it('hides tab groups behind a collapsed disclosure by default', () => {
    mockWindowGroups.snapshot = makeGroupSnapshot();
    const html = renderPopup();
    expect(html).toContain('Tab groups');
    expect(html).toContain('rounded-field bg-base-200');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('>2</span>');
    expect(html).not.toContain('GitHub • Issues');
    expect(html).not.toContain('Trip');
    expect(html).not.toContain('collapse');
  });

  it('renders groups cleanly inside the expanded disclosure with hover-revealed actions', () => {
    const snapshot = makeGroupSnapshot();
    const render = renderGroups(snapshot);
    let tree = openGroups(render);
    const html = renderToStaticMarkup(tree);
    expect(html).toContain('Tab groups');
    expect(html).toContain('max-h-72 overflow-y-auto divide-y divide-base-300/60 border-t');
    expect(html).toContain('GitHub • Issues');
    expect(html).toContain('Trip');
    expect(html).toContain('>3</span>');
    expect(html).toContain('>2</span>');
    expect(html).not.toContain('subdir:');
    expect(html).not.toContain('User group');
    expect(html).toContain('group/row');
    expect(html).toContain('group-hover/row:opacity-100');
    expect(html).toContain('group-focus-within/row:opacity-100');
    expect(html).toContain('aria-label="Group color for GitHub • Issues"');
    expect(html).toContain('aria-label="Group color for Trip"');
    expect(html).toContain('aria-label="Rename group GitHub • Issues"');
    expect(html).toContain('aria-label="Rename group Trip"');
    expect(html).toContain('aria-label="Dissolve group GitHub • Issues"');
    expect(html).toContain('aria-label="Dissolve group Trip"');
    expect(html).toContain('aria-label="Show tabs in GitHub • Issues"');
    // Tabs are hidden until a group is expanded.
    expect(html).not.toContain('Pull Requests');

    // Expand one group to verify hover-revealed tab ungroup and clean fallback titles.
    findElement(
      tree,
      (element) =>
        element.type === 'button' && element.props['aria-label'] === 'Show tabs in GitHub • Issues',
    )?.props.onClick?.({});
    tree = render();
    const expandedHtml = renderToStaticMarkup(tree);
    expect(expandedHtml).toContain('group/tab');
    expect(expandedHtml).toContain('group-hover/tab:opacity-100');
    expect(expandedHtml).toContain('group-focus-within/tab:opacity-100');
    expect(expandedHtml).toContain('title="https://github.com/org/repo/pulls"');
    expect(expandedHtml).not.toContain('>https://github.com/org/repo/pulls<');
    expect(expandedHtml).toContain('Pull Requests');
    expect(expandedHtml).toContain('>https://github.com/org/repo/actions<');
    expect(expandedHtml).not.toContain('ml-2 text-xs opacity-50');
  });

  it('keeps a single-open accordion that toggles closed on second click', () => {
    const snapshot = makeGroupSnapshot();
    const render = renderGroups(snapshot);
    let tree = openGroups(render);
    const button = (label: string) =>
      findElement(
        tree,
        (element) => element.type === 'button' && element.props['aria-label'] === label,
      );
    const tabLists = () => collectElements(tree, (element) => element.type === 'ul');

    expect(button('Show tabs in GitHub • Issues')).not.toBeNull();
    expect(button('Show tabs in Trip')).not.toBeNull();
    expect(tabLists()).toHaveLength(0);

    button('Show tabs in GitHub • Issues')?.props.onClick?.({});
    tree = render();
    expect(button('Hide tabs in GitHub • Issues')?.props['aria-expanded']).toBe(true);
    expect(button('Show tabs in Trip')?.props['aria-expanded']).toBe(false);
    expect(tabLists()).toHaveLength(1);

    button('Show tabs in Trip')?.props.onClick?.({});
    tree = render();
    expect(button('Hide tabs in Trip')?.props['aria-expanded']).toBe(true);
    expect(button('Show tabs in GitHub • Issues')?.props['aria-expanded']).toBe(false);
    expect(button('Hide tabs in GitHub • Issues')).toBeNull();
    expect(tabLists()).toHaveLength(1);

    button('Hide tabs in Trip')?.props.onClick?.({});
    tree = render();
    expect(button('Show tabs in Trip')).not.toBeNull();
    expect(button('Hide tabs in Trip')).toBeNull();
    expect(tabLists()).toHaveLength(0);
  });

  it('commits inline rename on Enter and blur, skipping unchanged titles', async () => {
    const snapshot = makeGroupSnapshot();
    const render = renderGroups(snapshot);
    let tree = openGroups(render);
    const editButton = () =>
      findElement(
        tree,
        (element) =>
          element.type === 'button' &&
          element.props['aria-label'] === 'Rename group GitHub • Issues',
      );
    const titleInput = () =>
      findElement(
        tree,
        (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
      );

    editButton()?.props.onClick?.({});
    tree = render();
    expect(titleInput()?.props.value).toBe('GitHub • Issues');

    titleInput()?.props.onChange?.({ target: { value: ' Work ' } });
    tree = render();
    expect(titleInput()?.props.value).toBe(' Work ');
    const preventDefault = vi.fn<() => void>();
    titleInput()?.props.onKeyDown?.({ key: 'Enter', preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 10,
      title: 'Work',
    });
    tree = render();
    expect(titleInput()).toBeNull();

    mockWindowGroups.runAction.mockClear();
    editButton()?.props.onClick?.({});
    tree = render();
    titleInput()?.props.onChange?.({ target: { value: 'Blurred' } });
    tree = render();
    titleInput()?.props.onBlur?.();
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 10,
      title: 'Blurred',
    });

    mockWindowGroups.runAction.mockClear();
    tree = render();
    editButton()?.props.onClick?.({});
    tree = render();
    titleInput()?.props.onBlur?.();
    expect(mockWindowGroups.runAction).not.toHaveBeenCalled();
  });

  it('reverts inline rename on Escape and blank input', () => {
    const snapshot = makeGroupSnapshot();
    const render = renderGroups(snapshot);
    let tree = openGroups(render);
    const editButton = () =>
      findElement(
        tree,
        (element) =>
          element.type === 'button' &&
          element.props['aria-label'] === 'Rename group GitHub • Issues',
      );
    const titleInput = () =>
      findElement(
        tree,
        (element) => element.type === 'input' && element.props['aria-label'] === 'Group title',
      );

    editButton()?.props.onClick?.({});
    tree = render();
    titleInput()?.props.onChange?.({ target: { value: 'Temp' } });
    tree = render();
    const preventDefault = vi.fn<() => void>();
    titleInput()?.props.onKeyDown?.({ key: 'Escape', preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    tree = render();
    expect(titleInput()).toBeNull();
    expect(mockWindowGroups.runAction).not.toHaveBeenCalled();

    editButton()?.props.onClick?.({});
    tree = render();
    titleInput()?.props.onChange?.({ target: { value: '   ' } });
    tree = render();
    titleInput()?.props.onBlur?.();
    tree = render();
    expect(titleInput()).toBeNull();
    expect(mockWindowGroups.runAction).not.toHaveBeenCalled();
    expect(tree.props.children).toBeTruthy();
  });

  it('shows Reset only for managed groups with a dirty title and restores defaultTitle', () => {
    const snapshot: WindowGroupSnapshot = {
      windowId: 1,
      groups: [
        {
          ...makeGroupSnapshot().groups[0]!,
          title: 'Custom',
          defaultTitle: 'GitHub',
          tabs: [],
        },
        {
          ...makeGroupSnapshot().groups[1]!,
          title: 'Trip',
          defaultTitle: undefined,
          tabs: [],
        },
      ],
      ungroupedEligibleCount: 0,
    };
    const render = renderGroups(snapshot);
    const tree = openGroups(render);
    const resetButtons = collectElements(tree, (element) => {
      const label = element.props['aria-label'];
      return (
        element.type === 'button' && typeof label === 'string' && label.startsWith('Reset title to')
      );
    });
    expect(resetButtons).toHaveLength(1);
    expect(resetButtons[0]?.props['aria-label']).toBe('Reset title to GitHub');
    resetButtons[0]?.props.onClick?.({});
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'RENAME_MANAGED_GROUP',
      groupId: 10,
      title: 'GitHub',
    });
  });

  it('recolors and dissolves user-created groups from the popup', () => {
    const snapshot = makeGroupSnapshot();
    const render = renderGroups(snapshot);
    const tree = openGroups(render);
    const colorPicker = findElement(
      tree,
      (element) =>
        element.type === ColorPicker && element.props.ariaLabel === 'Group color for Trip',
    ) as unknown as ReactElement<{ onChange: (color: string) => void }> | null;
    colorPicker?.props.onChange('pink');
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'RECOLOR_MANAGED_GROUP',
      groupId: 11,
      color: 'pink',
    });
    const dissolve = findElement(
      tree,
      (element) =>
        element.type === 'button' && element.props['aria-label'] === 'Dissolve group Trip',
    );
    dissolve?.props.onClick?.({});
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'DISSOLVE_MANAGED_GROUP',
      groupId: 11,
    });
  });

  it('focuses tabs and ungroups them from an expanded group', () => {
    const snapshot = makeGroupSnapshot();
    const render = renderGroups(snapshot);
    let tree = openGroups(render);
    findElement(
      tree,
      (element) =>
        element.type === 'button' && element.props['aria-label'] === 'Show tabs in GitHub • Issues',
    )?.props.onClick?.({});
    tree = render();

    const focusButton = findElement(
      tree,
      (element) =>
        element.type === 'button' && element.props.title === 'https://github.com/org/repo/pulls',
    );
    expect(focusButton?.props.children).toBe('Pull Requests');
    focusButton?.props.onClick?.({});
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'FOCUS_TAB',
      tabId: 101,
      windowId: 1,
    });

    const ungroupButton = findElement(
      tree,
      (element) =>
        element.type === 'button' && element.props['aria-label'] === 'Ungroup Pull Requests',
    );
    expect(ungroupButton?.props.className).toContain('btn-square');
    expect(ungroupButton?.props.title).toBe('Ungroup');
    const ungroupIcon = findElement(ungroupButton, (element) => element.type === 'svg');
    expect(ungroupIcon).not.toBeNull();
    ungroupButton?.props.onClick?.({});
    expect(mockWindowGroups.runAction).toHaveBeenCalledWith({
      type: 'UNGROUP_TAB',
      tabId: 101,
    });

    const fallbackButton = findElement(
      tree,
      (element) =>
        element.type === 'button' && element.props.title === 'https://github.com/org/repo/actions',
    );
    expect(fallbackButton?.props.children).toBe('https://github.com/org/repo/actions');
  });

  it('refreshes the snapshot and animates the button after Group Tabs Now succeeds', async () => {
    vi.useFakeTimers();
    const sendMessage = vi.fn<(request: { type: string }) => Promise<unknown>>(async (request) => {
      if (request.type === 'GROUP_NOW') {
        return { ok: true, data: { windowId: 1, groupCount: 1, groupedTabCount: 2 } };
      }
      return { ok: true, data: null };
    });
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    hookHarness.active = true;
    const render = () => {
      hookHarness.index = 0;
      return PopupApp() as unknown as TestElement;
    };
    let tree = render();
    const groupNow = findElement(
      tree,
      (element) => element.type === 'button' && element.props.children === 'Group Tabs Now',
    );
    groupNow?.props.onClick?.({});
    await Promise.resolve();
    await Promise.resolve();
    expect(sendMessage).toHaveBeenCalledWith({ type: 'GROUP_NOW' });
    expect(mockWindowGroups.refresh).toHaveBeenCalledTimes(1);
    tree = render();
    const successHtml = renderToStaticMarkup(tree);
    expect(successHtml).toContain('btn-success');
    expect(successHtml).toContain('group-success-icon');
    expect(successHtml).toContain('group-success-check');
    expect(successHtml).not.toContain('alert-success');
    expect(successHtml).not.toContain('Grouped 2 tabs into 1 groups.');

    vi.advanceTimersByTime(1800);
    tree = render();
    const resetHtml = renderToStaticMarkup(tree);
    expect(resetHtml).toContain('btn-primary');
    expect(resetHtml).not.toContain('btn-success');
    expect(resetHtml).toContain('Group Tabs Now');
  });

  it('surfaces group action errors in the popup alert', () => {
    mockWindowGroups.error = 'Group 11 not found.';
    const html = renderPopup();
    expect(html).toContain('role="alert"');
    expect(html).toContain('Group 11 not found.');
  });
});
