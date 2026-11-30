import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REVIEW_INPUT_AS_IN_THE_FIXTURE, reviewCaseOf } from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';
import { commitFile, git } from '../fixture-repo.ts';

const trackedFilesOf = (repo: string): readonly string[] =>
  git(repo, 'ls-files')
    .split('\n')
    .filter((line) => line !== '');

const copyEveryTrackedFileInto = (repo: string, folder: string): void => {
  for (const path of trackedFilesOf(repo)) {
    const copy = join(repo, folder, path);
    mkdirSync(dirname(copy), { recursive: true });
    cpSync(join(repo, path), copy);
  }
};

const commitACopyOfTheRepoIn =
  (folder: string) =>
  (repo: string): void => {
    copyEveryTrackedFileInto(repo, folder);
    git(repo, 'add', '--force', folder);
    git(repo, 'commit', '--quiet', '--message', `copy the repo into ${folder}`);
  };

const skipped = (rule: string, folder: string, language?: string): ContractCase => ({
  ...reviewCaseOf(
    `the walk rules: ${rule}`,
    commitACopyOfTheRepoIn(folder),
    [],
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
  ...(language === undefined ? {} : { language }),
});

const IGNORED = 'generated';

export const THE_WALK_RULES: readonly ContractCase[] = [
  skipped(
    'the walk skips a folder named node_modules, also when git tracks its files',
    'node_modules',
  ),
  skipped('the walk skips a folder named vendor, also when git tracks its files', 'vendor'),
  skipped(
    'the walk skips a folder whose name starts with a dot, also when git tracks its files',
    '.cache',
  ),
  skipped(
    'the Go walk skips a folder named testdata, also when git tracks its files',
    'testdata',
    'go',
  ),
  skipped(
    'the Go walk skips a folder whose name starts with _, also when git tracks its files',
    '_examples',
    'go',
  ),
  reviewCaseOf(
    'the walk rules: the walk does not enter a folder that git ignores',
    (repo) => {
      commitFile(repo, '.gitignore', `${IGNORED}/\n`);
      copyEveryTrackedFileInto(repo, IGNORED);
    },
    [],
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
];
