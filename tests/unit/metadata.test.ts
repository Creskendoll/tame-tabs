import { describe, expect, it, vi } from 'vitest';
import {
  extractPathTokens,
  extractTabSignals,
  sanitizeTabTitle,
} from '../../src/background/metadata';
import { buildTabSignals, classifyTabCategory } from '../../src/shared/categories';

describe('CP4.1 script-free tab signal extractor', () => {
  it('extracts normalized domain, path tokens, and sanitized title from a tab', () => {
    const signals = extractTabSignals({
      url: 'https://docs.example.co.uk/api/v2?token=1#top',
      title: '  API\u0000\tDocs   &   Reference  ',
    });
    expect(signals).toEqual({
      normalizedUrl: 'https://docs.example.co.uk/api/v2',
      hostname: 'docs.example.co.uk',
      registrableDomain: 'example.co.uk',
      domainWithoutSuffix: 'example',
      publicSuffix: 'co.uk',
      subdomain: 'docs',
      pathTokens: ['api', 'v2'],
      title: 'API Docs & Reference',
    });
  });

  it('handles encoded path segments and missing titles', () => {
    expect(
      extractTabSignals({ url: 'https://example.com/my%20page/next', title: undefined }),
    ).toMatchObject({
      pathTokens: ['my page', 'next'],
      title: '',
    });
    expect(extractPathTokens('/a//b/')).toEqual(['a', 'b']);
  });

  it('returns null cleanly for missing, empty, or ineligible URLs', () => {
    const executeScript = vi.fn<() => void>();
    vi.stubGlobal('chrome', { scripting: { executeScript } });

    expect(extractTabSignals(undefined)).toBeNull();
    expect(extractTabSignals(null)).toBeNull();
    expect(extractTabSignals({ url: undefined, title: 'Restricted host' })).toBeNull();
    expect(extractTabSignals({ url: '', title: '' })).toBeNull();
    expect(extractTabSignals({ url: 'chrome://extensions', title: 'Extensions' })).toBeNull();
    expect(extractTabSignals({ url: 'about:blank', title: 'New Tab' })).toBeNull();
    expect(extractTabSignals({ url: 'file:///tmp/index.html', title: 'Local' })).toBeNull();
    expect(
      extractTabSignals({ url: 'chrome-extension://abc/popup.html', title: 'Popup' }),
    ).toBeNull();
    expect(extractTabSignals({ url: 'not a url', title: 'Broken' })).toBeNull();
    expect(executeScript).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});

describe('Tab title bounding and heuristic keyword parity', () => {
  it('caps sanitized titles at 200 characters for 50,000-character page titles', () => {
    const huge = 'a'.repeat(50_000);
    expect(sanitizeTabTitle(huge)).toHaveLength(200);
    expect(sanitizeTabTitle(huge)).toBe('a'.repeat(200));

    const noisy = `${'  Breaking   news  '}${'x '.repeat(25_000)}`;
    const signals = extractTabSignals({ url: 'https://example.org/story', title: noisy });
    expect(signals).not.toBeNull();
    expect(signals!.title.length).toBeLessThanOrEqual(200);
    expect(signals!.title.startsWith('Breaking news x')).toBe(true);
    expect(classifyTabCategory(signals!)).toBe('news');
  });

  it('preserves keyword matching parity for single-word and multi-word heuristics', () => {
    const classify = (url: string, title: string) =>
      classifyTabCategory(buildTabSignals(url, title)!);

    expect(classify('https://github.com/org/repo', 'Repository')).toBe('development');
    expect(classify('https://example.org/latest-news/story', 'Story')).toBe('news');
    expect(classify('https://example.org/deals/cart', 'Shopping deals')).toBe('shopping');
    expect(classify('https://example.org/page', 'Machine learning model')).toBe('ai-tools');
    expect(classify('https://example.org/docs', 'Artificial intelligence news')).toBe('ai-tools');
    expect(classify('https://example.org/page', 'Project roadmap')).toBe('productivity');
    expect(
      classify('https://example.org/newsletter', 'A newsletter about redevelopment'),
    ).toBeNull();
    expect(classify('https://www.paypal.com/activity', 'Payment history')).toBe('finance');
  });
});
