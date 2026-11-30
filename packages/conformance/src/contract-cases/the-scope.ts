import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  REVIEW_INPUT_AS_IN_THE_FIXTURE,
  reviewCaseOf,
  withEachScope,
  withNoFileOfTheLanguage,
  withUncommittedMark,
  withUserScope,
} from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';

const NOTES = 'notes/today.txt';
const TEST_NOTES = 'test/notes.txt';

const untrackedFile =
  (path: string) =>
  (repo: string): void => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), 'untracked\n');
  };

const withUserScopeAlone = withEachScope(() => []);

export const THE_SCOPE: readonly ContractCase[] = [
  reviewCaseOf(
    'the scope: the files of every --scope glob are in the scope, and no other file',
    untrackedFile(NOTES),
    ['--scope', 'nothing/*', '--scope', 'notes/*'],
    (input) => withUncommittedMark(withNoFileOfTheLanguage(input)),
  ),
  reviewCaseOf(
    'the scope: a scope glob matches the whole path, never a prefix',
    untrackedFile(NOTES),
    ['--scope', 'notes'],
    withNoFileOfTheLanguage,
  ),
  reviewCaseOf(
    'the scope: a glob that starts with ! leaves out the files that it matches, over every other glob',
    untrackedFile(NOTES),
    ['--scope', '**', '--scope', '!notes/**'],
    withUserScope(['**', '!notes/**']),
  ),
  reviewCaseOf(
    'the scope: the effective scope adds each test glob after the globs of the user, and no glob twice',
    () => undefined,
    ['--scope', '!**/test/**'],
    withUserScope(['!**/test/**']),
  ),
  reviewCaseOf(
    'the scope: with no --tests, a test file stays out of the scope',
    untrackedFile(TEST_NOTES),
    [],
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
  reviewCaseOf(
    'the scope: with --tests, a test file is in the scope, and the effective scope is the scope of the user alone',
    untrackedFile(TEST_NOTES),
    ['--tests'],
    (input) => withUncommittedMark(withUserScopeAlone(input)),
  ),
  reviewCaseOf(
    'the scope: with no --tests, a test file stays out under a scope glob of the user',
    untrackedFile(TEST_NOTES),
    ['--scope', '**'],
    withUserScope(['**']),
  ),
];
