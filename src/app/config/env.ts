export type DataSource = 'mock' | 'http';
export interface RuntimeConfig {
  readonly dataSource: DataSource;
  readonly apiBaseUrl: string;
  readonly wsUrl: string;
  readonly appVersion: string;
  readonly enableDevtools: boolean;
  readonly isProduction: boolean;
}
// Load public/config.js before the Angular bundle to override deployment settings.
declare global {
  interface Window {
    EDVFORMAL_CONFIG?: Partial<RuntimeConfig>;
  }
}
const overrides = typeof window === 'undefined' ? {} : (window.EDVFORMAL_CONFIG ?? {});
export const env: RuntimeConfig = {
  dataSource: 'http',
  apiBaseUrl: '/api/v1',
  wsUrl: '/ws',
  appVersion: '0.9.0-angular',
  enableDevtools: false,
  isProduction: true,
  ...overrides,
};
