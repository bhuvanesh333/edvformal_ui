/** Only these public settings may be exposed to the browser. */
export function runtimeConfig(environment) {
  const dataSource = environment.EDVFORMAL_DATA_SOURCE || 'http';
  if (!['http', 'mock'].includes(dataSource)) {
    throw new Error('EDVFORMAL_DATA_SOURCE must be http or mock.');
  }
  const apiBaseUrl = environment.EDVFORMAL_API_BASE_URL || '/api/v1';
  const wsUrl = environment.EDVFORMAL_WS_URL || '/ws';
  for (const [name, value, protocols] of [
    ['EDVFORMAL_API_BASE_URL', apiBaseUrl, ['http:', 'https:']],
    ['EDVFORMAL_WS_URL', wsUrl, ['ws:', 'wss:']],
  ]) {
    if (value.startsWith('/') && !value.startsWith('//')) continue;
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      throw new Error(`${name} must be a root-relative path or an absolute URL.`);
    }
    if (!protocols.includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error(`${name} has an unsupported protocol or contains credentials.`);
    }
  }
  return { dataSource, apiBaseUrl, wsUrl };
}
