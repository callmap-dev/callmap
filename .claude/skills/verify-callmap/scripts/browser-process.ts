import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { RunFolder } from './run-folder.ts';

const START_WAIT = 20_000;
const STOP_WAIT = 5_000;

const commandLineOf = (pid: number): string => {
  try {
    return execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], {
      encoding: 'utf8',
      stdio: 'pipe',
    });
  } catch {
    return '';
  }
};

export const isBrowserOf = (run: RunFolder, pid: number): boolean =>
  commandLineOf(pid).includes(`--user-data-dir=${run.profile} `);

/** Start a browser that lives on after this process, and give its debugging port. */
export const startBrowser = async (
  run: RunFolder,
  executable: string,
  onPid: (pid: number) => void,
): Promise<number> => {
  const logFile = join(run.root, 'browser.log');
  const log = openSync(logFile, 'w');
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--no-sandbox',
      '--no-first-run',
      '--remote-debugging-port=0',
      `--user-data-dir=${run.profile}`,
      'about:blank',
    ],
    {
      detached: true,
      stdio: ['ignore', log, log],
      env: { ...process.env, PATH: `${run.openers}${delimiter}${process.env['PATH'] ?? ''}` },
    },
  );
  closeSync(log);
  child.on('error', () => undefined);
  child.unref();
  if (child.pid === undefined) throw new Error(`${executable} did not start`);
  onPid(child.pid);
  const portFile = join(run.profile, 'DevToolsActivePort');
  const deadline = Date.now() + START_WAIT;
  while (Date.now() < deadline && child.exitCode === null) {
    const port = existsSync(portFile) ? Number(readFileSync(portFile, 'utf8').split('\n')[0]) : 0;
    if (port > 0) return port;
    await sleep(50);
  }
  throw new Error(`Chromium opened no debugging port:\n${readFileSync(logFile, 'utf8')}`);
};

export const stopBrowser = async (run: RunFolder, pid: number): Promise<string> => {
  if (!isBrowserOf(run, pid)) return `browser: process ${String(pid)} of this run is gone`;
  process.kill(pid, 'SIGTERM');
  const deadline = Date.now() + STOP_WAIT;
  while (Date.now() < deadline) {
    if (!isBrowserOf(run, pid)) return `browser: stopped process ${String(pid)}`;
    await sleep(50);
  }
  process.kill(pid, 'SIGKILL');
  return `browser: killed process ${String(pid)}`;
};
