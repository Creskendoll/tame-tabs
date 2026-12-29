import { useEffect, useState } from 'react';
import type { GroupNowResult } from '../shared/messages';
import type { GroupingStrategy } from '../shared/types';
import { useI18n } from '../ui/useI18n';
import { sendBackgroundRequest, useSettings } from '../ui/useSettings';
import { useTheme } from '../ui/theme';
import { useWindowGroups } from '../ui/useWindowGroups';
import PopupGroupsList from './PopupGroupsList';

const STRATEGIES: GroupingStrategy[] = ['subdirectory', 'domain', 'category'];

const STRATEGY_KEYS: Record<GroupingStrategy, string> = {
  subdirectory: 'strategy.subdirectory',
  domain: 'strategy.domain',
  category: 'strategy.category',
};

interface Feedback {
  kind: 'info' | 'error';
  message: string;
}

export default function App() {
  const { settings, loading, error: settingsError, updateSettings } = useSettings();
  const { t } = useI18n();
  useTheme(settings.theme);
  const logoUrl =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('icons/icon.svg')
      : '/icons/icon.svg';
  const [grouping, setGrouping] = useState(false);
  const [groupedSuccess, setGroupedSuccess] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const {
    snapshot,
    error: groupsError,
    setError: setGroupsError,
    refresh: refreshGroups,
    runAction,
  } = useWindowGroups();

  useEffect(() => {
    if (typeof document !== 'undefined') document.title = t('app.name');
  }, [t]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!groupedSuccess) return;
    const timer = setTimeout(() => setGroupedSuccess(false), 1800);
    return () => clearTimeout(timer);
  }, [groupedSuccess]);

  async function handleGroupNow() {
    setGrouping(true);
    setGroupedSuccess(false);
    setFeedback(null);
    setGroupsError(null);
    const response = await sendBackgroundRequest<GroupNowResult>({ type: 'GROUP_NOW' });
    if (response.ok) {
      void refreshGroups();
      const { groupCount, groupedTabCount } = response.data;
      if (groupedTabCount === 0 || groupCount === 0) {
        setFeedback({ kind: 'info', message: t('popup.nothingToGroup') });
      } else {
        setGroupedSuccess(true);
      }
    } else {
      setFeedback({ kind: 'error', message: response.error.message });
    }
    setGrouping(false);
  }

  function openOptions() {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    }
  }

  const displayedError =
    feedback?.kind === 'error' ? feedback.message : (settingsError ?? groupsError);

  if (loading) {
    return (
      <main className="w-[340px] space-y-4 bg-base-100 p-4 text-base-content" aria-busy="true">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src={logoUrl} alt="" width={24} height={24} className="h-6 w-6 shrink-0" />
            <h1 className="text-lg font-bold">{t('app.name')}</h1>
          </div>
        </header>
        <p className="text-sm opacity-70" role="status">
          {t('common.loading')}
        </p>
      </main>
    );
  }

  return (
    <main className="w-[340px] space-y-4 bg-base-100 p-4 text-base-content">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={logoUrl} alt="" width={24} height={24} className="h-6 w-6 shrink-0" />
          <h1 className="text-lg font-bold">{t('app.name')}</h1>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-square"
          aria-label={t('popup.advancedSettings')}
          title={t('popup.advancedSettings')}
          onClick={openOptions}
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </header>

      <div className="space-y-2 rounded-field bg-base-200 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{t('popup.extension')}</span>
          <input
            type="checkbox"
            className="toggle toggle-primary toggle-sm"
            aria-label={t('popup.masterEnabledAria')}
            title={settings.enabled ? t('common.enabled') : t('common.disabled')}
            checked={settings.enabled}
            onChange={(event) => void updateSettings({ enabled: event.target.checked })}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{t('popup.autoGrouping')}</span>
          <input
            type="checkbox"
            className="toggle toggle-primary toggle-sm"
            aria-label={t('popup.autoGroupingAria')}
            title={settings.autoGrouping ? t('common.on') : t('common.off')}
            checked={settings.autoGrouping}
            disabled={!settings.enabled}
            onChange={(event) => void updateSettings({ autoGrouping: event.target.checked })}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{t('popup.autoPreventDuplicates')}</span>
          <input
            type="checkbox"
            className="toggle toggle-primary toggle-sm"
            aria-label={t('popup.autoPreventDuplicatesAria')}
            title={settings.autoPreventDuplicates ? t('common.on') : t('common.off')}
            checked={settings.autoPreventDuplicates}
            disabled={!settings.enabled}
            onChange={(event) =>
              void updateSettings({ autoPreventDuplicates: event.target.checked })
            }
          />
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-medium text-base-content/60">{t('popup.strategy')}</span>
        <div className="join w-full" role="group" aria-label={t('popup.strategy')}>
          {STRATEGIES.map((strategy) => {
            const active = settings.strategy === strategy;
            return (
              <button
                key={strategy}
                type="button"
                className={`join-item btn btn-xs h-auto min-h-8 flex-1 whitespace-normal break-words px-0 py-2 text-xs font-medium leading-tight ${
                  active ? 'btn-primary' : ''
                }`}
                aria-pressed={active}
                onClick={() => void updateSettings({ strategy })}
              >
                {t(STRATEGY_KEYS[strategy])}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        className={`btn btn-sm w-full text-sm font-medium transition-colors ${
          groupedSuccess ? 'btn-success' : 'btn-primary'
        }`}
        aria-label={groupedSuccess ? t('popup.groupTabsNow') : undefined}
        disabled={!settings.enabled || grouping}
        onClick={() => void handleGroupNow()}
      >
        {groupedSuccess ? (
          <svg
            className="group-success-icon h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path className="group-success-check" d="M5 13l4 4L19 7" />
          </svg>
        ) : grouping ? (
          t('popup.grouping')
        ) : (
          t('popup.groupTabsNow')
        )}
      </button>

      {displayedError ? (
        <div className="alert alert-error py-2 text-xs" role="alert">
          {displayedError}
        </div>
      ) : null}

      {feedback?.kind === 'info' ? (
        <div className="alert alert-info py-2 text-xs" role="status">
          {feedback.message}
        </div>
      ) : null}

      <PopupGroupsList snapshot={snapshot} runAction={runAction} />
    </main>
  );
}
