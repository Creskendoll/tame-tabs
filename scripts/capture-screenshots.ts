import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const DIST_PATH = resolve(ROOT, 'dist');
const DOCS_OUTPUT_DIR = resolve(ROOT, 'docs/screenshots');

const SAMPLE_PAGES: Record<string, string> = {
  'https://github.com/org/repo': 'Repository',
  'https://stackoverflow.com/questions/1': 'Programming question',
  'https://gitlab.com/team/app': 'Repository',
  'https://notion.so/workspace': 'Project Board',
  'https://www.figma.com/file/123': 'Design project',
  'https://www.bbc.com/news/world': 'Breaking headlines',
  'https://www.cnn.com/story': 'World news',
  'https://en.wikipedia.org/wiki/Tab': 'Tab - Wikipedia',
};

interface BackgroundResponseShape<T> {
  ok: boolean;
  data?: T;
  error?: { message: string };
}

interface CliOptions {
  mode: 'docs' | 'regression';
  outDir: string;
  locales: string[];
}

function parseArgs(argv: string[]): CliOptions {
  let mode: 'docs' | 'regression' = 'docs';
  let outDir = DOCS_OUTPUT_DIR;
  let locales = ['en-US', 'de'];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--mode') {
      const value = argv[++index];
      if (value !== 'docs' && value !== 'regression') {
        throw new Error(`Unsupported --mode value: ${value ?? '(missing)'}`);
      }
      mode = value;
    } else if (arg === '--out') {
      const value = argv[++index];
      if (!value) throw new Error('--out requires a directory');
      outDir = resolve(ROOT, value);
    } else if (arg === '--locales') {
      const value = argv[++index];
      if (!value) throw new Error('--locales requires a comma-separated list');
      locales = value
        .split(',')
        .map((locale) => locale.trim())
        .filter(Boolean);
      if (locales.length === 0) throw new Error('--locales requires at least one locale');
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { mode, outDir, locales };
}

async function sendMessage<T>(page: Page, request: unknown): Promise<BackgroundResponseShape<T>> {
  return page.evaluate(async (payload) => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    return api.runtime.sendMessage(payload);
  }, request) as Promise<BackgroundResponseShape<T>>;
}

function assertOk(response: BackgroundResponseShape<unknown>, label: string): void {
  if (!response.ok) {
    throw new Error(`${label} failed: ${response.error?.message ?? 'unknown error'}`);
  }
}

async function waitForFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

async function assertNoOverflow(page: Page, label: string, controlSelector: string): Promise<void> {
  const result = await page.evaluate((selector) => {
    const root = document.documentElement;
    const viewportWidth = window.innerWidth;
    const overflow = root.scrollWidth - root.clientWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => {
        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          label: (element.textContent ?? element.getAttribute('aria-label') ?? '').trim(),
          left: rect.left,
          right: rect.right,
        };
      })
      .filter((control) => control.left < -0.5 || control.right > viewportWidth + 0.5);
    return { overflow, viewportWidth, offenders };
  }, controlSelector);

  if (result.overflow > 0) {
    throw new Error(
      `Horizontal overflow (${result.overflow}px) in ${label} at viewport ${result.viewportWidth}px`,
    );
  }
  if (result.offenders.length > 0) {
    const details = result.offenders
      .map(
        (control) => `"${control.label}" [${control.left.toFixed(1)}, ${control.right.toFixed(1)}]`,
      )
      .join(', ');
    throw new Error(
      `Clipped controls in ${label} at viewport ${result.viewportWidth}px: ${details}`,
    );
  }
}

async function captureOptionsView(
  page: Page,
  options: { label: string; selector: string; path: string },
): Promise<void> {
  await waitForFonts(page);
  await assertNoOverflow(page, options.label, 'header nav a, header nav button, header nav .btn');
  await page.locator(options.selector).screenshot({ path: options.path });
}

