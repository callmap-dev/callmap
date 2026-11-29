import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitFile, fixtureRepoAt, git } from '../packages/conformance/src/fixture-repo.ts';
import { tempDir } from './temp-dir.ts';

export { commitFile, git };

const FIXTURE = fileURLToPath(new URL('fixture-repos/review', import.meta.url));
const LEVELS = fileURLToPath(new URL('fixture-repos/levels', import.meta.url));
const LONG_NAMES = fileURLToPath(new URL('fixture-repos/long-names', import.meta.url));
const GO = fileURLToPath(new URL('fixture-repos/go', import.meta.url));

const branchRepoOf = (fixture: string): string => {
  const repo = tempDir('callmap-review-');
  fixtureRepoAt(repo, fixture);
  return repo;
};

export const featureBranchRepo = (): string => branchRepoOf(FIXTURE);

export const levelsRepo = (): string => branchRepoOf(LEVELS);

export const longNamesRepo = (): string => branchRepoOf(LONG_NAMES);

export const goRepo = (): string => branchRepoOf(GO);

export const featureBranchRepoWithUnchangedFiles = (): string => {
  const repo = featureBranchRepo();
  git(repo, 'checkout', '--quiet', 'main');
  cpSync(join(FIXTURE, 'unchanged'), repo, { recursive: true });
  git(repo, 'add', '--all');
  git(repo, 'commit', '--quiet', '--message', 'unchanged');
  git(repo, 'checkout', '--quiet', 'feature');
  git(repo, 'merge', '--quiet', '--no-edit', 'main');
  return repo;
};

export const fixtureText = (tree: 'base' | 'branch', file: string): string =>
  readFileSync(join(FIXTURE, tree, file), 'utf8');

export const COUNTDOWN = 'src/countdown.ts';

export const countdownRepo = (): string => {
  const repo = featureBranchRepo();
  commitFile(
    repo,
    COUNTDOWN,
    `export const countdown = (from: number): number => tick(from);

const tick = (left: number): number => (left > 0 ? tock(left - 1) : 0);

const tock = (left: number): number => tick(left);
`,
  );
  return repo;
};

const CONFORMANCE_FIXTURE_REPOS = fileURLToPath(
  new URL('../packages/conformance/fixture-repos', import.meta.url),
);

export const conformanceRepo = (fixture: string): string =>
  branchRepoOf(join(CONFORMANCE_FIXTURE_REPOS, fixture));
