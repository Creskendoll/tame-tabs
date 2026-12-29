import { useCallback, useEffect, useRef, useState } from 'react';
import type { WindowGroupSnapshot } from '../../shared/messages';
import { ColorPicker } from '../../ui/ColorPicker';
import { useI18n } from '../../ui/useI18n';
import { sendBackgroundRequest } from '../../ui/useSettings';
import {
  normalizeGroupTitle,
  shouldRefreshForTabUpdate,
  shouldShowReset,
  useWindowGroups,
} from '../../ui/useWindowGroups';

export { normalizeGroupTitle, shouldRefreshForTabUpdate, shouldShowReset };

interface TitleDraft {
  value: string;
  baseTitle: string;
}

export default function GroupedTabsSection({
  initialSnapshot,
}: {
  initialSnapshot?: WindowGroupSnapshot;
}) {
  const { t } = useI18n();
  const [titles, setTitles] = useState<Record<number, TitleDraft>>({});
  const renameTimers = useRef<Partial<Record<number, ReturnType<typeof setTimeout>>>>({});
  const titlesRef = useRef<Record<number, TitleDraft>>({});
  const focusedGroup = useRef<number | null>(null);

  const reconcileSnapshot = useCallback((nextSnapshot: WindowGroupSnapshot) => {
    const current = titlesRef.current;
    const ids = new Set(nextSnapshot.groups.map((group) => group.groupId));
    const next: Record<number, TitleDraft> = {};
    let changed = false;
    for (const group of nextSnapshot.groups) {
      const draft = current[group.groupId];
      if (!draft) continue;
      if (
        draft.baseTitle === group.title ||
        renameTimers.current[group.groupId] !== undefined ||
        focusedGroup.current === group.groupId
      ) {
        next[group.groupId] = draft;
      } else {
        changed = true;
      }
    }
    for (const key of Object.keys(current)) {
      if (!ids.has(Number(key))) changed = true;
    }
    if (changed) {
      titlesRef.current = next;
      setTitles(next);
    }
  }, []);

  const { snapshot, loading, error, setError, refresh, runAction } = useWindowGroups({
    initialSnapshot,
    onSnapshot: reconcileSnapshot,
  });

  const renameGroup = useCallback(
    async (groupId: number, rawTitle: string): Promise<boolean> => {
      const title = normalizeGroupTitle(rawTitle);
      if (!title) return false;
      const response = await sendBackgroundRequest<unknown>({
        type: 'RENAME_MANAGED_GROUP',
        groupId,
        title,
      });
      if (!response.ok) {
        setError(response.error.message);
        return false;
      }
      setError(null);
      await refresh();
      const currentDraft = titlesRef.current[groupId];
      if (normalizeGroupTitle(currentDraft?.value ?? '') === title) {
        const next = { ...titlesRef.current };
        delete next[groupId];
        titlesRef.current = next;
        setTitles(next);
      }
      return true;
    },
    [refresh, setError],
  );

  useEffect(
    () => () => {
      const pendingIds = Object.keys(renameTimers.current);
      for (const timer of Object.values(renameTimers.current)) {
        if (timer !== undefined) clearTimeout(timer);
      }
      renameTimers.current = {};
      for (const id of pendingIds) {
        const groupId = Number(id);
        const value = titlesRef.current[groupId]?.value;
        if (value !== undefined) void renameGroup(groupId, value);
      }
    },
    [renameGroup],
  );

  function flushRename(groupId: number) {
    const timer = renameTimers.current[groupId];
    if (timer === undefined) return;
    clearTimeout(timer);
    delete renameTimers.current[groupId];
    const value = titlesRef.current[groupId]?.value;
    if (value !== undefined) void renameGroup(groupId, value);
  }

  function handleTitleChange(groupId: number, value: string, baseTitle: string) {
    const next = { ...titlesRef.current, [groupId]: { value, baseTitle } };
    titlesRef.current = next;
    setTitles(next);
    const existingTimer = renameTimers.current[groupId];
    if (existingTimer !== undefined) clearTimeout(existingTimer);
    if (!normalizeGroupTitle(value)) {
      delete renameTimers.current[groupId];
      return;
    }
    renameTimers.current[groupId] = setTimeout(() => {
      delete renameTimers.current[groupId];
      const pending = titlesRef.current[groupId];
      if (pending !== undefined) void renameGroup(groupId, pending.value);
    }, 150);
  }

  function resetGroupTitle(groupId: number, defaultTitle: string | undefined) {
    if (!defaultTitle) return;
    const existingTimer = renameTimers.current[groupId];
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      delete renameTimers.current[groupId];
    }
    if (groupId in titlesRef.current) {
      const next = { ...titlesRef.current };
      delete next[groupId];
      titlesRef.current = next;
      setTitles(next);
    }
    void renameGroup(groupId, defaultTitle);
  }

  return (
    <section id="grouped-tabs" className="card card-border bg-base-100 shadow-sm">
      <div className="card-body gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="card-title text-xl">{t('grouped.title')}</h2>
            <p className="text-sm opacity-70">{t('grouped.subtitle')}</p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={loading}
            onClick={() => void refresh()}
          >
            {loading ? t('grouped.refreshing') : t('grouped.refresh')}
          </button>
        </div>

        {error ? (
          <div role="alert" className="alert alert-error text-sm">
            {error}
          </div>
        ) : null}

        {snapshot === null ? (
          <p className="text-sm opacity-70">
            {loading ? t('grouped.loading') : t('grouped.noSnapshot')}
          </p>
        ) : (
          <>
            <p className="text-xs opacity-60">
              {t('grouped.windowSummary', {
                groupCount: snapshot.groups.length,
                ungroupedCount: snapshot.ungroupedEligibleCount,
              })}
            </p>

            {snapshot.groups.length === 0 ? (
              <p className="text-sm opacity-70">{t('grouped.noGroups')}</p>
            ) : (
              <div className="space-y-3">
                {snapshot.groups.map((group) => {
                  const managed = group.managedByTameTabs;
                  const draft = titles[group.groupId];
                  const displayedTitle =
                    draft && draft.baseTitle === group.title ? draft.value : group.title;
                  const showReset = managed && shouldShowReset(displayedTitle, group.defaultTitle);
                  return (
                    <article key={group.groupId} className="rounded-box border border-base-300 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <ColorPicker
                            value={group.color}
                            onChange={(color) =>
                              void runAction({
                                type: 'RECOLOR_MANAGED_GROUP',
                                groupId: group.groupId,
                                color,
                              })
                            }
                            ariaLabel={t('grouped.groupColorAria', {
                              title: group.title || t('grouped.untitledGroup'),
                            })}
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              className="input input-bordered input-xs w-48"
                              aria-label={t('grouped.groupTitleAria')}
                              value={displayedTitle}
                              onFocus={() => {
                                focusedGroup.current = group.groupId;
                              }}
                              onBlur={() => {
                                focusedGroup.current = null;
                                flushRename(group.groupId);
                                const draft = titlesRef.current[group.groupId];
                                if (draft && !normalizeGroupTitle(draft.value)) {
                                  const next = { ...titlesRef.current };
                                  delete next[group.groupId];
                                  titlesRef.current = next;
                                  setTitles(next);
                                }
                              }}
                              onChange={(event) =>
                                handleTitleChange(group.groupId, event.target.value, group.title)
                              }
                            />
                            {showReset ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() => resetGroupTitle(group.groupId, group.defaultTitle)}
                              >
                                {t('grouped.reset')}
                              </button>
                            ) : null}
                          </div>
                          {managed ? null : (
                            <span className="badge badge-ghost badge-sm">
                              {t('grouped.userGroup')}
                            </span>
                          )}
                          {group.groupKey ? (
                            <span className="text-xs opacity-50">{group.groupKey}</span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="btn btn-outline btn-error btn-xs"
                            onClick={() =>
                              void runAction({
                                type: 'DISSOLVE_MANAGED_GROUP',
                                groupId: group.groupId,
                              })
                            }
                          >
                            {t('grouped.dissolve')}
                          </button>
                        </div>
                      </div>

                      <ul className="mt-3 space-y-1">
                        {group.tabs.map((tab) => (
                          <li
                            key={tab.tabId}
                            className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-base-200"
                          >
                            <button
                              type="button"
                              className="min-w-0 flex-1 truncate text-left text-sm"
                              title={tab.url}
                              onClick={() =>
                                void runAction({
                                  type: 'FOCUS_TAB',
                                  tabId: tab.tabId,
                                  windowId: snapshot.windowId,
                                })
                              }
                            >
                              <span className="font-medium">
                                {tab.title ||
                                  tab.url ||
                                  t('grouped.tabFallback', { id: tab.tabId })}
                              </span>
                              {tab.url ? (
                                <span className="ml-2 text-xs opacity-50">{tab.url}</span>
                              ) : null}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() =>
                                void runAction({ type: 'UNGROUP_TAB', tabId: tab.tabId })
                              }
                            >
                              {t('grouped.ungroup')}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
