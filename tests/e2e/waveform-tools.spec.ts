import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { SAMPLE_VCD_TEXT } from '../../src/app/infrastructure/adapters/vcd/SampleVcd';

test('organizes buses, compares a reference and exports an annotated snapshot', async ({ page }) => {
  test.setTimeout(60_000);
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
  await page.getByLabel('Project name', { exact: true }).fill('waveform_tools');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.keyboard.press('ControlOrMeta+2');
  await page.getByRole('button', { name: 'Load sample trace', exact: true }).click();
  const wave = page.locator('canvas[aria-label="Waveform canvas"]');
  await expect(wave).toBeVisible();
  const clock = page.locator('.wave-row').filter({ has: page.getByText('clk', { exact: true }) });
  await clock.click();
  await page.getByRole('button', { name: 'New group', exact: true }).click();
  await page.getByRole('button', { name: 'Hide Group 1', exact: true }).click();
  await expect(clock).toHaveCount(0);
  await page.getByRole('button', { name: 'Show Group 1', exact: true }).click();
  await expect(clock).toHaveCount(1);
  await page.getByRole('button', { name: 'Expand wr_ptr[3:0]', exact: true }).click();
  await expect(page.locator('.wave-row--bit')).toHaveCount(4);
  await page
    .locator('.ant-collapse-header')
    .filter({ hasText: /^Compare/ })
    .click();
  await page
    .locator('app-comparison-panel input[type=file]')
    .setInputFiles({ name: 'reference.vcd', mimeType: 'text/plain', buffer: Buffer.from(SAMPLE_VCD_TEXT) });
  await expect(page.getByText('reference.vcd', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Auto-map', exact: true }).click();
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(page.getByText(/0 of \d+ pairs differ/)).toBeVisible();
  const [report] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Report', exact: true }).click(),
  ]);
  const reportPath = await report.path();
  expect(reportPath).not.toBeNull();
  const json = JSON.parse(await readFile(reportPath!, 'utf8'));
  expect(json.totals.failing).toBe(0);
  expect(json.comparisons.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Measure A/B', exact: true }).click();
  await wave.click({ position: { x: 100, y: 60 } });
  await wave.click({ position: { x: 200, y: 60 } });
  await expect(page.getByRole('button', { name: 'Delete marker pair 1', exact: true })).toBeVisible();
  await page
    .locator('.ant-collapse-header')
    .filter({ hasText: /^Snapshots/ })
    .click();
  await page.getByRole('button', { name: 'Capture view', exact: true }).click();
  const preview = page.locator('.snapshot-thumb');
  await expect(preview).toBeVisible();
  await expect(preview).toHaveJSProperty('complete', true);
  const originalHeight = await preview.evaluate((image) => (image as HTMLImageElement).naturalHeight);
  await page.getByRole('button', { name: 'Annotate', exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: /Annotate/ });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Rectangle', exact: true }).click();
  const overlay = dialog.locator('svg[aria-label="Annotation drawing area"]');
  const bounds = await overlay.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds!.x + 50, bounds!.y + 40);
  await page.mouse.down();
  await page.mouse.move(bounds!.x + 150, bounds!.y + 100);
  await page.mouse.up();
  await expect(overlay.locator('g rect')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Text', exact: true }).click();
  await dialog.getByLabel('Annotation text', { exact: true }).fill('Review this transition');
  await overlay.click({ position: { x: 100, y: 160 } });
  await expect(overlay.locator('text')).toContainText('Review this transition');
  await dialog.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(overlay.locator('text')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(overlay.locator('text')).toContainText('Review this transition');
  await dialog
    .getByLabel('Description rendered below the exported image', { exact: true })
    .fill('Clock and bus comparison review.');
  await dialog.getByRole('button', { name: 'Save capture', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Clock and bus comparison review.', { exact: true })).toBeVisible();
  const [image] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PNG', exact: true }).click(),
  ]);
  const imagePath = await image.path();
  const bytes = await readFile(imagePath!);
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(400);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(originalHeight);
  await page.getByRole('button', { name: 'Delete marker pair 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete marker pair 1', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.getByRole('button', { name: 'Restore view', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete marker pair 1', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('builds, maps, validates and analyzes a protocol against exact waveform data', async ({ page }) => {
  page.setDefaultTimeout(10_000);
  test.setTimeout(60_000);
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
  await page.getByLabel('Project name', { exact: true }).fill('protocol_tools');
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.keyboard.press('ControlOrMeta+2');
  await page.getByRole('button', { name: 'Load sample trace', exact: true }).click();
  await page
    .locator('.ant-collapse-header')
    .filter({ hasText: /^Protocol/ })
    .click();
  await page.getByRole('button', { name: 'Map a protocol', exact: true }).click();
  const workspace = page.getByRole('dialog').filter({ hasText: 'Protocol mapping' });
  await expect(workspace).toBeVisible();
  await workspace.getByRole('button', { name: /Build in app/ }).click();
  await workspace
    .locator('.protocol-field', { hasText: 'Name' })
    .first()
    .locator('input')
    .fill('FIFO Transfer');
  await workspace
    .locator('nz-card', { hasText: 'Start event' })
    .locator('.protocol-field', { hasText: 'Key' })
    .locator('input')
    .fill('wr_en');
  await workspace
    .locator('nz-card', { hasText: 'Completion event' })
    .locator('.protocol-field', { hasText: 'Key' })
    .locator('input')
    .fill('rd_en');
  await workspace.getByRole('button', { name: 'Create protocol', exact: true }).click();
  await workspace.getByRole('button', { name: /Map VCD signals/ }).click();
  await workspace.getByRole('button', { name: 'Auto-map by name', exact: true }).click();
  await workspace.locator('nz-select').first().click();
  await page.locator('.cdk-overlay-container').getByText('soc_top.clk [1]', { exact: true }).click();
  await expect(workspace.getByRole('button', { name: 'Save mapping', exact: true })).toBeDisabled();
  await workspace.getByRole('button', { name: 'Validate mapping', exact: true }).click();
  await expect(workspace.getByRole('button', { name: 'Save mapping', exact: true })).toBeEnabled();
  await workspace.getByRole('button', { name: 'Save mapping', exact: true }).click();
  await expect(workspace).toHaveCount(0);
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await expect(page.locator('.analysis-summary')).toContainText('100 edges');
  await expect(page.getByRole('heading', { name: 'Transactions', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sample trace', exact: true }).click();
  await expect(
    page.getByText('FIFO Transfer mapping restored for this dump.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analyze', exact: true })).toBeEnabled();
  expect(errors).toEqual([]);
});
