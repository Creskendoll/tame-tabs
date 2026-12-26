import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type GroupingStrategy,
} from '../../src/shared/types';

let mockSettings: ExtensionSettings = DEFAULT_SETTINGS;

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
});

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
    expect(html).toContain('scroll-mt-44');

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
    expect(strategySectionHtml).toContain('role="group" aria-label="Grouping strategy"');
    const buttons = strategySectionHtml.match(/<button[^>]*>/g) ?? [];
    const strategyButtons = buttons.filter((button) => button.includes('cursor-pointer'));
    expect(strategyButtons).toHaveLength(3);
    expect(strategyButtons.filter((button) => button.includes('aria-pressed="true"'))).toHaveLength(
      1,
    );
    for (const button of strategyButtons) {
      expect(button).toContain('flex-row');
      expect(button).toContain('items-center');
      expect(button).toContain('justify-center');
      expect(button).toContain('gap-2');
      expect(button).toContain('text-center');
    }
    expect(strategySectionHtml).toContain('Subdirectory');
    expect(strategySectionHtml).toContain('Base Domain');
    expect(strategySectionHtml).toContain('Site Category');

    const buttonMarkup =
      strategySectionHtml.match(/<button[^>]*cursor-pointer[^>]*>[\s\S]*?<\/button>/g) ?? [];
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
