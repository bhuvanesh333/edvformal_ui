import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
test('edits theme typography and shape, previews, persists, exports and imports without identity collisions', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('themes_smoke');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.getByRole('button', { name: /CFG/ }).click();
  const root = page.locator('html');
  await page.getByRole('button', { name: /New theme/ }).click();
  const editor = page.getByRole('region', { name: 'Theme editor', exact: true });
  await page.getByLabel('Name', { exact: true }).fill('Workbench');
  await page.getByLabel('Base font size', { exact: true }).fill('17');
  await page.getByLabel('Corner radius', { exact: true }).fill('12');
  await page.getByLabel('Control height', { exact: true }).fill('40');
  await page.getByLabel('Border width', { exact: true }).fill('2');
  await expect(root).not.toHaveCSS('font-size', '17px');
  await page.getByRole('button', { name: 'Preview in app', exact: true }).click();
  await expect(root).toHaveCSS('font-size', '17px');
  await expect(page.getByRole('button', { name: 'Stop previewing', exact: true })).toHaveCSS(
    'border-radius',
    '12px',
  );
  await expect(page.getByRole('button', { name: 'Stop previewing', exact: true })).toHaveCSS(
    'border-width',
    '2px',
  );
  await page.getByRole('button', { name: 'Revert', exact: true }).click();
  await expect(root).not.toHaveCSS('font-size', '17px');
  await page.getByLabel('Name', { exact: true }).fill('Workbench');
  await page.getByLabel('Base font size', { exact: true }).fill('17');
  await page.getByLabel('Corner radius', { exact: true }).fill('12');
  await page.getByRole('button', { name: /Save (theme|changes)/ }).click();
  await expect(editor).toHaveCount(0);
  const card = page.getByRole('article', { name: 'Workbench', exact: true });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: /Edit/ }).click();
  await page.getByLabel('Name', { exact: true }).fill('Workbench edited');
  await page.getByLabel('Base font size', { exact: true }).fill('99');
  await page.getByLabel('Base font size', { exact: true }).press('Tab');
  await expect(page.getByLabel('Base font size', { exact: true })).toHaveValue('20');
  await expect(page.getByRole('button', { name: /Save (theme|changes)/ })).toBeEnabled();
  await page.getByLabel('Base font size', { exact: true }).fill('16');
  await page.getByRole('button', { name: /Save (theme|changes)/ }).click();
  const updated = page.getByRole('article', { name: 'Workbench edited', exact: true });
  await expect(updated).toBeVisible();
  await expect(card).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    updated.getByRole('button', { name: /Export/ }).click(),
  ]);
  const json = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(json.kind).toBe('edvformal-theme');
  expect(json.theme.id).toBe('workbench');
  expect(json.theme.typography.fontSize).toBe(16);
  await page
    .getByLabel('Import theme', { exact: true })
    .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{invalid') });
  await expect(page.getByRole('alert')).toContainText('Not valid JSON');
  await page.getByLabel('Import theme', { exact: true }).setInputFiles({
    name: 'imported.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(json)),
  });
  await expect(page.getByRole('article', { name: 'Workbench edited', exact: true })).toHaveCount(2);
  const imported = page.getByRole('article', { name: 'Workbench edited', exact: true }).last();
  await imported.getByRole('button', { name: /Delete/ }).click();
  await page
    .locator('.ant-popover')
    .getByRole('button', { name: /Delete/ })
    .click();
  await expect(page.getByRole('article', { name: 'Workbench edited', exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Graphite/ }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await updated.getByRole('button', { name: /Workbench edited/ }).click();
  await expect(root).toHaveCSS('font-size', '16px');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('edvformal:theme:custom') ?? '[]')),
  ).toHaveLength(1);
  await page.reload();
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
  expect(errors).toEqual([]);
});
