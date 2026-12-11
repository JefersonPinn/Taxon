import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['test/**/*.spec.js'], testTimeout: 60000, hookTimeout: 60000 },
});
