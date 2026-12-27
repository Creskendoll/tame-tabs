const EXCLUDED_ABOUT_PATHS = new Set(['blank', 'newtab', 'srcdoc']);
const EXCLUDED_BROWSER_NEW_TAB_HOSTS: Record<string, Set<string>> = {
  'chrome:': new Set(['newtab', 'new-tab-page', 'new-tab-page-third-party']),
  'edge:': new Set(['newtab']),
  'brave:': new Set(['newtab']),
  'vivaldi:': new Set(['newtab']),
  'opera:': new Set(['startpage']),
};

export interface DuplicateTab {
  id?: number;
  url?: string;
  pendingUrl?: string;
  windowId?: number;
  active?: boolean;
  pinned?: boolean;
  incognito?: boolean;
}

export function getTabUrl(tab: Pick<DuplicateTab, 'url' | 'pendingUrl'>): string | undefined {
  return tab.pendingUrl || tab.url;
}

export function isDuplicateEligibleUrl(url: string | undefined | null): url is string {
  if (typeof url !== 'string' || url.length === 0) return false;
  try {
    const parsed = new URL(url);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'about:') {
      return !EXCLUDED_ABOUT_PATHS.has(parsed.pathname.toLowerCase());
    }
    const excludedHosts = EXCLUDED_BROWSER_NEW_TAB_HOSTS[protocol];
    if (excludedHosts && excludedHosts.has(parsed.hostname.toLowerCase())) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getDuplicateUrlKey(url: string | undefined | null): string | null {
  if (!isDuplicateEligibleUrl(url)) return null;
  const parsed = new URL(url);
  if (parsed.pathname === '' && parsed.hostname.length > 0) parsed.pathname = '/';
  parsed.hash = '';
  return parsed.toString();
}

export function getNormalizedFragment(url: string | undefined | null): string {
  if (typeof url !== 'string' || url.length === 0) return '';
  try {
    const parsed = new URL(url);
    return parsed.hash.length > 1 ? parsed.hash : '';
  } catch {
    return '';
  }
}

export function buildFragmentTargetUrl(
  existingUrl: string | undefined | null,
  incomingUrl: string | undefined | null,
): string | null {
  if (!isDuplicateEligibleUrl(existingUrl)) return null;
  const incomingHash = getNormalizedFragment(incomingUrl);
  const existingHash = getNormalizedFragment(existingUrl);
  if (incomingHash.length === 0 || incomingHash === existingHash) return null;
  const parsed = new URL(existingUrl);
  parsed.hash = incomingHash;
  return parsed.toString();
}

export function findDuplicateMatch(
  navigatingTab: DuplicateTab,
  allTabs: DuplicateTab[],
): DuplicateTab | null {
  if (navigatingTab.pinned === true || navigatingTab.id === undefined) return null;
  const key = getDuplicateUrlKey(getTabUrl(navigatingTab));
  if (!key) return null;
  const incognito = Boolean(navigatingTab.incognito);
  const candidates = allTabs.filter(
    (tab) =>
      tab.id !== undefined &&
      tab.id !== navigatingTab.id &&
      Boolean(tab.incognito) === incognito &&
      getDuplicateUrlKey(getTabUrl(tab)) === key,
  );
  if (candidates.length === 0) return null;
  candidates.sort((left, right) => {
    const leftPinned = left.pinned === true ? 0 : 1;
    const rightPinned = right.pinned === true ? 0 : 1;
    if (leftPinned !== rightPinned) return leftPinned - rightPinned;
    const leftSameWindow = left.windowId === navigatingTab.windowId ? 0 : 1;
    const rightSameWindow = right.windowId === navigatingTab.windowId ? 0 : 1;
    if (leftSameWindow !== rightSameWindow) return leftSameWindow - rightSameWindow;
    return (left.id ?? 0) - (right.id ?? 0);
  });
  return candidates[0] ?? null;
}

export function planDeduplication(
  allTabs: DuplicateTab[],
  focusedWindowId?: number | null,
): number[] {
  const buckets = new Map<string, DuplicateTab[]>();
  for (const tab of allTabs) {
    if (tab.id === undefined) continue;
    const key = getDuplicateUrlKey(getTabUrl(tab));
    if (!key) continue;
    const bucketKey = `${Boolean(tab.incognito)}:${key}`;
    const bucket = buckets.get(bucketKey) ?? [];
    bucket.push(tab);
    buckets.set(bucketKey, bucket);
  }

  const toClose: number[] = [];
  for (const tabs of buckets.values()) {
    if (tabs.length < 2) continue;
    if (tabs.some((tab) => tab.pinned === true)) {
      for (const tab of tabs) {
        if (tab.pinned !== true && tab.id !== undefined) toClose.push(tab.id);
      }
      continue;
    }
    const survivor = [...tabs].sort((left, right) => {
      const leftFocused =
        left.active === true && typeof focusedWindowId === 'number'
          ? left.windowId === focusedWindowId
            ? 0
            : 1
          : 1;
      const rightFocused =
        right.active === true && typeof focusedWindowId === 'number'
          ? right.windowId === focusedWindowId
            ? 0
            : 1
          : 1;
      if (leftFocused !== rightFocused) return leftFocused - rightFocused;
      const leftActive = left.active === true ? 0 : 1;
      const rightActive = right.active === true ? 0 : 1;
      if (leftActive !== rightActive) return leftActive - rightActive;
      return (left.id ?? 0) - (right.id ?? 0);
    })[0];
    if (!survivor || survivor.id === undefined) continue;
    for (const tab of tabs) {
      if (tab.id !== undefined && tab.id !== survivor.id) toClose.push(tab.id);
    }
  }
  return toClose;
}
