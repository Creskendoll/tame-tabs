import {
  applySubdomainDisambiguation,
  applyTldDisambiguation,
  capitalize,
  formatDomainLabel,
  formatGroupName,
  getSubdomainCollidingDomains,
  getTldCollidingDomains,
} from '../naming';
import {
  DEFAULT_SETTINGS,
  type GroupPlan,
  type NamingTemplates,
  type PlannedGroup,
  type StrategyTab,
} from '../types';
import { parseTabUrl, type ParsedTabUrl } from '../url';

export interface SubdirectoryStrategyOptions {
  minTabsPerGroup: number;
  respectSubdomains: boolean;
  naming?: Partial<Pick<NamingTemplates, 'subdirectory' | 'separator'>>;
}

interface PathTrieNode {
  segment: string;
  depth: number;
  children: Map<string, PathTrieNode>;
  directTabIds: number[];
}

interface DomainBucket {
  domainKey: string;
  parsed: ParsedTabUrl;
  root: PathTrieNode;
}

interface PendingGroup {
  groupKey: string;
  tabIds: number[];
  domainLabel: string;
  tld: string;
  subdomain: string;
  domainKey: string;
  pathSegments: string[];
}

export interface SubdirectoryPathInput {
  domainKey: string;
  /** Lowercased raw non-empty path segments; [] for root groups. */
  pathSegments: string[];
}

export interface ResolvedSubdirectoryPaths {
  pathFirst: string;
  pathLast: string;
  pathFull: string;
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function formatPathSlice(
  pathSegments: string[],
  start: number,
  end: number,
  separator: string,
): string {
  return pathSegments
    .slice(start, end + 1)
    .map((segment) => capitalize(decodePathSegment(segment)))
    .join(separator);
}

function groupByWindow(
  items: SubdirectoryPathInput[],
  indices: number[],
  windows: Map<number, { start: number; end: number }>,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const index of indices) {
    const window = windows.get(index)!;
    const key = items[index]!.pathSegments.slice(window.start, window.end + 1).join('\u0000');
    const group = groups.get(key);
    if (group) group.push(index);
    else groups.set(key, [index]);
  }
  return groups;
}

export function resolveFirstPathSegments(
  items: SubdirectoryPathInput[],
  separator: string,
): string[] {
  const result = items.map(() => '');
  const indicesByDomain = new Map<string, number[]>();
  items.forEach((item, index) => {
    if (item.pathSegments.length === 0) return;
    const indices = indicesByDomain.get(item.domainKey);
    if (indices) indices.push(index);
    else indicesByDomain.set(item.domainKey, [index]);
  });

  for (const domainIndices of indicesByDomain.values()) {
    const windows = new Map<number, { start: number; end: number }>();
    const buckets = new Map<string, number[]>();
    for (const index of domainIndices) {
      const first = items[index]!.pathSegments[0]!;
      const bucket = buckets.get(first);
      if (bucket) bucket.push(index);
      else buckets.set(first, [index]);
    }

    for (const bucket of buckets.values()) {
      if (bucket.length === 1) {
        windows.set(bucket[0]!, { start: 0, end: 0 });
        continue;
      }

      const reference = items[bucket[0]!]!.pathSegments;
      const minLength = Math.min(...bucket.map((index) => items[index]!.pathSegments.length));
      let lcpLen = 0;
      while (
        lcpLen < minLength &&
        bucket.every((index) => items[index]!.pathSegments[lcpLen] === reference[lcpLen])
      ) {
        lcpLen += 1;
      }
      for (const index of bucket) {
        const length = items[index]!.pathSegments.length;
        windows.set(
          index,
          length === lcpLen
            ? { start: lcpLen - 1, end: lcpLen - 1 }
            : { start: lcpLen, end: lcpLen },
        );
      }

      let changed = true;
      while (changed) {
        changed = false;
        for (const colliding of groupByWindow(items, bucket, windows).values()) {
          if (colliding.length < 2) continue;
          for (const index of colliding) {
            const window = windows.get(index)!;
            if (window.end + 1 < items[index]!.pathSegments.length) {
              window.end += 1;
              changed = true;
            } else if (window.start > 0) {
              window.start -= 1;
              changed = true;
            }
          }
        }
      }
    }

    let changed = true;
    while (changed) {
      changed = false;
      for (const colliding of groupByWindow(items, domainIndices, windows).values()) {
        if (colliding.length < 2) continue;
        for (const index of colliding) {
          const window = windows.get(index)!;
          if (window.start > 0) {
            window.start -= 1;
            changed = true;
          }
        }
      }
    }

    for (const index of domainIndices) {
      const window = windows.get(index)!;
      result[index] = formatPathSlice(
        items[index]!.pathSegments,
        window.start,
        window.end,
        separator,
      );
    }
  }

  return result;
}

