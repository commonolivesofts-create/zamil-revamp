import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // Shared hub code (repo-root packages/hub-kit); tsconfig.json maps the same path for tsc/tsx.
      '@zamil/hub-kit': path.resolve(import.meta.dirname, '..', '..', '..', 'packages', 'hub-kit', 'src'),
    },
  },
  test: { include: ['src/**/*.test.ts'], testTimeout: 20000 },
});
