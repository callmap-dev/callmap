import { realpathSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

const isBelow = (folder: string, path: string): boolean => {
  const [first] = relative(folder, path).split(sep);
  return first !== '' && first !== '..';
};

/** The absolute path of a repo-relative file. A path that leaves the repo, also through a link, is an error. */
export const repoFileOf = (repoRoot: string, file: string): string => {
  const path = resolve(repoRoot, file);
  if (!isBelow(repoRoot, path) || !isBelow(realpathSync(repoRoot), realpathSync(path)))
    throw new Error(`${file} is not a file of the repo ${repoRoot}`);
  return path;
};
