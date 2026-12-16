import path from 'node:path';
import { defineProject } from 'vitest/config';

export default defineProject({
  resolve: {
    alias: {
      // Shared hub code (repo-root packages/hub-kit); tsconfig.json maps the same path for tsc/tsx.
      '@zamil/hub-kit': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        '..',
        'packages',
        'hub-kit',
        'src',
      ),
    },
  },
  test: {
    name: 'api',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
