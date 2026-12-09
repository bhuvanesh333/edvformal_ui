import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runtimeConfig } from './runtime-config.mjs';

test('defaults use the same-origin proxy and never expose backend targets or secrets', () => {
  assert.deepEqual(runtimeConfig({ EDVFORMAL_API_URL: 'http://private:8010', SECRET: 'private' }), {
    dataSource: 'http',
    apiBaseUrl: '/api/v1',
    wsUrl: '/ws',
  });
});
test('supports mock mode and public deployment endpoints', () => {
  assert.deepEqual(
    runtimeConfig({
      EDVFORMAL_DATA_SOURCE: 'mock',
      EDVFORMAL_API_BASE_URL: 'https://api.example.com/api/v1',
      EDVFORMAL_WS_URL: 'wss://api.example.com/ws',
    }),
    {
      dataSource: 'mock',
      apiBaseUrl: 'https://api.example.com/api/v1',
      wsUrl: 'wss://api.example.com/ws',
    },
  );
});
test('rejects invalid modes, protocols, credentials and ambiguous relative paths', () => {
  for (const settings of [
    { EDVFORMAL_DATA_SOURCE: 'invalid' },
    { EDVFORMAL_API_BASE_URL: 'api/v1' },
    { EDVFORMAL_API_BASE_URL: '//example.com/api' },
    { EDVFORMAL_API_BASE_URL: 'javascript:alert(1)' },
    { EDVFORMAL_API_BASE_URL: 'https://user:password@example.com/api' },
    { EDVFORMAL_WS_URL: 'https://example.com/ws' },
  ])
    assert.throws(() => runtimeConfig(settings));
});
