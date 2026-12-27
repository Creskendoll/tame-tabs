import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API_BASE = 'https://chromewebstore.googleapis.com';

export interface PublishConfig {
  accessToken: string;
  publisherId: string;
  itemId: string;
}

export interface PublishOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  pollIntervalMs?: number;
  maxPollAttempts?: number;
}

export function resolvePublishConfig(
  env: Record<string, string | undefined> = process.env,
): PublishConfig {
  const accessToken = env.CWS_ACCESS_TOKEN?.trim();
  const publisherId = env.CWS_PUBLISHER_ID?.trim();
  const itemId = env.CWS_ITEM_ID?.trim();

  if (!accessToken) throw new Error('Missing required environment variable: CWS_ACCESS_TOKEN');
  if (!publisherId) throw new Error('Missing required environment variable: CWS_PUBLISHER_ID');
  if (!itemId) throw new Error('Missing required environment variable: CWS_ITEM_ID');

  return { accessToken, publisherId, itemId };
}

export function sanitizeErrorMessage(message: string, accessToken?: string): string {
  let sanitized = message.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
  if (accessToken) sanitized = sanitized.split(accessToken).join('[REDACTED]');
  return sanitized;
}

async function readErrorBody(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 500);
  } catch {
    return '';
  }
}

async function assertOk(response: Response, label: string, accessToken: string): Promise<void> {
  if (response.ok) return;
  const body = await readErrorBody(response);
  const details = body ? `: ${sanitizeErrorMessage(body, accessToken)}` : '';
  throw new Error(`${label} failed with HTTP ${response.status}${details}`);
}

async function readJson<T>(response: Response, label: string, accessToken: string): Promise<T> {
  await assertOk(response, label, accessToken);
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error(`${label} returned invalid JSON`);
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function publishToChromeWebStore(
  zipPath: string,
  config: PublishConfig,
  options: PublishOptions = {},
): Promise<void> {
  const fetchImpl = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const pollIntervalMs = options.pollIntervalMs ?? 5_000;
  const maxPollAttempts = options.maxPollAttempts ?? 12;
  const { accessToken, publisherId, itemId } = config;
  const authHeaders = { Authorization: `Bearer ${accessToken}` };
  const itemPath = `/v2/publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(itemId)}`;

  const zipBytes = new Uint8Array(await readFile(zipPath));
  const uploadResponse = await fetchImpl(`${API_BASE}/upload${itemPath}:upload`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/zip' },
    body: zipBytes,
  });
  const upload = await readJson<{ uploadState?: string }>(
    uploadResponse,
    'Chrome Web Store upload',
    accessToken,
  );

  if (upload.uploadState === 'IN_PROGRESS') {
    let completed = false;
    for (let attempt = 1; attempt <= maxPollAttempts; attempt += 1) {
      if (attempt > 1) await sleep(pollIntervalMs);
      const statusResponse = await fetchImpl(`${API_BASE}${itemPath}:fetchStatus`, {
        method: 'GET',
        headers: authHeaders,
      });
      const status = await readJson<{ lastAsyncUploadState?: string }>(
        statusResponse,
        'Chrome Web Store fetchStatus',
        accessToken,
      );
      if (status.lastAsyncUploadState === 'SUCCEEDED') {
        completed = true;
        break;
      }
      if (status.lastAsyncUploadState === 'FAILED') {
        throw new Error('Chrome Web Store upload failed: lastAsyncUploadState=FAILED');
      }
    }
    if (!completed) {
      throw new Error(
        `Chrome Web Store upload timed out after ${maxPollAttempts} fetchStatus attempts`,
      );
    }
  } else if (upload.uploadState !== 'SUCCEEDED') {
    throw new Error(
      `Chrome Web Store upload failed: unexpected uploadState "${String(upload.uploadState)}"`,
    );
  }

  const publishResponse = await fetchImpl(`${API_BASE}${itemPath}:publish`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }),
  });
  await assertOk(publishResponse, 'Chrome Web Store publish', accessToken);
}

async function main(): Promise<void> {
  const zipPath = process.argv[2];
  if (!zipPath) throw new Error('Usage: cws-publish.ts <zipPath>');
  const config = resolvePublishConfig();
  await publishToChromeWebStore(zipPath, config);
  console.log(`Published ${zipPath} to Chrome Web Store item ${config.itemId}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(sanitizeErrorMessage(message, process.env.CWS_ACCESS_TOKEN));
    process.exit(1);
  });
}
