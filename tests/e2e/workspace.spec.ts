import { expect, test } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
});
test('opens a workspace, creates a project and saves edits in Monaco', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('.launcher-heading')).toHaveText('Create a workspace');
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('angular_smoke');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByLabel('Top module', { exact: true }).fill('soc_top');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await expect(page).toHaveURL(/\/files$/);
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.getByRole('button', { name: /EXPLORER/ }).click();
  await expect(page.getByRole('tree', { name: 'Project files' })).toBeVisible();
  await page.getByRole('treeitem', { name: 'rtl', exact: true }).click();
  await page.getByRole('treeitem').filter({ hasText: 'soc_top.v' }).click();
  await expect(page.locator('.monaco-editor').first()).toBeVisible();
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('module');
  expect(errors).toEqual([]);
  await page.locator('.monaco-editor textarea').first().focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('\n// Angular migration smoke test');
  await expect(page.locator('.editor-status').getByText('unsaved', { exact: true })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.editor-status').getByText('unsaved', { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
test('keeps popup viewers outside workspace startup overlays', async ({ page }) => {
  await page.goto('/cex-viewer');
  await expect(page.locator('app-workspace-launcher')).toHaveCount(0);
  await expect(page.locator('app-cex-viewer-page')).toBeVisible();
});
test('renders a VCD in the worker and canvas, validates TCL and saves connectivity rules', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('verification_smoke');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByLabel('Top module', { exact: true }).fill('soc_top');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await expect(page).toHaveURL(/\/files$/);
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.getByRole('button', { name: /EXPLORER/ }).click();
  await page.keyboard.press('ControlOrMeta+2');
  await page.getByRole('button', { name: 'Load sample trace', exact: true }).click();
  await expect(page.locator('canvas[aria-label="Waveform canvas"]')).toBeVisible();
  await expect(page.locator('app-hierarchy-panel .hierarchy-row--signal').first()).toBeVisible();
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.locator('canvas[aria-label="Waveform canvas"]').click({ position: { x: 100, y: 60 } });
  await expect(page.locator('.readout-metric').filter({ hasText: 'cursor' })).not.toContainText('—');
  await page.getByRole('button', { name: /TCL/ }).click();
  await expect(page.getByText('TCL Generator', { exact: true }).first()).toBeVisible();
  await page
    .getByRole('button', { name: /Browse/ })
    .first()
    .click();
  const sourceDialog = page.getByRole('dialog').filter({ hasText: /Select .* files from the project/ });
  await expect(sourceDialog.getByText(/No matching .* files found in the project yet./)).toBeVisible();
  await sourceDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('textbox', { name: 'Source paths' }).first().fill('rtl/soc_top.v');
  await expect(page.getByRole('button', { name: 'Create / Update Script', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Create / Update Script', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'FCV', exact: true }).click();
  await page.getByRole('button', { name: 'Edit rule' }).first().click();
  const rule = page.getByRole('dialog').filter({ hasText: 'Edit connectivity rule' });
  await rule.getByLabel('name', { exact: true }).fill('connect_data');
  await rule.getByLabel('src', { exact: true }).fill('soc_top.in');
  await rule.getByLabel('dest', { exact: true }).fill('soc_top.out');
  await rule.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /CFG/ }).click();
  await page.getByRole('button', { name: /Daylight/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'light');
  expect(errors).toEqual([]);
});
test('shows backend assistant responses streamed over SSE', async ({ page }) => {
  await page.route('**/api/v1/chat', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: 'event: session\ndata: {"session_id":"test-thread"}\n\nevent: token\ndata: {"token":"Review the reset assertion."}\n\nevent: done\ndata: {}\n\n',
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('assistant_smoke');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByLabel('Top module', { exact: true }).fill('soc_top');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('textbox', { name: 'Message the assistant', exact: true }).fill('Explain reset');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Review the reset assertion.', { exact: true })).toBeVisible();
});
