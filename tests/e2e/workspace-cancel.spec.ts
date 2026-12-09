import { expect, test } from '@playwright/test';
test('validates workspace names and cancels the project wizard back to the picker', async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/');
  await page.getByLabel('Workspace name', { exact: true }).fill('bad/name');
  await page.getByLabel('Search recent workspaces').focus();
  await expect(page.getByRole('alert')).toContainText('path separators');
  await expect(page.getByRole('button', { name: 'Create workspace', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name').fill('draft_project');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /Back to projects/ }).click();
  await expect(page.getByLabel('Project name')).toHaveCount(0);
  await page.getByRole('button', { name: /Create a project/ }).click();
  await expect(page.getByLabel('Project name')).toHaveValue('');
});
