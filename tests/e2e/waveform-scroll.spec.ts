import { expect, test } from '@playwright/test';
test('keeps a long waveform canvas viewport-sized and aligned while scrolling', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as any).getContext = function (type: string, ...args: unknown[]) {
      if (type === 'webgl2') return null;
      return (original as any).call(this, type, ...args);
    };
  });
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'mock',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /soc_top_fpv/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('long_trace');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.keyboard.press('ControlOrMeta+2');
  await page.getByRole('button', { name: 'Load sample trace', exact: true }).click();

  const symbols = Array.from({ length: 80 }, (_, i) => String.fromCharCode(33 + i));
  const vcd = [
    '$timescale 1ns $end',
    '$scope module top $end',
    ...symbols.map((id, i) => `$var wire 1 ${id} signal_${String(i).padStart(2, '0')} $end`),
    '$upscope $end',
    '$enddefinitions $end',
    '#0',
    ...symbols.map((id) => '0' + id),
    '#10',
    ...symbols.map((id) => '1' + id),
  ].join('\n');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'long.vcd', mimeType: 'text/plain', buffer: Buffer.from(vcd) });
  const signals = page.locator('app-hierarchy-panel .hierarchy-row--signal');
  await expect(signals).toHaveCount(80);
  await page.locator('app-hierarchy-panel .hierarchy-row--scope').filter({ hasText: 'top' }).dblclick();
  await expect(page.locator('app-waveform-canvas canvas[aria-hidden=true]')).toHaveCSS(
    'visibility',
    'hidden',
  );
  const scroller = page.locator('.wave-scroll');
  const canvas = page.locator('canvas[aria-label="Waveform canvas"]');
  await expect(page.locator('.wave-row')).toHaveCount(80);
  const metrics = await scroller.evaluate((el) => ({ height: el.clientHeight, total: el.scrollHeight }));
  expect(metrics.total).toBeGreaterThan(metrics.height * 2);
  const height = await canvas.evaluate((el) => ({
    css: el.getBoundingClientRect().height,
    pixels: (el as HTMLCanvasElement).height,
    ratio: devicePixelRatio,
  }));
  expect(height.css).toBeLessThanOrEqual(metrics.height + 1);
  expect(height.pixels).toBeLessThanOrEqual((metrics.height + 1) * height.ratio);
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const canvasTop = await canvas.evaluate((el) => el.getBoundingClientRect().top);
  const scrollTop = await scroller.evaluate((el) => el.getBoundingClientRect().top);
  expect(Math.abs(canvasTop - scrollTop)).toBeLessThan(3);
  await expect(page.locator('.wave-row').last()).toBeVisible();
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    (window as any).__capturedLabels = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      if (String(text).startsWith('signal_')) (window as any).__capturedLabels.push({ text, y });
      return original.call(this, text, x, y, ...rest);
    };
  });
  await page
    .locator('.ant-collapse-header')
    .filter({ hasText: /^Snapshots/ })
    .click();
  await page.getByRole('button', { name: 'Capture view', exact: true }).click();
  await expect(page.locator('.snapshot-thumb')).toBeVisible();
  const labels = await page.evaluate(() => (window as any).__capturedLabels as { text: string; y: number }[]);
  expect(labels.some((item) => item.text === 'signal_79')).toBe(true);
  expect(labels.some((item) => item.text === 'signal_00')).toBe(false);
  expect(labels.find((item) => item.text === 'signal_79')!.y).toBeGreaterThan(60);
});
