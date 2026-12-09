import { expect, test } from '@playwright/test';
test('applies, discards and persists editor preferences', async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('preferences_smoke');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.getByRole('button', { name: /CFG/ }).click();
  await page
    .locator('.settings-sider .ant-menu-item')
    .filter({ hasText: /^Editor$/ })
    .click();
  const font = page.locator('.settings-field', { hasText: 'Font size' }).locator('input');
  await font.fill('20');
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(font).toHaveValue('13');
  await font.fill('18');
  await page.locator('.settings-field', { hasText: 'Word wrap' }).getByRole('switch').click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('edvformal:settings:values')!));
  expect(saved.fontSize).toBe(18);
  expect(saved.wordWrap).toBe(true);
  await page.getByRole('button', { name: /EXPLORER/ }).click();
  await page.getByRole('treeitem', { name: 'rtl', exact: true }).click();
  await page.getByRole('treeitem').filter({ hasText: 'soc_top.v' }).click();
  await expect(page.locator('.monaco-editor .view-lines').first()).toHaveCSS('font-size', '18px');
  await page.getByRole('button', { name: /CFG/ }).click();
  await page.getByRole('button', { name: 'Reset defaults', exact: true }).click();
  await expect(font).toHaveValue('13');
});
