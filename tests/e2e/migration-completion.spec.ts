import { expect, test, type Page } from '@playwright/test';

async function start(page: Page, route: string) {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/' + route);
  // Isolate direct review routes from the unrelated workspace startup overlay.
  await expect(page.locator('app-workspace-launcher')).toBeAttached();
  await page.locator('app-workspace-launcher').evaluate((node) => node.remove());
}

for (const [route, title] of [
  ['clock', 'Clock Viewer'],
  ['combo-loop', 'Combo Loop Viewer'],
  ['proof-grid', 'ProofGrid Manager'],
  ['proof-structure', 'Proof Structure'],
  ['profiler', 'Complexity'],
  ['fta', 'Testbench'],
  ['fec', 'Equivalence'],
]) {
  test(`renders ${route}, including loaded data and canvas at desktop and narrow widths`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await start(page, route);
    await expect(page.locator('.migrated-analysis')).toContainText(title);
    await expect(page.locator('.migrated-analysis .ant-skeleton')).toHaveCount(0);
    const canvas = page.locator('.migrated-analysis canvas');
    for (let i = 0; i < (await canvas.count()); i++) {
      await expect
        .poll(() => canvas.nth(i).evaluate((node: HTMLCanvasElement) => node.width))
        .toBeGreaterThan(100);
      expect(
        await canvas.nth(i).evaluate((node: HTMLCanvasElement) =>
          node
            .getContext('2d')!
            .getImageData(0, 0, node.width, node.height)
            .data.some((v) => v !== 0),
        ),
      ).toBe(true);
    }
    if (route === 'proof-structure')
      await expect
        .poll(() => canvas.first().evaluate((node: HTMLCanvasElement) => node.height))
        .toBeGreaterThan(300);
    if (route === 'combo-loop')
      await expect
        .poll(() =>
          page
            .locator('.heatmap-row .ant-progress-bg')
            .first()
            .evaluate((node) => node.getBoundingClientRect().width),
        )
        .toBeGreaterThan(50);
    if (route === 'proof-grid') {
      const rows = page.locator('.property-row');
      await rows.nth(1).click();
      await expect(rows.nth(1)).toHaveClass(/property-row--selected/);
    }
    await page.setViewportSize({ width: 850, height: 800 });
    await expect(page.locator('.migrated-analysis .screen')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
test('guards typing shortcuts, opens file and search dialogs and preserves rounded corners', async ({
  page,
}) => {
  await start(page, 'editor');
  await page.getByRole('button', { name: 'Open file', exact: true }).click();
  const picker = page.getByRole('dialog').filter({ hasText: 'Open File' });
  await expect(picker).toBeVisible();
  expect(
    await page
      .locator('.ant-modal-content')
      .evaluate((node) => parseFloat(getComputedStyle(node).borderRadius)),
  ).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('ControlOrMeta+Shift+f');
  const find = page.getByRole('dialog').filter({ hasText: 'Find in Files' });
  await expect(find).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(find).toHaveCount(0);
  const input = page.getByRole('textbox', { name: 'Search signals, properties', exact: true });
  await input.fill('module');
  await input.press('ControlOrMeta+1');
  await expect(page).toHaveURL(/\/editor$/);
  await input.press('ControlOrMeta+k');
  await expect(page.getByRole('textbox', { name: 'Find a command', exact: true })).toBeVisible();
});

test('recovers a failed screen while preserving shell navigation', async ({ page }) => {
  await start(page, 'clock');
  await expect(page.locator('.migrated-analysis')).toContainText('Clock Viewer');
  await page.evaluate(() =>
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('Migration recovery check') })),
  );
  await expect(page.getByText('This screen failed to render', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'File', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.migrated-analysis')).toContainText('Clock Viewer');
});
test('opens a legacy source read-only in the browser and selects files in the editor', async ({ page }) => {
  await start(page, 'source');
  await expect(page.locator('app-source-browser-screen')).toContainText('Design Hierarchy');
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('module');
  await page.locator('.monaco-editor textarea').first().focus();
  await page.keyboard.type('UNEXPECTED_EDIT');
  await expect(page.locator('.monaco-editor .view-lines')).not.toContainText('UNEXPECTED_EDIT');
  await start(page, 'editor');
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('module');
  await page.getByRole('button', { name: 'Open file', exact: true }).click();
  const picker = page.getByRole('dialog').filter({ hasText: 'Open File' });
  await expect(picker.locator('tbody tr')).not.toHaveCount(0);
  await picker.locator('tbody button').first().click();
  await expect(picker).toHaveCount(0);
});

test('validates Add Source Files and Add Directory dialogs', async ({ page }) => {
  await start(page, 'editor');
  for (const title of ['Add Source Files', 'Add Directory']) {
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('textbox', { name: 'Find a command', exact: true }).fill(title);
    await page.locator('.command-palette-item').first().click();
    const dialog = page.getByRole('dialog').filter({ hasText: title });
    await dialog
      .getByRole('button', { name: title === 'Add Directory' ? 'Scan & Add' : 'Add', exact: true })
      .click();
    await expect(dialog.locator('nz-alert')).toContainText(
      title === 'Add Directory' ? 'Enter a directory to scan.' : 'Enter at least one path or glob.',
    );
    await dialog
      .getByRole('textbox', { name: 'Source paths', exact: true })
      .fill(title === 'Add Directory' ? 'rtl' : 'rtl/extra.sv');
    await dialog
      .getByRole('button', { name: title === 'Add Directory' ? 'Scan & Add' : 'Add', exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/files$/);
  }
});

test('searches a project inside the Find in Files modal', async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'soc_top_fpv', exact: true }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('modal_search');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.keyboard.press('ControlOrMeta+Shift+f');
  const dialog = page.getByRole('dialog').filter({ hasText: 'Find in Files' });
  await dialog.getByRole('textbox', { name: 'Search query', exact: true }).fill('posedge');
  await dialog.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(dialog).toContainText('2 matches in 2 files');
  await expect(dialog).toContainText('alu.sv');
  await expect(dialog).toContainText('alu_props.sv');
  await expect(dialog.getByRole('button', { name: 'Replace All', exact: true })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Replace with', exact: true }).fill('negedge');
  await dialog.getByRole('button', { name: 'Replace All', exact: true }).click();
  const confirmation = page.getByRole('dialog').filter({ hasText: 'Replace in files?' });
  await expect(confirmation).toContainText('2 matches across 2 files');
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toContainText('2 matches in 2 files');
});
