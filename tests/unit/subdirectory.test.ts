import { describe, expect, it } from 'vitest';
import {
  planSubdirectoryGroups,
  resolveSubdirectoryPathSegments,
} from '../../src/shared/strategies/subdirectory';
import type { PlannedGroup } from '../../src/shared/types';

function makeTabs(urls: string[]) {
  return urls.map((url, index) => ({ tabId: index + 1, url, pinned: false }));
}

function titlesByKey(groups: PlannedGroup[]): Record<string, string> {
  return Object.fromEntries(groups.map((group) => [group.groupKey, group.title]));
}

describe('resolveSubdirectoryPathSegments', () => {
  it('keeps roots empty, non-colliding groups concise, and disambiguates per domain bucket', () => {
    const result = resolveSubdirectoryPathSegments(
      [
        { domainKey: 'github.com', pathSegments: [] },
        { domainKey: 'github.com', pathSegments: ['creskendoll', 'notefy', 'pull'] },
        { domainKey: 'github.com', pathSegments: ['creskendoll', 'tame-tabs', 'pull'] },
        { domainKey: 'example.com', pathSegments: ['a', 'pull'] },
        { domainKey: 'other.com', pathSegments: ['a', 'pull'] },
      ],
      ' / ',
    );

    expect(result).toEqual(['', 'Notefy / Pull', 'Tame-tabs / Pull', 'Pull', 'Pull']);
  });

  it('is order-independent for colliding paths', () => {
    const items = [
      { domainKey: 'github.com', pathSegments: ['creskendoll', 'notefy', 'pull'] },
      { domainKey: 'github.com', pathSegments: ['creskendoll', 'tame-tabs', 'pull'] },
    ];
    expect(resolveSubdirectoryPathSegments(items, ' • ')).toEqual([
      'Notefy • Pull',
      'Tame-tabs • Pull',
    ]);
    expect(resolveSubdirectoryPathSegments([...items].reverse(), ' • ')).toEqual([
      'Tame-tabs • Pull',
      'Notefy • Pull',
    ]);
  });
});

describe('subdirectory distinct naming', () => {
  it('Example 1: prunes shared prefix and keeps differing repo segment', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/Creskendoll/notefy/pull/1',
        'https://github.com/Creskendoll/notefy/pull/2',
        'https://github.com/Creskendoll/notefy/pull/3',
        'https://github.com/Creskendoll/tame-tabs/pull/1',
        'https://github.com/Creskendoll/tame-tabs/pull/2',
        'https://github.com/Creskendoll/tame-tabs/pull/3',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/creskendoll/notefy/pull': 'Github • Notefy • Pull',
      'subdir:github.com/creskendoll/tame-tabs/pull': 'Github • Tame-tabs • Pull',
    });
  });

  it('Example 2: keeps differing owner and prunes shared repo segment', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/Creskendoll/notefy/pull/1',
        'https://github.com/Creskendoll/notefy/pull/2',
        'https://github.com/Creskendoll/notefy/pull/3',
        'https://github.com/Foo/notefy/pull/1',
        'https://github.com/Foo/notefy/pull/2',
        'https://github.com/Foo/notefy/pull/3',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/creskendoll/notefy/pull': 'Github • Creskendoll • Pull',
      'subdir:github.com/foo/notefy/pull': 'Github • Foo • Pull',
    });
  });

  it('Example 3: three-way collision keeps every differing ancestor segment', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/Creskendoll/notefy/pull/1',
        'https://github.com/Creskendoll/notefy/pull/2',
        'https://github.com/Creskendoll/notefy/pull/3',
        'https://github.com/Creskendoll/tame-tabs/pull/1',
        'https://github.com/Creskendoll/tame-tabs/pull/2',
        'https://github.com/Creskendoll/tame-tabs/pull/3',
        'https://github.com/Foo/notefy/pull/1',
        'https://github.com/Foo/notefy/pull/2',
        'https://github.com/Foo/notefy/pull/3',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/creskendoll/notefy/pull': 'Github • Creskendoll • Notefy • Pull',
      'subdir:github.com/creskendoll/tame-tabs/pull': 'Github • Creskendoll • Tame-tabs • Pull',
      'subdir:github.com/foo/notefy/pull': 'Github • Foo • Notefy • Pull',
    });
  });

  it('keeps all ancestor segments when they all differ', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/Creskendoll/notefy/pull/1',
        'https://github.com/Creskendoll/notefy/pull/2',
        'https://github.com/Foo/tame-tabs/pull/1',
        'https://github.com/Foo/tame-tabs/pull/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/creskendoll/notefy/pull': 'Github • Creskendoll • Notefy • Pull',
      'subdir:github.com/foo/tame-tabs/pull': 'Github • Foo • Tame-tabs • Pull',
    });
  });

  it('handles colliding groups at different path depths', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://example.com/a/pull/1',
        'https://example.com/a/pull/2',
        'https://example.com/a/b/pull/1',
        'https://example.com/a/b/pull/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:example.com/a/pull': 'Example • Pull',
      'subdir:example.com/a/b/pull': 'Example • B • Pull',
    });
  });

  it('keeps a non-colliding single group concise', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/Creskendoll/notefy/pull/1',
        'https://github.com/Creskendoll/notefy/pull/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'subdir:github.com/creskendoll/notefy/pull',
      title: 'Github • Pull',
      pathSegment: 'Pull',
    });
  });

  it('keeps root-level groups empty and does not disambiguate across domains', () => {
    const rootAndSubdir = planSubdirectoryGroups(
      makeTabs([
        'https://example.com',
        'https://example.com/',
        'https://example.com/foo/1',
        'https://example.com/foo/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(titlesByKey(rootAndSubdir.groups)).toEqual({
      'subdir:example.com': 'Example',
      'subdir:example.com/foo': 'Example • Foo',
    });
    expect(
      rootAndSubdir.groups.find((group) => group.groupKey === 'subdir:example.com'),
    ).toMatchObject({ pathSegment: '' });

    const acrossDomains = planSubdirectoryGroups(
      makeTabs([
        'https://example.com/a/pull/1',
        'https://example.com/a/pull/2',
        'https://other.com/b/pull/1',
        'https://other.com/b/pull/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(titlesByKey(acrossDomains.groups)).toEqual({
      'subdir:example.com/a/pull': 'Example • Pull',
      'subdir:other.com/b/pull': 'Other • Pull',
    });
  });

  it('applies custom separators and templates to every path segment', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/Creskendoll/notefy/pull/1',
        'https://github.com/Creskendoll/notefy/pull/2',
        'https://github.com/Creskendoll/notefy/pull/3',
        'https://github.com/Creskendoll/tame-tabs/pull/1',
        'https://github.com/Creskendoll/tame-tabs/pull/2',
        'https://github.com/Creskendoll/tame-tabs/pull/3',
      ]),
      {
        minTabsPerGroup: 2,
        respectSubdomains: false,
        naming: {
          subdirectory: '{domain}.{tld}{sep}{pathSegment} ({count})',
          separator: ' / ',
        },
      },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/creskendoll/notefy/pull': 'Github.com / Notefy / Pull (3)',
      'subdir:github.com/creskendoll/tame-tabs/pull': 'Github.com / Tame-tabs / Pull (3)',
    });
  });
});
