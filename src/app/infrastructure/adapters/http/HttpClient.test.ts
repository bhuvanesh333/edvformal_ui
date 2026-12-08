import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from './HttpClient';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const textResponse = (status: number, statusText: string, body: string) =>
  new Response(body, { status, statusText });

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpClient error handling', () => {
  it('extracts the server envelope message instead of the raw JSON body', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(409, {
        error: {
          code: 'conflict',
          message: "A workspace named 'demo_workspace' already exists.",
        },
        request_id: 'abc123',
      }),
    );

    const result = await new HttpClient('/api/v1').post('/workspaces/new', {
      name: 'demo_workspace',
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({
      code: 'CONFLICT',
      message: "A workspace named 'demo_workspace' already exists.",
    });
  });

  it('maps each status to the matching domain error code', async () => {
    const cases: Array<[number, string]> = [
      [404, 'NOT_FOUND'],
      [409, 'CONFLICT'],
      [422, 'VALIDATION_FAILED'],
      [400, 'VALIDATION_FAILED'],
      [500, 'TRANSPORT_FAILED'],
    ];

    for (const [status, code] of cases) {
      vi.mocked(fetch).mockResolvedValue(
        jsonResponse(status, {
          error: { code: 'x', message: 'server said so' },
        }),
      );
      const result = await new HttpClient('/api/v1').get('/anything');
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).toBe(code);
      expect(result.error.message).toBe('server said so');
    }
  });

  it('falls back to the raw body for a response that is not the server envelope', async () => {
    vi.mocked(fetch).mockResolvedValue(textResponse(502, 'Bad Gateway', 'upstream connect error'));

    const result = await new HttpClient('/api/v1').get('/anything');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({
      code: 'TRANSPORT_FAILED',
      message: 'upstream connect error',
    });
  });

  it('falls back to the status line for a genuinely empty error body', async () => {
    vi.mocked(fetch).mockResolvedValue(textResponse(404, 'Not Found', ''));

    const result = await new HttpClient('/api/v1').get('/anything');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({
      code: 'NOT_FOUND',
      message: '404 Not Found',
    });
  });

  it('turns a network failure into a transport error without throwing', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await new HttpClient('/api/v1').get('/anything');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TRANSPORT_FAILED');
    expect(result.error.message).toBe('Failed to fetch');
  });
});
