import { describe, expect, it } from 'vitest';
import manifest from '../../public/manifest.json';

const LOCALES = ['de', 'en', 'es', 'fr', 'it', 'pt_BR', 'pt_PT', 'tr'];
const EXPECTED_KEYS = [
  'cmdDeduplicateTabsNow',
  'cmdGroupTabsNow',
  'cmdToggleAutoGrouping',
  'extDescription',
  'extName',
];
const SECTION_EMOJIS = ['🗂️', '🧹', '🎛️', '⌨️', '🔒', '💻'];
const REPO_URL = 'https://github.com/Creskendoll/tame-tabs';

type MessagesCatalog = Record<string, { message: string }>;

const messageCatalogs = import.meta.glob('../../public/_locales/*/messages.json', {
  eager: true,
  import: 'default',
}) as Record<string, MessagesCatalog>;

const listings = import.meta.glob('../../docs/cws-listings/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

function localeFromPath(path: string): string {
  return path.split('/').at(-2) ?? '';
}

function catalog(locale: string): MessagesCatalog {
  const entry = Object.entries(messageCatalogs).find(([path]) => localeFromPath(path) === locale);
  if (!entry) throw new Error(`Missing messages.json for ${locale}`);
  return entry[1];
}

function listing(locale: string): string {
  const key = Object.keys(listings).find((path) => path.endsWith(`/${locale}.txt`));
  if (!key) throw new Error(`Missing CWS listing for ${locale}`);
  return listings[key];
}

describe('Chrome Web Store manifest localization', () => {
  it('uses __MSG_ placeholders for localized name, summary, and commands', () => {
    expect(manifest.default_locale).toBe('en');
    expect(manifest.name).toBe('__MSG_extName__');
    expect(manifest.action.default_title).toBe('Tame Tabs');
    expect(manifest.description).toBe('__MSG_extDescription__');
    expect(manifest.commands['group-tabs-now'].description).toBe('__MSG_cmdGroupTabsNow__');
    expect(manifest.commands['toggle-auto-grouping'].description).toBe(
      '__MSG_cmdToggleAutoGrouping__',
    );
    expect(manifest.commands['deduplicate-tabs-now'].description).toBe(
      '__MSG_cmdDeduplicateTabsNow__',
    );
    expect('host_permissions' in manifest).toBe(false);
  });

  it('has matching messages.json catalogs for all 8 locales', () => {
    const localeDirs = Object.keys(messageCatalogs).map(localeFromPath).sort();
    expect(localeDirs).toEqual([...LOCALES].sort());

    const manifestJson = JSON.stringify(manifest);
    const placeholders = [...manifestJson.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)].map(
      (match) => match[1],
    );

    for (const locale of LOCALES) {
      const messages = catalog(locale);
      expect(Object.keys(messages).sort()).toEqual([...EXPECTED_KEYS].sort());
      for (const key of EXPECTED_KEYS) {
        expect(typeof messages[key]?.message).toBe('string');
        expect(messages[key].message.trim().length).toBeGreaterThan(0);
      }
      for (const key of placeholders) {
        expect(messages[key], `${locale} is missing ${key}`).toBeDefined();
      }
      expect(messages.extName.message.length).toBeLessThanOrEqual(75);
      expect(messages.extDescription.message.length).toBeLessThanOrEqual(132);
    }
  });

  it('keeps Brazilian and European Portuguese terminology distinct', () => {
    const ptBR = catalog('pt_BR');
    const ptPT = catalog('pt_PT');

    expect(ptBR.extDescription.message).toContain('abas');
    expect(ptBR.extDescription.message).not.toContain('separadores');
    expect(ptPT.extDescription.message).toContain('separadores');
    expect(ptPT.extDescription.message).not.toContain('abas');
  });
});

describe('Chrome Web Store localized descriptions', () => {
  it('mirrors _locales, includes the six section emojis and repo URL, and fits the CWS limit', () => {
    const files = Object.keys(listings)
      .map((path) => path.split('/').at(-1) ?? '')
      .sort();
    expect(files).toEqual(LOCALES.map((locale) => `${locale}.txt`).sort());

    for (const locale of LOCALES) {
      const text = listing(locale);
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(16000);
      expect(text).toContain(REPO_URL);

      for (const emoji of SECTION_EMOJIS) {
        expect(text.split(emoji).length - 1, `${locale} ${emoji}`).toBe(1);
        expect(
          text.split('\n').some((line) => line.startsWith(`${emoji} `)),
          `${locale} ${emoji} should lead a section title`,
        ).toBe(true);
      }
    }
  });

  it('keeps Brazilian and European Portuguese listings distinct', () => {
    const ptBR = listing('pt_BR');
    const ptPT = listing('pt_PT');

    expect(ptBR).not.toBe(ptPT);
    expect(ptBR).toContain('abas');
    expect(ptBR).not.toContain('separadores');
    expect(ptPT).toContain('separadores');
    expect(ptPT).not.toContain('abas');
  });
});
