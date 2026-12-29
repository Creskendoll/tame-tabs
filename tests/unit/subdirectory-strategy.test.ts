import { describe, expect, it } from 'vitest';
import {
  extractPathSegments,
  planSubdirectoryGroups,
} from '../../src/shared/strategies/subdirectory';
import { DEFAULT_SETTINGS, type PlannedGroup } from '../../src/shared/types';

function makeTabs(urls: Array<string | undefined>, overrides: Record<number, boolean> = {}) {
  return urls.map((url, index) => ({
    tabId: index + 1,
    url,
    pinned: overrides[index + 1] ?? false,
  }));
}

function byKey(groups: PlannedGroup[], key: string): PlannedGroup | undefined {
  return groups.find((group) => group.groupKey === key);
}

describe('Subdirectory grouping strategy', () => {
  it('passes the exact reference test case', () => {
    const tabs = makeTabs([
      'https://example.de',
      'https://example.de/foo',
      'https://example.de/foo/bar',
      'https://example.de/foo/baz',
      'https://example.de/qwe/faz',
      'https://asd.com',
      'https://asd.com',
      'https://asd.com/bar/baz',
      'https://asd.com/bar/baz/123',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: DEFAULT_SETTINGS.naming,
    });

    expect(plan.groups).toHaveLength(3);
    expect(byKey(plan.groups, 'subdir:example.de/foo')).toMatchObject({
      tabIds: [2, 3, 4],
      title: 'Example • Foo',
      domain: 'Example',
      tld: 'de',
      pathSegment: 'Foo',
    });
    expect(byKey(plan.groups, 'subdir:asd.com')).toMatchObject({
      tabIds: [6, 7],
      title: 'Asd',
      pathSegment: '',
    });
    expect(byKey(plan.groups, 'subdir:asd.com/bar/baz')).toMatchObject({
      tabIds: [8, 9],
      title: 'Asd • Bar',
      pathSegment: 'Bar',
    });
    expect(plan.ungroupedTabIds).toEqual([1, 5]);
  });

  it('preserves deepest segment naming with "{domain}{sep}{path:last}"', () => {
    const tabs = makeTabs([
      'https://example.de',
      'https://example.de/foo',
      'https://example.de/foo/bar',
      'https://example.de/foo/baz',
      'https://example.de/qwe/faz',
      'https://asd.com',
      'https://asd.com',
      'https://asd.com/bar/baz',
      'https://asd.com/bar/baz/123',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: { subdirectory: '{domain}{sep}{path:last}', separator: ' • ' },
    });

    expect(byKey(plan.groups, 'subdir:example.de/foo')?.title).toBe('Example • Foo');
    expect(byKey(plan.groups, 'subdir:asd.com/bar/baz')?.title).toBe('Asd • Baz');
  });

  it('splits nested paths deepest-first when both meet threshold', () => {
    const tabs = makeTabs([
      'https://example.de/foo/bar/1',
      'https://example.de/foo/bar/2',
      'https://example.de/foo/a',
      'https://example.de/foo/b',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(byKey(plan.groups, 'subdir:example.de/foo/bar')).toMatchObject({
      tabIds: [1, 2],
      title: 'Example • Bar',
    });
    expect(byKey(plan.groups, 'subdir:example.de/foo')).toMatchObject({
      tabIds: [3, 4],
      title: 'Example • Foo',
    });
    expect(plan.groups).toHaveLength(2);
    expect(plan.ungroupedTabIds).toEqual([]);
  });

  it('leaves a single parent tab ungrouped when a deepest split consumes its siblings', () => {
    const tabs = makeTabs([
      'https://example.de/foo/bar/1',
      'https://example.de/foo/bar/2',
      'https://example.de/foo/only-one',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(byKey(plan.groups, 'subdir:example.de/foo/bar')).toMatchObject({
      tabIds: [1, 2],
      title: 'Example • Foo',
    });
    expect(plan.groups).toHaveLength(1);
    expect(plan.ungroupedTabIds).toEqual([3]);

    const last = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: { subdirectory: '{domain}{sep}{path:last}', separator: ' • ' },
    });
    expect(byKey(last.groups, 'subdir:example.de/foo/bar')).toMatchObject({
      tabIds: [1, 2],
      title: 'Example • Bar',
    });
  });

  it('normalizes trailing slashes, query strings, and fragments', () => {
    expect(extractPathSegments('/foo/bar/')).toEqual(['foo', 'bar']);

    const tabs = makeTabs([
      'https://example.de/Foo/Bar/?q=1',
      'https://example.de/foo/bar#section',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });

    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'subdir:example.de/foo/bar',
      tabIds: [1, 2],
      title: 'Example • Foo',
      pathSegment: 'Foo',
    });
  });

  it('decodes percent-encoded path segments for display while keeping raw canonical keys', () => {
    expect(extractPathSegments('/my%20docs/A%2FB/')).toEqual(['my%20docs', 'a%2fb']);

    const spaces = planSubdirectoryGroups(
      makeTabs(['https://example.com/my%20docs/1', 'https://example.com/my%20docs/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(spaces.groups).toHaveLength(1);
    expect(spaces.groups[0]).toMatchObject({
      groupKey: 'subdir:example.com/my%20docs',
      title: 'Example • My docs',
      pathSegment: 'My docs',
    });

    const malformed = planSubdirectoryGroups(
      makeTabs(['https://example.com/100%ZZ/1', 'https://example.com/100%ZZ/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(malformed.groups).toHaveLength(1);
    expect(malformed.groups[0]).toMatchObject({
      groupKey: 'subdir:example.com/100%zz',
      title: 'Example • 100%zz',
      pathSegment: '100%zz',
    });
  });

  it('preserves encoded slashes in canonical keys while decoding them for display', () => {
    const plan = planSubdirectoryGroups(
      makeTabs(['https://example.com/foo/a%2Fb/1', 'https://example.com/foo/a%2Fb/2']),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(plan.groups).toHaveLength(1);
    expect(plan.groups[0]).toMatchObject({
      groupKey: 'subdir:example.com/foo/a%2fb',
      title: 'Example • Foo',
      pathSegment: 'Foo',
    });
  });

  it('supports respectSubdomains true and false', () => {
    const urls = [
      'https://foo.example.de',
      'https://foo.example.de/',
      'https://bar.example.de',
      'https://bar.example.de/',
    ];

    const separated = planSubdirectoryGroups(makeTabs(urls), {
      minTabsPerGroup: 2,
      respectSubdomains: true,
    });
    expect(separated.groups).toHaveLength(2);
    expect(byKey(separated.groups, 'subdir:foo.example.de')).toMatchObject({ tabIds: [1, 2] });
    expect(byKey(separated.groups, 'subdir:bar.example.de')).toMatchObject({ tabIds: [3, 4] });

    const merged = planSubdirectoryGroups(makeTabs(urls), {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });
    expect(merged.groups).toHaveLength(1);
    expect(byKey(merged.groups, 'subdir:example.de')).toMatchObject({
      tabIds: [1, 2, 3, 4],
      title: 'Example',
    });
  });

  it('respects minTabsPerGroup, pinned tabs, ineligible URLs, and custom templates', () => {
    const tabs = makeTabs(
      [
        'https://example.de/foo',
        'https://example.de/foo/bar',
        'https://example.de/foo/baz',
        'https://asd.com/a',
        'https://asd.com/b',
        'chrome://extensions',
      ],
      { 1: true },
    );
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
    });
    expect(plan.groups.map((group) => group.groupKey)).toEqual(['subdir:example.de/foo']);
    expect(byKey(plan.groups, 'subdir:example.de/foo')).toMatchObject({ tabIds: [2, 3] });
    expect(plan.ungroupedTabIds).toEqual([1, 4, 5, 6]);

    const custom = planSubdirectoryGroups(
      makeTabs(['https://example.de/foo', 'https://example.de/foo/bar']),
      {
        minTabsPerGroup: 2,
        respectSubdomains: false,
        naming: {
          subdirectory: '{domain}.{tld}{sep}{pathSegment} ({count})',
          separator: ' / ',
        },
      },
    );
    expect(custom.groups[0]?.title).toBe('Example.de / Foo (2)');
  });

  it('disambiguates colliding subdomains when respectSubdomains is true', () => {
    const plan = planSubdirectoryGroups(
      makeTabs([
        'https://docs.google.com/a/1',
        'https://docs.google.com/a/2',
        'https://mail.google.com/b/1',
        'https://mail.google.com/b/2',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: true },
    );
    expect(byKey(plan.groups, 'subdir:docs.google.com/a')?.title).toBe('docs.Google • A');
    expect(byKey(plan.groups, 'subdir:mail.google.com/b')?.title).toBe('mail.Google • B');

    const merged = planSubdirectoryGroups(
      makeTabs([
        'https://docs.google.com/a/1',
        'https://docs.google.com/a/2',
        'https://mail.google.com/a/3',
        'https://mail.google.com/a/4',
      ]),
      { minTabsPerGroup: 2, respectSubdomains: false },
    );
    expect(byKey(merged.groups, 'subdir:google.com/a')?.title).toBe('Google • A');
  });

  it('disambiguates same-window TLD collisions', () => {
    const tabs = makeTabs([
      'https://example.com/foo',
      'https://example.com/foo/bar',
      'https://example.de/foo',
      'https://example.de/foo/bar',
      'https://asd.com',
      'https://asd.com',
    ]);
    const plan = planSubdirectoryGroups(tabs, {
      minTabsPerGroup: 2,
      respectSubdomains: false,
      naming: { subdirectory: '{domain}{sep}{pathSegment}', separator: ' • ' },
    });
    expect(byKey(plan.groups, 'subdir:example.com/foo')?.title).toBe('Example.com • Foo');
    expect(byKey(plan.groups, 'subdir:example.de/foo')?.title).toBe('Example.de • Foo');
    expect(byKey(plan.groups, 'subdir:asd.com')?.title).toBe('Asd');
  });
});
