import { normalizeSettings, validateSettingsPatch } from '../shared/settings';
import type { ExtensionSettings } from '../shared/types';

export { normalizeSettings };

export const SETTINGS_KEY = 'tt_settings';
export const MANAGED_GROUPS_KEY = 'tt_managed_groups';

let mutationQueue: Promise<unknown> = Promise.resolve();

function serializeMutation<T>(task: () => Promise<T>): Promise<T> {
  const run = mutationQueue.then(task, task);
  mutationQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const validated = validateSettingsPatch(patch);
  return serializeMutation(async () => {
    const current = await getSettings();
    const next = normalizeSettings({
      ...current,
      ...validated,
      naming: { ...current.naming, ...(validated.naming ?? {}) },
      ai: { ...current.ai, ...(validated.ai ?? {}) },
    });
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
    return next;
  });
}
