import { describe, expect, it } from 'vitest';
import { BUILTIN_CATEGORIES, getCategoryLabel } from '../../src/shared/categories';
import { normalizeSettings } from '../../src/background/storage';
import {
  LOCALE_NATIVE_NAMES,
  SUPPORTED_LOCALES,
  getLocalizedCategoryLabel,
  resolveLocale,
  translate,
} from '../../src/shared/i18n';
import deLocale from '../../src/shared/i18n/locales/de.json';
import enUS from '../../src/shared/i18n/locales/en-US.json';
import esLocale from '../../src/shared/i18n/locales/es.json';
import frLocale from '../../src/shared/i18n/locales/fr.json';
import itLocale from '../../src/shared/i18n/locales/it.json';
import ptLocale from '../../src/shared/i18n/locales/pt.json';
import trLocale from '../../src/shared/i18n/locales/tr.json';
import { planGroups } from '../../src/shared/strategies';
import {
  DEFAULT_SETTINGS,
  type CategoryDefinition,
  type ExtensionSettings,
  type LocalePreference,
  type SupportedLocale,
} from '../../src/shared/types';

const CATALOGS: Record<SupportedLocale, Record<string, string>> = {
  'en-US': enUS,
  de: deLocale,
  fr: frLocale,
  tr: trLocale,
  it: itLocale,
  es: esLocale,
  pt: ptLocale,
};

function makeSettings(overrides: Partial<ExtensionSettings> = {}): ExtensionSettings {
  return {
    ...DEFAULT_SETTINGS,
    categories: BUILTIN_CATEGORIES.map((category) => ({ ...category })),
    naming: { ...DEFAULT_SETTINGS.naming },
    ai: { ...DEFAULT_SETTINGS.ai },
    ...overrides,
  };
}

