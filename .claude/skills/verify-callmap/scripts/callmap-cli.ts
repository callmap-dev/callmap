import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CHECKOUT } from './run-folder.ts';
import type { RunFolder } from './run-folder.ts';

const OPENER_WAIT = 1_000;
const CALLMAP_TS = join(CHECKOUT, 'callmap-ts', 'src', 'cli.ts');
export const GO_MODULE = join(CHECKOUT, 'callmap-go');

export interface CliRun {
  readonly command: string;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly opened: string;
}

const callmapGoOf = (run: RunFolder): string => join(run.goBin, 'callmap-go');

export const buildCallmapGo = (run: RunFolder): void => {
  execFileSync('go', ['install', '.'], {
    cwd: GO_MODULE,
    encoding: 'utf8',
    env: { ...process.env, GOBIN: run.goBin, GOPROXY: 'off', GOTOOLCHAIN: 'local' },
  });
};

/** Put openers on the PATH of the run that record the page and open nothing. */
export const writeOpeners = (run: RunFolder): void => {
  mkdirSync(run.openers);
  for (const name of ['xdg-open', 'open']) {
    const path = join(run.openers, name);
    writeFileSync(path, `#!/bin/sh\nprintf '%s\\n' "$1" >> '${run.openedLog}'\n`);
    chmodSync(path, 0o755);
  }
};

const openedBy = async (run: RunFolder): Promise<string> => {
  const deadline = Date.now() + OPENER_WAIT;
  while (Date.now() < deadline) {
    const opened = existsSync(run.openedLog) ? readFileSync(run.openedLog, 'utf8') : '';
    if (opened.endsWith('\n')) return opened;
    await sleep(25);
  }
  return '';
};

const programOf = (run: RunFolder, distribution: string): readonly [string, ...string[]] => {
  switch (distribution) {
    case 'ts':
      return [process.execPath, CALLMAP_TS];
    case 'go':
      if (existsSync(callmapGoOf(run))) return [callmapGoOf(run)];
      throw new Error('this run has no callmap-go. Launch a run with --go.');
    default:
      throw new Error(`--distribution is ts or go, not '${distribution}'`);
  }
};

const goBuildCache = (): string =>
  execFileSync('go', ['env', 'GOCACHE'], { encoding: 'utf8' }).trim();

export const runCli = async (
  run: RunFolder,
  distribution: string,
  cwd: string,
  args: readonly string[],
): Promise<CliRun> => {
  const [file, ...first] = programOf(run, distribution);
  rmSync(run.openedLog, { force: true });
  const finished = spawnSync(file, [...first, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    env: {
      ...process.env,
      // Go keeps its build cache in XDG_CACHE_HOME, so the cache of the run would start it empty.
      ...(distribution === 'go' ? { GOCACHE: goBuildCache() } : {}),
      XDG_CACHE_HOME: run.cache,
      TMPDIR: run.temp,
      PATH: `${run.openers}${delimiter}${process.env['PATH'] ?? ''}`,
    },
  });
  if (finished.error !== undefined) throw finished.error;
  return {
    command: [file, ...first, ...args].join(' '),
    exitCode: finished.status ?? 1,
    stdout: finished.stdout,
    stderr: finished.stderr,
    opened: finished.status === 0 ? await openedBy(run) : '',
  };
};
