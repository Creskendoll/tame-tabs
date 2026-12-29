import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getSettings,
  normalizeSettings,
  SETTINGS_KEY,
  updateSettings,
  updateSettingsWithPrevious,
} from '../../src/background/storage';
import { BUILTIN_CATEGORIES, DEFAULT_SETTINGS } from '../../src/shared/types';

let store: Record<string, unknown>;
let failNextSet: boolean;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

beforeEach(() => {
  store = {};
  failNextSet = false;
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: vi.fn<(key: string | string[]) => Promise<Record<string, unknown>>>(async (key) => {
          await delay(5);
          const keys = Array.isArray(key) ? key : [key];
          const result: Record<string, unknown> = {};
          for (const item of keys) {
            if (item in store) result[item] = structuredClone(store[item]);
          }
          return result;
        }),
        set: vi.fn<(values: Record<string, unknown>) => Promise<void>>(async (values) => {
          await delay(5);
          if (failNextSet) {
            failNextSet = false;
            throw new Error('write failed');
          }
          for (const [key, value] of Object.entries(values)) {
            store[key] = structuredClone(value);
          }
        }),
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('serialized settings storage', () => {
  it('preserves both fields when concurrent updates are dispatched', async () => {
    const [first, second] = await Promise.all([
      updateSettings({ autoGrouping: true }),
      updateSettings({ autoPreventDuplicates: true }),
    ]);

    expect(first.autoGrouping).toBe(true);
    expect(second.autoGrouping).toBe(true);
    expect(second.autoPreventDuplicates).toBe(true);

    const persisted = await getSettings();
    expect(persisted.autoGrouping).toBe(true);
    expect(persisted.autoPreventDuplicates).toBe(true);
    expect((store[SETTINGS_KEY] as { autoGrouping: boolean }).autoGrouping).toBe(true);
    expect((store[SETTINGS_KEY] as { autoPreventDuplicates: boolean }).autoPreventDuplicates).toBe(
      true,
    );
  });

  it('computes previous and next atomically inside the serialized queue', async () => {
    const [first, second] = await Promise.all([
      updateSettingsWithPrevious({ autoGrouping: true }),
      updateSettingsWithPrevious({ autoPreventDuplicates: true }),
    ]);

    expect(first.previous).toMatchObject({
      autoGrouping: false,
      autoPreventDuplicates: false,
    });
    expect(first.next).toMatchObject({ autoGrouping: true, autoPreventDuplicates: false });
    expect(second.previous).toMatchObject({ autoGrouping: true, autoPreventDuplicates: false });
    expect(second.next).toMatchObject({ autoGrouping: true, autoPreventDuplicates: true });
  });

  it('merges nested naming and ai patches concurrently without losing writes', async () => {
    await Promise.all([
      updateSettings({ naming: { ...DEFAULT_SETTINGS.naming, domain: '{domain}.{tld}' } }),
      updateSettings({ ai: { enabled: true } }),
    ]);

    const persisted = await getSettings();
    expect(persisted.naming.domain).toBe('{domain}.{tld}');
    expect(persisted.naming.separator).toBe(' • ');
    expect(persisted.ai.enabled).toBe(true);
  });

  it('rejects invalid patches without writing and keeps the queue alive after a failed write', async () => {
    await expect(
      updateSettings({ strategy: 'invalid' } as unknown as Partial<typeof DEFAULT_SETTINGS>),
    ).rejects.toThrow(RangeError);
    expect(store[SETTINGS_KEY]).toBeUndefined();

    failNextSet = true;
    await expect(updateSettings({ autoGrouping: true })).rejects.toThrow('write failed');

    const recovered = await updateSettings({ minTabsPerGroup: 3 });
    expect(recovered.minTabsPerGroup).toBe(3);
    expect(recovered.autoGrouping).toBe(false);
    await expect(updateSettings({ minTabsPerGroup: 1 })).rejects.toThrow(RangeError);
    expect((store[SETTINGS_KEY] as { minTabsPerGroup: number }).minTabsPerGroup).toBe(3);
  });

  it('re-exports normalizeSettings and restores built-in categories when reading corrupted storage', async () => {
    expect(normalizeSettings({ theme: 'playful' }).theme).toBe('light');
    store[SETTINGS_KEY] = { strategy: 'domain', categories: [], domainRules: 'corrupted' };
    const settings = await getSettings();
    expect(settings.strategy).toBe('domain');
    expect(settings.categories.map((category) => category.id)).toEqual(
      BUILTIN_CATEGORIES.map((category) => category.id),
    );
    expect(settings.domainRules).toEqual([]);
  });
});
