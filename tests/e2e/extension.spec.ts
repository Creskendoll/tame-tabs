import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { WindowGroupSnapshot } from '../../src/shared/messages';
import type { ExtensionSettings } from '../../src/shared/types';

const DIST_PATH = resolve(process.cwd(), 'dist');

const SAMPLE_PAGES: Record<string, string> = {
  'https://github.com/org/repo': 'Repository',
  'https://stackoverflow.com/questions/1': 'Programming question',
  'https://gitlab.com/team/app': 'Repository',
  'https://www.bbc.com/news/world': 'Breaking headlines',
  'https://www.cnn.com/story': 'World news',
};

interface BackgroundResponseShape<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string };
}

let context: BrowserContext;
let userDataDir: string;
let extensionId: string;
const externalFontRequests: string[] = [];

async function expectComfortaaLoaded(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily))
    .toContain('Comfortaa');
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(
      (face) => face.family.replace(/['"]/g, '') === 'Comfortaa' && face.status === 'loaded',
    );
  });
  expect(loaded).toBe(true);
}

async function expectStrategyButtonsContained(page: Page): Promise<void> {
  const group = page.locator('[role="group"]').first();
  const layout = await group.evaluate((element) => {
    const groupRect = element.getBoundingClientRect();
    const buttons = [...element.querySelectorAll('button')];
    return {
      count: buttons.length,
      documentOverflowX:
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      groupScrollOverflowX: element.scrollWidth - element.clientWidth,
      buttons: buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const textRect = range.getBoundingClientRect();
        return {
          label: (button.textContent ?? '').trim(),
          horizontalOverflow: button.scrollWidth - button.clientWidth,
          verticalOverflow: button.scrollHeight - button.clientHeight,
          outsideGroupX: rect.left < groupRect.left - 1 || rect.right > groupRect.right + 1,
          outsideGroupY: rect.top < groupRect.top - 1 || rect.bottom > groupRect.bottom + 1,
          textOutsideButton:
            textRect.left < rect.left - 1 ||
            textRect.right > rect.right + 1 ||
            textRect.top < rect.top - 1 ||
            textRect.bottom > rect.bottom + 1,
        };
      }),
    };
  });
  expect(layout.count).toBe(3);
  expect(layout.documentOverflowX).toBeLessThanOrEqual(0);
  expect(layout.groupScrollOverflowX).toBeLessThanOrEqual(1);
  for (const button of layout.buttons) {
    expect(button.horizontalOverflow, `${button.label} horizontal overflow`).toBeLessThanOrEqual(1);
    expect(button.verticalOverflow, `${button.label} vertical overflow`).toBeLessThanOrEqual(1);
    expect(button.outsideGroupX, `${button.label} outside group horizontally`).toBe(false);
    expect(button.outsideGroupY, `${button.label} outside group vertically`).toBe(false);
    expect(button.textOutsideButton, `${button.label} text outside button`).toBe(false);
  }
}

async function sendMessage<T>(page: Page, request: unknown): Promise<BackgroundResponseShape<T>> {
  return page.evaluate(async (payload) => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    return api.runtime.sendMessage(payload);
  }, request) as Promise<BackgroundResponseShape<T>>;
}

async function listTabUrls(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    const tabs = await api.tabs.query({});
    return tabs.map((tab) => tab.url ?? tab.pendingUrl ?? '');
  });
}

async function createTab(page: Page, url: string): Promise<number | null> {
  return page.evaluate(async (targetUrl) => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    const tab = await api.tabs.create({ url: targetUrl });
    return tab.id ?? null;
  }, url);
}

async function createUserGroup(page: Page, urls: string[], title: string): Promise<number> {
  for (const url of urls) {
    const tab = await context.newPage();
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
  }
  return page.evaluate(
    async ({ targetUrls, groupTitle }) => {
      const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
      const tabs = await api.tabs.query({});
      const tabIds = targetUrls.map((url) => {
        const match = tabs.find((tab) => tab.url === url);
        if (match?.id === undefined) throw new Error(`Tab not found for ${url}`);
        return match.id;
      });
      const groupId = await api.tabs.group({ tabIds: tabIds as [number, ...number[]] });
      await api.tabGroups.update(groupId, { title: groupTitle });
      return groupId;
    },
    { targetUrls: urls, groupTitle: title },
  );
}

function collapseRow(page: Page, title: string) {
  return page
    .locator('[data-group-id]')
    .filter({ has: page.locator('button[aria-expanded]').filter({ hasText: title }) });
}

