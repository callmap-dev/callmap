import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { git } from '../../packages/conformance/src/fixture-repo.ts';
import { tempDir } from '../../test/temp-dir.ts';

export type Files = Readonly<Record<string, string>>;

export interface PlayRepo {
  readonly folder: string;
  readonly base: string;
}

const PACKAGES = join(import.meta.dirname, '..', '..', 'node_modules');

export const JEST_FILES: Files = {
  'package.json': JSON.stringify({ name: 'shop', private: true }),
  '.gitignore': 'node_modules\n.env\n',
  'babel.config.cjs': `module.exports = {
  presets: ['@babel/preset-typescript'],
  plugins: ['@babel/plugin-transform-modules-commonjs'],
};
`,
  'jest.config.cjs': `module.exports = { setupFiles: ['<rootDir>/jest.setup.ts'] };
`,
  // A mock factory can hold a named function, and the Babel plugin of Jest checks each name in it.
  'jest.setup.ts': `jest.mock('node:os', () => ({ hostname: () => 'a-mock' }));
`,
};

export const VITEST_FILES: Files = {
  'package.json': JSON.stringify({
    name: 'shop',
    private: true,
    devDependencies: { vitest: '*' },
  }),
  '.gitignore': 'node_modules\n.env\n',
  'vitest.config.mts': `export default {
  test: { globals: true, setupFiles: ['./vitest.setup.ts'] },
};
`,
  'vitest.setup.ts': `import { vi } from 'vitest';

vi.mock('node:os', () => ({ hostname: () => 'a-mock' }));
`,
};

export type ToolName = 'Jest' | 'Vitest';

export const TOOL_FILES: Readonly<Record<ToolName, Files>> = {
  Jest: JEST_FILES,
  Vitest: VITEST_FILES,
};

const write = (folder: string, files: Files): void => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
};

const commit = (folder: string, message: string): string => {
  git(folder, 'add', '--all');
  git(folder, 'commit', '--quiet', '--allow-empty', '--message', message);
  return git(folder, 'rev-parse', 'HEAD');
};

/** A repo with one commit for the old code, and one for the new code on a branch. */
export const playRepo = ({
  base,
  branch = {},
  gone = [],
  hasPackages = true,
}: {
  readonly base: Files;
  readonly branch?: Files;
  readonly gone?: readonly string[];
  readonly hasPackages?: boolean;
}): PlayRepo => {
  const folder = tempDir('callmap-play-repo-');
  git(folder, 'init', '--quiet', '--initial-branch', 'main');
  write(folder, base);
  const baseCommit = commit(folder, 'the old code');
  git(folder, 'checkout', '--quiet', '-b', 'feature');
  for (const path of gone) rmSync(join(folder, path));
  write(folder, branch);
  commit(folder, 'the new code');
  if (hasPackages) symlinkSync(PACKAGES, join(folder, 'node_modules'));
  return { folder, base: baseCommit };
};
