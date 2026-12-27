import { useState } from 'react';
import { type ColorMode, type GroupingStrategy } from '../../shared/types';
import { ColorPicker } from '../../ui/ColorPicker';
import { useI18n } from '../../ui/useI18n';
import { useSettings } from '../../ui/useSettings';

const COLOR_MODES: Array<{ id: ColorMode; labelKey: string }> = [
  { id: 'deterministic', labelKey: 'colorMode.deterministic' },
  { id: 'round-robin', labelKey: 'colorMode.roundRobin' },
  { id: 'fixed', labelKey: 'colorMode.fixed' },
];

const STRATEGIES: Array<{
  id: GroupingStrategy;
  labelKey: string;
  descriptionKey: string;
}> = [
  {
    id: 'subdirectory',
    labelKey: 'strategy.subdirectory',
    descriptionKey: 'strategy.subdirectoryDescription',
  },
  {
    id: 'domain',
    labelKey: 'strategy.domain',
    descriptionKey: 'strategy.domainDescription',
  },
  {
    id: 'category',
    labelKey: 'strategy.category',
    descriptionKey: 'strategy.categoryDescription',
  },
];

function StrategyIcon({ strategy }: { strategy: GroupingStrategy }) {
  const iconProps = {
    className: 'h-4 w-4 shrink-0',
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  } as const;

  if (strategy === 'subdirectory') {
    return (
      <svg {...iconProps}>
        <path d="M2.5 4.5a1 1 0 0 1 1-1h2.8l1.4 1.6h4.8a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" />
        <path d="M6 9h4" />
      </svg>
    );
  }
  if (strategy === 'domain') {
    return (
      <svg {...iconProps}>
        <circle cx="8" cy="8" r="5.5" />
        <path d="M2.5 8h11" />
        <path d="M8 2.5c1.8 1.7 1.8 9.3 0 11" />
        <path d="M8 2.5c-1.8 1.7-1.8 9.3 0 11" />
      </svg>
    );
  }
  return (
    <svg {...iconProps}>
      <path d="M2.5 3.5a1 1 0 0 1 1-1h3.7l6.3 6.3a1 1 0 0 1 0 1.4l-3.3 3.3a1 1 0 0 1-1.4 0L2.5 7.2z" />
      <circle cx="5.5" cy="5.5" r="0.9" />
    </svg>
  );
}

