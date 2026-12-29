import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackgroundRequest, WindowGroupSnapshot } from '../../shared/messages';
import { CHROME_COLOR_HEX, ColorPicker } from '../../ui/ColorPicker';
import { useI18n } from '../../ui/useI18n';
import { sendBackgroundRequest } from '../../ui/useSettings';

export function normalizeGroupTitle(value: string): string | null {
  const title = value.trim();
  return title.length > 0 ? title : null;
}

export function shouldShowReset(displayedTitle: string, defaultTitle: string | undefined): boolean {
  return Boolean(defaultTitle) && displayedTitle !== defaultTitle;
}

interface TitleDraft {
  value: string;
  baseTitle: string;
}

export function shouldRefreshForTabUpdate(changeInfo: chrome.tabs.OnUpdatedInfo): boolean {
  return (
    changeInfo.url !== undefined ||
    changeInfo.title !== undefined ||
    changeInfo.status === 'complete' ||
    changeInfo.pinned !== undefined ||
    changeInfo.groupId !== undefined
  );
}

export default function GroupedTabsSection({
  initialSnapshot,
}: {
  initialSnapshot?: WindowGroupSnapshot;
}) {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<WindowGroupSnapshot | null>(initialSnapshot ?? null);
  const [syncedInitialSnapshot, setSyncedInitialSnapshot] = useState(initialSnapshot);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [titles, setTitles] = useState<Record<number, TitleDraft>>({});
  const renameTimers = useRef<Partial<Record<number, ReturnType<typeof setTimeout>>>>({});
  const titlesRef = useRef<Record<number, TitleDraft>>({});
  const focusedGroup = useRef<number | null>(null);
  const requestSeq = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialSnapshot !== syncedInitialSnapshot) {
    setSyncedInitialSnapshot(initialSnapshot);
    if (initialSnapshot) setSnapshot(initialSnapshot);
  }

  const applySnapshot = useCallback((nextSnapshot: WindowGroupSnapshot) => {
    setSnapshot(nextSnapshot);
    setError(null);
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

  const refresh = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    const response = await sendBackgroundRequest<WindowGroupSnapshot>({
      type: 'GET_WINDOW_SNAPSHOT',
    });
    if (seq !== requestSeq.current) return;
    if (response.ok) {
      applySnapshot(response.data);
    } else {
      setError(response.error.message);
    }
    setLoading(false);
  }, [applySnapshot]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      void refresh();
    }, 150);
  }, [refresh]);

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
    [refresh],
  );

  useEffect(() => {
    let active = true;
    const seq = ++requestSeq.current;
    void sendBackgroundRequest<WindowGroupSnapshot>({ type: 'GET_WINDOW_SNAPSHOT' }).then(
      (response) => {
        if (!active || seq !== requestSeq.current) return;
        if (response.ok) {
          applySnapshot(response.data);
        } else {
          setError(response.error.message);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [applySnapshot]);

  useEffect(() => {
    if (typeof chrome === 'undefined') return;
    const onTabsUpdated = (_tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) => {
      if (shouldRefreshForTabUpdate(changeInfo)) scheduleRefresh();
    };
    const onTabsChanged = () => scheduleRefresh();
    const onGroupsChanged = () => scheduleRefresh();

    chrome.tabs?.onUpdated?.addListener(onTabsUpdated);
    chrome.tabs?.onRemoved?.addListener(onTabsChanged);
    chrome.tabGroups?.onUpdated?.addListener(onGroupsChanged);
    chrome.tabGroups?.onRemoved?.addListener(onGroupsChanged);
    chrome.tabGroups?.onCreated?.addListener(onGroupsChanged);

    return () => {
      if (refreshTimer.current !== null) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
      chrome.tabs?.onUpdated?.removeListener(onTabsUpdated);
      chrome.tabs?.onRemoved?.removeListener(onTabsChanged);
      chrome.tabGroups?.onUpdated?.removeListener(onGroupsChanged);
      chrome.tabGroups?.onRemoved?.removeListener(onGroupsChanged);
      chrome.tabGroups?.onCreated?.removeListener(onGroupsChanged);
    };
  }, [scheduleRefresh]);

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

  async function runAction(request: BackgroundRequest): Promise<boolean> {
    const response = await sendBackgroundRequest<unknown>(request);
    if (!response.ok) {
      setError(response.error.message);
      return false;
    }
    setError(null);
    await refresh();
    return true;
  }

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
              <div className="space-y-4">
                {snapshot.groups.map((group) => {
                  const managed = group.managedByTameTabs;
                  const draft = titles[group.groupId];
                  const displayedTitle =
                    draft && draft.baseTitle === group.title ? draft.value : group.title;
                  const showReset = managed && shouldShowReset(displayedTitle, group.defaultTitle);
                  return (
                    <article key={group.groupId} className="rounded-box border border-base-300 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {managed ? (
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
                          ) : (
                            <span
                              className="inline-block h-3 w-3 rounded-full"
                              aria-hidden="true"
                              style={{
                                backgroundColor:
                                  CHROME_COLOR_HEX[group.color] ?? CHROME_COLOR_HEX.grey,
                              }}
                            />
                          )}
                          {managed ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                className="input input-xs w-48"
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
                          ) : (
                            <h3 className="font-semibold">
                              {group.title || t('grouped.untitledGroup')}
                            </h3>
                          )}
                          {managed ? null : (
                            <span className="badge badge-ghost badge-sm">
                              {t('grouped.userGroup')}
                            </span>
                          )}
                          {group.groupKey ? (
                            <span className="text-xs opacity-50">{group.groupKey}</span>
                          ) : null}
                        </div>

                        {managed ? (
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
                        ) : null}
                      </div>

                      <ul className="mt-4 space-y-2">
                        {group.tabs.map((tab) => (
                          <li
                            key={tab.tabId}
                            className="flex items-center justify-between gap-2 rounded p-2 hover:bg-base-200"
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
                            {managed ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() =>
                                  void runAction({ type: 'UNGROUP_TAB', tabId: tab.tabId })
                                }
                              >
                                {t('grouped.ungroup')}
                              </button>
                            ) : null}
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