async function openSampleTabs(page: Page, urls: string[]): Promise<number> {
  const windowId = await page.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    const current = await api.windows.getCurrent();
    return current.id ?? 1;
  });
  for (const url of urls) {
    const tab = await context.newPage();
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
  }
  return windowId;
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  userDataDir = await mkdtemp(resolve(tmpdir(), 'tame-tabs-e2e-'));
  context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1200, height: 900 },
    args: [
      '--headless=new',
      `--disable-extensions-except=${DIST_PATH}`,
      `--load-extension=${DIST_PATH}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  context.on('request', (request) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) {
      externalFontRequests.push(request.url());
    }
  });

  await context.route(/^https?:\/\//, async (route) => {
    const url = route.request().url();
    const parsed = new URL(url);
    const title = SAMPLE_PAGES[url] ?? `Sample ${parsed.hostname}${parsed.pathname}`;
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
  extensionId = new URL(serviceWorker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  if (userDataDir) await rm(userDataDir, { recursive: true, force: true });
});

test('popup renders and quick controls work', async () => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 340, height: 640 });
  await page.goto(`chrome-extension://${extensionId}/src/popup/index.html`);

  await expect(page.getByRole('heading', { name: 'Tame Tabs' })).toBeVisible();
  await expect(page.getByText('Current window', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Keyboard Shortcuts', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Group Tabs Now' })).toBeEnabled();
  await expectComfortaaLoaded(page);
  expect(externalFontRequests).toEqual([]);

  const header = page.locator('header');
  const logo = header.locator('img');
  await expect(logo).toHaveAttribute('src', /icons\/icon\.svg$/);
  await expect(logo).toHaveAttribute('alt', '');
  await expect(logo).toBeVisible();

  await expect(page.getByText('Grouping strategy', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Grouping strategy' })).toBeVisible();
  await expect(page.getByText('Strategy', { exact: true })).toHaveCount(0);

  const subdirectoryButton = page.getByRole('button', { name: 'Subdirectory', exact: true });
  const domainButton = page.getByRole('button', { name: 'Base Domain', exact: true });
  const categoryButton = page.getByRole('button', { name: 'Site Category', exact: true });
  const buttonLabels = await page.getByRole('button').allTextContents();
  expect(buttonLabels.indexOf('Group Tabs Now')).toBeGreaterThan(
    buttonLabels.indexOf('Subdirectory'),
  );
  expect(buttonLabels).not.toContain('Advanced Settings');
  const settingsButton = header.getByRole('button', { name: 'Advanced Settings' });
  await expect(settingsButton).toBeVisible();
  await expect(settingsButton).toHaveAttribute('title', 'Advanced Settings');
  await expect(settingsButton.locator('svg[aria-hidden="true"]')).toHaveCount(1);

  const strategyGroup = page.getByRole('group', { name: 'Grouping strategy' });
  await expect(strategyGroup.locator('button')).toHaveCount(3);
  await expectStrategyButtonsContained(page);

  await expect(subdirectoryButton).toHaveAttribute('aria-pressed', 'true');
  await domainButton.click();
  await expect(domainButton).toHaveAttribute('aria-pressed', 'true');
  await expect(subdirectoryButton).toHaveAttribute('aria-pressed', 'false');
  await categoryButton.click();
  await expect(categoryButton).toHaveAttribute('aria-pressed', 'true');
  await expect(domainButton).toHaveAttribute('aria-pressed', 'false');
  await subdirectoryButton.click();
  await expect(subdirectoryButton).toHaveAttribute('aria-pressed', 'true');
  await expect(categoryButton).toHaveAttribute('aria-pressed', 'false');

  const masterToggle = page.getByLabel('Master enabled');
  const autoGroupingToggle = page.getByLabel('Auto-grouping');
  const autoPreventToggle = page.getByLabel('Auto-duplicate prevention');
  for (const toggle of [masterToggle, autoGroupingToggle, autoPreventToggle]) {
    await expect(toggle).toHaveClass(/toggle-primary/);
  }
  for (const status of ['Enabled', 'Disabled', 'ON', 'OFF']) {
    await expect(page.getByText(status, { exact: true })).toHaveCount(0);
  }

  await expect(masterToggle).toBeChecked();
  await expect(masterToggle).toHaveAttribute('title', 'Enabled');
  await expect(autoGroupingToggle).toHaveAttribute('title', 'OFF');
  await expect(autoPreventToggle).toHaveAttribute('title', 'OFF');

  await masterToggle.click();
  await expect(masterToggle).not.toBeChecked();
  await expect(masterToggle).toHaveAttribute('title', 'Disabled');
  await expect(page.getByText('Disabled', { exact: true })).toHaveCount(0);
  await expect(autoGroupingToggle).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Group Tabs Now' })).toBeDisabled();

  await masterToggle.click();
  await expect(masterToggle).toBeChecked();
  await expect(masterToggle).toHaveAttribute('title', 'Enabled');
  await expect(page.getByText('Enabled', { exact: true })).toHaveCount(0);
  await expect(autoGroupingToggle).toBeEnabled();
  await expect(autoGroupingToggle).not.toBeChecked();
  await expect(autoGroupingToggle).toHaveAttribute('title', 'OFF');

  await autoPreventToggle.click();
  await expect(autoPreventToggle).toBeChecked();
  await expect(autoPreventToggle).toHaveAttribute('title', 'ON');
  await expect(page.getByText('ON', { exact: true })).toHaveCount(0);
  await autoPreventToggle.click();
  await expect(autoPreventToggle).not.toBeChecked();
  await expect(autoPreventToggle).toHaveAttribute('title', 'OFF');
  await expect(page.getByText('OFF', { exact: true })).toHaveCount(0);

  await autoGroupingToggle.click();
  await expect(autoGroupingToggle).toBeChecked();
  await expect(autoGroupingToggle).toHaveAttribute('title', 'ON');
  await expect(page.getByText('ON', { exact: true })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tame Tabs' })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).toBeChecked();
  await expect(page.getByLabel('Auto-grouping')).toHaveAttribute('title', 'ON');

  await page.getByLabel('Auto-grouping').click();
  await expect(page.getByLabel('Auto-grouping')).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tame Tabs' })).toBeVisible();
  await expect(page.getByLabel('Auto-grouping')).not.toBeChecked();
  await expect(page.getByLabel('Auto-grouping')).toHaveAttribute('title', 'OFF');

  const groupNowButton = page.getByRole('button', { name: 'Group Tabs Now' });
  await groupNowButton.click();
  await expect(page.getByRole('status')).toBeVisible();
  expect(
    await groupNowButton.evaluate(
      (button) =>
        (button.compareDocumentPosition(document.querySelector('[role="status"]')!) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
    ),
  ).toBe(true);
  await expect(header.getByRole('button', { name: 'Advanced Settings' })).toBeEnabled();
  await page.close();
});

test('popup strategy selector stays contained in every locale', async () => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 340, height: 640 });
  await page.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await expect(page.getByRole('heading', { name: 'Tame Tabs' })).toBeVisible();

  const localizedNames: Record<string, string> = {
    'en-US': 'Tame Tabs',
    de: 'Tadellos Tabs',
    fr: 'Tri Tabs',
    tr: 'Tertip Tabs',
    it: 'Tieni Tabs',
    es: 'Tira Tabs',
    pt: 'Turma Tabs',
  };
  for (const locale of ['en-US', 'de', 'fr', 'tr', 'it', 'es', 'pt']) {
    await sendMessage(page, { type: 'UPDATE_SETTINGS', patch: { locale } });
    await page.reload();
    await expect(page.getByRole('heading', { name: localizedNames[locale]! })).toBeVisible();
    await expect(page).toHaveTitle(localizedNames[locale]!);
    await expect(page.locator('[role="group"] button')).toHaveCount(3);
    await expectComfortaaLoaded(page);
    await expectStrategyButtonsContained(page);
  }

  for (const theme of ['light', 'dark'] as const) {
    await sendMessage(page, { type: 'UPDATE_SETTINGS', patch: { locale: 'en-US', theme } });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      theme === 'light' ? 'cupcake' : 'dim',
    );
    await expectComfortaaLoaded(page);
    await expectStrategyButtonsContained(page);
    const lineCounts = await page.locator('[role="group"] button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        return { label: (button.textContent ?? '').trim(), lines: range.getClientRects().length };
      }),
    );
    for (const entry of lineCounts) {
      expect(entry.lines, `${theme} "${entry.label}" line count`).toBe(1);
    }
  }

  await sendMessage(page, {
    type: 'UPDATE_SETTINGS',
    patch: { locale: 'en-US', theme: 'system' },
  });
  await page.close();
});

