import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CHECKOUT = join(import.meta.dirname, '..', '..', '..', '..');

export interface RunFolder {
  readonly name: string;
  readonly root: string;
  readonly repos: string;
  readonly cache: string;
  readonly temp: string;
  readonly pages: string;
  readonly profile: string;
  readonly openers: string;
  readonly openedLog: string;
  readonly goBin: string;
  readonly stateFile: string;
  readonly evidence: string;
}

export interface BrowserProcess {
  readonly pid: number;
  readonly port: number | undefined;
}

export interface RunState {
  readonly checkout: string;
  readonly repo: string;
  readonly browser: BrowserProcess | undefined;
  readonly openPage: string | undefined;
  readonly sourceByPage: Readonly<Record<string, string>>;
}

export const requireFolderName = (what: string, name: string): void => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name))
    throw new Error(`the ${what} name '${name}' can hold only letters, digits, '-' and '_'`);
};

export const runFolderOf = (name: string): RunFolder => {
  requireFolderName('run', name);
  const root = join(tmpdir(), 'callmap-verify', name);
  return {
    name,
    root,
    repos: join(root, 'repos'),
    cache: join(root, 'cache'),
    temp: join(root, 'tmp'),
    pages: join(root, 'pages'),
    profile: join(root, 'browser-profile'),
    openers: join(root, 'openers'),
    openedLog: join(root, 'opened.log'),
    goBin: join(root, 'go-bin'),
    stateFile: join(root, 'state.json'),
    evidence: join(CHECKOUT, 'out', 'verify-callmap', name),
  };
};

export const writeState = (run: RunFolder, state: RunState): void => {
  writeFileSync(run.stateFile, `${JSON.stringify(state, null, 2)}\n`);
};

export const stateOf = (run: RunFolder): RunState => {
  if (!existsSync(run.stateFile))
    throw new Error(`there is no run '${run.name}' in ${run.root}. Launch it first.`);
  const state = JSON.parse(readFileSync(run.stateFile, 'utf8')) as RunState;
  if (state.checkout !== CHECKOUT)
    throw new Error(`the run '${run.name}' belongs to another checkout: ${state.checkout}`);
  return state;
};

const git = (...args: readonly string[]): string =>
  execFileSync('git', args, { cwd: CHECKOUT, encoding: 'utf8', maxBuffer: 1 << 28 });

/** The commit of the checkout, and a hash of its uncommitted changes outside `.claude`. */
export const sourceVersion = (): string => {
  const commit = git('rev-parse', '--short', 'HEAD').trim();
  const outsideSkills = ['--', '.', ':(exclude).claude'];
  const changes = git('diff', 'HEAD', ...outsideSkills);
  const untracked = git('ls-files', '--others', '--exclude-standard', '-z', ...outsideSkills)
    .split('\0')
    .filter((path) => path !== '');
  if (changes === '' && untracked.length === 0) return commit;
  const hash = createHash('sha256').update(changes);
  for (const path of untracked) hash.update(path).update(readFileSync(join(CHECKOUT, path)));
  return `${commit} with uncommitted changes ${hash.digest('hex').slice(0, 7)}`;
};

export const evidenceFileOf = (run: RunFolder, name: string, ending: string): string => {
  requireFolderName('evidence', name);
  const file = join(run.evidence, `${name}${ending}`);
  if (existsSync(file)) throw new Error(`${file} exists. Choose another evidence name.`);
  mkdirSync(run.evidence, { recursive: true });
  return file;
};

export const addToTranscript = (run: RunFolder, command: string, output: string): void => {
  mkdirSync(run.evidence, { recursive: true });
  appendFileSync(join(run.evidence, 'transcript.txt'), `$ ${command}\n${output}\n\n`);
};
