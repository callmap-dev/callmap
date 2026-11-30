import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  ANOTHER_COMMAND,
  ANOTHER_LANGUAGE,
  COMMAND,
  LANGUAGE,
  PAGE,
  REVIEW_ARGS,
  REVIEW_INPUT_AS_IN_THE_FIXTURE,
  withNoFileOfTheLanguage,
  withUserScope,
} from '../contract-case.ts';
import type { ContractCase, Files } from '../contract-case.ts';
import { git } from '../fixture-repo.ts';

const ANOTHER = 'another';

const NOTE = `${COMMAND} read only the ${LANGUAGE} files. Run ${ANOTHER_COMMAND} review for the ${ANOTHER_LANGUAGE} files.`;

const commitFilesOfAnotherLanguage = (repo: string, files: Files): void => {
  for (const [path, text] of Object.entries(files)) {
    const file = join(repo, ANOTHER, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  git(repo, 'add', ANOTHER);
  git(repo, 'commit', '--quiet', '--message', 'write the files of another language');
};

const removeEveryFileOfTheBaseAndTheBranch = (repo: string): void => {
  git(repo, 'checkout', '--quiet', 'main');
  git(repo, 'rm', '-r', '--quiet', '.');
  git(repo, 'commit', '--quiet', '--message', 'remove every file');
  git(repo, 'checkout', '--quiet', 'feature');
  git(repo, 'reset', '--quiet', '--hard', 'main');
};

const reviewOf = (
  rule: string,
  gitSteps: (repo: string, filesOfAnotherLanguage: Files) => void,
  flags: readonly string[],
  stderr: string,
  reviewInput: NonNullable<ContractCase['reviewInput']>,
): ContractCase => ({
  rule: `the files of another language: ${rule}`,
  gitSteps,
  args: [...REVIEW_ARGS, ...flags],
  exitCode: 0,
  stdout: `${PAGE}\n`,
  stderr,
  reviewInput,
});

export const THE_FILES_OF_ANOTHER_LANGUAGE: readonly ContractCase[] = [
  reviewOf(
    'the distribution reads only the files of its own language, and prints one note that names the distribution for the other language',
    commitFilesOfAnotherLanguage,
    [],
    `${NOTE}\n`,
    REVIEW_INPUT_AS_IN_THE_FIXTURE,
  ),
  reviewOf(
    'a repo with no file of the language gives no graph document, and the note',
    (repo, files) => {
      removeEveryFileOfTheBaseAndTheBranch(repo);
      commitFilesOfAnotherLanguage(repo, files);
    },
    [],
    `${NOTE}\n`,
    withNoFileOfTheLanguage,
  ),
  reviewOf(
    'the files of another language that the scope leaves out give no note',
    commitFilesOfAnotherLanguage,
    ['--scope', `!${ANOTHER}/**`],
    '',
    withUserScope([`!${ANOTHER}/**`]),
  ),
];
