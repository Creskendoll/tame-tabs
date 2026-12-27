import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OptionsApp from '../../src/options/App';
import DuplicateTabsSection, {
  duplicateFeedbackFor,
} from '../../src/options/sections/DuplicateTabsSection';
import PopupApp from '../../src/popup/App';
import { translate } from '../../src/shared/i18n';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type GroupingStrategy,
} from '../../src/shared/types';

const mock = vi.hoisted(() => ({
  settings: null as unknown as ExtensionSettings,
  loading: false,
  updateSettings: null as unknown as (
    patch: Partial<ExtensionSettings>,
  ) => Promise<ExtensionSettings | null>,
  sendBackgroundRequest: null as unknown as (request: unknown) => Promise<unknown>,
  interceptHooks: false,
  stateQueue: [] as unknown[],
  setters: [] as Array<(...args: unknown[]) => void>,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: ((initial: unknown) => {
      if (!mock.interceptHooks) return actual.useState(initial as never);
      const value = mock.stateQueue.length > 0 ? mock.stateQueue.shift() : initial;
      const setter = vi.fn<(...args: unknown[]) => void>();
      mock.setters.push(setter);
      return [value, setter];
    }) as unknown as typeof actual.useState,
  };
});

vi.mock('../../src/ui/useSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ui/useSettings')>();
  return {
    ...actual,
    useSettings: () => ({
      settings: mock.settings,
      loading: mock.loading,
      error: null,
      updateSettings: (patch: Partial<ExtensionSettings>) => mock.updateSettings(patch),
    }),
    sendBackgroundRequest: (request: unknown) => mock.sendBackgroundRequest(request),
  };
});

vi.mock('../../src/ui/useI18n', async () => {
  const { getLocalizedCategoryLabel, translate: translateKey } =
    await import('../../src/shared/i18n');
  return {
    useI18n: () => ({
      t: (key: string, params?: Record<string, string | number>) =>
        translateKey('en-US', key, params),
      categoryLabel: (category: Parameters<typeof getLocalizedCategoryLabel>[0]) =>
        getLocalizedCategoryLabel(category, 'en-US'),
    }),
  };
});

function setSettings(overrides: Partial<ExtensionSettings> = {}) {
  mock.settings = {
    ...DEFAULT_SETTINGS,
    ...overrides,
    naming: { ...DEFAULT_SETTINGS.naming, ...(overrides.naming ?? {}) },
    ai: { ...DEFAULT_SETTINGS.ai, ...(overrides.ai ?? {}) },
  };
}

