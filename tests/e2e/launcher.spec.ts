import { expect, test } from '@playwright/test';
test('searches recent workspaces and opens one by path', async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/');
  const search = page.getByLabel('Search recent workspaces');
  const cards = page.locator('.launcher-workspace-card');
  await expect(cards.first()).toBeVisible();
  await search.fill('SOC_TOP');
  await expect(cards.first()).toContainText('soc_top_fpv');
  await search.fill('no_workspace_match');
  await expect(cards).toHaveCount(0);
  await expect(page.getByText(/No workspaces match/)).toBeVisible();
  await search.fill('[');
  await expect(cards).toHaveCount(0);
  await search.fill('');
  await cards.first().click();
  await expect(page.getByRole('heading', { name: 'Choose a project', exact: true })).toBeVisible();
});
