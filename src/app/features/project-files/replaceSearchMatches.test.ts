import { expect, it, vi } from 'vitest';
import { ok, err, domainError } from '@core/result/Result';
import type { WorkspaceFilesPort } from '@core/ports';
import { replaceSearchMatches } from './replaceSearchMatches';
it('re-reads and replaces literal matches once per file, preserving unrelated current edits', async () => {
  const readFile = vi.fn(async () => ok('new external text\na.b A.B aXb\n'));
  const writeFile = vi.fn(async (_id: string, _path: string, text: string) => ok(text));
  const files = { readFile, writeFile } as unknown as WorkspaceFilesPort;
  const result = await replaceSearchMatches(files, 'p', ['a.sv', 'a.sv'], 'a.b', 'value');
  expect(result).toEqual({ changed: ['a.sv'], failed: [] });
  expect(writeFile).toHaveBeenCalledExactlyOnceWith('p', 'a.sv', 'new external text\nvalue value aXb\n');
});
it('reports individual read and write failures while continuing other files', async () => {
  const files = {
    readFile: vi.fn(async (_id: string, path: string) =>
      path === 'unreadable' ? err(domainError('UNKNOWN', 'offline')) : ok('old'),
    ),
    writeFile: vi.fn(async (_id: string, path: string) =>
      path === 'unwritable' ? err(domainError('UNKNOWN', 'offline')) : ok('new'),
    ),
  } as unknown as WorkspaceFilesPort;
  expect(await replaceSearchMatches(files, 'p', ['unreadable', 'unwritable', 'good'], 'old', 'new')).toEqual({
    changed: ['good'],
    failed: ['unreadable', 'unwritable'],
  });
});
it('honors case sensitivity and skips unchanged files', async () => {
  const writeFile = vi.fn();
  const files = { readFile: vi.fn(async () => ok('OLD')), writeFile } as unknown as WorkspaceFilesPort;
  expect(await replaceSearchMatches(files, 'p', ['a.sv'], 'old', 'new', true)).toEqual({
    changed: [],
    failed: [],
  });
  expect(writeFile).not.toHaveBeenCalled();
});
