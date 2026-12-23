import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
  // Few workers and a long limit, so the tests also pass on a computer that is busy with other things.
  test: { include: ['tests/**/*.test.ts'], maxWorkers: 4, testTimeout: 120_000,
    hookTimeout: 120_000 },
});
