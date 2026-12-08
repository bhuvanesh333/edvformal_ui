import { describe, expect, it } from 'vitest';
import { isOk, unwrap } from '@core/result/Result';
import { MockWorkspaceFilesAdapter } from './MockWorkspaceFilesAdapter';
import { SEED_SOURCE_FILES } from './seed/projectSeed';

const adapter = new MockWorkspaceFilesAdapter();

describe('MockWorkspaceFilesAdapter', () => {
  it('lists the source scaffold alongside the seed directories', async () => {
    const listing = unwrap(await adapter.listDirectory('p1'));

    expect(listing.path).toBe('');
    expect(listing.entries.map((entry) => entry.name)).toEqual(['design', 'fv', 'logs', 'rtl', 'run']);
    expect(listing.entries.every((entry) => entry.isDirectory)).toBe(true);
  });

  it('lists one level at a time', async () => {
    const rtl = unwrap(await adapter.listDirectory('p1', 'rtl'));

    // Directories first, then files — the server's order.
    expect(rtl.entries.map((entry) => entry.name)).toEqual(['arb', 'clk', 'csr', 'fifo', 'soc_top.v']);
    expect(rtl.entries.find((entry) => entry.name === 'arb')?.children).toBeUndefined();
  });

  it('expands eagerly when asked for depth', async () => {
    const rtl = unwrap(await adapter.listDirectory('p1', 'rtl', 2));
    const fifo = rtl.entries.find((entry) => entry.name === 'fifo');

    expect(fifo?.children?.map((entry) => entry.name)).toEqual(['fifo_ctrl.v']);
  });

  /**
   * The point of building the tree from the seed: every leaf must be a file the
   * project repository can actually read, or the explorer opens onto errors.
   */
  it('only exposes files the seeded project can serve', async () => {
    const seeded = new Set(SEED_SOURCE_FILES.map((file) => file.path));
    const walk = async (path: string): Promise<string[]> => {
      const listing = unwrap(await adapter.listDirectory('p1', path));
      const found: string[] = [];
      for (const entry of listing.entries) {
        if (entry.isDirectory) found.push(...(await walk(entry.path)));
        else found.push(entry.path);
      }
      return found;
    };

    const files = await walk('');
    const sources = files.filter((path) => /\.(v|sv|sva)$/.test(path));

    expect(sources.length).toBe(SEED_SOURCE_FILES.length);
    for (const path of sources) expect(seeded.has(path)).toBe(true);
  });

  it('reports an unknown directory as not found', async () => {
    expect(isOk(await adapter.listDirectory('p1', 'nope'))).toBe(false);
  });

  it('announces itself ready and then reports a change', async () => {
    const events: string[] = [];
    const stop = adapter.watch('p1', '', (event) => events.push(event.type));

    expect(events).toEqual(['ready']);
    await new Promise((resolve) => setTimeout(resolve, 1600));
    expect(events).toEqual(['ready', 'changes']);
    stop();
  });
});
