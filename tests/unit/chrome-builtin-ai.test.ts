import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_UNAVAILABLE_REASON,
  ChromeBuiltinAiProvider,
} from '../../src/background/ai/chromeBuiltin';

const CATEGORIES = [
  { id: 'development', label: 'Development' },
  { id: 'news', label: 'News' },
  { id: 'finance', label: 'Finance' },
];

type DownloadOptions = { monitor?: (monitor: EventTarget) => void; signal?: AbortSignal };
type FakeSession = {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void | Promise<void>;
};
type CreateMock = (options?: DownloadOptions) => Promise<FakeSession>;
type PromptMock = (input: string) => Promise<string>;

function progressEvent(loaded: number, total?: number): Event {
  const event = new Event('downloadprogress');
  Object.assign(event, total === undefined ? { loaded } : { loaded, total });
  return event;
}

function languageModelGlobal(statics: {
  availability?: () => Promise<string>;
  create?: CreateMock;
}): unknown {
  return Object.assign(function LanguageModel() {}, statics);
}

function stubAiGlobals(value: { LanguageModel?: unknown; ai?: { languageModel?: unknown } }) {
  vi.stubGlobal('LanguageModel', value.LanguageModel);
  vi.stubGlobal('ai', value.ai);
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ChromeBuiltinAiProvider.getAvailability', () => {
  it('reports unavailable with a reason when LanguageModel is missing', async () => {
    stubAiGlobals({});
    const provider = new ChromeBuiltinAiProvider();
    const status = await provider.getAvailability();
    expect(status).toEqual({ state: 'unavailable', reason: AI_UNAVAILABLE_REASON });
    expect(status.reason).toContain('Chrome Built-in AI');
    expect(status.reason).toContain('Chrome version');
    expect(status.reason).toContain('hardware');
    expect(status.reason).toContain('flags');
  });

  it.each([
    ['available', 'available'],
    ['readily', 'available'],
    ['downloadable', 'downloadable'],
    ['after-download', 'downloadable'],
    ['downloading', 'downloading'],
    ['unavailable', 'unavailable'],
    ['no', 'unavailable'],
  ])('maps %s to %s', async (raw, expected) => {
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        availability: vi.fn<() => Promise<string>>(async () => raw),
      }),
    });
    const status = await new ChromeBuiltinAiProvider().getAvailability();
    expect(status.state).toBe(expected);
    expect(status.reason ?? null).toBe(expected === 'unavailable' ? AI_UNAVAILABLE_REASON : null);
  });

  it('accepts a function-valued LanguageModel global with static availability/create', async () => {
    const create = vi.fn<CreateMock>(async () => ({
      prompt: vi.fn<PromptMock>(async () => 'news'),
      destroy: vi.fn<() => void>(),
    }));
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        availability: vi.fn<() => Promise<string>>(async () => 'available'),
        create,
      }),
    });
    expect(typeof (globalThis as { LanguageModel?: unknown }).LanguageModel).toBe('function');
    const provider = new ChromeBuiltinAiProvider();
    await expect(provider.getAvailability()).resolves.toEqual({ state: 'available' });
    await expect(
      provider.classify({ domain: 'example.com', title: 'Story', categories: CATEGORIES }),
    ).resolves.toBe('news');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('falls back to legacy object-valued globalThis.ai.languageModel', async () => {
    stubAiGlobals({
      ai: {
        languageModel: {
          availability: vi.fn<() => Promise<string>>(async () => 'readily'),
        },
      },
    });
    const status = await new ChromeBuiltinAiProvider().getAvailability();
    expect(status).toEqual({ state: 'available' });
  });

  it('never throws when availability probing rejects', async () => {
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        availability: vi.fn<() => Promise<string>>(async () => {
          throw new Error('probe failed');
        }),
      }),
    });
    const status = await new ChromeBuiltinAiProvider().getAvailability();
    expect(status).toEqual({ state: 'unavailable', reason: AI_UNAVAILABLE_REASON });
  });
});

