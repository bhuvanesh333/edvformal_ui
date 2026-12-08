import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  resolve: {
    alias: {
      '@app': at('./src/app'),
      '@core': at('./src/app/core'),
      '@infra': at('./src/app/infrastructure'),
      '@shared': at('./src/app/shared'),
      '@config': at('./src/app/config'),
      '@features': at('./src/app/features'),
    },
  },
  test: {
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    pool: 'forks',
    maxWorkers: 2,
  },
});
