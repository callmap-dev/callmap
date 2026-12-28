import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { reviewInputOfJson } from '@callmap/review-input';
import type { ReviewInput } from '@callmap/review-input';

export interface Engine {
  readonly program: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

/** The engine of each distribution, by the command of the distribution. */
export type Engines = Readonly<Record<string, Engine>>;

/** The program of the editor is Electron, and it runs as Node.js only with this variable. */
export const AS_NODE = { ELECTRON_RUN_AS_NODE: '1' };

export const engineFolderOf = (extensionFolder: string): string =>
  join(extensionFolder, 'dist', 'engines');

export const carriedEnginesOf = (extensionFolder: string): Engines => {
  const engines = engineFolderOf(extensionFolder);
  return {
    'callmap-ts': {
      program: process.execPath,
      args: [join(engines, 'callmap-ts', 'dist', 'cli.js')],
      env: AS_NODE,
    },
    'callmap-go': { program: join(engines, 'callmap-go', 'callmap-go'), args: [], env: {} },
  };
};

export interface EngineReview {
  readonly input: ReviewInput;
  readonly notes: readonly string[];
}

export const endOf = (code: number | null, signal: NodeJS.Signals | null): string =>
  signal === null ? `exit code ${String(code)}` : `signal ${signal}`;

const linesOf = (text: string): readonly string[] =>
  text.split('\n').filter((line) => line.trim() !== '');

export const engineReviewOf = (
  { program, args, env }: Engine,
  folder: string,
): Promise<EngineReview> =>
  new Promise((resolve, reject) => {
    const child = spawn(program, [...args, 'review', folder, '--print-input'], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      const messages = Buffer.concat(stderr).toString('utf8');
      if (code !== 0) {
        reject(new Error(messages.trim() || `${program} stopped with ${endOf(code, signal)}`));
        return;
      }
      try {
        const input = reviewInputOfJson(Buffer.concat(stdout).toString('utf8'));
        resolve({ input, notes: linesOf(messages) });
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  });
