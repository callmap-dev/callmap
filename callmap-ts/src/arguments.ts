import { EDITOR_NAMES, isEditor } from '@callmap/editor-link';
import type { Editor } from '@callmap/editor-link';

export const usageOf = (command: string): string =>
  `usage: ${command} review [<repo>] [--base <commit>] [--scope <glob>]... [--tsconfig <file>] [--out <file>] [--no-open] [--print-input] [--no-cache] [--editor ${EDITOR_NAMES.join('|')}] [--tests]`;

export class CliError extends Error {
  override readonly name = 'CliError';
}

export interface ReviewInvocation {
  readonly repo: string;
  readonly base: string | undefined;
  readonly scope: readonly string[];
  readonly tsconfig: string | undefined;
  readonly out: string | undefined;
  readonly open: boolean;
  readonly printInput: boolean;
  readonly cache: boolean;
  readonly editor: Editor;
  readonly tests: boolean;
}

const VALUE_FLAGS: readonly string[] = ['--base', '--scope', '--tsconfig', '--out', '--editor'];

export const readArguments = (
  args: readonly string[],
  cwd: string,
  command: string,
): ReviewInvocation => {
  const [subcommand, ...rest] = args;
  if (subcommand !== 'review') throw new CliError(usageOf(command));

  let repo: string | undefined;
  let base: string | undefined;
  const scope: string[] = [];
  let tsconfig: string | undefined;
  let out: string | undefined;
  let open = true;
  let printInput = false;
  let cache = true;
  let editor: Editor = 'vscode';
  let tests = false;

  for (let index = 0; index < rest.length; index += 1) {
    const argument = rest[index] ?? '';
    if (argument === '--no-open') {
      open = false;
    } else if (argument === '--print-input') {
      printInput = true;
    } else if (argument === '--no-cache') {
      cache = false;
    } else if (argument === '--tests') {
      tests = true;
    } else if (VALUE_FLAGS.includes(argument)) {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new CliError(`${argument} needs a value after it`);
      }
      if (argument === '--base') base = value;
      else if (argument === '--scope') scope.push(value);
      else if (argument === '--tsconfig') tsconfig = value;
      else if (argument === '--out') out = value;
      else if (isEditor(value)) editor = value;
      else throw new CliError(`--editor needs one of ${EDITOR_NAMES.join(', ')} after it`);
      index += 1;
    } else if (argument.startsWith('--')) {
      throw new CliError(`${argument} is not a flag ${command} review knows`);
    } else if (repo === undefined) {
      repo = argument;
    } else {
      throw new CliError(`'${argument}' follows no flag. Callmap reviews one repo at a time.`);
    }
  }

  return { repo: repo ?? cwd, base, scope, tsconfig, out, open, printInput, cache, editor, tests };
};
