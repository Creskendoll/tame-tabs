import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type GroupingStrategy,
} from '../../src/shared/types';

let mockSettings: ExtensionSettings = DEFAULT_SETTINGS;
let mockUpdateCalls: Array<Partial<ExtensionSettings>> = [];

const reactHooks = vi.hoisted(() => ({
  intercept: false,
  queue: [] as unknown[],
  setters: [] as Array<(...args: unknown[]) => void>,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: ((initial: unknown) => {
      if (!reactHooks.intercept) return actual.useState(initial as never);
      const value = reactHooks.queue.length > 0 ? reactHooks.queue.shift() : initial;
      const setter = vi.fn<(...args: unknown[]) => void>();
      reactHooks.setters.push(setter);
      return [value, setter];
    }) as unknown as typeof actual.useState,
    useMemo: ((factory: () => unknown) => {
      if (!reactHooks.intercept) return actual.useMemo(factory, []);
      return factory();
    }) as unknown as typeof actual.useMemo,
    useCallback: ((callback: unknown) => {
      if (!reactHooks.intercept) return actual.useCallback(callback as never, []);
      return callback;
    }) as unknown as typeof actual.useCallback,
  };
});

vi.mock('../../src/ui/useSettings', () => ({
  useSettings: () => ({
    settings: mockSettings,
    loading: false,
    error: null,
    updateSettings: async (patch: Partial<ExtensionSettings>) => {
      mockUpdateCalls.push(patch);
      mockSettings = { ...mockSettings, ...patch };
      return mockSettings;
    },
  }),
  sendBackgroundRequest: async () => ({
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'Extension messaging is unavailable.' },
  }),
}));

import OptionsApp from '../../src/options/App';
import NamingTemplatesSection from '../../src/options/sections/NamingTemplatesSection';
import StrategySection from '../../src/options/sections/StrategySection';

function renderForStrategy(strategy: GroupingStrategy) {
  mockSettings = { ...DEFAULT_SETTINGS, strategy };
  return {
    app: renderToStaticMarkup(createElement(OptionsApp)),
    strategySection: renderToStaticMarkup(createElement(StrategySection)),
    naming: renderToStaticMarkup(createElement(NamingTemplatesSection)),
  };
}

beforeEach(() => {
  mockSettings = DEFAULT_SETTINGS;
  mockUpdateCalls = [];
  reactHooks.intercept = false;
  reactHooks.queue.length = 0;
  reactHooks.setters.length = 0;
});

afterEach(() => {
  reactHooks.intercept = false;
});

