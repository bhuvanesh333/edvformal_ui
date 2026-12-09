import { expect, test } from '@playwright/test';

const stamp = '2026-12-09T06:00:00Z';
const launchError = "Could not start 'edvformal -f run/run.tcl': [Errno 2] No such file or directory";
for (const delivery of ['poll', 'new-socket', 'immediate'] as const) {
  test(`shows backend launch failure in status, log and Properties (${delivery})`, async ({ page }) => {
    let started = false,
      watches = 0,
      reads = 0;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const workspace = {
      id: 'w',
      name: 'run_review',
      directory_name: 'run_review',
      slug: 'run_review',
      description: null,
      path: '/work/run_review',
      owner_id: 'test',
      project_count: 1,
      created_at: stamp,
      updated_at: stamp,
    };
    const project = {
      id: 'p',
      name: 'Edveon',
      directory_name: 'Edveon',
      slug: 'Edveon',
      description: null,
      path: '/work/run_review/Edveon',
      workspace_id: 'w',
      owner_id: 'test',
      status: 'active',
      top_module: 'alu_unit',
      size_bytes: 100,
      created_at: stamp,
      updated_at: stamp,
    };
    const idle = {
      state: null,
      command: null,
      started_at: null,
      finished_at: null,
      exit_code: null,
      log_tail: [],
    };
    const running = { ...idle, state: 'running', command: 'edvformal -f run/run.tcl', started_at: stamp };
    const failed = { ...running, state: 'failed', finished_at: stamp, log_tail: [launchError] };
    await page.route('**/config.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "window.EDVFORMAL_CONFIG={dataSource:'http',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
      }),
    );
    await page.routeWebSocket('**/api/v1/projects/p/**', (socket) => {
      if (socket.url().includes('/run/watch')) {
        watches++;
        socket.send(JSON.stringify(!started ? idle : delivery === 'poll' ? running : failed));
        // Reproduces a cleanly closed idle/run subscription with no final failure frame.
        socket.close({ code: 1000 });
      } else if (socket.url().includes('/files/watch'))
        socket.send(JSON.stringify({ type: 'ready', path: '', degraded: false }));
      else
        socket.onMessage((message) => {
          const rpc = JSON.parse(message.toString());
          if (rpc.id !== undefined)
            socket.send(
              JSON.stringify({
                jsonrpc: '2.0',
                id: rpc.id,
                result: rpc.method === 'initialize' ? { capabilities: {} } : null,
              }),
            );
        });
    });
    await page.route('**/api/v1/**', (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname;
      const json = (value: unknown) =>
        route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
      if (path === '/api/v1/workspaces/recent') return json([workspace]);
      if (path === '/api/v1/workspaces/open') return json(workspace);
      if (path === '/api/v1/workspaces/w/projects') return json({ items: [project], total: 1 });
      if (path === '/api/v1/projects/p/run') {
        reads++;
        return json(!started ? idle : delivery === 'new-socket' ? running : failed);
      }
      if (path === '/api/v1/projects/p/tcl-run') {
        started = true;
        return json(delivery === 'immediate' ? failed : running);
      }
      if (path.endsWith('/tcl-run/report')) return json({ available: false, lines: [] });
      if (path.endsWith('/properties'))
        return json({ available: false, running: false, results: [], assumes: [], fcv_mode: null });
      if (path.endsWith('/files'))
        return json({ path: url.searchParams.get('path') || '', entries: [], truncated: false });
      if (path.endsWith('/files/content'))
        return json({
          path: url.searchParams.get('path'),
          content: 'set_project Edveon\nset_appmode FPV\n',
          truncated: false,
        });
      throw new Error('Unexpected run test endpoint ' + path);
    });
    await page.goto('/');
    await page.locator('.launcher-workspace-card').click();
    await page.locator('.project-picker-card').click();
    await expect(page.locator('.status-bar')).toContainText('NOT RUNNING');
    await page.locator('app-toolbar').getByRole('button', { name: /Run$/ }).click();
    await expect(page.locator('.status-bar')).toContainText('FAILED');
    await expect(page.locator('.run-log-header')).toContainText('Failed');
    await expect(page.locator('.run-log-panel')).toContainText(launchError);
    await expect(page.locator('app-real-properties-table')).toContainText(
      'No results yet — press Run to generate them.',
    );
    await expect(page.locator('app-real-properties-table')).not.toContainText('Run in progress');
    expect(watches).toBeGreaterThanOrEqual(2);
    if (delivery === 'poll') expect(reads).toBeGreaterThanOrEqual(2);
    expect(errors).toEqual([]);
  });
}
