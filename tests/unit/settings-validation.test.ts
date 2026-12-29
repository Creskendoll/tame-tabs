import { describe, expect, it } from 'vitest';
import { normalizeSettings, validateSettingsPatch } from '../../src/shared/settings';
import {
  BUILTIN_CATEGORIES,
  CHROME_GROUP_COLORS,
  DEFAULT_SETTINGS,
  type ExtensionSettings,
} from '../../src/shared/types';

describe('normalizeSettings', () => {
  it('returns defaults with all 12 built-in categories for empty or corrupted input', () => {
    for (const raw of [undefined, null, 'nope', 42, [], {}]) {
      const settings = normalizeSettings(raw);
      expect(settings).toEqual(DEFAULT_SETTINGS);
      expect(settings.categories.map((category) => category.id)).toEqual(
        BUILTIN_CATEGORIES.map((category) => category.id),
      );
    }
  });

  it('migrates legacy {pathSegment} templates to {path:first} on read', () => {
    expect(
      normalizeSettings({ naming: { subdirectory: '{domain}{sep}{pathSegment}' } }).naming
        .subdirectory,
    ).toBe(DEFAULT_SETTINGS.naming.subdirectory);
    expect(
      normalizeSettings({ naming: { subdirectory: '{domain} ({pathSegment})' } }).naming
        .subdirectory,
    ).toBe('{domain} ({path:first})');
    expect(
      normalizeSettings({ naming: { domain: '{domain}{sep}{pathSegment}' } }).naming.domain,
    ).toBe('{domain}{sep}{path:first}');
    expect(
      normalizeSettings({ naming: { category: '{category} ({pathSegment})' } }).naming.category,
    ).toBe('{category} ({path:first})');
  });

  it('coerces legacy themes and locales while rejecting invalid values', () => {
    expect(normalizeSettings({ theme: 'playful' }).theme).toBe('light');
    expect(normalizeSettings({ theme: 'bogus' }).theme).toBe('system');
    expect(normalizeSettings({ theme: 'dark' }).theme).toBe('dark');

    expect(normalizeSettings({ locale: 'en-GB' }).locale).toBe('en-US');
    expect(normalizeSettings({ locale: 'en' }).locale).toBe('en-US');
    expect(normalizeSettings({ locale: 'de' }).locale).toBe('de');
    expect(normalizeSettings({ locale: 'auto' }).locale).toBe('auto');
    expect(normalizeSettings({ locale: 'bogus' }).locale).toBe('auto');
  });

  it('falls back on invalid scalar fields, naming values, and boolean flags', () => {
    const settings = normalizeSettings({
      enabled: 'yes',
      autoGrouping: 1,
      autoPreventDuplicates: 'true',
      strategy: 'invalid',
      minTabsPerGroup: 1.5,
      respectSubdomains: null,
      colorMode: 'rainbow',
      fixedColor: 'teal',
      domainOverridesEnabled: 'false',
      naming: { subdirectory: 7, domain: '{domain}.{tld}', separator: null },
      ai: { enabled: 'true' },
    });

    expect(settings.enabled).toBe(DEFAULT_SETTINGS.enabled);
    expect(settings.autoGrouping).toBe(false);
    expect(settings.autoPreventDuplicates).toBe(false);
    expect(settings.strategy).toBe('subdirectory');
    expect(settings.minTabsPerGroup).toBe(2);
    expect(settings.respectSubdomains).toBe(false);
    expect(settings.colorMode).toBe('deterministic');
    expect(settings.fixedColor).toBe('blue');
    expect(settings.domainOverridesEnabled).toBe(true);
    expect(settings.naming).toEqual({
      subdirectory: DEFAULT_SETTINGS.naming.subdirectory,
      domain: '{domain}.{tld}',
      category: DEFAULT_SETTINGS.naming.category,
      separator: DEFAULT_SETTINGS.naming.separator,
    });
    expect(settings.ai.enabled).toBe(false);

    for (const color of CHROME_GROUP_COLORS) {
      expect(normalizeSettings({ fixedColor: color }).fixedColor).toBe(color);
    }
  });

  it('preserves all 12 built-in categories and user customizations while keeping valid custom categories', () => {
    const settings = normalizeSettings({
      categories: [
        { id: 'development', builtIn: true, color: 'red', customLabel: '  Dev  ' },
        { id: 'news', builtIn: true, color: 'not-a-color' },
        { id: 'custom-oss', builtIn: false, customLabel: 'Open Source', color: 'orange' },
        { id: 'custom-nocolor', builtIn: false, color: 'chartreuse' },
        { id: 'custom-oss', builtIn: false, customLabel: 'Duplicate' },
        { id: '  ', builtIn: false },
        null,
        'invalid',
      ],
    });

    expect(settings.categories).toHaveLength(14);
    expect(settings.categories.slice(0, 12).map((category) => category.id)).toEqual(
      BUILTIN_CATEGORIES.map((category) => category.id),
    );
    expect(settings.categories.find((category) => category.id === 'development')).toEqual({
      id: 'development',
      builtIn: true,
      customLabel: 'Dev',
      color: 'red',
    });
    expect(settings.categories.find((category) => category.id === 'news')).toEqual({
      id: 'news',
      builtIn: true,
      color: 'red',
    });
    expect(settings.categories.find((category) => category.id === 'custom-oss')).toEqual({
      id: 'custom-oss',
      builtIn: false,
      customLabel: 'Open Source',
      color: 'orange',
    });
    expect(settings.categories.find((category) => category.id === 'custom-nocolor')).toEqual({
      id: 'custom-nocolor',
      builtIn: false,
    });
  });

  it('normalizes domain rules and drops malformed or unknown-category entries', () => {
    const settings = normalizeSettings({
      categories: [{ id: 'custom-oss', builtIn: false, customLabel: 'Open Source' }],
      domainRules: [
        { domain: '  GitHub.COM ', categoryId: 'development', includeSubdomains: true },
        { domain: 'docs.example.com', categoryId: 'custom-oss' },
        { domain: 'example.com', categoryId: 'missing-category', includeSubdomains: true },
        { domain: '', categoryId: 'news', includeSubdomains: true },
        { domain: 123, categoryId: 'news', includeSubdomains: true },
        { domain: 'has space.com', categoryId: 'news', includeSubdomains: true },
        { domain: 'missing-category-id.com', includeSubdomains: true },
        null,
        'invalid',
      ],
    });

    expect(settings.domainRules).toEqual([
      { domain: 'github.com', categoryId: 'development', includeSubdomains: true },
      { domain: 'docs.example.com', categoryId: 'custom-oss', includeSubdomains: true },
    ]);
  });
});

