import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { COMMAND, OWN_FLAGS, REPO, REVIEW_ARGS } from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';
import { git } from '../fixture-repo.ts';

const failureOf = (
  rule: string,
  gitSteps: (repo: string) => void,
  args: readonly string[],
  message: string,
): ContractCase => ({
  rule: `the error messages: ${rule}`,
  gitSteps,
  args,
  exitCode: 1,
  stdout: '',
  stderr: `${message}\n`,
});

const NO_GIT_STEPS = (): void => undefined;

export const THE_ERROR_MESSAGES: readonly ContractCase[] = [
  failureOf(
    'a first argument that is not review gives the usage line, with the command and the flags of the distribution',
    NO_GIT_STEPS,
    ['help'],
    `usage: ${COMMAND} review [<repo>] [--base <commit>] [--scope <glob>]...${OWN_FLAGS} [--out <file>] [--no-open] [--print-input] [--no-cache] [--editor vscode|jetbrains] [--tests]`,
  ),
  failureOf(
    'a flag that takes a value and has no value after it',
    NO_GIT_STEPS,
    [...REVIEW_ARGS, '--scope'],
    '--scope needs a value after it',
  ),
  failureOf(
    'a value that starts with -- is no value',
    NO_GIT_STEPS,
    [...REVIEW_ARGS, '--base', '--tests'],
    '--base needs a value after it',
  ),
  failureOf(
    '--editor that names an editor that Callmap does not know',
    NO_GIT_STEPS,
    [...REVIEW_ARGS, '--editor', 'emacs'],
    '--editor needs one of vscode, jetbrains after it',
  ),
  failureOf(
    'an argument that starts with -- and is no flag',
    NO_GIT_STEPS,
    [...REVIEW_ARGS, '--nope'],
    `--nope is not a flag ${COMMAND} review knows`,
  ),
  failureOf(
    'a second repo after the first',
    NO_GIT_STEPS,
    [...REVIEW_ARGS, 'another-repo'],
    "'another-repo' follows no flag. Callmap reviews one repo at a time.",
  ),
  failureOf(
    'a repo that is not inside a git repo',
    (repo) => {
      rmSync(join(repo, '.git'), { recursive: true, force: true });
    },
    REVIEW_ARGS,
    `${REPO} is not inside a git repo`,
  ),
  failureOf(
    'a repo that does not exist',
    (repo) => {
      rmSync(repo, { recursive: true, force: true });
    },
    REVIEW_ARGS,
    `${REPO} is not inside a git repo`,
  ),
  failureOf(
    'no --base, and no base branch to find a base on',
    (repo) => {
      git(repo, 'branch', '--move', 'main', 'trunk');
    },
    REVIEW_ARGS,
    `${REPO} has no remote head, no main and no master to find a base on. Name one with --base.`,
  ),
  failureOf(
    'a branch that shares no commit with the base branch',
    (repo) => {
      git(repo, 'checkout', '--quiet', '--orphan', 'unrelated');
      git(repo, 'commit', '--quiet', '--message', 'unrelated');
    },
    REVIEW_ARGS,
    `HEAD shares no commit with main in ${REPO}`,
  ),
];
