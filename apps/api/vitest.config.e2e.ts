import { defineConfig } from 'vitest/config';

// End-to-end tests run against a real PostgreSQL database (TEST_DATABASE_URL), with the real migrations.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/env.ts'],
    fileParallelism: false, // the files share one database
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