interface TestProps {
  children?: ReactNode;
  checked?: boolean;
  'aria-label'?: string;
  onChange?: (event: { target: { checked: boolean } }) => void;
  onClick?: () => void;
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

beforeEach(() => {
  mock.loading = false;
  mock.interceptHooks = false;
  mock.stateQueue = [];
  mock.setters = [];
  mock.updateSettings = vi.fn<
    (patch: Partial<ExtensionSettings>) => Promise<ExtensionSettings | null>
  >(async (patch) => {
    setSettings({ ...mock.settings, ...patch });
    return mock.settings;
  });
  mock.sendBackgroundRequest = vi.fn<(request: unknown) => Promise<unknown>>(async () => ({
    ok: true,
    data: { closedCount: 0 },
  }));
  setSettings();
});

describe('popup auto-duplicate prevention toggle', () => {
  it('renders the toggle under Auto-Grouping and hydrates checked state', () => {
    setSettings({ enabled: true, autoPreventDuplicates: true });
    const html = renderToStaticMarkup(createElement(PopupApp));

    expect(html).toContain('aria-label="Auto-duplicate prevention"');
    expect(html).toMatch(/<input[^>]*aria-label="Auto-duplicate prevention"[^>]*checked=""/);
    expect(html.indexOf('Auto-Grouping')).toBeLessThan(html.indexOf('Auto-duplicate prevention'));
    expect(html.indexOf('Auto-duplicate prevention')).toBeLessThan(
      html.indexOf('Grouping strategy'),
    );
  });

  it('disables the toggle when master is off and hides live inputs while loading', () => {
    setSettings({ enabled: false, autoPreventDuplicates: true });
    const disabledHtml = renderToStaticMarkup(createElement(PopupApp));
    expect(disabledHtml).toMatch(
      /<input[^>]*aria-label="Auto-duplicate prevention"[^>]*disabled=""/,
    );

    mock.loading = true;
    const loadingHtml = renderToStaticMarkup(createElement(PopupApp));
    expect(loadingHtml).toContain('aria-busy="true"');
    expect(loadingHtml).not.toContain('type="checkbox"');
  });
});

describe('Options Duplicate tabs section', () => {
  const strategies: GroupingStrategy[] = ['subdirectory', 'domain', 'category'];

  it('renders the #duplicates nav link and section across all strategies', () => {
    for (const strategy of strategies) {
      setSettings({ strategy });
      const html = renderToStaticMarkup(createElement(OptionsApp));
      expect(html).toContain('href="#duplicates"');
      expect(html).toContain('>Duplicate tabs</a>');
      expect(html).toContain('id="duplicates"');
      expect(html).toContain('aria-label="Auto-duplicate prevention"');
      expect(html).toContain('Close duplicates now');
    }
  });

  it('wires the auto-prevention toggle and Close duplicates now button', async () => {
    setSettings({ enabled: true, autoPreventDuplicates: false });
    mock.sendBackgroundRequest = vi.fn<(request: unknown) => Promise<unknown>>(async () => ({
      ok: true,
      data: { closedCount: 2 },
    }));
    mock.interceptHooks = true;
    mock.stateQueue = [false, null];

    const tree = DuplicateTabsSection() as unknown as TestElement;

    const toggle = findElement(
      tree,
      (element) =>
        element.type === 'input' && element.props['aria-label'] === 'Auto-duplicate prevention',
    );
    expect(toggle).not.toBeNull();
    expect(toggle?.props.checked).toBe(false);
    toggle?.props.onChange?.({ target: { checked: true } });
    expect(mock.updateSettings).toHaveBeenCalledWith({ autoPreventDuplicates: true });

    const button = findElement(
      tree,
      (element) => element.type === 'button' && element.props.children === 'Close duplicates now',
    );
    expect(button).not.toBeNull();
    button?.props.onClick?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(mock.sendBackgroundRequest).toHaveBeenCalledWith({ type: 'DEDUPLICATE_NOW' });
    expect(mock.setters[1]).toHaveBeenCalledWith({
      kind: 'success',
      message: 'Closed 2 duplicate tabs.',
    });
  });

  it('maps deduplicate responses to success, info, and error feedback', () => {
    expect(
      duplicateFeedbackFor({ ok: true, data: { closedCount: 0 } }, (key, params) =>
        translate('en-US', key, params),
      ),
    ).toEqual({ kind: 'info', message: 'No duplicate tabs found.' });
    expect(
      duplicateFeedbackFor({ ok: true, data: { closedCount: 3 } }, (key, params) =>
        translate('en-US', key, params),
      ),
    ).toEqual({ kind: 'success', message: 'Closed 3 duplicate tabs.' });
    expect(
      duplicateFeedbackFor(
        { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Boom.' } },
        (key, params) => translate('en-US', key, params),
      ),
    ).toEqual({ kind: 'error', message: 'Boom.' });
  });

  it('renders alert-success, alert-info, and alert-error feedback states', () => {
    const cases: Array<{
      feedback: { kind: 'success' | 'info' | 'error'; message: string };
      cls: string;
    }> = [
      { feedback: { kind: 'success', message: 'Closed 2 duplicate tabs.' }, cls: 'alert-success' },
      { feedback: { kind: 'info', message: 'No duplicate tabs found.' }, cls: 'alert-info' },
      { feedback: { kind: 'error', message: 'Boom.' }, cls: 'alert-error' },
    ];
    for (const { feedback, cls } of cases) {
      setSettings({ enabled: true, autoPreventDuplicates: false });
      mock.interceptHooks = true;
      mock.stateQueue = [false, feedback];
      const tree = DuplicateTabsSection() as unknown as TestElement;
      const html = renderToStaticMarkup(tree);
      expect(html).toContain(cls);
      expect(html).toContain(feedback.message);
    }
  });
});
