import { expect, test } from '@playwright/test';
import { SAMPLE_VCD_TEXT } from '../../src/app/infrastructure/adapters/vcd/SampleVcd';
import { FIXTURE_LOGIC_BY_MODULE } from '../../src/app/infrastructure/adapters/schematic/schematicFixture';
import { findRtlOccurrences } from '../../src/app/features/waveform/rtlSourceResolution';

test('uses HTTP adapters to open a floating property trace and reveal its RTL driver', async ({ page }) => {
  test.setTimeout(60_000);
  page.setDefaultTimeout(10_000);
  const errors: string[] = [];
  const unexpected: string[] = [];
  let traceReads = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  const stamp = '2026-12-08T00:00:00Z';
  const workspace = {
    id: 'w1',
    name: 'integration_workspace',
    directory_name: 'integration_workspace',
    slug: 'integration_workspace',
    description: null,
    path: '/work/integration_workspace',
    owner_id: 'test',
    project_count: 1,
    created_at: stamp,
    updated_at: stamp,
  };
  const project = {
    id: 'p1',
    name: 'fifo_project',
    directory_name: 'fifo_project',
    slug: 'fifo_project',
    description: null,
    path: '/work/integration_workspace/fifo_project',
    workspace_id: 'w1',
    owner_id: 'test',
    status: 'active',
    top_module: 'fifo_ctrl',
    size_bytes: 1000,
    created_at: stamp,
    updated_at: stamp,
  };
  const run = {
    state: 'completed',
    command: 'edvformal',
    started_at: stamp,
    finished_at: stamp,
    exit_code: 0,
    log_tail: ['Verification completed.'],
  };
  const logic = FIXTURE_LOGIC_BY_MODULE['fifo_ctrl']!;
  const driver = findRtlOccurrences(logic.cells, 'full').drivers[0]!;
  const vcd = SAMPLE_VCD_TEXT.replace('$scope module soc_top $end', '$scope module fifo_ctrl $end')
    .replace('$scope module u_fifo $end\n', '')
    .replace('$upscope $end\n', '');
  const file = (name: string, path: string, directory: boolean) => ({
    name,
    path,
    is_directory: directory,
    size: directory ? null : 1000,
    modified_at: stamp,
    has_children: directory,
    children: null,
  });
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'http',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.routeWebSocket('**/api/v1/projects/p1/**', (socket) => {
    if (socket.url().includes('/files/watch'))
      socket.send(JSON.stringify({ type: 'ready', path: '', degraded: false }));
    else if (socket.url().includes('/run/watch')) socket.send(JSON.stringify(run));
    else
      socket.onMessage((message) => {
        const request = JSON.parse(message.toString());
        if (request.id !== undefined)
          socket.send(
            JSON.stringify({
              jsonrpc: '2.0',
              id: request.id,
              result: request.method === 'initialize' ? { capabilities: {} } : null,
            }),
          );
      });
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body: unknown) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/api/v1/workspaces/recent') return json([workspace]);
    if (path === '/api/v1/workspaces/open') return json(workspace);
    if (path === '/api/v1/workspaces/w1/projects') return json({ items: [project], total: 1 });
    if (path === '/api/v1/projects/p1/run') return json(run);
    if (path === '/api/v1/projects/p1/properties')
      return json({
        available: true,
        running: false,
        top_module: 'fifo_ctrl',
        solver: 'z3',
        total_elapsed_seconds: 1,
        assumes: [
          {
            name: 'input_stable',
            source_file: driver.source.path,
            line: 7,
            definition: 'assume property ($stable(full));',
          },
        ],
        fcv_mode: null,
        results: [
          {
            name: 'fifo_not_full',
            kind: 'assert',
            status: 'FAIL',
            depth: 5,
            depth_bounded: true,
            elapsed: 1,
            detail: 'Counterexample found.',
            line: 14,
            engine: 'z3',
            trace_vcd: 'run/trace.vcd',
            source_file: driver.source.path,
            definition: 'assert property (!full);',
            fcv: null,
            max_depth: null,
          },
          ...['safe', 'bounded'].map((name, index) => ({
            name: 'fifo.checks.' + name,
            kind: 'assert',
            status: index === 0 ? 'PASS' : 'RUNNING',
            depth: 3,
            depth_bounded: false,
            elapsed: 0,
            detail: '',
            engine: 'z3',
            max_depth: 20,
            line: null,
            trace_vcd: null,
            source_file: null,
            definition: null,
            fcv: null,
          })),
        ],
      });
    if (path === '/api/v1/projects/p1/files') {
      const directory = url.searchParams.get('path') ?? '';
      return json({
        path: directory,
        truncated: false,
        entries:
          directory === ''
            ? [file('rtl', 'rtl', true)]
            : directory === 'rtl'
              ? [file('fifo', 'rtl/fifo', true)]
              : [file('fifo_ctrl.v', driver.source.path, false)],
      });
    }
    if (path === '/api/v1/projects/p1/files/content') {
      const filePath = url.searchParams.get('path') ?? '';
      if (filePath === 'run/trace.vcd') {
        traceReads++;
        return json({ path: filePath, content: vcd, truncated: false });
      }
      return json({
        path: filePath,
        content: Array.from({ length: 40 }, (_, index) =>
          index === 0
            ? 'module fifo_ctrl;'
            : index === driver.source.line - 1
              ? 'assign full = (wr_ptr == rd_ptr);'
              : index === 39
                ? 'endmodule'
                : '// Source line ' + (index + 1),
        ).join('\n'),
        truncated: false,
      });
    }
    if (path === '/api/v1/projects/p1/schematic/logic') return json(logic);
    unexpected.push(route.request().method() + ' ' + path);
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: '{"error":{"message":"Unexpected test endpoint"}}',
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /integration_workspace/ }).click();
  await page.locator('.project-picker-card').filter({ hasText: 'fifo_project' }).click();
  await page.getByRole('button', { name: /PROPS/ }).click();
  const results = page.getByRole('table', { name: 'Property results', exact: true });
  const group = results.getByRole('button', { name: /fifo.checks \(2\)/ });
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await group.click();
  await expect(results.getByRole('button', { name: 'safe', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(results.getByRole('button', { name: 'safe', exact: true })).toBeVisible();
  await expect(
    results.getByRole('button', { name: 'bounded', exact: true }).locator('..').locator('..'),
  ).toContainText('3/20');
  await page.locator('summary').filter({ hasText: 'Status' }).click();
  await page.getByRole('checkbox', { name: 'falsified', exact: true }).check();
  await expect(results.getByRole('button', { name: 'safe', exact: true })).toHaveCount(0);
  await expect(results.getByRole('button', { name: 'fifo_not_full', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear status filters', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Status' }).click();
  await page.locator('summary').filter({ hasText: 'Columns' }).click();
  await page.getByRole('checkbox', { name: 'Depth', exact: true }).uncheck();
  await expect(results.getByRole('columnheader', { name: 'Depth', exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Depth', exact: true }).check();
  await page.locator('summary').filter({ hasText: 'Columns' }).click();
  await page.getByRole('button', { name: 'assume', exact: true }).click();
  await page.getByLabel('Filter properties', { exact: true }).fill('not_present');
  await expect(page.getByRole('button', { name: 'input_stable', exact: true })).toHaveCount(0);
  await page.getByLabel('Filter properties', { exact: true }).fill('stable');
  await page.getByRole('button', { name: 'input_stable', exact: true }).click();
  await expect(page.locator('app-property-detail-pane')).toContainText('assume property ($stable(full));');
  await expect(page.getByRole('button', { name: 'View trace', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close property details', exact: true }).click();
  await page.getByLabel('Filter properties', { exact: true }).fill('');
  await page.getByRole('button', { name: 'all', exact: true }).click();
  await page.getByRole('button', { name: 'fifo_not_full', exact: true }).click();
  const separator = page.getByRole('separator', { name: 'Resize property details', exact: true });
  await expect(separator).toHaveAttribute('aria-valuenow', '340');
  const edge = await separator.boundingBox();
  expect(edge).not.toBeNull();
  await page.mouse.move(edge!.x + 3, edge!.y + 100);
  await page.mouse.down();
  await page.mouse.move(edge!.x - 77, edge!.y + 100);
  await page.mouse.up();
  await expect(separator).toHaveAttribute('aria-valuenow', '420');
  await separator.focus();
  await separator.press('ArrowLeft');
  await expect(separator).toHaveAttribute('aria-valuenow', '440');
  expect(await page.evaluate(() => localStorage.getItem('edvformal:properties:detail-width'))).toBe('440');

  await page.getByRole('button', { name: 'View trace', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Trace viewer', exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel('Waveform canvas')).toBeVisible();
  await panel.getByRole('button', { name: 'Full screen', exact: true }).click();
  await expect(panel).toHaveClass(/fullscreen/);
  await panel.getByRole('button', { name: 'Exit full screen', exact: true }).click();
  const signal = panel.locator('.wave-row').filter({ has: page.getByText('full', { exact: true }) });
  await signal.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Go to RTL', exact: true })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Go to RTL', exact: true }).click();
  const occurrences = page.getByRole('dialog', { name: /Go to RTL/ });
  await expect(occurrences).toBeVisible();
  await expect(occurrences.getByText(/Driven at/)).toBeVisible();
  await occurrences
    .getByRole('button', {
      name: new RegExp(
        driver.source.path.split('/').pop()!.replaceAll('.', '\\.') + ':' + driver.source.line,
      ),
    })
    .first()
    .click();
  await expect(page).toHaveURL(/\/files$/);
  await expect(panel.getByRole('button', { name: 'Restore trace viewer', exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'fifo_ctrl.v', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Restore trace viewer', exact: true }).click();
  await expect(panel.getByLabel('Waveform canvas')).toBeVisible();
  expect(traceReads).toBe(1);
  await panel.getByRole('button', { name: 'Close trace viewer', exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
