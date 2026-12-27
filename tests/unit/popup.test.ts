import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PopupApp from '../../src/popup/App';
import { DEFAULT_SETTINGS } from '../../src/shared/types';
import type { UseSettingsResult } from '../../src/ui/useSettings';

const mockSettings = vi.hoisted(() => ({
  current: null as unknown as UseSettingsResult,
}));

const reactState = vi.hoisted(() => ({
  feedbackOverride: null as { kind: 'success' | 'info'; message: string } | null,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: ((initial: unknown) => {
      if (initial === null && reactState.feedbackOverride) {
        return [reactState.feedbackOverride, () => undefined];
      }
      return actual.useState(initial as never);
    }) as unknown as typeof actual.useState,
  };
});

vi.mock('../../src/ui/useSettings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ui/useSettings')>();
  return {
    ...actual,
    useSettings: () => mockSettings.current,
  };
});

function renderPopup() {
  return renderToStaticMarkup(createElement(PopupApp));
}

describe('CP2 popup UI', () => {
  beforeEach(() => {
    reactState.feedbackOverride = null;
    mockSettings.current = {
      settings: DEFAULT_SETTINGS,
      loading: false,
      error: null,
      updateSettings: async () => null,
    };
  });

  it('renders quick controls safely without a chrome global', () => {
    const html = renderPopup();
    expect(html).toContain('Tidy Tabs');
    expect(html).toContain('Enabled');
    expect(html).toContain('Auto-Grouping');
    expect(html).toContain('Auto-duplicate prevention');
    expect(html).toContain('Group Tabs Now');
    expect(html).toContain('Subdirectory');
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
    expect(html).toContain('cursor-pointer');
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
    expect(html).toContain('Disabled');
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
});