describe('ChromeBuiltinAiProvider.ensureModelReady', () => {
  it('receives the browser monitor through the callback and reports clamped 0..1 progress', async () => {
    const destroy = vi.fn<() => void>();
    const fakeMonitor = new EventTarget();
    let monitorCallback: DownloadOptions['monitor'];
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        availability: vi.fn<() => Promise<string>>(async () => 'downloadable'),
        create: vi.fn<CreateMock>(async (options) => {
          monitorCallback = options?.monitor;
          expect(options?.monitor).toBeTypeOf('function');
          expect(options?.signal).toBeInstanceOf(AbortSignal);
          options?.monitor?.(fakeMonitor);
          fakeMonitor.dispatchEvent(progressEvent(25, 100));
          fakeMonitor.dispatchEvent(progressEvent(0.5));
          fakeMonitor.dispatchEvent(progressEvent(3, 1));
          return { prompt: vi.fn<PromptMock>(async () => 'none'), destroy };
        }),
      }),
    });
    const progress: number[] = [];
    await new ChromeBuiltinAiProvider().ensureModelReady(
      (value) => progress.push(value),
      new AbortController().signal,
    );
    expect(monitorCallback).toBeTypeOf('function');
    expect(progress).toEqual([0.25, 0.5, 1]);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('cancels through AbortSignal and does not leak a temporary session', async () => {
    const controller = new AbortController();
    const destroy = vi.fn<() => void>();
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        availability: vi.fn<() => Promise<string>>(async () => 'downloadable'),
        create: vi.fn<CreateMock>(
          (options) =>
            new Promise((resolve) => {
              options?.monitor?.(new EventTarget());
              options?.signal?.addEventListener('abort', () => {
                resolve({ prompt: vi.fn<PromptMock>(async () => 'none'), destroy });
              });
            }),
        ),
      }),
    });
    const pending = new ChromeBuiltinAiProvider().ensureModelReady(
      vi.fn<(progress: number) => void>(),
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    // Flush the late-resolving create promise so its temporary session is destroyed.
    await Promise.resolve();
    await Promise.resolve();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('rejects immediately when the signal is already aborted', async () => {
    const create = vi.fn<CreateMock>();
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        availability: vi.fn<() => Promise<string>>(async () => 'downloadable'),
        create,
      }),
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      new ChromeBuiltinAiProvider().ensureModelReady(
        vi.fn<(progress: number) => void>(),
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(create).not.toHaveBeenCalled();
  });
});