interface TestProps {
  id?: string;
  'aria-label'?: string;
  'aria-pressed'?: boolean;
  type?: string;
  children?: ReactNode;
  onChange?: (event: { target: { value?: string; checked?: boolean } }) => void;
  onBlur?: () => void;
  onKeyDown?: (event: { key: string; preventDefault: () => void }) => void;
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

describe('Options sticky top bar', () => {
  it('renders a sticky header with logo and nav, and strategy buttons inside the strategy card', () => {
    const html = renderToStaticMarkup(createElement(OptionsApp));
    expect(html).toContain(
      'sticky top-0 z-30 border-b border-base-300 bg-base-100/95 backdrop-blur',
    );
    expect(html).toContain('/icons/icon.svg');
    expect(html).toContain('class="h-8 w-8 shrink-0"');
    expect(html).not.toContain('badge badge-outline');
    expect(html).not.toContain('>Options<');
    expect(html).toContain('<h2 class="card-title text-xl">Grouping strategy</h2>');
    expect(html).toContain('href="#strategy"');
    expect(html).toContain('>Grouping strategy</a>');
    expect(html).not.toContain('Strategy &amp; Parameters');
    expect(html).toContain('scroll-mt-32');

    const headerHtml = html.slice(0, html.indexOf('</header>'));
    expect(headerHtml).not.toContain('cursor-pointer');
    expect(headerHtml).not.toContain('Subdirectory');
    expect(headerHtml).not.toContain('Base Domain');
    expect(headerHtml).not.toContain('Site Category');
    expect(headerHtml).toContain('>Grouping strategy</a>');

    const strategySectionHtml = html.slice(
      html.indexOf('id="strategy"'),
      html.indexOf('id="naming"'),
    );
    expect(strategySectionHtml).toContain('class="join join-vertical w-full sm:join-horizontal"');
    expect(strategySectionHtml).toContain('role="group" aria-label="Grouping strategy"');
    const buttons = strategySectionHtml.match(/<button[^>]*>/g) ?? [];
    const strategyButtons = buttons.filter((button) => button.includes('min-h-10'));
    expect(strategyButtons).toHaveLength(3);
    expect(strategyButtons.filter((button) => button.includes('aria-pressed="true"'))).toHaveLength(
      1,
    );
    expect(strategyButtons.filter((button) => button.includes('btn-primary'))).toHaveLength(1);
    for (const button of strategyButtons) {
      expect(button).toContain('class="join-item btn ');
      expect(button).toContain('h-auto');
      expect(button).toContain('py-2');
      expect(button).not.toContain('cursor-pointer');
    }
    expect(strategySectionHtml).toContain('Subdirectory');
    expect(strategySectionHtml).toContain('Base Domain');
    expect(strategySectionHtml).toContain('Site Category');

    const buttonMarkup =
      strategySectionHtml.match(/<button[^>]*min-h-10[^>]*>[\s\S]*?<\/button>/g) ?? [];
    expect(buttonMarkup).toHaveLength(3);
    const icons = new Set<string>();
    for (const markup of buttonMarkup) {
      expect(markup).toContain('<svg');
      expect(markup).toContain('aria-hidden="true"');
      expect(markup).toContain('class="h-4 w-4 shrink-0"');
      expect(markup).toContain('stroke="currentColor"');
      const icon = markup.match(/<svg[\s\S]*?<\/svg>/)?.[0];
      expect(icon).toBeDefined();
      icons.add(icon ?? '');
    }
    expect(icons.size).toBe(3);
  });
});

describe('strategy-scoped Options visibility', () => {
  it('shows only non-category sections and navigation links for subdirectory', () => {
    const { app, strategySection, naming } = renderForStrategy('subdirectory');

    expect(app).toContain('id="strategy"');
    expect(app).toContain('id="naming"');
    expect(app).toContain('id="grouped-tabs"');
    expect(app).toContain('id="preferences"');
    expect(app).not.toContain('id="domains"');
    expect(app).not.toContain('id="local-ai"');
    expect(app).toContain('href="#strategy"');
    expect(app).toContain('href="#naming"');
    expect(app).toContain('href="#grouped-tabs"');
    expect(app).toContain('href="#preferences"');
    expect(app).not.toContain('href="#domains"');
    expect(app).not.toContain('href="#local-ai"');

    expect(strategySection).toContain('Respect subdomains');
    expect(strategySection).not.toContain('Site Category checks your domain rules first');
    expect(strategySection).toContain('Minimum tabs per group');
    expect(strategySection).toContain('Auto-Grouping');
    expect(strategySection).toContain('aria-label="Auto-grouping"');
    expect(strategySection).toContain('Group color mode');

    expect(naming).toContain('id="naming-template-subdirectory"');
    expect(naming).not.toContain('id="naming-template-domain"');
    expect(naming).not.toContain('id="naming-template-category"');
    expect(naming).toContain('Tokens');
    expect(naming).toContain('Separator');
  });

  it('shows only non-category sections and the domain template for domain', () => {
    const { app, strategySection, naming } = renderForStrategy('domain');

    expect(app).not.toContain('id="domains"');
    expect(app).not.toContain('id="local-ai"');
    expect(app).not.toContain('href="#domains"');
    expect(app).not.toContain('href="#local-ai"');

    expect(strategySection).toContain('Respect subdomains');
    expect(strategySection).not.toContain('Site Category checks your domain rules first');

    expect(naming).toContain('id="naming-template-domain"');
    expect(naming).not.toContain('id="naming-template-subdirectory"');
    expect(naming).not.toContain('id="naming-template-category"');
  });

  it('disables the Auto-grouping toggle when the extension is off', () => {
    mockSettings = { ...DEFAULT_SETTINGS, enabled: false, autoGrouping: true };
    const html = renderToStaticMarkup(createElement(StrategySection));
    expect(html).toContain('aria-label="Auto-grouping"');
    expect(html).toMatch(/<input[^>]*aria-label="Auto-grouping"[^>]*disabled=""/);
  });

  it('shows the active domain overrides notice only under non-category strategies with rules', () => {
    const rules = [
      { domain: 'github.com', categoryId: 'development', includeSubdomains: true },
      { domain: 'news.ycombinator.com', categoryId: 'news', includeSubdomains: true },
    ];
    for (const strategy of ['subdirectory', 'domain'] as const) {
      mockSettings = { ...DEFAULT_SETTINGS, strategy, domainRules: rules };
      const html = renderToStaticMarkup(createElement(StrategySection));
      expect(html).toContain('2 domain override rules are active');
      expect(html).toContain('aria-label="Domain overrides enabled"');
      expect(html).toMatch(/<input[^>]*aria-label="Domain overrides enabled"[^>]*checked=""/);
    }

    mockSettings = { ...DEFAULT_SETTINGS, strategy: 'subdirectory', domainRules: [] };
    const emptyHtml = renderToStaticMarkup(createElement(StrategySection));
    expect(emptyHtml).not.toContain('domain override rules are active');
    expect(emptyHtml).not.toContain('aria-label="Domain overrides enabled"');

    mockSettings = { ...DEFAULT_SETTINGS, strategy: 'category', domainRules: rules };
    const categoryHtml = renderToStaticMarkup(createElement(StrategySection));
    expect(categoryHtml).not.toContain('domain override rules are active');
    expect(categoryHtml).not.toContain('aria-label="Domain overrides enabled"');
  });

  it('commits minTabsPerGroup drafts on blur or Enter and reverts invalid drafts', () => {
    reactHooks.intercept = true;

    mockSettings = { ...DEFAULT_SETTINGS, minTabsPerGroup: 2 };
    reactHooks.queue.splice(0, reactHooks.queue.length, '10', 2);
    reactHooks.setters.length = 0;
    let tree = StrategySection() as unknown as TestElement;
    let input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'strategy-min-tabs',
    );
    expect(input).not.toBeNull();
    input?.props.onChange?.({ target: { value: '10' } });
    expect(mockUpdateCalls).toEqual([]);
    input?.props.onBlur?.();
    expect(mockUpdateCalls).toEqual([{ minTabsPerGroup: 10 }]);

    mockUpdateCalls = [];
    mockSettings = { ...DEFAULT_SETTINGS, minTabsPerGroup: 2 };
    reactHooks.queue.splice(0, reactHooks.queue.length, '1', 2);
    reactHooks.setters.length = 0;
    tree = StrategySection() as unknown as TestElement;
    input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'strategy-min-tabs',
    );
    input?.props.onBlur?.();
    expect(mockUpdateCalls).toEqual([]);
    expect(reactHooks.setters[0]).toHaveBeenCalledWith('2');

    mockUpdateCalls = [];
    mockSettings = { ...DEFAULT_SETTINGS, minTabsPerGroup: 2 };
    reactHooks.queue.splice(0, reactHooks.queue.length, '5', 2);
    reactHooks.setters.length = 0;
    tree = StrategySection() as unknown as TestElement;
    input = findElement(
      tree,
      (element) => element.type === 'input' && element.props.id === 'strategy-min-tabs',
    );
    input?.props.onKeyDown?.({ key: 'Enter', preventDefault: () => undefined });
    expect(mockUpdateCalls).toEqual([{ minTabsPerGroup: 5 }]);
  });

  it('shows category-only sections and hides respectSubdomains for category', () => {
    const { app, strategySection, naming } = renderForStrategy('category');

    expect(app).toContain('id="domains"');
    expect(app).toContain('id="local-ai"');
    expect(app).toContain('id="grouped-tabs"');
    expect(app).toContain('id="preferences"');
    expect(app).toContain('href="#domains"');
    expect(app).toContain('href="#local-ai"');

    expect(strategySection).not.toContain('Site Category checks your domain rules first');
    expect(strategySection).not.toContain('Respect subdomains');
    expect(strategySection).toContain('Minimum tabs per group');
    expect(strategySection).toContain('Auto-Grouping');
    expect(strategySection).toContain('aria-label="Auto-grouping"');
    expect(strategySection).toContain('Group color mode');

    expect(naming).toContain('id="naming-template-category"');
    expect(naming).not.toContain('id="naming-template-subdirectory"');
    expect(naming).not.toContain('id="naming-template-domain"');
  });
});
