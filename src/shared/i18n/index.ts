import de from './locales/de.json';
import enUS from './locales/en-US.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import it from './locales/it.json';
import pt from './locales/pt.json';
import tr from './locales/tr.json';
import type { CategoryDefinition, LocalePreference, SupportedLocale } from '../types';

export const SUPPORTED_LOCALES: SupportedLocale[] = ['en-US', 'de', 'fr', 'tr', 'it', 'es', 'pt'];

export const LOCALE_NATIVE_NAMES: Record<SupportedLocale, string> = {
  'en-US': 'English',
  de: 'Deutsch',
  fr: 'Français',
  tr: 'Türkçe',
  it: 'Italiano',
  es: 'Español',
  pt: 'Português',
};

export const LOCALE_CATALOGS: Record<SupportedLocale, Record<string, string>> = {
  'en-US': enUS,
  de,
  fr,
  tr,
  it,
  es,
  pt,
};

function detectBrowserLanguage(): string {
  if (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage) {
    return chrome.i18n.getUILanguage();
  }
  return 'en-US';
}

export function resolveLocale(preference: LocalePreference, uiLanguage?: string): SupportedLocale {
  if (preference !== 'auto') {
    // Legacy stored preferences such as 'en-GB' or 'en' fall back to en-US.
    return SUPPORTED_LOCALES.includes(preference) ? preference : 'en-US';
  }
  const raw = (uiLanguage ?? detectBrowserLanguage()).trim();
  const lower = raw.toLowerCase();
  const exact = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === lower);
  if (exact) return exact;
  const base = lower.split(/[-_]/)[0] ?? '';
  const baseMatch = SUPPORTED_LOCALES.find(
    (locale) => locale.toLowerCase().split(/[-_]/)[0] === base,
  );
  if (baseMatch) return baseMatch;
  return 'en-US';
}

export function translate(
  locale: SupportedLocale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const template = LOCALE_CATALOGS[locale]?.[key] ?? LOCALE_CATALOGS['en-US'][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function getLocalizedCategoryLabel(
  category: CategoryDefinition,
  locale: SupportedLocale,
): string {
  const customLabel = category.customLabel?.trim();
  if (customLabel) return customLabel;
  if (!category.builtIn) return category.id;
  const key = `categories.${category.id}`;
  const translated = translate(locale, key);
  return translated === key ? category.id : translated;
}
