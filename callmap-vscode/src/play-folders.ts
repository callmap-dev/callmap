import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';

const foldersAbove = (file: string): readonly string[] => {
  const folder = posix.dirname(file);
  return folder === '.' ? [''] : [folder, ...foldersAbove(folder)];
};

const TEST_TOOLS = ['jest', 'vitest'];

const canLoad = (manifest: string, tool: string): boolean => {
  try {
    createRequire(manifest).resolve(`${tool}/package.json`);
    return true;
  } catch {
    return false;
  }
};

const holdsTestTool = (folder: string): boolean => {
  const manifest = join(folder, 'package.json');
  return existsSync(manifest) && TEST_TOOLS.some((tool) => canLoad(manifest, tool));
};

/** The folders above the changed files that have a package and can load Jest or Vitest, the deepest first. They are empty for the root. */
export const testFoldersOf = (root: string, files: readonly string[]): readonly string[] =>
  [...new Set(files.flatMap(foldersAbove))]
    .filter((folder) => holdsTestTool(join(root, folder)))
    .sort((left, right) => right.length - left.length || (left < right ? -1 : 1));