test('options renders sticky header, strategy-scoped sections, and live theme and locale updates', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await expectComfortaaLoaded(page);
  expect(externalFontRequests).toEqual([]);

  const header = page.locator('header');
  await expect(header).toBeVisible();
  await expect(header).toHaveCSS('position', 'sticky');
  const logo = header.locator('img');
  await expect(logo).toHaveAttribute('src', /icons\/icon\.svg$/);
  await expect(logo).toBeVisible();
  await expect(page.getByText('Options', { exact: true })).toHaveCount(0);

  const strategySection = page.locator('#strategy');
  await expect(strategySection.getByRole('heading', { name: 'Grouping strategy' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Grouping strategy' })).toBeVisible();
  await expect(header.getByRole('button')).toHaveCount(0);
  await expect(header.getByRole('group')).toHaveCount(0);
  const strategyGroup = strategySection.getByRole('group', { name: 'Grouping strategy' });
  const subdirectoryCard = strategyGroup.getByRole('button', {
    name: 'Subdirectory',
    exact: true,
  });
  const domainCard = strategyGroup.getByRole('button', { name: 'Base Domain', exact: true });
  const categoryCard = strategyGroup.getByRole('button', { name: 'Site Category', exact: true });
  const iconMarkups = new Set<string>();
  for (const card of [subdirectoryCard, domainCard, categoryCard]) {
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/btn/);
    await expect(card).toHaveClass(/h-auto/);
    await expect(card).toHaveCSS('cursor', 'pointer');
    await expect(card).toHaveCSS('flex-direction', 'row');
    await expect(card).toHaveCSS('justify-content', 'center');
    const icon = card.locator('svg[aria-hidden="true"]');
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveClass(/h-4 w-4 shrink-0/);
    await expect(icon).toHaveAttribute('stroke', 'currentColor');
    iconMarkups.add(await icon.innerHTML());
  }
  expect(iconMarkups.size).toBe(3);
  await expect(subdirectoryCard).toHaveAttribute('aria-pressed', 'true');

  for (const id of ['strategy', 'naming', 'grouped-tabs', 'preferences']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await expect(page.locator('#domains')).toHaveCount(0);
  await expect(page.locator('#local-ai')).toHaveCount(0);
  await expect(page.getByLabel('Respect subdomains')).toBeVisible();
  await expect(strategySection.getByLabel('Auto-grouping')).toBeVisible();
  await expect(page.locator('#naming-template-subdirectory')).toBeVisible();
  await expect(page.locator('#naming-template-domain')).toHaveCount(0);
  await expect(page.locator('#naming-template-category')).toHaveCount(0);
  await expect(header.locator('a[href="#domains"]')).toHaveCount(0);
  await expect(header.locator('a[href="#local-ai"]')).toHaveCount(0);
  await expect(page.getByText('Github • Acme', { exact: true })).toBeVisible();
  await expect(page.getByText('YouTube', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Example • Api', { exact: true })).toHaveCount(0);

  await domainCard.click();
  await expect(domainCard).toHaveAttribute('aria-pressed', 'true');
  for (const id of ['strategy', 'naming', 'grouped-tabs', 'preferences']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  await expect(page.locator('#domains')).toHaveCount(0);
  await expect(page.locator('#local-ai')).toHaveCount(0);
  await expect(page.getByLabel('Respect subdomains')).toBeVisible();
  await expect(page.locator('#naming-template-domain')).toBeVisible();
  await expect(page.locator('#naming-template-subdirectory')).toHaveCount(0);
  await expect(page.locator('#naming-template-category')).toHaveCount(0);
  await expect(
    page.locator('#naming-template-domain').locator('xpath=../..').locator('.font-semibold'),
  ).toHaveText('YouTube');

  await categoryCard.click();
  await expect(categoryCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#domains')).toBeVisible();
  await expect(page.locator('#local-ai')).toBeVisible();
  await expect(page.locator('#naming-template-category')).toBeVisible();
  await expect(page.locator('#naming-template-subdirectory')).toHaveCount(0);
  await expect(page.locator('#naming-template-domain')).toHaveCount(0);
  await expect(page.getByLabel('Respect subdomains')).toHaveCount(0);
  await expect(header.locator('a[href="#domains"]')).toBeVisible();
  await expect(header.locator('a[href="#local-ai"]')).toBeVisible();
  await expect(page.locator('#strategy')).not.toContainText(
    'Site Category checks your domain rules first',
  );

  const developmentRow = page
    .locator('#domains tbody tr')
    .filter({ hasText: 'Development' })
    .filter({ hasText: 'Built-in' });
  await expect(developmentRow).toHaveCount(1);
  await expect(developmentRow.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  const resetButton = developmentRow.getByRole('button', { name: 'Reset', exact: true });
  await expect(
    page
      .locator('#domains tbody tr')
      .filter({ hasText: 'Built-in' })
      .getByRole('button', { name: 'Reset', exact: true }),
  ).toHaveCount(0);
  const colorTrigger = developmentRow.getByRole('button', { name: 'Custom category color' });
  await colorTrigger.click();
  const palette = page.getByRole('group', { name: 'Choose color' });
  await expect(palette).toBeVisible();
  await palette.getByRole('button', { name: 'orange', exact: true }).click();
  await expect(palette).toHaveCount(0);
  await expect(colorTrigger).toHaveAttribute('aria-expanded', 'false');
  await expect
    .poll(async () => {
      const response = await sendMessage<ExtensionSettings>(page, { type: 'GET_SETTINGS' });
      return response.data?.categories?.find((category) => category.id === 'development')?.color;
    })
    .toBe('orange');
  await expect(resetButton).toBeVisible();
  await resetButton.click();
  await expect
    .poll(async () => {
      const response = await sendMessage<ExtensionSettings>(page, { type: 'GET_SETTINGS' });
      return response.data?.categories?.find((category) => category.id === 'development')?.color;
    })
    .toBe('purple');
  await expect(resetButton).toHaveCount(0);

  await subdirectoryCard.click();
  await expect(subdirectoryCard).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#domains')).toHaveCount(0);
  await expect(page.locator('#local-ai')).toHaveCount(0);
  await expect(page.locator('#naming-template-subdirectory')).toBeVisible();
  await expect(page.getByLabel('Respect subdomains')).toBeVisible();

  await expect(page.getByRole('button', { name: 'Configure in Chrome' })).toBeVisible();

  const themeSelect = page.locator('#preference-theme');
  await expect(themeSelect.locator('option')).toHaveCount(3);
  await themeSelect.selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cupcake');
  await themeSelect.selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dim');

  await expect(page.locator('#preference-locale option')).toHaveCount(8);
  await expect(page.locator('#preference-locale option[value="en-US"]')).toHaveText('English');
  await page.locator('#preference-locale').selectOption('de');
  await expect(page.getByRole('heading', { name: 'Tadellos Tabs Einstellungen' })).toBeVisible();
  await expect(page).toHaveTitle('Tadellos Tabs Einstellungen');
  await expect(page.getByRole('heading', { name: 'Gruppierungsstrategie' }).first()).toBeVisible();

  await page.locator('#preference-locale').selectOption('en-US');
  await page.locator('#preference-theme').selectOption('system');
  await expect(page.getByRole('heading', { name: 'Tame Tabs Settings' })).toBeVisible();

  await page.close();
});

test('groups sample tabs via the background message router', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await expect(page.locator('#grouped-tabs')).toBeVisible();

  const update = await sendMessage(page, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      strategy: 'category',
      minTabsPerGroup: 2,
      locale: 'en-US',
      theme: 'light',
      domainOverridesEnabled: false,
      domainRules: [],
    },
  });
  expect(update.ok).toBe(true);

  const windowId = await openSampleTabs(page, Object.keys(SAMPLE_PAGES));
  const result = await sendMessage<{
    windowId: number;
    groupCount: number;
    groupedTabCount: number;
  }>(page, { type: 'GROUP_NOW', windowId });
  expect(result).toMatchObject({
    ok: true,
    data: { groupCount: 2, groupedTabCount: 5 },
  });

  await page.reload();
  const groupedSection = page.locator('#grouped-tabs');
  await expect(groupedSection).toBeVisible();
  await expect
    .poll(async () =>
      page
        .locator('#grouped-tabs input[aria-label="Group title"]')
        .evaluateAll((elements) =>
          elements.map((element) => (element as HTMLInputElement).value).sort(),
        ),
    )
    .toEqual(['Development', 'News']);

  await expect(groupedSection.getByText('Tame Tabs', { exact: true })).toHaveCount(0);
  const managedGroups = groupedSection
    .locator('article')
    .filter({ has: page.locator('input[aria-label="Group title"]') });
  await expect(managedGroups).toHaveCount(2);
  for (let index = 0; index < 2; index += 1) {
    const group = managedGroups.nth(index);
    await expect(group.locator('button[aria-expanded]')).toHaveCount(1);
    await expect(group.locator('button[aria-expanded]')).toBeVisible();
    await expect(group.locator('span.h-3.w-3.rounded-full')).toHaveCount(0);
  }

  const snapshot = await sendMessage<WindowGroupSnapshot>(page, {
    type: 'GET_WINDOW_SNAPSHOT',
    windowId,
  });
  expect(snapshot.ok).toBe(true);
  const groups = snapshot.data?.groups ?? [];
  expect(groups.map((group) => group.title).sort()).toEqual(['Development', 'News']);
  expect(groups.every((group) => group.managedByTameTabs)).toBe(true);
  expect(groups.reduce((total, group) => total + group.tabs.length, 0)).toBe(5);
  await page.close();
});

test('duplicate tabs controls appear in options across strategies and popup toggle works', async () => {
  const optionsPage = await context.newPage();
  await optionsPage.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await sendMessage(optionsPage, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      autoGrouping: false,
      autoPreventDuplicates: false,
      strategy: 'subdirectory',
      locale: 'en-US',
      theme: 'light',
    },
  });

  const header = optionsPage.locator('header');
  const duplicatesSection = optionsPage.locator('#duplicates');
  await expect(header.locator('a[href="#duplicates"]')).toBeVisible();
  await expect(duplicatesSection).toBeVisible();
  await expect(duplicatesSection.getByRole('heading', { name: 'Duplicate tabs' })).toBeVisible();

  const strategyGroup = optionsPage
    .locator('#strategy')
    .getByRole('group', { name: 'Grouping strategy' });
  for (const name of ['Subdirectory', 'Base Domain', 'Site Category', 'Subdirectory']) {
    await strategyGroup.getByRole('button', { name, exact: true }).click();
    await expect(duplicatesSection).toBeVisible();
    await expect(header.locator('a[href="#duplicates"]')).toBeVisible();
  }

  const optionsToggle = duplicatesSection.getByLabel('Auto-duplicate prevention');
  await expect(optionsToggle).toBeEnabled();
  await expect(optionsToggle).not.toBeChecked();
  await optionsToggle.click();
  await expect(optionsToggle).toBeChecked();
  await expect
    .poll(async () => {
      const response = await sendMessage<ExtensionSettings>(optionsPage, { type: 'GET_SETTINGS' });
      return response.data?.autoPreventDuplicates;
    })
    .toBe(true);

  await duplicatesSection.getByRole('button', { name: 'Close duplicates now' }).click();
  await expect(duplicatesSection.getByRole('status')).toContainText('No duplicate tabs found.');
  await expect(duplicatesSection.locator('.alert-info')).toBeVisible();

  const popupPage = await context.newPage();
  await popupPage.setViewportSize({ width: 340, height: 640 });
  await popupPage.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await expect(popupPage.getByRole('heading', { name: 'Tame Tabs' })).toBeVisible();
  const popupToggle = popupPage.getByLabel('Auto-duplicate prevention');
  await expect(popupToggle).toBeVisible();
  await expect(popupToggle).toBeEnabled();
  await expect(popupToggle).toBeChecked();

  const masterToggle = popupPage.getByLabel('Master enabled');
  await masterToggle.click();
  await expect(popupToggle).toBeDisabled();
  await masterToggle.click();
  await expect(popupToggle).toBeEnabled();

  await popupToggle.click();
  await expect(popupToggle).not.toBeChecked();
  await expect
    .poll(async () => {
      const response = await sendMessage<ExtensionSettings>(popupPage, { type: 'GET_SETTINGS' });
      return response.data?.autoPreventDuplicates;
    })
    .toBe(false);
  await popupPage.close();
  await optionsPage.close();
});

test('auto-closes duplicate navigations across windows and respects query vs fragment', async () => {
  const control = await context.newPage();
  await control.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await sendMessage(control, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      autoGrouping: false,
      autoPreventDuplicates: true,
      locale: 'en-US',
    },
  });

  const baseUrl = 'https://dup.example.com/page?baz=1';
  const original = await context.newPage();
  await original.goto(baseUrl, { waitUntil: 'domcontentloaded' });

  const fragmentDuplicateId = await createTab(control, `${baseUrl}#section`);
  expect(fragmentDuplicateId).not.toBeNull();
  await expect.poll(() => original.url()).toBe(`${baseUrl}#section`);
  await expect
    .poll(async () => (await listTabUrls(control)).filter((url) => url.startsWith(baseUrl)))
    .toEqual([`${baseUrl}#section`]);

  const plainDuplicateId = await createTab(control, baseUrl);
  expect(plainDuplicateId).not.toBeNull();
  await expect
    .poll(async () => (await listTabUrls(control)).filter((url) => url.startsWith(baseUrl)))
    .toEqual([`${baseUrl}#section`]);

  const otherQuery = await context.newPage();
  await otherQuery.goto('https://dup.example.com/page?baz=2', { waitUntil: 'domcontentloaded' });
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(otherQuery.isClosed()).toBe(false);
  expect(otherQuery.url()).toBe('https://dup.example.com/page?baz=2');
  expect(await listTabUrls(control)).toContain('https://dup.example.com/page?baz=2');

  const extensionOptionsUrl = `chrome-extension://${extensionId}/src/options/index.html`;
  const duplicateOptionsTabId = await createTab(control, `${extensionOptionsUrl}#duplicates`);
  expect(duplicateOptionsTabId).not.toBeNull();
  await expect
    .poll(async () =>
      (await listTabUrls(control)).filter((url) => url.startsWith(extensionOptionsUrl)),
    )
    .toEqual([`${extensionOptionsUrl}#duplicates`]);

  await sendMessage(control, {
    type: 'UPDATE_SETTINGS',
    patch: { autoPreventDuplicates: false },
  });
  for (const page of [original, otherQuery, control]) {
    if (!page.isClosed()) await page.close();
  }
});

