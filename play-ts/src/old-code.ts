import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { EngineProblem } from './engine-problem.ts';
import { isEnvFile } from './env-files.ts';
import type { Layer } from './guard.ts';
import type { FileText, Texts } from './repo-view.ts';

const PROGRAM = '100755';
const SYMBOLIC_LINK = '120000';
const FILE_MODES = ['100644', PROGRAM, SYMBOLIC_LINK];

const NEW_LINE = 10;

const git = (repo: string, args: readonly string[], input = ''): Buffer => {
  try {
    return execFileSync('git', ['--no-optional-locks', '-C', repo, ...args], {
      input,
      maxBuffer: Number.POSITIVE_INFINITY,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (error) {
    const { stderr } = error as { readonly stderr?: Buffer };
    throw new EngineProblem(
      `git does not give the old code. ${stderr?.toString('utf8').trim() ?? String(error)}`,
    );
  }
};

const fieldsOf = (listing: Buffer): readonly string[] =>
  listing
    .toString('utf8')
    .split('\0')
    .filter((field) => field !== '');

/** Git ignores each of the paths. They need not be there. */
export const areIgnored = (repo: string, paths: readonly string[]): boolean => {
  const { stdout } = spawnSync('git', ['-C', repo, 'check-ignore', '-z', '--stdin'], {
    input: paths.map((path) => `${path}\0`).join(''),
  });
  return fieldsOf(stdout).length === paths.length;
};

interface ChangedFile {
  readonly path: string;
  readonly mode: string;
  readonly object: string;
  readonly isAdded: boolean;
}

/** Each entry of the raw format has 2 fields: `:<old mode> <new mode> <old object> <new object> <status>`, and the path. */
const changedFiles = (repo: string, base: string): readonly ChangedFile[] => {
  const fields = fieldsOf(
    git(repo, [
      ...['diff', '--raw', '--no-abbrev', '--no-renames', '--no-ext-diff'],
      ...['--ignore-submodules=all', '--relative', '-z', base, '--'],
    ]),
  );
  return fields.flatMap((field, index) => {
    if (index % 2 === 1) return [];
    const [mode = '', , object = '', , status = ''] = field.slice(1).split(' ');
    return [{ path: fields[index + 1] ?? '', mode, object, isAdded: status === 'A' }];
  });
};

/** A folder with a git repo of its own comes with a slash at its end, and it stays. */
const untrackedFiles = (repo: string): readonly string[] =>
  fieldsOf(git(repo, ['ls-files', '--others', '--exclude-standard', '-z'])).filter(
    (path) => !path.endsWith('/'),
  );

const objectTexts = (repo: string, objects: readonly string[]): readonly Buffer[] => {
  if (objects.length === 0) return [];
  let rest = git(repo, ['cat-file', '--batch'], objects.map((object) => `${object}\n`).join(''));
  return objects.map((object) => {
    const end = rest.indexOf(NEW_LINE);
    const [, kind, size] = rest.subarray(0, end).toString('utf8').split(' ');
    if (kind !== 'blob') throw new EngineProblem(`git has no text for the object ${object}.`);
    const start = end + 1;
    const text = rest.subarray(start, start + Number(size));
    rest = rest.subarray(start + Number(size) + 1);
    return text;
  });
};

/** What differs between the disk and a commit. The tests must not see an env file, so it has no text here. */
export const textsAt = (repo: string, base: string): Texts => {
  const changed = changedFiles(repo, base).filter(({ path }) => !isEnvFile(path));
  const held = changed.filter(({ isAdded, mode }) => !isAdded && FILE_MODES.includes(mode));
  const texts = objectTexts(
    repo,
    held.map(({ object }) => object),
  );
  return new Map<string, FileText | undefined>([
    ...untrackedFiles(repo)
      .filter((path) => !isEnvFile(path))
      .map((path) => [path, undefined] as const),
    ...changed.filter(({ isAdded }) => isAdded).map(({ path }) => [path, undefined] as const),
    ...held.map(({ path, mode }, index) => {
      const text = texts[index];
      return [path, text === undefined ? undefined : { text, mode }] as const;
    }),
  ]);
};

const writeFile = (path: string, { text, mode }: FileText): void => {
  mkdirSync(dirname(path), { recursive: true });
  if (mode === SYMBOLIC_LINK) {
    symlinkSync(text, path);
    return;
  }
  writeFileSync(path, text);
  if (mode === PROGRAM) chmodSync(path, 0o755);
};

export const writeLayer = (folder: string, texts: Texts): Layer => {
  const layer = { texts: join(folder, 'texts'), gone: join(folder, 'gone') };
  rmSync(layer.texts, { recursive: true, force: true });
  mkdirSync(layer.texts, { recursive: true });
  for (const [path, text] of texts)
    if (text !== undefined) writeFile(join(layer.texts, path), text);
  // A file of the disk can have the name of a folder in the old code, and then the folder covers it.
  const gone = [...texts].filter(
    ([path, text]) => text === undefined && !existsSync(join(layer.texts, path)),
  );
  writeFileSync(layer.gone, gone.map(([path]) => `${path}\0`).join(''));
  return layer;
};
