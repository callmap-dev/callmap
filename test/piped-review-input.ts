import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { commitFile } from './fixture-repo.ts';

const PIPE_BUFFER = 1 << 16;

/** The packed sources of a review of this file are larger than 1 MB, because gzip cannot make random text much smaller. */
export const commitLargeFile = (repo: string, path: string, textBefore = ''): void => {
  commitFile(repo, path, `${textBefore}// ${randomBytes(1 << 20).toString('base64')}\n`);
};

interface PipedRun {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** The reader starts after the pipe is full, so a command that exits before the reader took everything loses text. */
export const runWithASlowReader = async (
  program: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): Promise<PipedRun> => {
  const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  while (child.stdout.readableLength === 0 && child.exitCode === null) {
    child.stdout.read(0);
    await wait(20);
  }
  await wait(500);
  const chunks: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
  const code = await closed;
  const stdout = Buffer.concat(chunks).toString('utf8');
  return { code, stdout, stderr };
};

export const isLargerThanAPipe = (text: string): boolean => text.length > 10 * PIPE_BUFFER;