async function captureDocs(
  context: BrowserContext,
  optionsPage: Page,
  extensionId: string,
  windowId: number,
  outDir: string,
): Promise<void> {
  const setup = await sendMessage(optionsPage, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      strategy: 'category',
      minTabsPerGroup: 2,
      locale: 'en-US',
      theme: 'system',
      colorMode: 'deterministic',
      domainOverridesEnabled: false,
      domainRules: [],
      naming: {
        subdirectory: '{domain}{sep}{path:first}',
        domain: '{domain}',
        category: '{category}',
        separator: ' • ',
      },
    },
  });
  assertOk(setup, 'UPDATE_SETTINGS');

  for (const url of Object.keys(SAMPLE_PAGES)) {
    const tab = await context.newPage();
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
  }

  const grouped = await sendMessage(optionsPage, { type: 'GROUP_NOW', windowId });
  assertOk(grouped, 'GROUP_NOW');

  await optionsPage.reload();
  await optionsPage.locator('#strategy').waitFor();
  await optionsPage.locator('#grouped-tabs input[aria-label="Group title"]').first().waitFor();

  const popupPage = await context.newPage();
  await popupPage.setViewportSize({ width: 340, height: 620 });
  await popupPage.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await popupPage.getByRole('button', { name: 'Group Tabs Now' }).waitFor();
  await waitForFonts(popupPage);
  await popupPage.locator('main').screenshot({
    path: resolve(outDir, 'popup.png'),
  });
  await popupPage.close();

  await captureOptionsView(optionsPage, {
    label: 'options-strategy',
    selector: '#strategy',
    path: resolve(outDir, 'options-strategy.png'),
  });
  await captureOptionsView(optionsPage, {
    label: 'options-grouped-tabs',
    selector: '#grouped-tabs',
    path: resolve(outDir, 'options-grouped-tabs.png'),
  });

  const themed = await sendMessage(optionsPage, {
    type: 'UPDATE_SETTINGS',
    patch: { theme: 'dark' },
  });
  assertOk(themed, 'UPDATE_SETTINGS theme');
  await optionsPage.locator('html[data-theme="dim"]').waitFor();
  await optionsPage.locator('#preferences table tr').first().waitFor();
  await captureOptionsView(optionsPage, {
    label: 'options-preferences-dark',
    selector: '#preferences',
    path: resolve(outDir, 'options-preferences-dark.png'),
  });
}

