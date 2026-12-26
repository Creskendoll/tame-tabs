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

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('strategy.minTabsLabel')}</span>
            <input
              type="number"
              min={2}
              step={1}
              className="input input-bordered w-full"
              value={settings.minTabsPerGroup}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isInteger(value) && value >= 2) {
                  void updateSettings({ minTabsPerGroup: value });
                }
              }}
            />
            <span className="text-xs opacity-60">{t('strategy.minTabsHint')}</span>
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('popup.autoGrouping')}</span>
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="toggle toggle-primary"
                aria-label={t('popup.autoGroupingAria')}
                checked={settings.autoGrouping}
                disabled={!settings.enabled}
                onChange={(event) => void updateSettings({ autoGrouping: event.target.checked })}
              />
              <span className="text-sm">
                {settings.autoGrouping ? t('common.on') : t('common.off')}
              </span>
            </label>
          </div>

          {settings.strategy !== 'category' ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t('strategy.respectSubdomains')}</span>
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="toggle toggle-primary"
                  aria-label={t('strategy.respectSubdomains')}
                  checked={settings.respectSubdomains}
                  onChange={(event) =>
                    void updateSettings({ respectSubdomains: event.target.checked })
                  }
                />
                <span className="text-sm">
                  {settings.respectSubdomains
                    ? t('strategy.respectSubdomainsOn')
                    : t('strategy.respectSubdomainsOff')}
                </span>
              </label>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{t('strategy.colorMode')}</h3>
          <div className="flex flex-wrap gap-2">
            {COLOR_MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                aria-pressed={settings.colorMode === mode.id}
                className={`btn btn-sm ${
                  settings.colorMode === mode.id ? 'btn-primary' : 'btn-outline'
                }`}
                onClick={() => void updateSettings({ colorMode: mode.id })}
              >
                {t(mode.labelKey)}
              </button>
            ))}
          </div>

          {settings.colorMode === 'fixed' ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm opacity-70">{t('strategy.fixedColor')}</span>
              <ColorPicker
                value={settings.fixedColor}
                onChange={(color) => void updateSettings({ fixedColor: color })}
                ariaLabel={t('strategy.fixedColorAria')}
                showLabel
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
