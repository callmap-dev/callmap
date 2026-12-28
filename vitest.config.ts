import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // VS Code gives the module `vscode` to an extension, and npm has only its types.
    alias: {
      vscode: fileURLToPath(new URL('callmap-vscode/test/fake-vscode.ts', import.meta.url)),
    },
  },
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'callmap-ts/test/**/*.test.ts',
      'callmap-go/test/**/*.test.ts',
      'callmap-vscode/test/**/*.test.ts',
      'play-ts/test/**/*.test.ts',
      'test/**/*.test.ts',
    ],
    environment: 'node',
    maxWorkers: '50%',
    // A test that runs the command or `go` takes seconds alone, and many times more under the load of the whole suite.
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