async function captureRegressionLocale(
  context: BrowserContext,
  optionsPage: Page,
  extensionId: string,
  windowId: number,
  locale: string,
  outDir: string,
): Promise<void> {
  const setup = await sendMessage(optionsPage, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      autoGrouping: false,
      autoPreventDuplicates: false,
      strategy: 'category',
      minTabsPerGroup: 2,
      respectSubdomains: false,
      locale,
      theme: 'light',
      colorMode: 'deterministic',
      domainOverridesEnabled: true,
      domainRules: [{ domain: 'github.com', categoryId: 'development', includeSubdomains: true }],
      naming: {
        subdirectory: '{domain}{sep}{path:first}',
        domain: '{domain}',
        category: '{category}',
        separator: ' • ',
      },
      ai: { enabled: false },
    },
  });
  assertOk(setup, `UPDATE_SETTINGS (${locale})`);

  const grouped = await sendMessage(optionsPage, { type: 'GROUP_NOW', windowId });
  assertOk(grouped, `GROUP_NOW (${locale})`);

  const popupPage = await context.newPage();
  await popupPage.setViewportSize({ width: 340, height: 620 });
  await popupPage.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await popupPage.locator('main').waitFor();
  await popupPage.locator('[role="group"] button').first().waitFor();
  await waitForFonts(popupPage);
  await assertNoOverflow(popupPage, `popup (${locale})`, '[role="group"] button');
  await popupPage.locator('main').screenshot({
    path: resolve(outDir, `popup-${locale}.png`),
  });
  await popupPage.close();

  await optionsPage.setViewportSize({ width: 1200, height: 1000 });
  await optionsPage.reload();
  await optionsPage.locator('#strategy').waitFor();
  await optionsPage.locator('#grouped-tabs article').first().waitFor();
  await optionsPage.locator('#local-ai .border-dashed').waitFor();

  await captureOptionsView(optionsPage, {
    label: `options-strategy (${locale})`,
    selector: '#strategy',
    path: resolve(outDir, `options-strategy-${locale}.png`),
  });
  await captureOptionsView(optionsPage, {
    label: `options-naming (${locale})`,
    selector: '#naming',
    path: resolve(outDir, `options-naming-${locale}.png`),
  });
  await captureOptionsView(optionsPage, {
    label: `options-domains (${locale})`,
    selector: '#domains',
    path: resolve(outDir, `options-domains-${locale}.png`),
  });
  await captureOptionsView(optionsPage, {
    label: `options-local-ai (${locale})`,
    selector: '#local-ai',
    path: resolve(outDir, `options-local-ai-${locale}.png`),
  });
  await captureOptionsView(optionsPage, {
    label: `options-duplicates (${locale})`,
    selector: '#duplicates',
    path: resolve(outDir, `options-duplicates-${locale}.png`),
  });
  await captureOptionsView(optionsPage, {
    label: `options-grouped-tabs (${locale})`,
    selector: '#grouped-tabs',
    path: resolve(outDir, `options-grouped-tabs-${locale}.png`),
  });

  const dark = await sendMessage(optionsPage, {
    type: 'UPDATE_SETTINGS',
    patch: { theme: 'dark' },
  });
  assertOk(dark, `UPDATE_SETTINGS dark (${locale})`);
  await optionsPage.locator('html[data-theme="dim"]').waitFor();
  await optionsPage.locator('#preferences table tr').first().waitFor();
  await captureOptionsView(optionsPage, {
    label: `options-preferences-dark (${locale})`,
    selector: '#preferences',
    path: resolve(outDir, `options-preferences-dark-${locale}.png`),
  });

  await sendMessage(optionsPage, {
    type: 'UPDATE_SETTINGS',
    patch: { theme: 'light', strategy: 'subdirectory' },
  });
  await optionsPage.setViewportSize({ width: 768, height: 1000 });
  await optionsPage.locator('html[data-theme="cupcake"]').waitFor();
  await optionsPage.locator('#domains').waitFor({ state: 'detached' });
  await captureOptionsView(optionsPage, {
    label: `options-strategy-narrow (${locale})`,
    selector: '#strategy',
    path: resolve(outDir, `options-strategy-narrow-${locale}.png`),
  });

  for (const strategy of ['subdirectory', 'category'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await sendMessage(optionsPage, {
        type: 'UPDATE_SETTINGS',
        patch: { strategy, theme },
      });
      await optionsPage
        .locator(`html[data-theme="${theme === 'light' ? 'cupcake' : 'dim'}"]`)
        .waitFor();
      await waitForFonts(optionsPage);
      await assertNoOverflow(
        optionsPage,
        `options-${strategy}-${theme}-narrow (${locale})`,
        'header nav a, header nav button, header nav .btn',
      );
    }
  }
  await sendMessage(optionsPage, { type: 'UPDATE_SETTINGS', patch: { theme: 'light' } });
}

async function captureRegression(
  context: BrowserContext,
  optionsPage: Page,
  extensionId: string,
  windowId: number,
  locales: string[],
  outDir: string,
): Promise<void> {
  for (const url of Object.keys(SAMPLE_PAGES)) {
    const tab = await context.newPage();
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
  }

  for (const locale of locales) {
    await captureRegressionLocale(context, optionsPage, extensionId, windowId, locale, outDir);
  }
}

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));
  await mkdir(cli.outDir, { recursive: true });
  const userDataDir = await mkdtemp(resolve(tmpdir(), 'tame-tabs-shots-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1200, height: 1000 },
    args: [
      '--headless=new',
      `--disable-extensions-except=${DIST_PATH}`,
      `--load-extension=${DIST_PATH}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  try {
    await context.route(/^https?:\/\//, async (route) => {
      const url = route.request().url();
      const title = SAMPLE_PAGES[url] ?? 'Sample page';
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: `<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`,
      });
    });

    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15_000 });
    }
    const extensionId = new URL(serviceWorker.url()).host;

    const optionsPage = await context.newPage();
    await optionsPage.goto(`chrome-extension://${extensionId}/src/options/index.html`);
    await optionsPage.locator('#strategy').waitFor();

    const windowId = await optionsPage.evaluate(async () => {
      const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
      const current = await api.windows.getCurrent();
      return current.id ?? 1;
    });

    if (cli.mode === 'regression') {
      await captureRegression(context, optionsPage, extensionId, windowId, cli.locales, cli.outDir);
    } else {
      await captureDocs(context, optionsPage, extensionId, windowId, cli.outDir);
    }

    console.log(`Saved screenshots to ${cli.outDir}`);
  } finally {
    await context.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
