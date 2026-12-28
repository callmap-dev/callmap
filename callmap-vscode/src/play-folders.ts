import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';

const foldersAbove = (file: string): readonly string[] => {
  const folder = posix.dirname(file);
  return folder === '.' ? [''] : [folder, ...foldersAbove(folder)];
};

const holdsJest = (folder: string): boolean => {
  const manifest = join(folder, 'package.json');
  if (!existsSync(manifest)) return false;
  try {
    createRequire(manifest).resolve('jest');
    return true;
  } catch {
    return false;
  }
};

/** The folders above the changed files that have a package and can load Jest, the deepest first. They are empty for the root. */
export const jestFoldersOf = (root: string, files: readonly string[]): readonly string[] =>
  [...new Set(files.flatMap(foldersAbove))]
    .filter((folder) => holdsJest(join(root, folder)))
    .sort((left, right) => right.length - left.length || (left < right ? -1 : 1));
