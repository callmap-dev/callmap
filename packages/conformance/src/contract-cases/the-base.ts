import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { UnpackedReviewInput } from '@callmap/review-input';
import { PAGE, REVIEW_ARGS } from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';
import { commitFile, git } from '../fixture-repo.ts';

const REVIEW_INPUT_AS_IN_THE_FIXTURE = (input: UnpackedReviewInput): UnpackedReviewInput => input;

const withBaseName =
  (baseName: string) =>
  (input: UnpackedReviewInput): UnpackedReviewInput => ({
    ...input,
    checkout: { ...input.checkout, baseName },
  });

const withUncommittedMark = (input: UnpackedReviewInput): UnpackedReviewInput => ({
  ...input,
  checkout: { ...input.checkout, uncommitted: true },
});

const withNoBranch = (input: UnpackedReviewInput): UnpackedReviewInput => ({
  ...input,
  checkout: { ...input.checkout, branch: undefined },
});

const remoteHeadAt = (repo: string, remote: string, commit: string): void => {
  git(repo, 'update-ref', `refs/remotes/${remote}/trunk`, commit);
  git(repo, 'symbolic-ref', `refs/remotes/${remote}/HEAD`, `refs/remotes/${remote}/trunk`);
};

const mainAtTheBranch = (repo: string): void => {
  git(repo, 'branch', '--force', 'main', 'feature');
};

const reviewOf = (
  rule: string,
  gitSteps: (repo: string) => void,
  reviewInput: (input: UnpackedReviewInput) => UnpackedReviewInput,
): ContractCase => ({
  rule: `the base: ${rule}`,
  gitSteps,
  args: REVIEW_ARGS,
  exitCode: 0,
  stdout: `${PAGE}\n`,
  stderr: '',
  reviewInput,
});

const NOTES = 'notes.txt';

export const THE_BASE: readonly ContractCase[] = [
  reviewOf(
    'the merge base of HEAD and the base branch, not the tip of the base branch',
    (repo) => {
      git(repo, 'checkout', '--quiet', 'main');
      git(repo, 'rm', '-r', '--quiet', '.');
      git(repo, 'commit', '--quiet', '--message', 'remove every file');
      git(repo, 'checkout', '--quiet', 'feature');
    },
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
  reviewOf(
    'the remote head of origin comes before main',
    (repo) => {
      remoteHeadAt(repo, 'origin', 'main');
      mainAtTheBranch(repo);
    },
    withBaseName('origin/trunk'),
  ),
  reviewOf(
    'the remote head of origin comes before the remote head of another remote',
    (repo) => {
      remoteHeadAt(repo, 'another', 'feature');
      remoteHeadAt(repo, 'origin', 'main');
      mainAtTheBranch(repo);
    },
    withBaseName('origin/trunk'),
  ),
  reviewOf(
    'the remote head of another remote comes before main',
    (repo) => {
      remoteHeadAt(repo, 'upstream', 'main');
      mainAtTheBranch(repo);
    },
    withBaseName('upstream/trunk'),
  ),
  reviewOf(
    'the remote heads of other remotes come in the order of git for-each-ref',
    (repo) => {
      remoteHeadAt(repo, 'beta', 'feature');
      remoteHeadAt(repo, 'alpha', 'main');
      mainAtTheBranch(repo);
    },
    withBaseName('alpha/trunk'),
  ),
  reviewOf(
    'main comes before master',
    (repo) => {
      git(repo, 'branch', 'master', 'feature');
    },
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
  reviewOf(
    'master is the base branch when there is no main',
    (repo) => {
      git(repo, 'branch', '--move', 'main', 'master');
    },
    withBaseName('master'),
  ),
  reviewOf(
    'a detached HEAD names no branch',
    (repo) => {
      git(repo, 'checkout', '--quiet', '--detach', 'HEAD');
    },
    withNoBranch,
  ),
  reviewOf(
    'an unstaged change to a file in the scope sets the uncommitted mark',
    (repo) => {
      commitFile(repo, NOTES, 'first\n');
      writeFileSync(join(repo, NOTES), 'second\n');
    },
    withUncommittedMark,
  ),
  reviewOf(
    'a staged change to a file in the scope sets the uncommitted mark',
    (repo) => {
      writeFileSync(join(repo, NOTES), 'staged\n');
      git(repo, 'add', NOTES);
    },
    withUncommittedMark,
  ),
  reviewOf(
    'an untracked file in the scope sets the uncommitted mark',
    (repo) => {
      writeFileSync(join(repo, NOTES), 'untracked\n');
    },
    withUncommittedMark,
  ),
  reviewOf(
    'a change to a file outside the scope leaves the uncommitted mark off',
    (repo) => {
      mkdirSync(join(repo, 'test'));
      writeFileSync(join(repo, 'test', NOTES), 'a test file stays out of the scope\n');
    },
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
];
