import { expect, test, type Page } from '@playwright/test';

async function explorer(page: Page, rejectFirstCopy = false) {
  const stamp = '2026-12-09T00:00:00Z';
  const workspace = {
    id: 'w',
    name: 'clipboard_workspace',
    directory_name: 'clipboard_workspace',
    slug: 'clipboard_workspace',
    description: null,
    path: '/work/clipboard_workspace',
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
    path: workspace.path + '/Edveon',
    workspace_id: 'w',
    owner_id: 'test',
    status: 'active',
    top_module: 'alu_unit',
    size_bytes: 100,
    created_at: stamp,
    updated_at: stamp,
  };
  const entries = new Map<string, boolean>([
    ['design', true],
    ['props', true],
    ['run', true],
    ['prep.sv', false],
    ['run/run.tcl', false],
  ]);
  const operations: { kind: string; path: string; new_path: string }[] = [];
  const node = (path: string) => ({
    name: path.split('/').pop(),
    path,
    is_directory: entries.get(path) ?? false,
    size: 100,
    modified_at: stamp,
    has_children: entries.get(path) ?? false,
    children: null,
  });
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.EDVFORMAL_CONFIG={dataSource:'http',apiBaseUrl:'/api/v1',wsUrl:'/ws'};",
    }),
  );
  await page.routeWebSocket('**/api/v1/projects/p/**', (socket) => {
    if (socket.url().includes('/run/watch'))
      socket.send(
        JSON.stringify({
          state: null,
          command: null,
          started_at: null,
          finished_at: null,
          exit_code: null,
          log_tail: [],
        }),
      );
    else if (socket.url().includes('/files/watch'))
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
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    const json = (value: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
    if (path === '/api/v1/workspaces/recent') return json([workspace]);
    if (path === '/api/v1/workspaces/open') return json(workspace);
    if (path === '/api/v1/workspaces/w/projects') return json({ items: [project], total: 1 });
    if (path.endsWith('/run'))
      return json({
        state: null,
        command: null,
        started_at: null,
        finished_at: null,
        exit_code: null,
        log_tail: [],
      });
    if (path.endsWith('/properties'))
      return json({ available: false, running: false, results: [], assumes: [], fcv_mode: null });
    if (path.endsWith('/files/copy') || path.endsWith('/files/move')) {
      const body = request.postDataJSON();
      operations.push({ kind: path.endsWith('/copy') ? 'copy' : 'move', ...body });
      if (rejectFirstCopy && path.endsWith('/copy')) {
        rejectFirstCopy = false;
        return json(
          { error: { code: 'CONFLICT', message: 'A file already exists in the destination.' } },
          409,
        );
      }
      entries.set(body.new_path, entries.get(body.path) ?? false);
      if (path.endsWith('/move')) entries.delete(body.path);
      return json(node(body.new_path));
    }
    if (path.endsWith('/files')) {
      if (request.method() === 'POST') {
        const body = request.postDataJSON();
        entries.set(body.path, body.is_directory);
        operations.push({ kind: 'create', path: body.path, new_path: body.path });
        return json(node(body.path), 201);
      }
      const dir = url.searchParams.get('path') ?? '';
      return json({
        path: dir,
        truncated: false,
        entries: [...entries.keys()]
          .filter((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '') === dir)
          .map(node),
      });
    }
    if (path.endsWith('/files/content')) {
      const filePath = url.searchParams.get('path') ?? '';
      return json({
        path: filePath,
        content:
          filePath === 'run/run.tcl'
            ? 'set_project Edveon\nset_appmode FPV\n'
            : 'module alu_unit;\nendmodule\n',
        truncated: false,
      });
    }
    throw new Error('Unexpected Explorer endpoint ' + path);
  });
  await page.goto('/');
  await page.locator('.launcher-workspace-card').click();
  await page.locator('.project-picker-card').click();
  await expect(page.getByRole('tree', { name: 'Project files' })).toBeVisible();
  return { operations, entries };
}

test('toolbar Paste copies into the selected folder and refreshes its children', async ({ page }) => {
  const { operations } = await explorer(page);
  const source = page.getByRole('treeitem', { name: 'prep.sv', exact: true });
  await source.click({ button: 'right' });
  await page.locator('.ant-dropdown-menu-item').filter({ hasText: /Copy/ }).click();
  const design = page.getByRole('treeitem', { name: 'design', exact: true });
  await design.click();
  await expect(design).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: 'prep.sv', exact: true })).toHaveCount(2);
  expect(operations).toEqual([{ kind: 'copy', path: 'prep.sv', new_path: 'design/prep.sv' }]);
  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toBeEnabled();
});

test('keyboard cut/paste moves into the selected folder and keeps the edited document', async ({ page }) => {
  const { operations } = await explorer(page);
  const source = page.getByRole('treeitem', { name: 'prep.sv', exact: true });
  await source.click();
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('module alu_unit');
  await page.locator('.monaco-editor textarea').first().focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('// retained draft');
  await expect(page.locator('.editor-status').getByText('unsaved', { exact: true })).toBeVisible();
  await source.click();
  await source.press('ControlOrMeta+x');
  const design = page.getByRole('treeitem', { name: 'design', exact: true });
  await design.click();
  await design.press('ControlOrMeta+v');
  await expect(page.locator('[role=treeitem][aria-level="1"][aria-label="prep.sv"]')).toHaveCount(0);
  await expect(page.locator('[role=treeitem][aria-level="2"][aria-label="prep.sv"]')).toHaveCount(1);
  expect(operations).toEqual([{ kind: 'move', path: 'prep.sv', new_path: 'design/prep.sv' }]);
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('// retained draft');
  await expect(page.locator('.editor-status').getByText('unsaved', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toBeDisabled();
});

test('folder context-menu Paste uses its own destination and preserves clipboard after errors', async ({
  page,
}) => {
  const { operations } = await explorer(page, true);
  const source = page.getByRole('treeitem', { name: 'prep.sv', exact: true });
  await source.click();
  await source.press('ControlOrMeta+c');
  const props = page.getByRole('treeitem', { name: 'props', exact: true });
  await props.click({ button: 'right' });
  await page.locator('.ant-dropdown-menu-item').filter({ hasText: /Paste/ }).click();
  await expect(page.locator('app-project-files-screen > .explorer-screen')).toContainText(
    'A file already exists in the destination.',
  );
  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toBeEnabled();
  await props.click();
  await page.getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(page.locator('[role=treeitem][aria-level="2"][aria-label="prep.sv"]')).toHaveCount(1);
  expect(operations.map((o) => o.new_path)).toEqual(['props/prep.sv', 'props/prep.sv']);
});

test('blocks pasting a folder into itself and creates new files in the selected folder', async ({ page }) => {
  const { operations } = await explorer(page);
  const design = page.getByRole('treeitem', { name: 'design', exact: true });
  await design.click();
  await design.press('ControlOrMeta+c');
  await design.press('ControlOrMeta+v');
  await expect(page.locator('.ant-message')).toContainText('Cannot paste a folder into itself.');
  expect(operations).toEqual([]);
  await page.getByRole('button', { name: 'New file', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('new.sv');
  await page.getByRole('dialog').getByRole('button', { name: 'OK', exact: true }).click();
  await expect(page.getByRole('treeitem', { name: 'new.sv', exact: true })).toBeVisible();
  expect(operations).toEqual([{ kind: 'create', path: 'design/new.sv', new_path: 'design/new.sv' }]);
});