describe('ChromeBuiltinAiProvider.classify', () => {
  it('returns a valid category ID from raw, quoted, and JSON-ish output', async () => {
    const destroy = vi.fn<() => void>();
    const prompt = vi.fn<PromptMock>(async () => '  "development"  ');
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        create: vi.fn<CreateMock>(async () => ({ prompt, destroy })),
      }),
    });
    const provider = new ChromeBuiltinAiProvider();
    await expect(
      provider.classify({ domain: 'example.com', title: 'Code', categories: CATEGORIES }),
    ).resolves.toBe('development');
    const sentPrompt = prompt.mock.calls[0]![0];
    expect(sentPrompt).toContain('- development: Development');
    expect(sentPrompt).toContain('- news: News');
    expect(sentPrompt).toContain('"none"');
    expect(destroy).toHaveBeenCalledTimes(1);

    prompt.mockResolvedValueOnce('{"categoryId":"news"}');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Story', categories: CATEGORIES }),
    ).resolves.toBe('news');

    prompt.mockResolvedValueOnce('{"category":"finance"}');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Bank', categories: CATEGORIES }),
    ).resolves.toBe('finance');
  });

  it('returns null for "none" and hallucinated category IDs', async () => {
    const prompt = vi.fn<PromptMock>(async () => 'none');
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        create: vi.fn<CreateMock>(async () => ({ prompt, destroy: vi.fn<() => void>() })),
      }),
    });
    const provider = new ChromeBuiltinAiProvider();
    await expect(
      provider.classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES }),
    ).resolves.toBeNull();

    prompt.mockResolvedValueOnce('crypto-trading');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES }),
    ).resolves.toBeNull();

    prompt.mockResolvedValueOnce('{"categoryId":"made-up"}');
    await expect(
      provider.classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES }),
    ).resolves.toBeNull();
  });

  it('propagates transient prompt errors and still destroys the session', async () => {
    const destroy = vi.fn<() => void>();
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        create: vi.fn<CreateMock>(async () => ({
          prompt: vi.fn<PromptMock>(async () => {
            throw new Error('model crashed');
          }),
          destroy,
        })),
      }),
    });
    await expect(
      new ChromeBuiltinAiProvider().classify({
        domain: 'example.com',
        title: 'Random',
        categories: CATEGORIES,
      }),
    ).rejects.toThrow('model crashed');
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('propagates transient session creation errors', async () => {
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        create: vi.fn<CreateMock>(async () => {
          throw new Error('create failed');
        }),
      }),
    });
    await expect(
      new ChromeBuiltinAiProvider().classify({
        domain: 'example.com',
        title: 'Random',
        categories: CATEGORIES,
      }),
    ).rejects.toThrow('create failed');
  });

  it('times out a hung session.prompt and destroys the session', async () => {
    const destroy = vi.fn<() => void>();
    stubAiGlobals({
      LanguageModel: languageModelGlobal({
        create: vi.fn<CreateMock>(async () => ({
          prompt: vi.fn<PromptMock>(() => new Promise<string>(() => undefined)),
          destroy,
        })),
      }),
    });
    await expect(
      new ChromeBuiltinAiProvider().classify(
        { domain: 'example.com', title: 'Random', categories: CATEGORIES },
        { timeoutMs: 10 },
      ),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('times out a hung create call and destroys the late-resolving session', async () => {
    vi.useFakeTimers();
    try {
      const destroy = vi.fn<() => void>();
      let resolveCreate: ((session: FakeSession) => void) | undefined;
      stubAiGlobals({
        LanguageModel: languageModelGlobal({
          create: vi.fn<CreateMock>(
            () =>
              new Promise<FakeSession>((resolve) => {
                resolveCreate = resolve;
              }),
          ),
        }),
      });
      const provider = new ChromeBuiltinAiProvider();
      const outcome = provider
        .classify(
          { domain: 'example.com', title: 'Random', categories: CATEGORIES },
          { timeoutMs: 25 },
        )
        .then(
          () => null,
          (error: unknown) => error,
        );

      await vi.advanceTimersByTimeAsync(25);
      await expect(outcome).resolves.toMatchObject({ name: 'TimeoutError' });

      resolveCreate?.({
        prompt: vi.fn<PromptMock>(async () => 'news'),
        destroy,
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(destroy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves the api receiver binding when calling create', async () => {
    const destroy = vi.fn<() => void>();
    const api: { create?: (options?: DownloadOptions) => Promise<FakeSession> } = {};
    api.create = async function (this: unknown): Promise<FakeSession> {
      if (this !== api) throw new TypeError('Illegal invocation');
      return { prompt: vi.fn<PromptMock>(async () => 'news'), destroy };
    };
    stubAiGlobals({ LanguageModel: api });
    await expect(
      new ChromeBuiltinAiProvider().classify({
        domain: 'example.com',
        title: 'Story',
        categories: CATEGORIES,
      }),
    ).resolves.toBe('news');
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('enforces a default 10 second timeout when no timeout is provided', async () => {
    vi.useFakeTimers();
    try {
      stubAiGlobals({
        LanguageModel: languageModelGlobal({
          create: vi.fn<CreateMock>(async () => ({
            prompt: vi.fn<PromptMock>(() => new Promise<string>(() => undefined)),
            destroy: vi.fn<() => void>(),
          })),
        }),
      });
      const outcome = new ChromeBuiltinAiProvider()
        .classify({ domain: 'example.com', title: 'Random', categories: CATEGORIES })
        .then(
          () => null,
          (error: unknown) => error,
        );
      let settled = false;
      void outcome.then(() => {
        settled = true;
      });

      await vi.advanceTimersByTimeAsync(9_999);
      await Promise.resolve();
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      await expect(outcome).resolves.toMatchObject({ name: 'TimeoutError' });
    } finally {
      vi.useRealTimers();
    }
  });
});
