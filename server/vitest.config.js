process.env.NODE_ENV = 'test';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    fileParallelism: false,
    hookTimeout: 30000,
    testTimeout: 30000,
    env: { NODE_ENV: 'test' },
    globalSetup: ['./test/globalSetup.js'],
    include: ['test/**/*.test.js'],
    reporters: ['default'],
  },
});
