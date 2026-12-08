import { describe, expect, it, vi } from 'vitest';
import { ok, type Result } from '@core/result/Result';
import { HttpWorkspaceRepository } from './HttpWorkspaceRepository';
import type { HttpClient } from './HttpClient';

const serverWorkspace = {
  id: 'ws-1',
  name: 'workspaceA',
  directory_name: 'workspaceA',
  slug: 'workspacea',
  description: null,
  path: '/home/arun/edvformal_workspaces/workspaceA',
  owner_id: 'u-1',
  project_count: 3,
  created_at: '2026-09-09T10:00:00Z',
  updated_at: '2026-09-09T10:05:00Z',
};

const stubHttp = () => {
  const get = vi.fn((): Promise<Result<unknown>> => Promise.resolve(ok([serverWorkspace])));
  const post = vi.fn((): Promise<Result<unknown>> => Promise.resolve(ok(serverWorkspace)));
  return { client: { get, post } as unknown as HttpClient, get, post };
};

describe('HttpWorkspaceRepository', () => {
  it('lists recent workspaces from the plain-array endpoint', async () => {
    const { client, get } = stubHttp();
    const result = await new HttpWorkspaceRepository(client).listRecent();

    expect(get).toHaveBeenCalledWith('/workspaces/recent');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([
      {
        id: 'ws-1',
        name: 'workspaceA',
        path: '/home/arun/edvformal_workspaces/workspaceA',
        topModule: '',
        mode: 'bmc',
        fileCount: 0,
        projectCount: 3,
        lastOpenedAt: '2026-09-09T10:05:00Z',
      },
    ]);
  });

  it('creates a workspace via the /new action route', async () => {
    const { client, post } = stubHttp();
    await new HttpWorkspaceRepository(client).create({ name: 'workspaceA' });

    expect(post).toHaveBeenCalledWith('/workspaces/new', {
      name: 'workspaceA',
    });
  });

  it('opens a workspace by id via the /open action route', async () => {
    const { client, post } = stubHttp();
    const result = await new HttpWorkspaceRepository(client).open('ws-1');

    expect(post).toHaveBeenCalledWith('/workspaces/open', { id: 'ws-1' });
    expect(result.ok).toBe(true);
  });

  it('opens a workspace by path via the same /open action route', async () => {
    const { client, post } = stubHttp();
    const path = '/home/arun/edvformal_workspaces/workspaceA';
    const result = await new HttpWorkspaceRepository(client).openByPath(path);

    expect(post).toHaveBeenCalledWith('/workspaces/open', { path });
    expect(result.ok).toBe(true);
  });
});
