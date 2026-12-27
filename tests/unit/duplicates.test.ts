import { describe, expect, it } from 'vitest';
import {
  buildFragmentTargetUrl,
  findDuplicateMatch,
  getDuplicateUrlKey,
  getNormalizedFragment,
  planDeduplication,
  type DuplicateTab,
} from '../../src/shared/duplicates';

describe('duplicate URL identity', () => {
  it('keeps query strings distinct and strips fragments', () => {
    expect(getDuplicateUrlKey('https://foo.com/bar?baz=1')).toBe('https://foo.com/bar?baz=1');
    expect(getDuplicateUrlKey('https://foo.com/bar?baz=2')).toBe('https://foo.com/bar?baz=2');
    expect(getDuplicateUrlKey('https://foo.com/bar?baz=1#section')).toBe(
      'https://foo.com/bar?baz=1',
    );
    expect(getDuplicateUrlKey('https://foo.com/bar?baz=1#section')).toBe(
      getDuplicateUrlKey('https://foo.com/bar?baz=1'),
    );
  });

  it('accepts non-HTTP(S) URLs and ignores blank/new-tab or invalid URLs', () => {
    expect(getDuplicateUrlKey('chrome://extensions')).toBe('chrome://extensions/');
    expect(getDuplicateUrlKey('chrome://extensions/#details')).toBe('chrome://extensions/');
    expect(getDuplicateUrlKey('file:///tmp/page.html')).toBe('file:///tmp/page.html');
    expect(getDuplicateUrlKey('file:///tmp/page.html#section')).toBe('file:///tmp/page.html');
    expect(getDuplicateUrlKey('chrome-extension://abc123/src/options/index.html#strategy')).toBe(
      'chrome-extension://abc123/src/options/index.html',
    );
    expect(getDuplicateUrlKey('chrome://newtab')).toBeNull();
    expect(getDuplicateUrlKey('chrome://new-tab-page/')).toBeNull();
    expect(getDuplicateUrlKey('edge://newtab/')).toBeNull();
    expect(getDuplicateUrlKey('about:blank')).toBeNull();
    expect(getDuplicateUrlKey('about:newtab')).toBeNull();
    expect(getDuplicateUrlKey('')).toBeNull();
    expect(getDuplicateUrlKey(undefined)).toBeNull();
    expect(getDuplicateUrlKey(null)).toBeNull();
    expect(getDuplicateUrlKey('not a url')).toBeNull();
  });

  it('normalizes fragments and treats bare # as empty', () => {
    expect(getNormalizedFragment('https://foo.com/bar#section')).toBe('#section');
    expect(getNormalizedFragment('https://foo.com/bar#')).toBe('');
    expect(getNormalizedFragment('https://foo.com/bar')).toBe('');
    expect(getNormalizedFragment('not a url')).toBe('');
  });

  it('builds a fragment target URL only when the incoming fragment differs', () => {
    expect(
      buildFragmentTargetUrl('https://foo.com/bar?baz=1', 'https://foo.com/bar?baz=1#section'),
    ).toBe('https://foo.com/bar?baz=1#section');
    expect(
      buildFragmentTargetUrl('https://foo.com/bar?baz=1#intro', 'https://foo.com/bar?baz=1#intro'),
    ).toBeNull();
    expect(
      buildFragmentTargetUrl(
        'https://foo.com/bar?baz=1#intro',
        'https://foo.com/bar?baz=1#section',
      ),
    ).toBe('https://foo.com/bar?baz=1#section');
    expect(
      buildFragmentTargetUrl('https://foo.com/bar?baz=1#intro', 'https://foo.com/bar?baz=1'),
    ).toBeNull();
    expect(
      buildFragmentTargetUrl('https://foo.com/bar?baz=1', 'https://foo.com/bar?baz=1#'),
    ).toBeNull();
    expect(buildFragmentTargetUrl('file:///tmp/page.html', 'file:///tmp/page.html#section')).toBe(
      'file:///tmp/page.html#section',
    );
    expect(buildFragmentTargetUrl('chrome://newtab', 'chrome://newtab#x')).toBeNull();
    expect(buildFragmentTargetUrl('about:blank', 'about:blank#x')).toBeNull();
  });
});

