import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceFilesPort } from '@core/ports/WorkspaceFilesPort';
import { ok, err, domainError } from '@core/result/Result';
import { findTopModulePath } from './open-project-files';
describe('project top module lookup', () => {
  it('searches nested design and property sources and ignores module names in comments', async () => {
    const listDirectory = vi.fn(async (_id: string, path: string) =>
      path === 'props'
        ? err(domainError('NOT_FOUND', 'missing'))
        : ok({
            path,
            truncated: false,
            entries:
              path === 'design'
                ? [{ name: 'nested', path: 'design/nested', isDirectory: true }]
                : [
                    { name: 'a.sv', path: 'design/nested/a.sv', isDirectory: false },
                    { name: 'b.v', path: 'design/nested/b.v', isDirectory: false },
                  ],
          }),
    );
    const readFile = vi.fn(async (_id: string, path: string) =>
      ok(path.endsWith('a.sv') ? '// module chip;\nmodule other; endmodule' : 'module chip; endmodule'),
    );
    const files = { listDirectory, readFile } as unknown as WorkspaceFilesPort;
    expect(await findTopModulePath(files, 'p', 'chip')).toBe('design/nested/b.v');
    expect(await findTopModulePath(files, 'p', '')).toBeNull();
  });
});
