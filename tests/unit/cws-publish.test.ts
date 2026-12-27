import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  publishToChromeWebStore,
  resolvePublishConfig,
  type PublishConfig,
} from '../../scripts/cws-publish';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const CONFIG: PublishConfig = {
  accessToken: 'secret-token-123',
  publisherId: 'publisher-1',
  itemId: 'item-1',
};

async function createZip(content = 'zip-bytes'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'tame-tabs-cws-'));
  tempDirs.push(dir);
  const path = join(dir, 'tame-tabs-v1.0.0.zip');
  await writeFile(path, content, 'utf8');
  return path;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function createFetchStub(
  handler: (url: string, init: RequestInit | undefined, index: number) => Response,
): { calls: Array<{ url: string; init?: RequestInit }>; fetchFn: typeof fetch } {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const index = calls.length;
    calls.push({ url, init });
    return handler(url, init, index);
  };
  return { calls, fetchFn };
}

function header(init: RequestInit | undefined, name: string): string | undefined {
  return (init?.headers as Record<string, string> | undefined)?.[name];
}

describe('resolvePublishConfig', () => {
  it('reads all required environment variables', () => {
    expect(
      resolvePublishConfig({
        CWS_ACCESS_TOKEN: 'secret-token-123',
        CWS_PUBLISHER_ID: 'publisher-1',
        CWS_ITEM_ID: 'item-1',
      }),
    ).toEqual(CONFIG);
  });

  it('fails with a clear message for each missing variable without exposing secrets', () => {
    const complete = {
      CWS_ACCESS_TOKEN: 'secret-token-123',
      CWS_PUBLISHER_ID: 'publisher-1',
      CWS_ITEM_ID: 'item-1',
    };
    for (const key of ['CWS_ACCESS_TOKEN', 'CWS_PUBLISHER_ID', 'CWS_ITEM_ID'] as const) {
      const env: Record<string, string | undefined> = { ...complete, [key]: undefined };
      expect(() => resolvePublishConfig(env)).toThrow(
        `Missing required environment variable: ${key}`,
      );
      expect(() => resolvePublishConfig(env)).not.toThrow(/secret-token-123/);
    }
  });
});