export default function StrategySection() {
  const { settings, error, updateSettings } = useSettings();
  const { t } = useI18n();
  const [minTabsDraft, setMinTabsDraft] = useState(String(settings.minTabsPerGroup));
  const [syncedMinTabs, setSyncedMinTabs] = useState(settings.minTabsPerGroup);

  if (settings.minTabsPerGroup !== syncedMinTabs) {
    setSyncedMinTabs(settings.minTabsPerGroup);
    setMinTabsDraft(String(settings.minTabsPerGroup));
  }

  function commitMinTabs() {
    const value = Number(minTabsDraft);
    if (Number.isInteger(value) && value >= 2) {
      setMinTabsDraft(String(value));
      if (value !== settings.minTabsPerGroup) void updateSettings({ minTabsPerGroup: value });
      return;
    }
    setMinTabsDraft(String(settings.minTabsPerGroup));
  }

  function stepMinTabs(delta: number) {
    const parsed = Number(minTabsDraft);
    const base = Number.isInteger(parsed) && parsed >= 2 ? parsed : settings.minTabsPerGroup;
    const next = Math.max(2, base + delta);
    setMinTabsDraft(String(next));
    if (next !== settings.minTabsPerGroup) void updateSettings({ minTabsPerGroup: next });
  }

  return (
    <section id="strategy" className="card card-border scroll-mt-44 bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">{t('strategy.title')}</h2>
          <p className="text-sm opacity-70">{t('strategy.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label={t('strategy.title')}>
          {STRATEGIES.map((strategy) => {
            const active = settings.strategy === strategy.id;
            return (
              <button
                key={strategy.id}
                type="button"
                aria-pressed={active}
                title={t(strategy.descriptionKey)}
                className={`card card-border flex-row cursor-pointer items-center justify-center gap-2 p-2 text-center text-sm font-semibold transition ${
                  active
                    ? 'border-primary bg-primary/10'
                    : 'hover:border-base-content/30 hover:bg-base-200'
                }`}
                onClick={() => void updateSettings({ strategy: strategy.id })}
              >
                <StrategyIcon strategy={strategy.id} />
                {t(strategy.labelKey)}
              </button>
            );
          })}
        </div>

        <div className="divide-y divide-base-300 rounded-box border border-base-300">
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
            <span className="min-w-0 text-sm font-medium">{t('popup.autoGrouping')}</span>
            <label className="flex cursor-pointer items-center gap-2.5">
              <span className="text-xs opacity-60">
                {settings.autoGrouping ? t('common.on') : t('common.off')}
              </span>
              <input
                type="checkbox"
                className="toggle toggle-primary"
                aria-label={t('popup.autoGroupingAria')}
                checked={settings.autoGrouping}
                disabled={!settings.enabled}
                onChange={(event) => void updateSettings({ autoGrouping: event.target.checked })}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
            <label htmlFor="strategy-min-tabs" className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{t('strategy.minTabsLabel')}</span>
              <span className="text-xs opacity-60">{t('strategy.minTabsHint')}</span>
            </label>
            <input
              id="strategy-min-tabs"
              type="number"
              min={2}
              step={1}
              className="input input-bordered input-sm w-20 text-center"
              value={minTabsDraft}
              onChange={(event) => {
                setMinTabsDraft(event.target.value);
                // Native number steppers fire a plain Event rather than an InputEvent.
                if (
                  event.nativeEvent &&
                  typeof InputEvent !== 'undefined' &&
                  !(event.nativeEvent instanceof InputEvent)
                ) {
                  const value = Number(event.target.value);
                  if (Number.isInteger(value) && value >= 2 && value !== settings.minTabsPerGroup) {
                    void updateSettings({ minTabsPerGroup: value });
                  }
                }
              }}
              onBlur={commitMinTabs}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitMinTabs();
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  stepMinTabs(1);
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  stepMinTabs(-1);
                }
              }}
            />
          </div>

          {settings.strategy !== 'category' ? (
            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">{t('strategy.respectSubdomains')}</span>
                <span className="text-xs opacity-60">
                  {settings.respectSubdomains
                    ? t('strategy.respectSubdomainsOn')
                    : t('strategy.respectSubdomainsOff')}
                </span>
              </div>
              <label className="cursor-pointer">
                <input
                  type="checkbox"
                  className="toggle toggle-primary"
                  aria-label={t('strategy.respectSubdomains')}
                  checked={settings.respectSubdomains}
                  onChange={(event) =>
                    void updateSettings({ respectSubdomains: event.target.checked })
                  }
                />
              </label>
            </div>
          ) : null}

          {settings.strategy !== 'category' && settings.domainRules.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
              <span className="min-w-0 text-sm font-medium">
                {t('strategy.activeOverridesNotice', { count: settings.domainRules.length })}
              </span>
              <label className="flex cursor-pointer items-center gap-2.5">
                <span className="text-xs opacity-60">
                  {settings.domainOverridesEnabled ? t('common.on') : t('common.off')}
                </span>
                <input
                  type="checkbox"
                  className="toggle toggle-primary"
                  aria-label={t('strategy.activeOverridesToggleAria')}
                  checked={settings.domainOverridesEnabled}
                  onChange={(event) =>
                    void updateSettings({ domainOverridesEnabled: event.target.checked })
                  }
                />
              </label>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
            <span className="min-w-0 text-sm font-medium">{t('strategy.colorMode')}</span>
            <div className="flex flex-wrap items-center gap-3">
              <div className="join" role="group" aria-label={t('strategy.colorMode')}>
                {COLOR_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={settings.colorMode === mode.id}
                    className={`join-item btn btn-sm ${
                      settings.colorMode === mode.id ? 'btn-primary' : 'btn-outline'
                    }`}
                    onClick={() => void updateSettings({ colorMode: mode.id })}
                  >
                    {t(mode.labelKey)}
                  </button>
                ))}
              </div>

              {settings.colorMode === 'fixed' ? (
                <ColorPicker
                  value={settings.fixedColor}
                  onChange={(color) => void updateSettings({ fixedColor: color })}
                  ariaLabel={t('strategy.fixedColorAria')}
                  showLabel
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
