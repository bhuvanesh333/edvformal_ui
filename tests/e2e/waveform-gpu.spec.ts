import { expect, test } from '@playwright/test';
test('falls back when the GPU context is lost and resumes when restored', async ({ page }) => {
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
  await page.getByLabel('Project name', { exact: true }).fill('gpu_context');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).click();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await page.getByRole('button', { name: /Continue in FPV/ }).click();
  await page.keyboard.press('ControlOrMeta+2');
  await page.getByRole('button', { name: 'Load sample trace', exact: true }).click();
  const gpu = page.locator('app-waveform-canvas canvas[aria-hidden=true]');
  await expect(gpu).toHaveCSS('visibility', 'visible');
  await page.getByLabel('Waveform renderer').click();
  await page.locator('.cdk-overlay-container').getByText('Renderer: 2D', { exact: true }).click();
  await expect(gpu).toHaveCSS('visibility', 'hidden');
  expect(await page.evaluate(() => localStorage.getItem('edvformal:shell:waveform-renderer'))).toBe(
    '"canvas2d"',
  );
  await page.getByLabel('Waveform renderer').click();
  await page.locator('.cdk-overlay-container').getByText('Renderer: GPU', { exact: true }).click();
  await expect(gpu).toHaveCSS('visibility', 'visible');
  const supported = await gpu.evaluate((canvas) => {
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    (window as any).__loseContext = ext;
    ext.loseContext();
    return true;
  });
  expect(supported).toBe(true);
  await expect(gpu).toHaveCSS('visibility', 'hidden');
  await page
    .locator('.ant-collapse-header')
    .filter({ hasText: /^Snapshots/ })
    .click();
  await page.getByRole('button', { name: 'Capture view', exact: true }).click();
  await expect(page.locator('.snapshot-thumb')).toBeVisible();
  await page.evaluate(() => (window as any).__loseContext.restoreContext());
  await expect(gpu).toHaveCSS('visibility', 'visible');
  expect(errors).toEqual([]);
});