describe('CP6.1 i18n catalogs', () => {
  it('has 100% key parity across all 7 locale catalogs', () => {
    expect(Object.keys(CATALOGS)).toHaveLength(7);
    expect(SUPPORTED_LOCALES).toHaveLength(7);
    expect(LOCALE_NATIVE_NAMES['en-US']).toBe('English');
    const baseKeys = Object.keys(CATALOGS['en-US']).sort();
    expect(baseKeys.length).toBeGreaterThan(0);
    for (const catalog of Object.values(CATALOGS)) {
      expect(Object.keys(catalog).sort()).toEqual(baseKeys);
    }
  });

  it('omits the window id from the grouped summary in every locale', () => {
    for (const catalog of Object.values(CATALOGS)) {
      expect(catalog['grouped.windowSummary']).not.toContain('{windowId}');
    }
  });

  it('contains non-empty translations for all 12 built-in categories in every locale', () => {
    for (const catalog of Object.values(CATALOGS)) {
      for (const category of BUILTIN_CATEGORIES) {
        const value = catalog[`categories.${category.id}`];
        expect(typeof value).toBe('string');
        expect((value ?? '').trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('localizes the extension brand name consistently in every locale', () => {
    const expectedNames: Record<SupportedLocale, string> = {
      'en-US': 'Tame Tabs',
      de: 'Tadellos Tabs',
      es: 'Tira Tabs',
      fr: 'Tri Tabs',
      it: 'Tieni Tabs',
      pt: 'Turma Tabs',
      tr: 'Tertip Tabs',
    };
    for (const [locale, expected] of Object.entries(expectedNames) as Array<
      [SupportedLocale, string]
    >) {
      const catalog = CATALOGS[locale];
      expect(catalog['app.name']).toBe(expected);
      expect(catalog['grouped.tameTabsBadge']).toBe(expected);
      expect(catalog['app.optionsTitle']).toContain(expected);
      expect(catalog['strategy.subtitle']).toContain(expected);
      const hyphenated = expected.replace(' ', '-');
      expect(
        catalog['grouped.subtitle']!.includes(expected) ||
          catalog['grouped.subtitle']!.includes(hyphenated),
      ).toBe(true);
    }
    for (const [, catalog] of Object.entries(CATALOGS).filter(([key]) => key !== 'en-US')) {
      expect(catalog['app.optionsTitle']).not.toContain('Tame Tabs');
      expect(catalog['strategy.subtitle']).not.toContain('Tame Tabs');
      expect(catalog['grouped.subtitle']).not.toContain('Tame Tabs');
      expect(catalog['grouped.subtitle']).not.toContain('Tame-Tabs');
    }
  });

  it('interpolates the active domain overrides notice and labels its toggle in every locale', () => {
    for (const [locale, catalog] of Object.entries(CATALOGS) as Array<
      [SupportedLocale, Record<string, string>]
    >) {
      expect(catalog['strategy.activeOverridesNotice']).toContain('{count}');
      expect(translate(locale, 'strategy.activeOverridesNotice', { count: 2 })).toContain('2');
      expect(translate(locale, 'strategy.activeOverridesNotice', { count: 2 })).not.toContain(
        '{count}',
      );
      expect((catalog['strategy.activeOverridesToggleAria'] ?? '').trim().length).toBeGreaterThan(
        0,
      );
    }
  });
});

describe('CP6.1 locale resolution', () => {
  it('matches exact locale, then base language, then falls back to en-US', () => {
    expect(resolveLocale('auto', 'de-DE')).toBe('de');
    expect(resolveLocale('auto', 'en-GB')).toBe('en-US');
    expect(resolveLocale('auto', 'en-AU')).toBe('en-US');
    expect(resolveLocale('auto', 'en')).toBe('en-US');
    expect(resolveLocale('auto', 'ja-JP')).toBe('en-US');
    expect(resolveLocale('auto', 'en-us')).toBe('en-US');
    expect(resolveLocale('auto', 'pt-BR')).toBe('pt');
    expect(resolveLocale('auto', 'tr-TR')).toBe('tr');
    expect(resolveLocale('auto', 'fr_CA')).toBe('fr');
  });

  it('honors explicit locale preferences over browser language', () => {
    expect(resolveLocale('fr', 'ja-JP')).toBe('fr');
    expect(resolveLocale('tr', 'de-DE')).toBe('tr');
  });

  it('falls back to en-US for legacy or unknown explicit preferences', () => {
    expect(resolveLocale('en-GB' as LocalePreference, 'de-DE')).toBe('en-US');
    expect(resolveLocale('en' as LocalePreference, 'de-DE')).toBe('en-US');
    expect(resolveLocale('bogus' as LocalePreference, 'de-DE')).toBe('en-US');
  });

  it('normalizes legacy stored locale settings on read', () => {
    expect(normalizeSettings({ locale: 'en-GB' }).locale).toBe('en-US');
    expect(normalizeSettings({ locale: 'en' }).locale).toBe('en-US');
    expect(normalizeSettings({ locale: 'de' }).locale).toBe('de');
    expect(normalizeSettings({ locale: 'auto' }).locale).toBe('auto');
    expect(normalizeSettings({ locale: 'bogus' }).locale).toBe('auto');
  });

  it('interpolates {var} placeholders and falls back to en-US then key', () => {
    expect(translate('de', 'popup.groupedSummary', { grouped: 3, ungrouped: 2 })).toBe(
      '3 gruppiert · 2 nicht gruppiert',
    );
    expect(translate('de', 'does.not.exist')).toBe('does.not.exist');
    expect(translate('de', 'categories.development')).toBe('Entwicklung');
  });
});

describe('CP6.1 localized category labels', () => {
  it('resolves built-in labels by locale and preserves custom labels', () => {
    const development = BUILTIN_CATEGORIES.find((category) => category.id === 'development')!;
    expect(getLocalizedCategoryLabel(development, 'de')).toBe('Entwicklung');
    expect(getLocalizedCategoryLabel(development, 'en-US')).toBe('Development');
    const custom: CategoryDefinition = {
      id: 'custom-oss',
      builtIn: false,
      customLabel: 'Open Source',
    };
    expect(getLocalizedCategoryLabel(custom, 'de')).toBe('Open Source');
    expect(getLocalizedCategoryLabel({ id: 'custom-empty', builtIn: false }, 'de')).toBe(
      'custom-empty',
    );
  });

  it('honors customLabel on built-in categories consistently in both label helpers', () => {
    const development: CategoryDefinition = {
      id: 'development',
      builtIn: true,
      customLabel: '  Engineering  ',
    };
    expect(getCategoryLabel(development)).toBe('Engineering');
    expect(getLocalizedCategoryLabel(development, 'de')).toBe('Engineering');
  });

  it('uses localized German category names for Chrome group titles', () => {
    const settings = makeSettings({ strategy: 'category', locale: 'de', minTabsPerGroup: 2 });
    const plan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a', title: 'Repository' },
        { tabId: 2, url: 'https://gitlab.com/b', title: 'Repository' },
      ],
      settings,
    );
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]?.title).toBe('Entwicklung');

    const overrideSettings = makeSettings({
      strategy: 'domain',
      locale: 'fr',
      minTabsPerGroup: 2,
      domainOverridesEnabled: true,
      domainRules: [{ domain: 'github.com', categoryId: 'development', includeSubdomains: true }],
    });
    const overridePlan = planGroups(
      [
        { tabId: 1, url: 'https://github.com/a' },
        { tabId: 2, url: 'https://github.com/b' },
      ],
      overrideSettings,
    );
    expect(overridePlan.groups[0]?.title).toBe('Développement');
  });
});
