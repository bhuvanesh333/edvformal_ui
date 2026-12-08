import { describe, expect, it, vi } from 'vitest';
import { ok, type Result } from '@core/result/Result';
import { HttpWorkspaceFilesAdapter } from './HttpWorkspaceFilesAdapter';
import type { HttpClient } from './HttpClient';

const listing = {
  path: 'run',
  truncated: false,
  entries: [
    {
      name: 'engine_0',
      path: 'run/engine_0',
      is_directory: true,
      size: null,
      modified_at: '2026-09-09T10:00:00Z',
      has_children: false,
      children: null,
    },
    {
      name: 'fifo_proof.sby',
      path: 'run/fifo_proof.sby',
      is_directory: false,
      size: 214,
      modified_at: null,
      has_children: null,
      children: null,
    },
  ],
};

const stubHttp = (response: unknown = listing) => {
  const get = vi.fn((): Promise<Result<unknown>> => Promise.resolve(ok(response)));
  return { client: { get } as unknown as HttpClient, get };
};

describe('HttpWorkspaceFilesAdapter', () => {
  it('requests the listing endpoint with path and depth', async () => {
    const { client, get } = stubHttp();
    await new HttpWorkspaceFilesAdapter(client, '/api/v1').listDirectory('p 1', 'run', 2);

    expect(get).toHaveBeenCalledWith('/projects/p%201/files?depth=2&path=run');
  });

  it('omits an empty path so the root is listed', async () => {
    const { client, get } = stubHttp();
    await new HttpWorkspaceFilesAdapter(client, '/api/v1').listDirectory('p1');

    expect(get).toHaveBeenCalledWith('/projects/p1/files?depth=1');
  });

  it('maps the server payload onto the domain shape', async () => {
    const { client } = stubHttp();
    const result = await new HttpWorkspaceFilesAdapter(client, '/api/v1').listDirectory('p1', 'run');

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value).toEqual({
      path: 'run',
      truncated: false,
      entries: [
        {
          name: 'engine_0',
          path: 'run/engine_0',
          isDirectory: true,
          modifiedAt: '2026-09-09T10:00:00Z',
          hasChildren: false,
        },
        {
          name: 'fifo_proof.sby',
          path: 'run/fifo_proof.sby',
          isDirectory: false,
          sizeBytes: 214,
        },
      ],
    });
  });

  it('builds the watch url from the api base, swapping http for ws', () => {
    const opened: string[] = [];
    class CapturingSocket {
      static readonly CLOSED = 3;
      readyState = 0;
      onopen: (() => void) | null = null;
      onmessage: unknown = null;
      onclose: unknown = null;
      onerror: unknown = null;
      constructor(url: string) {
        opened.push(url);
      }
      close(): void {}
    }
    vi.stubGlobal('WebSocket', CapturingSocket);

    const { client } = stubHttp();
    const stop = new HttpWorkspaceFilesAdapter(client, 'http://localhost:8000/api/v1').watch(
      'p1',
      'run',
      () => {},
    );
    stop();

    expect(opened).toEqual(['ws://localhost:8000/api/v1/projects/p1/files/watch?path=run']);
    vi.unstubAllGlobals();
  });
});
