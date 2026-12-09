import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
test('scans ZIP modules, retries multipart upload without recreating the project and opens the selected source', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let creates = 0,
    uploads = 0;
  let runText = 'set_project zip_project\nset_appmode FPV\n';
  const stamp = '2026-12-08T00:00:00Z';
  const workspace = {
    id: 'w',
    name: 'upload_workspace',
    directory_name: 'upload_workspace',
    slug: 'upload_workspace',
    description: null,
    path: '/work/upload_workspace',
    owner_id: 'test',
    project_count: 0,
    created_at: stamp,
    updated_at: stamp,
  };
  const project = {
    id: 'p',
    name: 'zip_project',
    directory_name: 'zip_project',
    slug: 'zip_project',
    description: null,
    path: '/work/upload_workspace/zip_project',
    workspace_id: 'w',
    owner_id: 'test',
    status: 'active',
    top_module: 'zip_chip',
    size_bytes: 100,
    created_at: stamp,
    updated_at: stamp,
  };
  const node = (name: string, path: string, directory = false) => ({
    name,
    path,
    is_directory: directory,
    size: 100,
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
  await page.routeWebSocket('**/api/v1/projects/p/**', (socket) => {
    if (socket.url().includes('/files/watch'))
      socket.send(JSON.stringify({ type: 'ready', path: '', degraded: false }));
    else if (socket.url().includes('/run/watch'))
      socket.send(
        JSON.stringify({
          state: 'idle',
          command: null,
          started_at: null,
          finished_at: null,
          exit_code: null,
          log_tail: [],
        }),
      );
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
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const json = (value: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
    if (path === '/api/v1/workspaces/recent') return json([workspace]);
    if (path === '/api/v1/workspaces/open') return json(workspace);
    if (path === '/api/v1/workspaces/w/projects') {
      if (request.method() === 'POST') {
        creates++;
        expect(request.postDataJSON()).toMatchObject({ name: 'zip_project', top_module: 'zip_chip' });
        return json(project, 201);
      }
      return json({ items: [], total: 0 });
    }
    if (path === '/api/v1/projects/p/files/upload') {
      uploads++;
      const body = request.postDataBuffer()!.toString('latin1');
      expect(request.headers()['content-type']).toContain('multipart/form-data');
      expect(body).toContain('name="path"\r\n\r\ndesign');
      expect(body).toContain('filename="project-sources.zip"');
      if (uploads === 1)
        return json({ error: { code: 'SERVER_ERROR', message: 'Temporary upload failure' } }, 503);
      return json([node('chip.sv', 'design/rtl/chip.sv')]);
    }
    if (path === '/api/v1/projects/p/run')
      return json({
        state: 'idle',
        command: null,
        started_at: null,
        finished_at: null,
        exit_code: null,
        log_tail: [],
      });
    if (path === '/api/v1/projects/p/files/content') {
      const filePath = url.searchParams.get('path') ?? '';
      if (request.method() === 'PUT') {
        const body = request.postDataJSON();
        runText = body.content;
        return json({ path: filePath || body.path, content: runText, truncated: false });
      }
      return json({
        path: filePath,
        content: filePath === 'run/run.tcl' ? runText : 'module zip_chip(input clk); endmodule',
        truncated: false,
      });
    }
    if (path === '/api/v1/projects/p/files') {
      const dir = url.searchParams.get('path') ?? '';
      return json({
        path: dir,
        truncated: false,
        entries:
          dir === ''
            ? [node('design', 'design', true), node('run', 'run', true)]
            : dir === 'run'
              ? [node('run.tcl', 'run/run.tcl'), node('rules.csv', 'run/rules.csv')]
              : dir === 'design'
                ? [node('rtl', 'design/rtl', true)]
                : [node('chip.sv', 'design/rtl/chip.sv'), node('sources.f', 'design/rtl/sources.f')],
      });
    }
    if (path === '/api/v1/projects/p/properties')
      return json({ available: false, running: false, results: [], assumes: [], fcv_mode: null });
    throw new Error('Unexpected endpoint ' + request.method() + ' ' + path);
  });
  await page.goto('/');
  await page.getByRole('button', { name: /upload_workspace/ }).click();
  await page.getByRole('button', { name: /Create a project/ }).click();
  await page.getByLabel('Project name', { exact: true }).fill('bad-name');
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.getByRole('alert')).toContainText('Hyphens');
  await page.getByLabel('Project name', { exact: true }).fill('zip project');
  await page.getByRole('button', { name: /Next/ }).click();
  await page
    .locator('.wizard-sources-card input[type=file]')
    .setInputFiles(fileURLToPath(new URL('../fixtures/project-sources.zip', import.meta.url)));
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByLabel('Top module', { exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /zip_chip rtl\/chip.sv/ })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /comment_only/ })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: /not_hdl/ })).toHaveCount(0);
  await page.getByRole('menuitem', { name: /zip_chip rtl\/chip.sv/ }).click();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.getByText('Top source: design/rtl/chip.sv', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create Project', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('source upload failed');
  await expect(page.getByRole('button', { name: 'Continue without sources', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Retry source upload', exact: true }).click();
  await page.locator('.app-mode-card').filter({ hasText: 'FCV' }).click();
  await page.getByRole('button', { name: /Continue in FCV/ }).click();
  await expect(page).toHaveURL(/\/files$/);
  await expect(page.getByRole('tab', { name: 'chip.sv', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'run.tcl', exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('module zip_chip');
  await page.getByRole('button', { name: /TCL/ }).click();
  await page
    .getByRole('button', { name: /Browse/ })
    .first()
    .click();
  let picker = page.getByRole('dialog').filter({ hasText: /Select design files/ });
  await picker.getByRole('row', { name: '../design/rtl/chip.sv' }).click();
  await expect(picker.getByRole('row', { name: '../run/rules.csv' })).toHaveCount(0);
  await picker.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(page.getByLabel('Source paths').first()).toHaveValue('../design/rtl/chip.sv');
  await page
    .getByRole('button', { name: /Browse/ })
    .nth(1)
    .click();
  picker = page.getByRole('dialog').filter({ hasText: /Select file list files/ });
  await picker.getByRole('row', { name: '../design/rtl/sources.f' }).click();
  await expect(picker.getByRole('row', { name: '../design/rtl/chip.sv' })).toHaveCount(0);
  await picker.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(page.getByLabel('File list').first()).toHaveValue('../design/rtl/sources.f');
  await page.getByRole('button', { name: /Browse/ }).click();
  picker = page.getByRole('dialog').filter({ hasText: /Select connectivity files/ });
  await picker.getByRole('row', { name: '../run/rules.csv' }).click();
  await picker.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(page.getByLabel('Connectivity file')).toHaveValue('../run/rules.csv');
  expect(creates).toBe(1);
  expect(uploads).toBe(2);
  expect(runText).toContain('set_appmode FCV');
  expect(errors).toEqual([]);
});