export function resolveFullPathSegments(
  items: SubdirectoryPathInput[],
  separator: string,
): string[] {
  return items.map((item) =>
    item.pathSegments.length === 0
      ? ''
      : item.pathSegments.map((segment) => capitalize(decodePathSegment(segment))).join(separator),
  );
}

export function resolveSubdirectoryPaths(
  items: SubdirectoryPathInput[],
  separator: string,
): ResolvedSubdirectoryPaths[] {
  const first = resolveFirstPathSegments(items, separator);
  const last = resolveSubdirectoryPathSegments(items, separator);
  const full = resolveFullPathSegments(items, separator);
  return items.map((_, index) => ({
    pathFirst: first[index] ?? '',
    pathLast: last[index] ?? '',
    pathFull: full[index] ?? '',
  }));
}

export function resolveSubdirectoryPathSegments(
  items: SubdirectoryPathInput[],
  separator: string,
): string[] {
  const result = items.map(() => '');
  const buckets = new Map<string, number[]>();

  items.forEach((item, index) => {
    if (item.pathSegments.length === 0) return;
    const lastSegment = item.pathSegments[item.pathSegments.length - 1]!;
    const bucketKey = `${item.domainKey}\u0000${lastSegment}`;
    const bucket = buckets.get(bucketKey);
    if (bucket) bucket.push(index);
    else buckets.set(bucketKey, [index]);
  });

  for (const indices of buckets.values()) {
    if (indices.length === 1) {
      const pathSegments = items[indices[0]!]!.pathSegments;
      result[indices[0]!] = capitalize(decodePathSegment(pathSegments[pathSegments.length - 1]!));
      continue;
    }

    const lastSegment = items[indices[0]!]!.pathSegments.at(-1)!;
    const ancestors = indices.map((index) => items[index]!.pathSegments.slice(0, -1));
    const maxAncestorLen = Math.max(...ancestors.map((ancestor) => ancestor.length));
    const keptDepths: number[] = [];
    for (let depth = 0; depth < maxAncestorLen; depth += 1) {
      const values = new Set(ancestors.map((ancestor) => ancestor[depth] ?? ''));
      if (values.size > 1) keptDepths.push(depth);
    }

    indices.forEach((itemIndex, bucketIndex) => {
      const ancestor = ancestors[bucketIndex]!;
      const segments = [
        ...keptDepths
          .map((depth) => ancestor[depth])
          .filter((segment): segment is string => Boolean(segment)),
        lastSegment,
      ];
      result[itemIndex] = segments
        .map((segment) => capitalize(decodePathSegment(segment)))
        .join(separator);
    });
  }

  return result;
}

function createNode(segment: string, depth: number): PathTrieNode {
  return { segment, depth, children: new Map(), directTabIds: [] };
}

export function extractPathSegments(pathname: string): string[] {
  return pathname
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment.toLowerCase());
}

