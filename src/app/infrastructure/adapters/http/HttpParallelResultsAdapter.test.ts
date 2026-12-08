import { describe, expect, it, vi } from 'vitest';
import { ok, type Result } from '@core/result/Result';
import { HttpParallelResultsAdapter } from './HttpParallelResultsAdapter';
import type { HttpClient } from './HttpClient';

/** A live payload: the TCL flow's `summary.json` as the server reads it back
 * while the run is still in flight — one finished property, one the solver is
 * partway through, one it hasn't reported a step for yet. */
const liveBody = {
  available: true,
  running: true,
  top_module: 'fifo_ctrl',
  solver: 'direct',
  total_elapsed_seconds: null,
  results: [
    {
      name: 'a_no_overflow',
      kind: 'assert',
      status: 'PASS',
      depth: 20,
      depth_bounded: true,
      elapsed: 0.42,
      detail: '',
      max_depth: null,
      line: null,
      engine: 'direct',
      trace_vcd: null,
      source_file: null,
      definition: null,
      fcv: null,
    },
    {
      name: 'a_pointers_agree',
      kind: 'assert',
      status: 'RUNNING',
      depth: 7,
      depth_bounded: false,
      elapsed: 0,
      detail: '',
      max_depth: 20,
      line: null,
      engine: 'direct',
      trace_vcd: null,
      source_file: null,
      definition: null,
      fcv: null,
    },
  ],
  assumes: [],
  fcv_mode: null,
};

const stubHttp = (response: unknown = liveBody) => {
  const get = vi.fn((): Promise<Result<unknown>> => Promise.resolve(ok(response)));
  return { client: { get } as unknown as HttpClient, get };
};

describe('HttpParallelResultsAdapter', () => {
  it('requests the project properties endpoint', async () => {
    const { client, get } = stubHttp();
    await new HttpParallelResultsAdapter(client).getResults('p 1');

    expect(get).toHaveBeenCalledWith('/projects/p%201/properties');
  });

  it('carries a live snapshot through: running, RUNNING rows, and their depth budget', async () => {
    const { client } = stubHttp();
    const result = await new HttpParallelResultsAdapter(client).getResults('p1');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.running).toBe(true);

    const [finished, inProgress] = result.value.results;
    expect(finished?.status).toBe('PASS');
    // Only a live row has a budget to count up to — a finished one's stays absent.
    expect(finished?.maxDepth).toBeUndefined();
    expect(inProgress?.status).toBe('RUNNING');
    expect(inProgress?.depth).toBe(7);
    expect(inProgress?.maxDepth).toBe(20);
  });

  it('reads a payload with no `running` field as a finished report', async () => {
    const withoutRunning: Record<string, unknown> = { ...liveBody };
    delete withoutRunning.running;
    const { client } = stubHttp(withoutRunning);
    const result = await new HttpParallelResultsAdapter(client).getResults('p1');

    expect(result.ok && result.value.running).toBe(false);
  });
});
