import { expect, test } from '@playwright/test';
import type { RtlLogic } from '../../src/app/core/domain/models/schematic';
function design(module: string, child: string | null): RtlLogic {
  return {
    module,
    ports: [
      { id: 'in', name: 'A', direction: 'input', bits: 1 },
      { id: 'out', name: 'Y', direction: 'output', bits: 1 },
    ],
    cells: child
      ? [
          {
            id: 'u_child',
            name: 'child',
            statement: null,
            label: child,
            detail: 'Instance of ' + child,
            type: child,
            symbol: 'instance',
            source: { path: 'rtl/' + module + '.sv', line: 10 },
            pins: [
              { name: 'A', label: 'A', direction: 'input', bits: 1, net: 'data', constant: null },
              { name: 'Y', label: 'Y', direction: 'output', bits: 1, net: 'result', constant: null },
            ],
          },
        ]
      : [],
    connections: child
      ? [
          {
            id: 'input',
            net: 'data',
            bits: 1,
            source: 'in',
            sourcePin: 'A',
            target: 'u_child',
            targetPin: 'A',
          },
          {
            id: 'output',
            net: 'result',
            bits: 1,
            source: 'u_child',
            sourcePin: 'Y',
            target: 'out',
            targetPin: 'Y',
          },
        ]
      : [],
    warnings: [],
  };
}
test('expands nested RTL instances in place, traces pins, collapses descendants and reuses property highlights', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requests: { cell: string | null; parent: string | null }[] = [];
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'http',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.route('**/api/v1/projects/p/schematic/logic**', (route) => {
    const body = route.request().postDataJSON();
    const cell = body.instanceCellId ?? null,
      parent = body.parentModule ?? null;
    requests.push({ cell, parent });
    const logic = !cell
      ? design('top', 'middle')
      : parent === 'top'
        ? design('middle', 'leaf')
        : design('leaf', null);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(logic) });
  });
  await page.goto('/rtl-schematic-view?projectId=p&module=top');
  const svg = page.getByLabel('RTL schematic', { exact: true });
  await expect(svg).toBeVisible();
  const first = svg.getByRole('button', { name: 'Expand middle', exact: true });
  await expect(first).toBeVisible();
  await expect(svg.locator('g[data-path="u_child"]')).toHaveCount(1);
  await first.click();
  await expect(svg.getByRole('button', { name: 'Collapse middle', exact: true })).toBeVisible();
  await expect(svg.getByRole('button', { name: 'Expand leaf', exact: true })).toBeVisible();
  await svg.getByRole('button', { name: 'Expand leaf', exact: true }).click();
  await expect(svg.getByRole('button', { name: 'Collapse leaf', exact: true })).toBeVisible();
  expect(requests).toEqual([
    { cell: null, parent: null },
    { cell: 'u_child', parent: 'top' },
    { cell: 'u_child', parent: 'middle' },
  ]);
  await page.getByRole('button', { name: 'Fit diagram', exact: true }).click();
  const pin = svg.getByRole('button', { name: 'Trace middle.A', exact: true });
  await pin.click();
  await expect(page.getByRole('button', { name: 'Clear trace', exact: true })).toBeVisible();
  await expect(svg.locator(':scope > g > path.highlight')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear trace', exact: true }).click();
  await expect(svg.locator(':scope > g > path.highlight')).toHaveCount(0);
  await page.evaluate(() =>
    window.postMessage(
      { type: 'edvformal:rtl-logic-highlight', signalNames: ['data'], propertyName: 'p_fifo' },
      location.origin,
    ),
  );
  await expect(page.getByText('Highlighting: p_fifo', { exact: true })).toBeVisible();
  await expect(svg.locator('path.highlight').first()).toBeVisible();
  await page.getByRole('button', { name: 'Clear highlight', exact: true }).click();
  await expect(page.getByText('Highlighting: p_fifo', { exact: true })).toHaveCount(0);
  await svg
    .locator('g[data-path="u_child"] > rect.card-border')
    .click({ button: 'right', position: { x: 20, y: 10 } });
  await page.getByRole('menuitem', { name: 'Collapse instance', exact: true }).click();
  await expect(svg.getByRole('button', { name: 'Expand middle', exact: true })).toBeVisible();
  await expect(svg.getByRole('button', { name: 'Collapse leaf', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit diagram', exact: true }).click();
  const before = await svg.locator(':scope > g').getAttribute('transform');
  await svg.hover();
  await page.mouse.wheel(0, -120);
  await expect(svg.locator(':scope > g')).not.toHaveAttribute('transform', before!);
  const canvasBox = await svg.boundingBox();
  expect(canvasBox).not.toBeNull();
  const transform = await svg.locator(':scope > g').getAttribute('transform');
  await page.mouse.move(canvasBox!.x + 20, canvasBox!.y + 20);
  await page.mouse.down();
  await page.mouse.move(canvasBox!.x + 90, canvasBox!.y + 70);
  await page.mouse.up();
  await expect(svg.locator(':scope > g')).not.toHaveAttribute('transform', transform!);
  await page.getByRole('button', { name: 'Fit diagram', exact: true }).click();
  await svg.getByRole('button', { name: 'Expand middle', exact: true }).click();
  await expect(svg.getByRole('button', { name: 'Collapse middle', exact: true })).toBeVisible();
  await svg.focus();
  const keyboardBefore = await svg.locator(':scope > g').getAttribute('transform');
  await svg.press('ArrowRight');
  await expect(svg.locator(':scope > g')).not.toHaveAttribute('transform', keyboardBefore!);
  await svg.press('Home');
  await page.screenshot({ path: 'test-results/rtl-schematic-expanded.png' });
  expect(errors).toEqual([]);
});