describe('validateSettingsPatch', () => {
  it('accepts valid partial patches including nested naming and ai objects', () => {
    const patch: Partial<ExtensionSettings> = {
      enabled: false,
      autoGrouping: true,
      autoPreventDuplicates: true,
      strategy: 'domain',
      minTabsPerGroup: 3,
      respectSubdomains: true,
      colorMode: 'fixed',
      fixedColor: 'pink',
      naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain}.{tld}' },
      domainOverridesEnabled: false,
      domainRules: [{ domain: 'github.com', categoryId: 'development', includeSubdomains: true }],
      categories: [{ id: 'custom-oss', builtIn: false, customLabel: 'Open Source', color: 'cyan' }],
      theme: 'dark',
      locale: 'fr',
      ai: { enabled: true },
    };
    expect(validateSettingsPatch(patch)).toBe(patch);
    expect(validateSettingsPatch({ naming: { domain: '{domain}' } })).toEqual({
      naming: { domain: '{domain}' },
    });
    expect(validateSettingsPatch({})).toEqual({});
  });

  it('rejects non-object patches and invalid scalar values with RangeError', () => {
    const invalidPatches: unknown[] = [
      null,
      undefined,
      'invalid',
      [],
      { schemaVersion: 2 },
      { strategy: 'invalid' },
      { colorMode: 'rainbow' },
      { fixedColor: 'teal' },
      { minTabsPerGroup: 1 },
      { minTabsPerGroup: 1.5 },
      { minTabsPerGroup: '3' },
      { enabled: 'yes' },
      { autoGrouping: 1 },
      { autoPreventDuplicates: 0 },
      { respectSubdomains: 'true' },
      { domainOverridesEnabled: null },
      { theme: 'playful' },
      { theme: 'neon' },
      { locale: 'en-GB' },
      { locale: 'xx' },
      { naming: 'not-an-object' },
      { naming: [] },
      { naming: { domain: 5 } },
      { naming: { separator: null } },
      { ai: 'not-an-object' },
      { ai: [] },
      { ai: { enabled: 'true' } },
      { domainRules: 'not-an-array' },
      { domainRules: [null] },
      { domainRules: [{ domain: '', categoryId: 'news', includeSubdomains: true }] },
      { domainRules: [{ domain: 'example.com', categoryId: '', includeSubdomains: true }] },
      { domainRules: [{ domain: 'example.com', categoryId: 'news' }] },
      { domainRules: [{ domain: 'example.com', categoryId: 'news', includeSubdomains: 'yes' }] },
      { categories: 'not-an-array' },
      { categories: [null] },
      { categories: [{ id: '', builtIn: false }] },
      { categories: [{ id: 'custom-x', builtIn: 'false' }] },
      { categories: [{ id: 'custom-x', builtIn: false, customLabel: 5 }] },
      { categories: [{ id: 'custom-x', builtIn: false, color: 'teal' }] },
    ];

    for (const patch of invalidPatches) {
      expect(() => validateSettingsPatch(patch)).toThrow(RangeError);
    }
  });
});
