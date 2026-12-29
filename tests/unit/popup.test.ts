import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PopupApp from '../../src/popup/App';
import { DEFAULT_SETTINGS } from '../../src/shared/types';
import { SettingsProvider, type UseSettingsResult } from '../../src/ui/useSettings';

const mockSettings = vi.hoisted(() => ({
  current: null as unknown as UseSettingsResult,
}));

const reactState = vi.hoisted(() => ({
  feedbackOverride: null as { kind: 'success' | 'info'; message: string } | null,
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
      if (initial === null && reactState.feedbackOverride) {
        return [reactState.feedbackOverride, () => undefined];
      }
      return actual.useState(initial as never);
    }) as unknown as typeof actual.useState,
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

function renderPopup() {
  return renderToStaticMarkup(createElement(PopupApp));
}

describe('CP2 popup UI', () => {
  afterEach(() => {
    hookHarness.active = false;
    hookHarness.slots = [];
    hookHarness.index = 0;
    hookHarness.contextValue = null;
    reactState.useRealSettings = false;
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    reactState.feedbackOverride = null;
    reactState.useRealSettings = false;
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
    expect(html).toMatch(/btn btn-xs join-item/);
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

  it('renders success feedback after Group Tabs Now', () => {
    reactState.feedbackOverride = { kind: 'success', message: 'Grouped 5 tabs into 2 groups.' };
    const html = renderPopup();
    const groupNowIndex = html.indexOf('Group Tabs Now');
    const successIndex = html.indexOf('Grouped 5 tabs into 2 groups.');
    expect(groupNowIndex).toBeGreaterThan(-1);
    expect(successIndex).toBeGreaterThan(groupNowIndex);
    expect(html).toContain('alert-success');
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
