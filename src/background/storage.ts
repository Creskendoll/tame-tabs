import { normalizeSettings, validateSettingsPatch } from '../shared/settings';
import type { ExtensionSettings } from '../shared/types';

export { normalizeSettings };

export const SETTINGS_KEY = 'tt_settings';
export const MANAGED_GROUPS_KEY = 'tt_managed_groups';

export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

const serializeMutation = createSerialQueue();

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

export async function updateSettingsWithPrevious(patch: Partial<ExtensionSettings>): Promise<{
  previous: ExtensionSettings;
  next: ExtensionSettings;
}> {
  const validated = validateSettingsPatch(patch);
  return serializeMutation(async () => {
    const previous = await getSettings();
    const next = normalizeSettings({
      ...previous,
      ...validated,
      naming: { ...previous.naming, ...(validated.naming ?? {}) },
      ai: { ...previous.ai, ...(validated.ai ?? {}) },
    });
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
    return { previous, next };
  });
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const { next } = await updateSettingsWithPrevious(patch);
  return next;
}
