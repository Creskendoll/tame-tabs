import { SUPPORTED_LOCALES } from './i18n';
import {
  BUILTIN_CATEGORIES,
  CHROME_GROUP_COLORS,
  DEFAULT_SETTINGS,
  type AiSettings,
  type CategoryDefinition,
  type ChromeGroupColor,
  type ColorMode,
  type DomainCategoryRule,
  type ExtensionSettings,
  type GroupingStrategy,
  type LocalePreference,
  type NamingTemplates,
  type SupportedLocale,
  type ThemePreference,
} from './types';

const STRATEGIES: readonly GroupingStrategy[] = ['subdirectory', 'domain', 'category'];
const COLOR_MODES: readonly ColorMode[] = ['deterministic', 'round-robin', 'fixed'];
const THEMES: readonly ThemePreference[] = ['system', 'light', 'dark'];
const BOOLEAN_FIELDS = [
  'enabled',
  'autoGrouping',
  'autoPreventDuplicates',
  'respectSubdomains',
  'domainOverridesEnabled',
] as const;
const NAMING_FIELDS = ['subdirectory', 'domain', 'category', 'separator'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isChromeGroupColor(value: unknown): value is ChromeGroupColor {
  return typeof value === 'string' && (CHROME_GROUP_COLORS as readonly string[]).includes(value);
}

function normalizeTheme(raw: unknown): ThemePreference {
  if (THEMES.includes(raw as ThemePreference)) return raw as ThemePreference;
  return raw === 'playful' ? 'light' : DEFAULT_SETTINGS.theme;
}

function normalizeLocale(raw: unknown): LocalePreference {
  if (raw === 'en-GB' || raw === 'en') return 'en-US';
  if (raw === 'auto') return 'auto';
  if (typeof raw === 'string' && SUPPORTED_LOCALES.includes(raw as SupportedLocale)) {
    return raw as SupportedLocale;
  }
  return DEFAULT_SETTINGS.locale;
}

function migrateLegacyPathToken(template: string): string {
  return template.replaceAll('{pathSegment}', '{path:first}');
}

function normalizeNaming(raw: unknown): NamingTemplates {
  const input = isRecord(raw) ? raw : {};
  return {
    subdirectory:
      typeof input.subdirectory === 'string'
        ? migrateLegacyPathToken(input.subdirectory)
        : DEFAULT_SETTINGS.naming.subdirectory,
    domain:
      typeof input.domain === 'string'
        ? migrateLegacyPathToken(input.domain)
        : DEFAULT_SETTINGS.naming.domain,
    category:
      typeof input.category === 'string'
        ? migrateLegacyPathToken(input.category)
        : DEFAULT_SETTINGS.naming.category,
    separator:
      typeof input.separator === 'string' ? input.separator : DEFAULT_SETTINGS.naming.separator,
  };
}

function normalizeAi(raw: unknown): AiSettings {
  const input = isRecord(raw) ? raw : {};
  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_SETTINGS.ai.enabled,
  };
}

function normalizeCategories(raw: unknown): CategoryDefinition[] {
  const entries = Array.isArray(raw) ? raw : [];
  const rawById = new Map<string, Record<string, unknown>>();
  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.id !== 'string') continue;
    const id = entry.id.trim();
    if (id && !rawById.has(id)) rawById.set(id, entry);
  }

  const categories: CategoryDefinition[] = BUILTIN_CATEGORIES.map((base) => {
    const existing = rawById.get(base.id);
    const customLabelRaw = existing?.customLabel;
    const customLabel =
      typeof customLabelRaw === 'string' && customLabelRaw.trim()
        ? customLabelRaw.trim()
        : undefined;
    const color = existing && isChromeGroupColor(existing.color) ? existing.color : base.color;
    return {
      id: base.id,
      builtIn: true,
      ...(customLabel ? { customLabel } : {}),
      ...(color ? { color } : {}),
    };
  });

  const seen = new Set(categories.map((category) => category.id));
  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.id !== 'string') continue;
    const id = entry.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const customLabel =
      typeof entry.customLabel === 'string' && entry.customLabel.trim()
        ? entry.customLabel.trim()
        : undefined;
    const color = isChromeGroupColor(entry.color) ? entry.color : undefined;
    categories.push({
      id,
      builtIn: false,
      ...(customLabel ? { customLabel } : {}),
      ...(color ? { color } : {}),
    });
  }
  return categories;
}

function normalizeDomainRules(raw: unknown, validCategoryIds: Set<string>): DomainCategoryRule[] {
  if (!Array.isArray(raw)) return [];
  const rules: DomainCategoryRule[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (typeof entry.domain !== 'string' || typeof entry.categoryId !== 'string') continue;
    const domain = entry.domain.trim().toLowerCase();
    if (!domain || /\s/.test(domain)) continue;
    const categoryId = entry.categoryId.trim();
    if (!categoryId || !validCategoryIds.has(categoryId)) continue;
    const includeSubdomains =
      typeof entry.includeSubdomains === 'boolean' ? entry.includeSubdomains : true;
    rules.push({ domain, categoryId, includeSubdomains });
  }
  return rules;
}

