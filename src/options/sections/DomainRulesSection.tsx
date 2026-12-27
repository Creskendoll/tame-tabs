import { useState } from 'react';
import {
  BUILTIN_CATEGORIES,
  createCustomCategory,
  deleteCustomCategory,
} from '../../shared/categories';
import {
  type CategoryDefinition,
  type ChromeGroupColor,
  type DomainCategoryRule,
} from '../../shared/types';
import { ColorPicker } from '../../ui/ColorPicker';
import { useI18n } from '../../ui/useI18n';
import { useSettings } from '../../ui/useSettings';

const BUILTIN_DEFAULT_COLORS = new Map<string, ChromeGroupColor>(
  BUILTIN_CATEGORIES.flatMap((cat): [string, ChromeGroupColor][] =>
    cat.color ? [[cat.id, cat.color]] : [],
  ),
);

export function normalizeDomainInput(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('://')) {
    try {
      return new URL(trimmed).hostname.toLowerCase();
    } catch {
      return '';
    }
  }
  return trimmed.split('/')[0]!.replace(/\.$/, '');
}

export function mergeDomainRule(
  rules: DomainCategoryRule[],
  rule: DomainCategoryRule,
  editedIndex?: number,
): DomainCategoryRule[] {
  const domain = rule.domain.toLowerCase();
  const collisionIndex = rules.findIndex(
    (existing, index) => index !== editedIndex && existing.domain.toLowerCase() === domain,
  );
  if (editedIndex === undefined) {
    if (collisionIndex !== -1) {
      return rules.map((existing, index) => (index === collisionIndex ? rule : existing));
    }
    return [...rules, rule];
  }
  if (collisionIndex !== -1) {
    return rules
      .map((existing, index) => (index === collisionIndex ? rule : existing))
      .filter((_, index) => index !== editedIndex);
  }
  return rules.map((existing, index) => (index === editedIndex ? rule : existing));
}

interface DraftInputProps {
  value: string;
  ariaLabel: string;
  className: string;
  placeholder?: string;
  commit: (raw: string) => string;
}

export function DraftInput({ value, ariaLabel, className, placeholder, commit }: DraftInputProps) {
  const [draft, setDraft] = useState(value);
  const [syncedValue, setSyncedValue] = useState(value);

  if (value !== syncedValue) {
    setSyncedValue(value);
    setDraft(value);
  }

  function commitDraft() {
    setDraft(commit(draft));
  }

  return (
    <input
      type="text"
      className={className}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commitDraft}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commitDraft();
        }
      }}
    />
  );
}

