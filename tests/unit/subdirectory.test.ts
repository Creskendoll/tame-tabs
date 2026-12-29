import { describe, expect, it } from 'vitest';
import {
  planSubdirectoryGroups,
  resolveFirstPathSegments,
  resolveFullPathSegments,
  resolveSubdirectoryPathSegments,
  resolveSubdirectoryPaths,
} from '../../src/shared/strategies/subdirectory';
import type { PlannedGroup } from '../../src/shared/types';

const PATH_LAST = { subdirectory: '{domain}{sep}{path:last}', separator: ' • ' };

function makeTabs(urls: string[]) {
  return urls.map((url, index) => ({ tabId: index + 1, url, pinned: false }));
}

function titlesByKey(groups: PlannedGroup[]): Record<string, string> {
  return Object.fromEntries(groups.map((group) => [group.groupKey, group.title]));
}

describe('resolveSubdirectoryPathSegments (path:last)', () => {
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

describe('resolveFirstPathSegments', () => {
  it('keeps roots empty, uses first segments, skips shared prefixes, and disambiguates collisions', () => {
    const result = resolveFirstPathSegments(
      [
        { domainKey: 'github.com', pathSegments: [] },
        { domainKey: 'github.com', pathSegments: ['acme', 'acme-api', 'pull'] },
        { domainKey: 'github.com', pathSegments: ['acme'] },
        { domainKey: 'example.com', pathSegments: ['foo', 'foo'] },
        { domainKey: 'example.com', pathSegments: ['foo'] },
        { domainKey: 'other.com', pathSegments: ['a', 'pull'] },
      ],
      ' • ',
    );

    expect(result).toEqual(['', 'Acme-api', 'Acme', 'Foo • Foo', 'Foo', 'A']);
  });

  it('is order-independent for colliding paths', () => {
    const items = [
      { domainKey: 'github.com', pathSegments: ['acme', 'acme-api', 'pull'] },
      { domainKey: 'github.com', pathSegments: ['acme', 'acme-ios', 'pull'] },
    ];
    expect(resolveFirstPathSegments(items, ' • ')).toEqual(['Acme-api', 'Acme-ios']);
    expect(resolveFirstPathSegments([...items].reverse(), ' • ')).toEqual(['Acme-ios', 'Acme-api']);
  });

  it('restores skipped prefixes to avoid domain-wide cross-bucket collisions', () => {
    const result = resolveFirstPathSegments(
      [
        { domainKey: 'github.com', pathSegments: ['acme', 'acme-api', 'pull'] },
        { domainKey: 'github.com', pathSegments: ['acme', 'acme-ios', 'pull'] },
        { domainKey: 'github.com', pathSegments: ['acme-api', 'docs'] },
      ],
      ' • ',
    );

    expect(result).toEqual(['Acme • Acme-api', 'Acme-ios', 'Acme-api']);
  });
});

describe('resolveFullPathSegments', () => {
  it('joins all decoded, capitalized path segments with the separator and leaves roots empty', () => {
    const result = resolveFullPathSegments(
      [
        { domainKey: 'example.com', pathSegments: [] },
        { domainKey: 'example.com', pathSegments: ['my%20docs', 'a%2fb', 'pull'] },
      ],
      ' / ',
    );

    expect(result).toEqual(['', 'My docs / A/b / Pull']);
  });
});

describe('resolveSubdirectoryPaths', () => {
  it('returns pathFirst, pathLast, and pathFull for every item', () => {
    expect(
      resolveSubdirectoryPaths(
        [
          { domainKey: 'github.com', pathSegments: [] },
          { domainKey: 'github.com', pathSegments: ['acme', 'acme-api', 'pull'] },
        ],
        ' • ',
      ),
    ).toEqual([
      { pathFirst: '', pathLast: '', pathFull: '' },
      { pathFirst: 'Acme', pathLast: 'Pull', pathFull: 'Acme • Acme-api • Pull' },
    ]);
  });
});

describe('subdirectory naming under path:first', () => {
  it('disambiguates a mixed org-level bubble group and repo PR group', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-ios/pull/24820',
        'https://github.com/acme/billing/pull/279',
        'https://github.com/acme/threads/pull/164',
        'https://github.com/acme/acme-api/pull/9349',
        'https://github.com/acme/acme-api/pull/9405',
        'https://github.com/acme/acme-api/pull/9341',
        'https://github.com/acme/acme-api/pull/9087',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/acme': 'Github • Acme',
      'subdir:github.com/acme/acme-api/pull': 'Github • Acme-api',
    });
  });

  it('skips a shared org prefix for two repositories in the same org', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-api/pull/1',
        'https://github.com/acme/acme-api/pull/2',
        'https://github.com/acme/acme-ios/pull/1',
        'https://github.com/acme/acme-ios/pull/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/acme/acme-api/pull': 'Github • Acme-api',
      'subdir:github.com/acme/acme-ios/pull': 'Github • Acme-ios',
    });
  });

  it('skips the shared repo prefix for PRs and Issues groups', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-api/pull/1',
        'https://github.com/acme/acme-api/pull/2',
        'https://github.com/acme/acme-api/issues/1',
        'https://github.com/acme/acme-api/issues/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/acme/acme-api/pull': 'Github • Pull',
      'subdir:github.com/acme/acme-api/issues': 'Github • Issues',
    });
  });

  it('appends the next segment when colliding groups still share a repo segment', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-ios/pull/1',
        'https://github.com/acme/acme-ios/pull/2',
        'https://github.com/acme/acme-api/pull/1',
        'https://github.com/acme/acme-api/pull/2',
        'https://github.com/acme/acme-api/issues/1',
        'https://github.com/acme/acme-api/issues/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/acme/acme-ios/pull': 'Github • Acme-ios',
      'subdir:github.com/acme/acme-api/pull': 'Github • Acme-api • Pull',
      'subdir:github.com/acme/acme-api/issues': 'Github • Acme-api • Issues',
    });
  });

  it('skips the shared prefix for a parent repo group and child PR group', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-api/issues/1',
        'https://github.com/acme/acme-api/commits/main',
        'https://github.com/acme/acme-api/pull/1',
        'https://github.com/acme/acme-api/pull/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/acme/acme-api': 'Github • Acme-api',
      'subdir:github.com/acme/acme-api/pull': 'Github • Pull',
    });
  });

  it('restores skipped prefixes to keep domain titles unique across buckets', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-api/pull/1',
        'https://github.com/acme/acme-api/pull/2',
        'https://github.com/acme/acme-ios/pull/1',
        'https://github.com/acme/acme-ios/pull/2',
        'https://github.com/acme-api/docs/1',
        'https://github.com/acme-api/docs/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:github.com/acme/acme-api/pull': 'Github • Acme • Acme-api',
      'subdir:github.com/acme/acme-ios/pull': 'Github • Acme-ios',
      'subdir:github.com/acme-api/docs': 'Github • Acme-api',
    });
  });

  it('disambiguates repeated-segment paths without colliding', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://example.com/foo/a',
        'https://example.com/foo/b',
        'https://example.com/foo/foo/x',
        'https://example.com/foo/foo/y',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(titlesByKey(plan.groups)).toEqual({
      'subdir:example.com/foo': 'Example • Foo',
      'subdir:example.com/foo/foo': 'Example • Foo • Foo',
    });
  });

  it('uses the first segment for a non-colliding single group', () => {
    const plan = planSubdirectoryGroups(
      makeTabs(['https://docs.google.com/document/d/1', 'https://docs.google.com/document/d/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'subdir:google.com/document/d',
      title: 'Google • Document',
      pathSegment: 'Document',
    });
  });

  it('supports {path:last} and {path:full} templates and custom separators', () => {
    const tabs = makeTabs([
      'https://github.com/acme/acme-api/pull/1',
      'https://github.com/acme/acme-api/pull/2',
    ]);

    const last = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: PATH_LAST,
    });
    expect(last.groups[0]?.title).toBe('Github • Pull');

    const full = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: { subdirectory: '{domain}{sep}{path:full}', separator: ' / ' },
    });
    expect(full.groups[0]?.title).toBe('Github / Acme / Acme-api / Pull');

    const customFirst = planSubdirectoryGroups(
      makeTabs([
        'https://github.com/acme/acme-api/pull/1',
        'https://github.com/acme/acme-api/pull/2',
        'https://github.com/acme/acme-api/issues/1',
        'https://github.com/acme/acme-api/issues/2',
      ]),
      {
        minTabsPerGroup: 2,
        respectSubdomains: false,
        naming: { subdirectory: '{domain}{sep}{path:first}', separator: ' / ' },
      },
    );
    expect(titlesByKey(customFirst.groups)).toEqual({
      'subdir:github.com/acme/acme-api/pull': 'Github / Pull',
      'subdir:github.com/acme/acme-api/issues': 'Github / Issues',
    });
  });

  it('percent-decodes first path segments and falls back safely on malformed sequences', () => {
    const encoded = planSubdirectoryGroups(
      makeTabs(['https://example.com/a%2Fb/1', 'https://example.com/a%2Fb/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(encoded.groups[0]).toMatchObject({
      groupKey: 'subdir:example.com/a%2fb',
      title: 'Example • A/b',
      pathSegment: 'A/b',
    });

    const spaces = planSubdirectoryGroups(
      makeTabs(['https://example.com/my%20docs/1', 'https://example.com/my%20docs/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(spaces.groups[0]).toMatchObject({
      groupKey: 'subdir:example.com/my%20docs',
      title: 'Example • My docs',
      pathSegment: 'My docs',
    });

    const malformed = planSubdirectoryGroups(
      makeTabs(['https://example.com/100%ZZ/1', 'https://example.com/100%ZZ/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(malformed.groups[0]).toMatchObject({
      groupKey: 'subdir:example.com/100%zz',
      title: 'Example • 100%zz',
      pathSegment: '100%zz',
    });
  });
});

describe('subdirectory distinct naming under path:last', () => {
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
      { minTabsPerGroup: 2, respectSubdomains: false, naming: PATH_LAST },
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
      { minTabsPerGroup: 2, respectSubdomains: false, naming: PATH_LAST },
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
      { minTabsPerGroup: 2, respectSubdomains: false, naming: PATH_LAST },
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
      { minTabsPerGroup: 2, respectSubdomains: false, naming: PATH_LAST },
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
      { minTabsPerGroup: 2, respectSubdomains: false, naming: PATH_LAST },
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
      { minTabsPerGroup: 2, respectSubdomains: false, naming: PATH_LAST },
    );

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'subdir:github.com/creskendoll/notefy/pull',
      title: 'Github • Pull',
      pathSegment: 'Creskendoll',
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
      'subdir:example.com/a/pull': 'Example • A',
      'subdir:other.com/b/pull': 'Other • B',
    });
  });

  it('keeps legacy {pathSegment} as an alias for {path:first} with custom separators', () => {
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
      'subdir:github.com/creskendoll/notefy/pull': 'Github.com / Notefy (3)',
      'subdir:github.com/creskendoll/tame-tabs/pull': 'Github.com / Tame-tabs (3)',
    });
  });
});