export function normalizeSettings(raw: unknown): ExtensionSettings {
  const input = isRecord(raw) ? raw : {};
  const minTabs = input.minTabsPerGroup;
  const minTabsPerGroup =
    typeof minTabs === 'number' && Number.isInteger(minTabs) && minTabs >= 2
      ? minTabs
      : DEFAULT_SETTINGS.minTabsPerGroup;
  const categories = normalizeCategories(input.categories);
  const validCategoryIds = new Set(categories.map((category) => category.id));

  return {
    schemaVersion: 1,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_SETTINGS.enabled,
    autoGrouping:
      typeof input.autoGrouping === 'boolean' ? input.autoGrouping : DEFAULT_SETTINGS.autoGrouping,
    autoPreventDuplicates:
      typeof input.autoPreventDuplicates === 'boolean'
        ? input.autoPreventDuplicates
        : DEFAULT_SETTINGS.autoPreventDuplicates,
    strategy: STRATEGIES.includes(input.strategy as GroupingStrategy)
      ? (input.strategy as GroupingStrategy)
      : DEFAULT_SETTINGS.strategy,
    minTabsPerGroup,
    respectSubdomains:
      typeof input.respectSubdomains === 'boolean'
        ? input.respectSubdomains
        : DEFAULT_SETTINGS.respectSubdomains,
    colorMode: COLOR_MODES.includes(input.colorMode as ColorMode)
      ? (input.colorMode as ColorMode)
      : DEFAULT_SETTINGS.colorMode,
    fixedColor: isChromeGroupColor(input.fixedColor)
      ? input.fixedColor
      : DEFAULT_SETTINGS.fixedColor,
    naming: normalizeNaming(input.naming),
    domainOverridesEnabled:
      typeof input.domainOverridesEnabled === 'boolean'
        ? input.domainOverridesEnabled
        : DEFAULT_SETTINGS.domainOverridesEnabled,
    domainRules: normalizeDomainRules(input.domainRules, validCategoryIds),
    categories,
    theme: normalizeTheme(input.theme),
    locale: normalizeLocale(input.locale),
    ai: normalizeAi(input.ai),
  };
}

function fail(message: string): never {
  throw new RangeError(message);
}

export function validateSettingsPatch(patch: unknown): Partial<ExtensionSettings> {
  if (!isRecord(patch)) fail('Settings patch must be an object.');
  const input = patch as Record<string, unknown>;
  if (input.schemaVersion !== undefined && input.schemaVersion !== 1) {
    fail('schemaVersion must be 1.');
  }
  for (const field of BOOLEAN_FIELDS) {
    if (input[field] !== undefined && typeof input[field] !== 'boolean') {
      fail(`${field} must be a boolean.`);
    }
  }
  if (input.strategy !== undefined && !STRATEGIES.includes(input.strategy as GroupingStrategy)) {
    fail('strategy must be one of subdirectory, domain, category.');
  }
  if (
    input.minTabsPerGroup !== undefined &&
    (typeof input.minTabsPerGroup !== 'number' ||
      !Number.isInteger(input.minTabsPerGroup) ||
      input.minTabsPerGroup < 2)
  ) {
    fail('minTabsPerGroup must be an integer >= 2.');
  }
  if (input.colorMode !== undefined && !COLOR_MODES.includes(input.colorMode as ColorMode)) {
    fail('colorMode must be one of deterministic, round-robin, fixed.');
  }
  if (input.fixedColor !== undefined && !isChromeGroupColor(input.fixedColor)) {
    fail('fixedColor must be a valid Chrome group color.');
  }
  if (input.theme !== undefined && !THEMES.includes(input.theme as ThemePreference)) {
    fail('theme must be one of system, light, dark.');
  }
  if (
    input.locale !== undefined &&
    input.locale !== 'auto' &&
    !(
      typeof input.locale === 'string' &&
      SUPPORTED_LOCALES.includes(input.locale as SupportedLocale)
    )
  ) {
    fail('locale must be auto or a supported locale.');
  }
  if (input.naming !== undefined) {
    if (!isRecord(input.naming)) fail('naming must be an object.');
    for (const field of NAMING_FIELDS) {
      if (input.naming[field] !== undefined && typeof input.naming[field] !== 'string') {
        fail(`naming.${field} must be a string.`);
      }
    }
  }
  if (input.ai !== undefined) {
    if (!isRecord(input.ai)) fail('ai must be an object.');
    if (input.ai.enabled !== undefined && typeof input.ai.enabled !== 'boolean') {
      fail('ai.enabled must be a boolean.');
    }
  }
  if (input.domainRules !== undefined) {
    if (!Array.isArray(input.domainRules)) fail('domainRules must be an array.');
    for (const rule of input.domainRules) {
      if (!isRecord(rule)) fail('domainRules entries must be objects.');
      if (typeof rule.domain !== 'string' || !rule.domain.trim()) {
        fail('domainRules[].domain must be a non-empty string.');
      }
      if (typeof rule.categoryId !== 'string' || !rule.categoryId.trim()) {
        fail('domainRules[].categoryId must be a non-empty string.');
      }
      if (typeof rule.includeSubdomains !== 'boolean') {
        fail('domainRules[].includeSubdomains must be a boolean.');
      }
    }
  }
  if (input.categories !== undefined) {
    if (!Array.isArray(input.categories)) fail('categories must be an array.');
    for (const category of input.categories) {
      if (!isRecord(category)) fail('categories entries must be objects.');
      if (typeof category.id !== 'string' || !category.id.trim()) {
        fail('categories[].id must be a non-empty string.');
      }
      if (typeof category.builtIn !== 'boolean') {
        fail('categories[].builtIn must be a boolean.');
      }
      if (category.customLabel !== undefined && typeof category.customLabel !== 'string') {
        fail('categories[].customLabel must be a string.');
      }
      if (category.color !== undefined && !isChromeGroupColor(category.color)) {
        fail('categories[].color must be a valid Chrome group color.');
      }
    }
  }
  return patch as Partial<ExtensionSettings>;
}