test('options layout stays contained in German across strategies and themes', async () => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await expect(page.locator('#strategy')).toBeVisible();

  const expectContained = async (label: string) => {
    const layout = await page.evaluate(() => {
      const root = document.documentElement;
      const viewportWidth = window.innerWidth;
      const controls = [
        ...document.querySelectorAll<HTMLElement>(
          'header nav a, header nav button, header nav .btn, #strategy [role="group"] button',
        ),
      ];
      const offenders = controls
        .filter((element) => {
          const style = getComputedStyle(element);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            (rect.left < -0.5 || rect.right > viewportWidth + 0.5)
          );
        })
        .map((element) => (element.textContent ?? '').trim());
      return { overflow: root.scrollWidth - root.clientWidth, offenders };
    });
    expect(layout.overflow, `${label} horizontal overflow`).toBeLessThanOrEqual(0);
    expect(layout.offenders, `${label} clipped controls`).toEqual([]);
  };

  for (const width of [1200, 768]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const strategy of ['category', 'subdirectory'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        await sendMessage(page, {
          type: 'UPDATE_SETTINGS',
          patch: { locale: 'de', strategy, theme },
        });
        await expect(page.locator('html')).toHaveAttribute(
          'data-theme',
          theme === 'light' ? 'cupcake' : 'dim',
        );
        await expect(page.locator('#strategy')).toBeVisible();
        await expectComfortaaLoaded(page);
        await expectContained(`options ${width}px ${strategy} ${theme}`);
      }
    }
  }

  await sendMessage(page, {
    type: 'UPDATE_SETTINGS',
    patch: { locale: 'en-US', strategy: 'subdirectory', theme: 'system' },
  });
  await page.close();
});

