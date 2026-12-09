import { expect, test } from '@playwright/test';
test('confirms project archive, reports failure, and removes the card on success', async ({ page }) => {
  let deletes = 0;
  const stamp = '2026-12-08T00:00:00Z';
  const workspace = {
    id: 'w',
    name: 'workspace',
    directory_name: 'workspace',
    slug: 'workspace',
    description: null,
    path: '/work/workspace',
    owner_id: 'test',
    project_count: 1,
    created_at: stamp,
    updated_at: stamp,
  };
  const project = {
    id: 'p',
    name: 'demo',
    directory_name: 'demo',
    slug: 'demo',
    description: null,
    path: '/work/workspace/demo',
    workspace_id: 'w',
    owner_id: 'test',
    status: 'active',
    top_module: 'top',
    size_bytes: 100,
    created_at: stamp,
    updated_at: stamp,
  };
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'http',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.route('**/api/v1/**', (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/api/v1/workspaces/recent') return json([workspace]);
    if (path === '/api/v1/workspaces/open') return json(workspace);
    if (path === '/api/v1/workspaces/w/projects') return json({ items: [project], total: 1 });
    if (path === '/api/v1/projects/p' && request.method() === 'DELETE') {
      deletes++;
      return deletes === 1
        ? json({ detail: 'Archive failed' }, 503)
        : route.fulfill({ status: 204, body: '' });
    }
    throw new Error('Unexpected endpoint ' + path);
  });
  await page.goto('/');
  await page.locator('.launcher-workspace-card').click();
  await page.getByRole('button', { name: 'Delete demo', exact: true }).click();
  let dialog = page.getByRole('dialog').filter({ hasText: "Delete 'demo'?" });
  await expect(dialog).toContainText('files remain on disk');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(deletes).toBe(0);
  await expect(page.locator('.project-picker-card').filter({ hasText: 'demo' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete demo' }).click();
  dialog = page.getByRole('dialog').filter({ hasText: "Delete 'demo'?" });
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('alert')).toContainText('Archive failed');
  await expect(page.getByRole('button', { name: 'Delete demo' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete demo' }).click();
  await page
    .getByRole('dialog')
    .filter({ hasText: "Delete 'demo'?" })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByRole('button', { name: 'Delete demo' })).toHaveCount(0);
  expect(deletes).toBe(2);
});