describe('publishToChromeWebStore', () => {
  it('publishes directly after an immediate SUCCEEDED upload', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub((_url, _init, index) =>
      index === 0
        ? jsonResponse({ uploadState: 'SUCCEEDED' })
        : jsonResponse({ state: 'SUCCEEDED' }),
    );

    await publishToChromeWebStore(zipPath, CONFIG, { fetch: fetchFn });

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe(
      'https://chromewebstore.googleapis.com/upload/v2/publishers/publisher-1/items/item-1:upload',
    );
    expect(calls[0].init?.method).toBe('POST');
    expect(header(calls[0].init, 'Authorization')).toBe('Bearer secret-token-123');
    expect(header(calls[0].init, 'Content-Type')).toBe('application/zip');
    expect(new TextDecoder().decode(calls[0].init?.body as Uint8Array)).toBe('zip-bytes');

    expect(calls[1].url).toBe(
      'https://chromewebstore.googleapis.com/v2/publishers/publisher-1/items/item-1:publish',
    );
    expect(calls[1].init?.method).toBe('POST');
    expect(header(calls[1].init, 'Authorization')).toBe('Bearer secret-token-123');
    expect(header(calls[1].init, 'Content-Type')).toBe('application/json');
    expect(calls[1].init?.body).toBe('{"publishType":"DEFAULT_PUBLISH"}');
  });

  it('polls fetchStatus until the async upload succeeds, then publishes', async () => {
    const zipPath = await createZip();
    const sleeps: number[] = [];
    const { calls, fetchFn } = createFetchStub((_url, _init, index) => {
      if (index === 0) return jsonResponse({ uploadState: 'IN_PROGRESS' });
      if (index === 1) return jsonResponse({ lastAsyncUploadState: 'IN_PROGRESS' });
      if (index === 2) return jsonResponse({ lastAsyncUploadState: 'SUCCEEDED' });
      return jsonResponse({ state: 'SUCCEEDED' });
    });

    await publishToChromeWebStore(zipPath, CONFIG, {
      fetch: fetchFn,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      pollIntervalMs: 10,
      maxPollAttempts: 5,
    });

    expect(calls.map((call) => call.url)).toEqual([
      'https://chromewebstore.googleapis.com/upload/v2/publishers/publisher-1/items/item-1:upload',
      'https://chromewebstore.googleapis.com/v2/publishers/publisher-1/items/item-1:fetchStatus',
      'https://chromewebstore.googleapis.com/v2/publishers/publisher-1/items/item-1:fetchStatus',
      'https://chromewebstore.googleapis.com/v2/publishers/publisher-1/items/item-1:publish',
    ]);
    expect(calls[1].init?.method).toBe('GET');
    expect(calls[2].init?.method).toBe('GET');
    expect(header(calls[1].init, 'Authorization')).toBe('Bearer secret-token-123');
    expect(sleeps).toEqual([10]);
  });

  it('fails without publishing when the async upload state is FAILED', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub((_url, _init, index) =>
      index === 0
        ? jsonResponse({ uploadState: 'IN_PROGRESS' })
        : jsonResponse({ lastAsyncUploadState: 'FAILED' }),
    );

    await expect(publishToChromeWebStore(zipPath, CONFIG, { fetch: fetchFn })).rejects.toThrow(
      /lastAsyncUploadState=FAILED/,
    );
    expect(calls).toHaveLength(2);
    expect(calls.some((call) => call.url.endsWith(':publish'))).toBe(false);
  });

  it('fails without publishing when the upload state is FAILED', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub(() => jsonResponse({ uploadState: 'FAILED' }));

    await expect(publishToChromeWebStore(zipPath, CONFIG, { fetch: fetchFn })).rejects.toThrow(
      /uploadState "FAILED"/,
    );
    expect(calls).toHaveLength(1);
  });

  it('fails without publishing when polling times out', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub((_url, _init, index) =>
      index === 0
        ? jsonResponse({ uploadState: 'IN_PROGRESS' })
        : jsonResponse({ lastAsyncUploadState: 'IN_PROGRESS' }),
    );

    await expect(
      publishToChromeWebStore(zipPath, CONFIG, {
        fetch: fetchFn,
        sleep: async () => {},
        maxPollAttempts: 3,
      }),
    ).rejects.toThrow(/timed out after 3 fetchStatus attempts/);
    expect(calls).toHaveLength(4);
    expect(calls.some((call) => call.url.endsWith(':publish'))).toBe(false);
  });

  it('fails with a sanitized error on non-2xx upload responses', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub(
      () =>
        new Response('{"error":{"message":"Invalid Bearer secret-token-123"}}', { status: 401 }),
    );

    let error: Error | undefined;
    try {
      await publishToChromeWebStore(zipPath, CONFIG, { fetch: fetchFn });
    } catch (caught) {
      error = caught as Error;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toContain('Chrome Web Store upload failed with HTTP 401');
    expect(error?.message).toContain('[REDACTED]');
    expect(error?.message).not.toContain('secret-token-123');
    expect(calls).toHaveLength(1);
  });

  it('fails with a sanitized error on non-2xx fetchStatus responses', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub((_url, _init, index) =>
      index === 0
        ? jsonResponse({ uploadState: 'IN_PROGRESS' })
        : new Response('Backend unavailable', { status: 503 }),
    );

    await expect(publishToChromeWebStore(zipPath, CONFIG, { fetch: fetchFn })).rejects.toThrow(
      /fetchStatus failed with HTTP 503/,
    );
    expect(calls.some((call) => call.url.endsWith(':publish'))).toBe(false);
  });

  it('fails with a sanitized error on non-2xx publish responses', async () => {
    const zipPath = await createZip();
    const { calls, fetchFn } = createFetchStub((_url, _init, index) =>
      index === 0
        ? jsonResponse({ uploadState: 'SUCCEEDED' })
        : new Response('Forbidden', { status: 403 }),
    );

    await expect(publishToChromeWebStore(zipPath, CONFIG, { fetch: fetchFn })).rejects.toThrow(
      /publish failed with HTTP 403/,
    );
    expect(calls).toHaveLength(2);
  });
});