describe('automatic duplicate matching', () => {
  const base: DuplicateTab = {
    id: 2,
    windowId: 20,
    url: 'https://foo.com/bar?baz=1',
    pinned: false,
    incognito: false,
  };

  it('matches different fragments of the same query URL', () => {
    const match = findDuplicateMatch({ ...base, url: 'https://foo.com/bar?baz=1#section' }, [
      { id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' },
      base,
    ]);
    expect(match?.id).toBe(1);
  });

  it('does not match different query strings', () => {
    const match = findDuplicateMatch({ ...base, url: 'https://foo.com/bar?baz=2' }, [
      { id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' },
    ]);
    expect(match).toBeNull();
  });

  it('never closes a pinned navigating tab', () => {
    const match = findDuplicateMatch({ ...base, pinned: true }, [
      { id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' },
    ]);
    expect(match).toBeNull();
  });

  it('prefers pinned, then same window, then lowest id', () => {
    expect(
      findDuplicateMatch(base, [
        { id: 1, windowId: 20, url: 'https://foo.com/bar?baz=1' },
        { id: 9, windowId: 10, url: 'https://foo.com/bar?baz=1', pinned: true },
      ])?.id,
    ).toBe(9);
    expect(
      findDuplicateMatch(base, [
        { id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1' },
        { id: 7, windowId: 20, url: 'https://foo.com/bar?baz=1' },
      ])?.id,
    ).toBe(7);
    expect(
      findDuplicateMatch(base, [
        { id: 8, windowId: 10, url: 'https://foo.com/bar?baz=1' },
        { id: 3, windowId: 10, url: 'https://foo.com/bar?baz=1' },
      ])?.id,
    ).toBe(3);
  });

  it('isolates incognito and regular windows', () => {
    const regular = { id: 1, windowId: 10, url: 'https://foo.com/bar?baz=1', incognito: false };
    const incognito = { id: 2, windowId: 20, url: 'https://foo.com/bar?baz=1', incognito: true };
    expect(findDuplicateMatch({ ...base, id: 3 }, [regular])?.id).toBe(1);
    expect(findDuplicateMatch({ ...base, id: 3, incognito: true }, [regular])).toBeNull();
    expect(findDuplicateMatch({ ...base, id: 3 }, [incognito])).toBeNull();
  });

  it('ignores blank/new-tab URLs and self, and matches non-HTTP(S) duplicates', () => {
    expect(
      findDuplicateMatch({ ...base, url: 'chrome://newtab' }, [
        { id: 1, windowId: 10, url: 'chrome://newtab' },
      ]),
    ).toBeNull();
    expect(
      findDuplicateMatch({ ...base, url: 'about:blank' }, [
        { id: 1, windowId: 10, url: 'about:blank' },
      ]),
    ).toBeNull();
    expect(
      findDuplicateMatch({ ...base, url: 'file:///tmp/doc.html#top' }, [
        { id: 1, windowId: 10, url: 'file:///tmp/doc.html' },
      ])?.id,
    ).toBe(1);
    expect(
      findDuplicateMatch(base, [{ id: 2, windowId: 20, url: 'https://foo.com/bar?baz=1' }]),
    ).toBeNull();
  });
});

describe('bulk deduplication planning', () => {
  it('returns nothing when only query strings differ', () => {
    expect(
      planDeduplication(
        [
          { id: 1, windowId: 1, url: 'https://foo.com/bar?baz=1', active: true },
          { id: 2, windowId: 1, url: 'https://foo.com/bar?baz=2' },
        ],
        1,
      ),
    ).toEqual([]);
  });

  it('keeps the active tab in the focused window, then any active tab, then the oldest tab', () => {
    expect(
      planDeduplication(
        [
          { id: 10, windowId: 1, url: 'https://foo.com/bar?x=1', active: true },
          { id: 11, windowId: 1, url: 'https://foo.com/bar?x=1#top' },
          { id: 20, windowId: 2, url: 'https://foo.com/bar?x=1' },
        ],
        1,
      ).sort((a, b) => a - b),
    ).toEqual([11, 20]);

    expect(
      planDeduplication(
        [
          { id: 1, windowId: 1, url: 'https://foo.com/bar' },
          { id: 2, windowId: 2, url: 'https://foo.com/bar' },
          { id: 3, windowId: 3, url: 'https://foo.com/bar', active: true },
          { id: 4, windowId: 4, url: 'https://foo.com/bar', active: true },
        ],
        4,
      ).sort((a, b) => a - b),
    ).toEqual([1, 2, 3]);

    expect(
      planDeduplication(
        [
          { id: 5, windowId: 1, url: 'https://foo.com/bar' },
          { id: 2, windowId: 2, url: 'https://foo.com/bar' },
        ],
        9,
      ).sort((a, b) => a - b),
    ).toEqual([5]);
  });

  it('always keeps pinned tabs and closes all unpinned duplicates', () => {
    expect(
      planDeduplication(
        [
          { id: 1, windowId: 1, url: 'https://foo.com/bar', pinned: true },
          { id: 2, windowId: 1, url: 'https://foo.com/bar', active: true },
          { id: 3, windowId: 2, url: 'https://foo.com/bar' },
        ],
        1,
      ).sort((a, b) => a - b),
    ).toEqual([2, 3]);
  });

  it('isolates incognito buckets, deduplicates non-HTTP(S) URLs, and ignores new-tab pages', () => {
    expect(
      planDeduplication(
        [
          { id: 1, windowId: 1, url: 'https://foo.com/bar', incognito: false },
          { id: 2, windowId: 2, url: 'https://foo.com/bar', incognito: true },
          { id: 3, windowId: 1, url: 'chrome://newtab' },
          { id: 4, windowId: 1, url: 'chrome://newtab' },
          { id: 5, windowId: 1, url: 'about:blank' },
          { id: 6, windowId: 1, url: 'about:blank' },
        ],
        1,
      ),
    ).toEqual([]);

    expect(
      planDeduplication(
        [
          { id: 1, windowId: 1, url: 'file:///tmp/doc.html', active: true },
          { id: 2, windowId: 1, url: 'file:///tmp/doc.html#section' },
          { id: 3, windowId: 1, url: 'chrome://extensions' },
          { id: 4, windowId: 2, url: 'chrome://extensions/' },
        ],
        1,
      ).sort((a, b) => a - b),
    ).toEqual([2, 4]);

    expect(
      planDeduplication(
        [
          { id: 1, windowId: 1, url: 'https://foo.com/bar', incognito: false },
          { id: 2, windowId: 1, url: 'https://foo.com/bar', incognito: false },
          { id: 3, windowId: 2, url: 'https://foo.com/bar', incognito: true },
          { id: 4, windowId: 2, url: 'https://foo.com/bar', incognito: true },
        ],
        1,
      ).sort((a, b) => a - b),
    ).toEqual([2, 4]);
  });
});

describe('pendingUrl resolution', () => {
  it('matches pendingUrl on navigating and candidate tabs', () => {
    const navigating: DuplicateTab = {
      id: 2,
      windowId: 20,
      url: '',
      pendingUrl: 'https://foo.com/bar',
    };
    expect(
      findDuplicateMatch(navigating, [
        { id: 1, windowId: 10, url: '', pendingUrl: 'https://foo.com/bar' },
      ])?.id,
    ).toBe(1);
    expect(
      findDuplicateMatch(navigating, [{ id: 1, windowId: 10, url: 'https://foo.com/bar' }])?.id,
    ).toBe(1);
    expect(
      findDuplicateMatch({ id: 2, windowId: 20, url: 'https://foo.com/bar' }, [
        { id: 1, windowId: 10, url: '', pendingUrl: 'https://foo.com/bar' },
      ])?.id,
    ).toBe(1);
  });

  it('prefers pendingUrl over url', () => {
    expect(
      findDuplicateMatch(
        { id: 2, windowId: 20, url: 'https://old.example/', pendingUrl: 'https://foo.com/bar' },
        [{ id: 1, windowId: 10, url: 'https://foo.com/bar' }],
      )?.id,
    ).toBe(1);
    expect(
      findDuplicateMatch(
        { id: 2, windowId: 20, url: 'https://old.example/', pendingUrl: 'https://foo.com/bar' },
        [{ id: 1, windowId: 10, url: 'https://old.example/' }],
      ),
    ).toBeNull();
  });

  it('deduplicates simultaneous pendingUrl tabs', () => {
    expect(
      planDeduplication(
        [
          {
            id: 1,
            windowId: 10,
            url: '',
            pendingUrl: 'https://foo.com/bar',
            active: true,
          },
          { id: 2, windowId: 10, url: '', pendingUrl: 'https://foo.com/bar' },
        ],
        10,
      ),
    ).toEqual([2]);
    expect(
      planDeduplication(
        [
          { id: 1, windowId: 10, url: 'https://foo.com/bar', active: true },
          { id: 2, windowId: 10, url: '', pendingUrl: 'https://foo.com/bar' },
        ],
        10,
      ),
    ).toEqual([2]);
  });
});
