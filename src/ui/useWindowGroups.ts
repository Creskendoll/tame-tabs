import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackgroundRequest, WindowGroupSnapshot } from '../shared/messages';
import { sendBackgroundRequest } from './useSettings';

export function normalizeGroupTitle(value: string): string | null {
  const title = value.trim();
  return title.length > 0 ? title : null;
}

export function shouldShowReset(displayedTitle: string, defaultTitle: string | undefined): boolean {
  return Boolean(defaultTitle) && displayedTitle !== defaultTitle;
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

export interface UseWindowGroupsOptions {
  initialSnapshot?: WindowGroupSnapshot;
  onSnapshot?: (snapshot: WindowGroupSnapshot) => void;
}

export function useWindowGroups(options: UseWindowGroupsOptions = {}) {
  const { initialSnapshot, onSnapshot } = options;
  const onSnapshotRef = useRef(onSnapshot);
  useEffect(() => {
    onSnapshotRef.current = onSnapshot;
  });
  const [snapshot, setSnapshot] = useState<WindowGroupSnapshot | null>(initialSnapshot ?? null);
  const [syncedInitialSnapshot, setSyncedInitialSnapshot] = useState(initialSnapshot);
  const [error, setErrorState] = useState<string | null>(null);
  const setError = useCallback((message: string | null) => setErrorState(message), []);
  const [loading, setLoading] = useState(false);
  const requestSeq = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialSnapshot !== syncedInitialSnapshot) {
    setSyncedInitialSnapshot(initialSnapshot);
    if (initialSnapshot) setSnapshot(initialSnapshot);
  }

  const refresh = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    const response = await sendBackgroundRequest<WindowGroupSnapshot>({
      type: 'GET_WINDOW_SNAPSHOT',
    });
    if (seq !== requestSeq.current) return;
    if (response.ok) {
      setSnapshot(response.data);
      setError(null);
      onSnapshotRef.current?.(response.data);
    } else {
      setError(response.error.message);
    }
    setLoading(false);
  }, [setError]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current !== null) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      void refresh();
    }, 150);
  }, [refresh]);

  const runAction = useCallback(
    async (request: BackgroundRequest): Promise<boolean> => {
      const response = await sendBackgroundRequest<unknown>(request);
      if (!response.ok) {
        setError(response.error.message);
        return false;
      }
      setError(null);
      await refresh();
      return true;
    },
    [refresh, setError],
  );

  useEffect(() => {
    let active = true;
    const seq = ++requestSeq.current;
    void sendBackgroundRequest<WindowGroupSnapshot>({ type: 'GET_WINDOW_SNAPSHOT' }).then(
      (response) => {
        if (!active || seq !== requestSeq.current) return;
        if (response.ok) {
          setSnapshot(response.data);
          setError(null);
          onSnapshotRef.current?.(response.data);
        } else {
          setError(response.error.message);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [setError]);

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

  return { snapshot, loading, error, setError, refresh, runAction };
}
