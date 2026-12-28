import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';

export interface Command {
  readonly program: string;
  readonly args: readonly string[];
  readonly folder: string;
  readonly environment: NodeJS.ProcessEnv;
}

export interface EndedProcess {
  readonly output: string;
  readonly errors: string;
  readonly code: number | null;
  readonly isOverTime: boolean;
}

const running = new Set<ChildProcess>();

const kill = ({ pid }: ChildProcess): void => {
  if (pid === undefined) return;
  try {
    // Each child leads a group of its own, so this also ends the processes that a test started.
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
};

export const killChildProcesses = (): void => {
  for (const child of running) kill(child);
};

export const runToEnd = (
  { program, args, folder, environment }: Command,
  limitMs?: number,
): Promise<EndedProcess> =>
  new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      cwd: folder,
      env: environment,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    running.add(child);
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    let isOverTime = false;
    const timer =
      limitMs === undefined
        ? undefined
        : setTimeout(() => {
            isOverTime = true;
            kill(child);
          }, limitMs);
    child.stdout.on('data', (chunk: Buffer) => output.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      running.delete(child);
      reject(error);
    });
    // A process that a test left behind can hold the pipes open, so the end of the child ends the group.
    child.on('exit', () => {
      kill(child);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      running.delete(child);
      resolve({
        output: Buffer.concat(output).toString('utf8'),
        errors: Buffer.concat(errors).toString('utf8'),
        code,
        isOverTime,
      });
    });
  });