export default function DomainRulesSection() {
  const { settings, error, updateSettings } = useSettings();
  const { t, categoryLabel } = useI18n();
  const [domainInput, setDomainInput] = useState('');
  const [ruleCategoryId, setRuleCategoryId] = useState('development');
  const [newRuleIncludeSubdomains, setNewRuleIncludeSubdomains] = useState(true);
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState<ChromeGroupColor>('blue');

  const categories = settings.categories ?? [];
  const domainRules = settings.domainRules ?? [];

  function handleAddRule() {
    const domain = normalizeDomainInput(domainInput);
    if (!domain) return;
    const targetCategoryId = categories.some((category) => category.id === ruleCategoryId)
      ? ruleCategoryId
      : (categories[0]?.id ?? ruleCategoryId);
    const rule: DomainCategoryRule = {
      domain,
      categoryId: targetCategoryId,
      includeSubdomains: newRuleIncludeSubdomains,
    };
    setDomainInput('');
    void updateSettings({ domainRules: mergeDomainRule(domainRules, rule) });
  }

  function commitRuleDomain(index: number, raw: string): string {
    const current = domainRules[index];
    if (!current) return raw;
    const domain = normalizeDomainInput(raw);
    if (!domain) return current.domain;
    if (domain === current.domain.toLowerCase()) return current.domain;
    void updateSettings({
      domainRules: mergeDomainRule(domainRules, { ...current, domain }, index),
    });
    return domain;
  }

  function updateRule(index: number, patch: Partial<DomainCategoryRule>) {
    const next = domainRules.map((rule, ruleIndex) =>
      ruleIndex === index ? { ...rule, ...patch } : rule,
    );
    void updateSettings({ domainRules: next });
  }

  function deleteRule(index: number) {
    void updateSettings({ domainRules: domainRules.filter((_, ruleIndex) => ruleIndex !== index) });
  }

  function handleAddCategory() {
    const label = newCategoryLabel.trim();
    if (!label) return;
    const category = createCustomCategory(label, categories, newCategoryColor);
    setNewCategoryLabel('');
    void updateSettings({ categories: [...categories, category] });
  }

  function updateCategory(categoryId: string, patch: Partial<CategoryDefinition>) {
    const next = categories.map((category) =>
      category.id === categoryId ? { ...category, ...patch } : category,
    );
    void updateSettings({ categories: next });
  }

  function commitCategoryLabel(categoryId: string, raw: string): string {
    const category = categories.find((candidate) => candidate.id === categoryId);
    const current = category?.customLabel ?? '';
    const label = raw.trim();
    if (!label) return current;
    if (label !== current) updateCategory(categoryId, { customLabel: label });
    return label;
  }

  function handleDeleteCategory(categoryId: string) {
    const result = deleteCustomCategory(categories, domainRules, categoryId);
    if (!result) return;
    void updateSettings({
      categories: result.categories,
      domainRules: result.domainRules,
    });
  }

  return (
    <section id="domains" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">{t('domains.title')}</h2>
          <p className="text-sm opacity-70">{t('domains.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-box bg-base-200 p-4">
          <div>
            <span className="font-medium">{t('domains.overridesTitle')}</span>
            <p className="text-xs opacity-60">{t('domains.overridesDescription')}</p>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {settings.domainOverridesEnabled ? t('common.on') : t('common.off')}
            </span>
            <input
              type="checkbox"
              className="toggle toggle-primary"
              aria-label={t('domains.overridesEnabledAria')}
              checked={settings.domainOverridesEnabled}
              onChange={(event) =>
                void updateSettings({ domainOverridesEnabled: event.target.checked })
              }
            />
          </label>
        </div>

        <div className="overflow-x-auto rounded-box border border-base-300">
          <table className="table table-sm">
            <thead>
              <tr>
                <th>{t('domains.domain')}</th>
                <th>{t('domains.targetCategory')}</th>
                <th>{t('domains.includeSubdomains')}</th>
                <th aria-label={t('common.actions')} />
              </tr>
            </thead>
            <tbody>
              {domainRules.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center text-sm opacity-60">
                    {t('domains.noRules')}
                  </td>
                </tr>
              ) : (
                domainRules.map((rule, index) => (
                  <tr key={`${rule.domain}-${index}`}>
                    <td>
                      <DraftInput
                        className="input input-bordered input-xs w-44"
                        ariaLabel={t('domains.ruleDomainAria')}
                        value={rule.domain}
                        commit={(raw) => commitRuleDomain(index, raw)}
                      />
                    </td>
                    <td>
                      <select
                        className="select select-bordered select-xs"
                        aria-label={t('domains.ruleCategoryAria')}
                        value={rule.categoryId}
                        onChange={(event) => updateRule(index, { categoryId: event.target.value })}
                      >
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {categoryLabel(category)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        className="toggle toggle-sm"
                        aria-label={t('domains.includeSubdomainsAria')}
                        checked={rule.includeSubdomains}
                        onChange={(event) =>
                          updateRule(index, { includeSubdomains: event.target.checked })
                        }
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs text-error"
                        onClick={() => deleteRule(index)}
                      >
                        {t('common.delete')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <form
          className="flex flex-wrap items-end gap-3 rounded-box border border-base-300 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleAddRule();
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium opacity-70">{t('domains.domain')}</span>
            <input
              type="text"
              className="input input-bordered input-sm w-56"
              placeholder="github.com"
              aria-label={t('domains.newRuleDomainAria')}
              value={domainInput}
              onChange={(event) => setDomainInput(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium opacity-70">{t('domains.category')}</span>
            <select
              className="select select-bordered select-sm"
              aria-label={t('domains.newRuleCategoryAria')}
              value={ruleCategoryId}
              onChange={(event) => setRuleCategoryId(event.target.value)}
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {categoryLabel(category)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              className="toggle toggle-sm"
              checked={newRuleIncludeSubdomains}
              onChange={(event) => setNewRuleIncludeSubdomains(event.target.checked)}
            />
            {t('domains.includeSubdomains')}
          </label>
          <button type="submit" className="btn btn-primary btn-sm">
            {t('domains.addRule')}
          </button>
        </form>

        <div className="space-y-3 rounded-box border border-base-300 p-4">
          <div>
            <h3 className="font-medium">{t('domains.customCategories')}</h3>
            <p className="text-xs opacity-60">{t('domains.customCategoriesDescription')}</p>
          </div>

          <div className="overflow-visible">
            <table className="table table-sm">
              <thead>
                <tr>
                  <th>{t('domains.category')}</th>
                  <th>{t('domains.color')}</th>
                  <th>{t('domains.type')}</th>
                  <th aria-label={t('common.actions')} />
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => {
                  const defaultColor = category.builtIn
                    ? BUILTIN_DEFAULT_COLORS.get(category.id)
                    : undefined;
                  return (
                    <tr key={category.id}>
                      <td>
                        {category.builtIn ? (
                          <span className="font-medium">{categoryLabel(category)}</span>
                        ) : (
                          <DraftInput
                            className="input input-bordered input-xs w-44"
                            ariaLabel={t('domains.customCategoryLabelAria')}
                            value={category.customLabel ?? ''}
                            commit={(raw) => commitCategoryLabel(category.id, raw)}
                          />
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <ColorPicker
                            value={category.color ?? 'grey'}
                            onChange={(color) => updateCategory(category.id, { color })}
                            ariaLabel={t('domains.customCategoryColorAria')}
                          />
                          {defaultColor && (category.color ?? 'grey') !== defaultColor ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => updateCategory(category.id, { color: defaultColor })}
                            >
                              {t('grouped.reset')}
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge badge-sm ${
                            category.builtIn ? 'badge-ghost' : 'badge-outline'
                          }`}
                        >
                          {category.builtIn ? t('domains.builtIn') : t('domains.custom')}
                        </span>
                      </td>
                      <td>
                        {category.builtIn ? null : (
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs text-error"
                            onClick={() => handleDeleteCategory(category.id)}
                          >
                            {t('common.delete')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              handleAddCategory();
            }}
          >
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium opacity-70">{t('domains.newCategory')}</span>
              <input
                type="text"
                className="input input-bordered input-sm w-56"
                placeholder={t('domains.newCategoryPlaceholder')}
                aria-label={t('domains.newCategoryLabelAria')}
                value={newCategoryLabel}
                onChange={(event) => setNewCategoryLabel(event.target.value)}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium opacity-70">{t('domains.color')}</span>
              <ColorPicker
                value={newCategoryColor}
                onChange={setNewCategoryColor}
                ariaLabel={t('domains.newCategoryColorAria')}
                showLabel
              />
            </div>
            <button type="submit" className="btn btn-primary btn-sm">
              {t('domains.addCategory')}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
