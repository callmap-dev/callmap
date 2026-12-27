import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['callmap-vscode/test-vsix/**/*.test.ts'],
    environment: 'node',
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
