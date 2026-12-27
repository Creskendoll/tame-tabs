import { useState } from 'react';
import type { BackgroundResponse, DeduplicateNowResult } from '../../shared/messages';
import { useI18n } from '../../ui/useI18n';
import { sendBackgroundRequest, useSettings } from '../../ui/useSettings';

export interface DuplicateFeedback {
  kind: 'success' | 'info' | 'error';
  message: string;
}

export function duplicateFeedbackFor(
  response: BackgroundResponse<DeduplicateNowResult>,
  t: (key: string, params?: Record<string, string | number>) => string,
): DuplicateFeedback {
  if (!response.ok) return { kind: 'error', message: response.error.message };
  if (response.data.closedCount === 0) {
    return { kind: 'info', message: t('duplicates.noneFound') };
  }
  return {
    kind: 'success',
    message: t('duplicates.closedToast', { count: response.data.closedCount }),
  };
}

export default function DuplicateTabsSection() {
  const { settings, error: settingsError, updateSettings } = useSettings();
  const { t } = useI18n();
  const [closing, setClosing] = useState(false);
  const [feedback, setFeedback] = useState<DuplicateFeedback | null>(null);

  async function handleCloseDuplicates() {
    setClosing(true);
    setFeedback(null);
    const response = await sendBackgroundRequest<DeduplicateNowResult>({
      type: 'DEDUPLICATE_NOW',
    });
    setFeedback(duplicateFeedbackFor(response, t));
    setClosing(false);
  }

  const error = settingsError ?? (feedback?.kind === 'error' ? feedback.message : null);

  return (
    <section id="duplicates" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-5">
        <div>
          <h2 className="card-title text-xl">{t('duplicates.title')}</h2>
          <p className="text-sm opacity-70">{t('duplicates.subtitle')}</p>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        <div className="divide-y divide-base-300 rounded-box border border-base-300">
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <span className="text-sm font-medium">{t('duplicates.autoPreventLabel')}</span>
              <p className="text-xs opacity-60">{t('duplicates.autoPreventHint')}</p>
            </div>
            <label className="flex cursor-pointer items-center gap-2.5">
              <span className="text-xs opacity-60">
                {settings.autoPreventDuplicates ? t('common.on') : t('common.off')}
              </span>
              <input
                type="checkbox"
                className="toggle toggle-primary"
                aria-label={t('duplicates.autoPreventLabel')}
                checked={settings.autoPreventDuplicates}
                disabled={!settings.enabled}
                onChange={(event) =>
                  void updateSettings({ autoPreventDuplicates: event.target.checked })
                }
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!settings.enabled || closing}
              onClick={() => void handleCloseDuplicates()}
            >
              {closing ? t('duplicates.closing') : t('duplicates.closeNow')}
            </button>

            {feedback && feedback.kind !== 'error' ? (
              <div
                className={`alert ${
                  feedback.kind === 'info' ? 'alert-info' : 'alert-success'
                } py-2 text-xs`}
                role="status"
              >
                {feedback.message}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