test('popup tab group management works end-to-end for managed and user-created groups', async () => {
  const control = await context.newPage();
  await control.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await sendMessage(control, {
    type: 'UPDATE_SETTINGS',
    patch: {
      enabled: true,
      autoGrouping: false,
      autoPreventDuplicates: false,
      strategy: 'category',
      minTabsPerGroup: 2,
      locale: 'en-US',
      theme: 'light',
      domainOverridesEnabled: false,
      domainRules: [],
    },
  });

  const windowId = await control.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    const current = await api.windows.getLastFocused();
    return current.id ?? 1;
  });
  const existing = await sendMessage<WindowGroupSnapshot>(control, {
    type: 'GET_WINDOW_SNAPSHOT',
    windowId,
  });
  for (const group of existing.data?.groups ?? []) {
    await sendMessage(control, { type: 'DISSOLVE_MANAGED_GROUP', groupId: group.groupId });
  }
  await control.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: typeof chrome }).chrome;
    const current = await api.tabs.getCurrent();
    if (current?.id === undefined) return;
    const tabs = await api.tabs.query({});
    const otherIds = tabs
      .map((tab) => tab.id)
      .filter((id): id is number => id !== undefined && id !== current.id);
    if (otherIds.length > 0) await api.tabs.remove(otherIds);
  });

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 340, height: 640 });
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await expect(popup.getByRole('heading', { name: 'Tame Tabs' })).toBeVisible();
  await expect(popup.getByRole('region', { name: 'Tab groups' })).toHaveCount(0);
  await expect(popup.locator('[data-group-id]')).toHaveCount(0);

  const sampleWindowId = await openSampleTabs(control, Object.keys(SAMPLE_PAGES));
  expect(sampleWindowId).toBe(windowId);
  const groupNowButton = popup.getByRole('button', { name: 'Group Tabs Now' });
  await groupNowButton.click();
  await expect(groupNowButton).toHaveClass(/btn-success/);
  await expect(groupNowButton.locator('svg.group-success-icon')).toBeVisible();
  await expect(popup.locator('.alert-success')).toHaveCount(0);
  const groupsSection = popup.getByRole('region', { name: 'Tab groups' });
  await expect(groupsSection).toBeVisible();
  const groupsDisclosure = groupsSection.getByRole('button', { name: /Tab groups/ });
  await expect(groupsDisclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(popup.locator('[data-group-id]')).toHaveCount(0);

  await groupsDisclosure.click();
  await expect(groupsDisclosure).toHaveAttribute('aria-expanded', 'true');
  await expect(popup.locator('[data-group-id]')).toHaveCount(2);
  await expect(popup.locator('[data-group-id] ul')).toHaveCount(0);

  await expect(groupsSection).not.toContainText('subdir:');
  await expect(groupsSection).not.toContainText('User group');
  await expect(groupsSection).not.toContainText('Tame Tabs');

  const tripGroupId = await createUserGroup(
    control,
    ['https://trip.example.com/hotel', 'https://trip.example.com/flight'],
    'Trip',
  );
  const tripRow = collapseRow(popup, 'Trip');
  await expect(tripRow).toBeVisible();
  await expect(groupsSection).not.toContainText('User group');
  await expect(tripRow.getByRole('button', { name: 'Group color for Trip' })).toBeVisible();

  const developmentRow = collapseRow(popup, 'Development');
  const newsRow = collapseRow(popup, 'News');
  await developmentRow.getByRole('button', { name: 'Show tabs in Development' }).click();
  await expect(
    developmentRow.getByRole('button', { name: 'Hide tabs in Development' }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(developmentRow.getByText('Programming question', { exact: true })).toBeVisible();
  await expect(
    developmentRow.getByText('https://github.com/org/repo', { exact: true }),
  ).toHaveCount(0);
  await expect(developmentRow.locator('button[title="https://github.com/org/repo"]')).toBeVisible();
  await newsRow.getByRole('button', { name: 'Show tabs in News' }).click();
  await expect(newsRow.getByRole('button', { name: 'Hide tabs in News' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(
    developmentRow.getByRole('button', { name: 'Show tabs in Development' }),
  ).toHaveAttribute('aria-expanded', 'false');
  await newsRow.getByRole('button', { name: 'Hide tabs in News' }).click();
  await expect(popup.locator('[data-group-id] ul')).toHaveCount(0);

  await developmentRow.getByRole('button', { name: 'Show tabs in Development' }).hover();
  await developmentRow.getByRole('button', { name: 'Rename group Development' }).click();
  const titleInput = popup.getByLabel('Group title');
  await expect(titleInput).toBeFocused();
  await titleInput.fill('Temp');
  await titleInput.press('Escape');
  await expect(popup.getByRole('button', { name: 'Show tabs in Development' })).toBeVisible();

  const developmentGroupId = (
    await sendMessage<WindowGroupSnapshot>(popup, { type: 'GET_WINDOW_SNAPSHOT', windowId })
  ).data?.groups.find((group) => group.title === 'Development')?.groupId;
  expect(developmentGroupId).toBeDefined();
  await developmentRow.getByRole('button', { name: 'Show tabs in Development' }).hover();
  await popup.getByRole('button', { name: 'Rename group Development' }).click();
  await popup.getByLabel('Group title').fill('Work');
  await popup.getByLabel('Group title').press('Enter');
  await expect(popup.getByRole('button', { name: 'Show tabs in Work' })).toBeVisible();
  await collapseRow(popup, 'Work').getByRole('button', { name: 'Show tabs in Work' }).hover();
  await popup.getByRole('button', { name: 'Reset title to Development' }).click();
  await expect(popup.getByRole('button', { name: 'Show tabs in Development' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Reset title to Development' })).toHaveCount(0);

  await popup.getByRole('button', { name: 'Group color for Development' }).click();
  const palette = popup.getByRole('group', { name: 'Choose color' });
  await expect(palette).toBeVisible();
  const paletteLayer = await palette.evaluate((element) => {
    const swatch = element.querySelector('button[aria-label="purple"]')!;
    const rect = swatch.getBoundingClientRect();
    const topElement = document.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    return {
      inBodyPortal: element.parentElement?.parentElement === document.body,
      swatchOnTop: topElement === swatch,
    };
  });
  expect(paletteLayer).toEqual({ inBodyPortal: true, swatchOnTop: true });
  await palette.getByRole('button', { name: 'purple', exact: true }).click();
  await expect(palette).toHaveCount(0);
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(popup, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      return snapshot.data?.groups.find((group) => group.groupId === developmentGroupId)?.color;
    })
    .toBe('purple');

  const developmentRowNow = collapseRow(popup, 'Development');
  await developmentRowNow.getByRole('button', { name: 'Show tabs in Development' }).click();
  const questionItem = developmentRowNow.locator('li').filter({ hasText: 'Programming question' });
  await questionItem.hover();
  await expect(popup.getByRole('button', { name: 'Ungroup Programming question' })).toBeVisible();
  await popup.getByRole('button', { name: 'Ungroup Programming question' }).click();
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(popup, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      return snapshot.data?.groups.find((group) => group.groupId === developmentGroupId)?.tabs
        .length;
    })
    .toBe(2);
  await expect(popup.getByRole('button', { name: 'Ungroup Programming question' })).toHaveCount(0);
  await developmentRowNow.getByRole('button', { name: 'Hide tabs in Development' }).click();

  await newsRow.getByRole('button', { name: 'Show tabs in News' }).hover();
  await popup.getByRole('button', { name: 'Dissolve group News' }).click();
  await expect(collapseRow(popup, 'News')).toHaveCount(0);

  await tripRow.getByRole('button', { name: 'Show tabs in Trip' }).hover();
  await popup.getByRole('button', { name: 'Rename group Trip' }).click();
  await popup.getByLabel('Group title').fill('Holiday');
  await popup.getByLabel('Group title').press('Enter');
  await expect(popup.getByRole('button', { name: 'Show tabs in Holiday' })).toBeVisible();
  await popup.getByRole('button', { name: 'Group color for Holiday' }).click();
  const tripPalette = popup.getByRole('group', { name: 'Choose color' });
  await expect(tripPalette).toBeVisible();
  await tripPalette.getByRole('button', { name: 'pink', exact: true }).click();
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(popup, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      return snapshot.data?.groups.find((group) => group.groupId === tripGroupId)?.color;
    })
    .toBe('pink');

  const holidayRow = collapseRow(popup, 'Holiday');
  await holidayRow.getByRole('button', { name: 'Show tabs in Holiday' }).click();
  await expect(holidayRow.locator('button[title="https://trip.example.com/hotel"]')).toBeVisible();
  const holidayTab = (
    await sendMessage<WindowGroupSnapshot>(popup, { type: 'GET_WINDOW_SNAPSHOT', windowId })
  ).data?.groups.find((candidate) => candidate.groupId === tripGroupId)?.tabs[0];
  const holidayTabTitle = holidayTab?.title || holidayTab?.url || `Tab ${holidayTab?.tabId}`;
  await holidayRow
    .locator('li')
    .filter({ has: popup.locator(`button[title="${holidayTab?.url}"]`) })
    .hover();
  await holidayRow.getByRole('button', { name: `Ungroup ${holidayTabTitle}` }).click();
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(popup, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      const group = snapshot.data?.groups.find((candidate) => candidate.groupId === tripGroupId);
      return group ? { tabs: group.tabs.length, managed: group.managedByTameTabs } : null;
    })
    .toEqual({ tabs: 1, managed: false });
  await holidayRow.getByRole('button', { name: 'Hide tabs in Holiday' }).hover();
  await popup.getByRole('button', { name: 'Dissolve group Holiday' }).click();
  await expect(collapseRow(popup, 'Holiday')).toHaveCount(0);

  const manualGroupId = await createUserGroup(
    control,
    ['https://manual.example.com/a', 'https://manual.example.com/b'],
    'Manual',
  );
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await expect(options.locator('#grouped-tabs')).toBeVisible();
  const manualRow = options.locator('#grouped-tabs article').filter({ hasText: 'User group' });
  await expect(manualRow).toHaveCount(1);
  const manualTitleInput = manualRow.getByLabel('Group title');
  await expect(manualTitleInput).toHaveValue('Manual');
  await expect(manualRow.getByRole('button', { name: 'Dissolve group' })).toBeVisible();
  await expect(manualRow.locator('button[aria-expanded]')).toHaveCount(1);
  await expect(manualRow.getByRole('button', { name: 'Reset', exact: true })).toHaveCount(0);

  await manualTitleInput.fill('Manual Renamed');
  await manualTitleInput.press('Tab');
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(options, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      const group = snapshot.data?.groups.find((candidate) => candidate.groupId === manualGroupId);
      return group ? { title: group.title, managed: group.managedByTameTabs } : null;
    })
    .toEqual({ title: 'Manual Renamed', managed: false });

  await manualRow.getByRole('button', { name: 'Group color for Manual Renamed' }).click();
  const optionsPalette = options.getByRole('group', { name: 'Choose color' });
  await expect(optionsPalette).toBeVisible();
  await optionsPalette.getByRole('button', { name: 'orange', exact: true }).click();
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(options, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      const group = snapshot.data?.groups.find((candidate) => candidate.groupId === manualGroupId);
      return group ? { color: group.color, managed: group.managedByTameTabs } : null;
    })
    .toEqual({ color: 'orange', managed: false });

  await expect(manualRow.getByRole('button', { name: 'Ungroup', exact: true })).toHaveCount(2);
  await manualRow.getByRole('button', { name: 'Ungroup', exact: true }).first().click();
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(options, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      return snapshot.data?.groups.find((candidate) => candidate.groupId === manualGroupId)?.tabs
        .length;
    })
    .toBe(1);

  await manualRow.getByRole('button', { name: 'Dissolve group' }).click();
  await expect(manualRow).toHaveCount(0);
  await expect
    .poll(async () => {
      const snapshot = await sendMessage<WindowGroupSnapshot>(options, {
        type: 'GET_WINDOW_SNAPSHOT',
        windowId,
      });
      return snapshot.data?.groups.some((candidate) => candidate.groupId === manualGroupId);
    })
    .toBe(false);

  for (const page of [popup, options, control]) {
    if (!page.isClosed()) await page.close();
  }
});