export function planSubdirectoryGroups(
  tabs: StrategyTab[],
  options: SubdirectoryStrategyOptions,
): GroupPlan {
  const minTabs = Math.max(2, options.minTabsPerGroup);
  const buckets = new Map<string, DomainBucket>();

  for (const tab of tabs) {
    if (tab.pinned) continue;
    const parsed = parseTabUrl(tab.url);
    if (!parsed) continue;
    const domainKey = options.respectSubdomains ? parsed.hostname : parsed.registrableDomain;
    let bucket = buckets.get(domainKey);
    if (!bucket) {
      bucket = { domainKey, parsed, root: createNode('', 0) };
      buckets.set(domainKey, bucket);
    }

    const segments = extractPathSegments(parsed.pathname);
    if (segments.length === 0) {
      bucket.root.directTabIds.push(tab.tabId);
      continue;
    }

    let node = bucket.root;
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index]!;
      let child = node.children.get(segment);
      if (!child) {
        child = createNode(segment, index + 1);
        node.children.set(segment, child);
      }
      node = child;
    }
    node.directTabIds.push(tab.tabId);
  }

  const pending: PendingGroup[] = [];

  for (const bucket of buckets.values()) {
    const domainLabel = formatDomainLabel(bucket.parsed);
    const tld = bucket.parsed.publicSuffix;
    const subdomain = bucket.parsed.subdomain;

    const collect = (node: PathTrieNode, pathSegments: string[]): number[] => {
      const bubbled: number[] = [];
      for (const [segment, child] of node.children) {
        bubbled.push(...collect(child, [...pathSegments, segment]));
      }
      const all = [...node.directTabIds, ...bubbled];
      if (node.depth >= 1 && all.length >= minTabs) {
        pending.push({
          groupKey: `subdir:${bucket.domainKey}/${pathSegments.join('/')}`,
          tabIds: all,
          domainLabel,
          tld,
          subdomain,
          domainKey: bucket.domainKey,
          pathSegments,
        });
        return [];
      }
      return all;
    };

    for (const [segment, child] of bucket.root.children) {
      collect(child, [segment]);
    }

    if (bucket.root.directTabIds.length >= minTabs) {
      pending.push({
        groupKey: `subdir:${bucket.domainKey}`,
        tabIds: [...bucket.root.directTabIds],
        domainLabel,
        tld,
        subdomain,
        domainKey: bucket.domainKey,
        pathSegments: [],
      });
    }
  }

  const template = options.naming?.subdirectory ?? DEFAULT_SETTINGS.naming.subdirectory;
  const separator = options.naming?.separator ?? DEFAULT_SETTINGS.naming.separator;
  const collidingDomains = getTldCollidingDomains(
    pending.map((item) => ({ domain: item.domainLabel, tld: item.tld })),
  );
  const subdomainCollidingDomains = options.respectSubdomains
    ? getSubdomainCollidingDomains(
        pending.map((item) => ({ domain: item.domainLabel, subdomain: item.subdomain })),
      )
    : new Set<string>();
  const resolvedPaths = resolveSubdirectoryPaths(
    pending.map((item) => ({ domainKey: item.domainKey, pathSegments: item.pathSegments })),
    separator,
  );

  const groups: PlannedGroup[] = pending.map((item, index) => {
    const tldDomain = applyTldDisambiguation(
      item.domainLabel,
      item.tld,
      template,
      collidingDomains,
    );
    const domain = applySubdomainDisambiguation(
      tldDomain,
      item.subdomain,
      template,
      subdomainCollidingDomains,
    );
    const paths = resolvedPaths[index] ?? { pathFirst: '', pathLast: '', pathFull: '' };
    const pathSegment = paths.pathFirst;
    const title = formatGroupName(
      template,
      {
        domain,
        tld: item.tld,
        subdomain: item.subdomain,
        pathFirst: paths.pathFirst,
        pathLast: paths.pathLast,
        pathFull: paths.pathFull,
        category: '',
        count: item.tabIds.length,
      },
      separator,
    );
    return {
      groupKey: item.groupKey,
      title,
      tabIds: item.tabIds,
      domain: item.domainLabel,
      tld: item.tld,
      subdomain: item.subdomain,
      pathSegment,
    };
  });

  const groupedIds = new Set(groups.flatMap((group) => group.tabIds));
  const ungroupedTabIds = tabs.filter((tab) => !groupedIds.has(tab.tabId)).map((tab) => tab.tabId);

  return { groups, ungroupedTabIds };
}
