/**
 * A play engine that runs no test. The test writes in its folder what the engine says, and the
 * engine writes there what it gets.
 */

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { lineOfMessage } from '@callmap/play';
import type { HostToEngineMessage } from '@callmap/play';
import { ANSWERS, answerKeyOf, PID, RECEIVED, SAID, TEST_PID } from './play-engine-files.ts';
import type { Answers } from './play-engine-files.ts';

const [folder = ''] = process.argv.slice(2);
const said = join(folder, SAID);

const answer = (message: HostToEngineMessage): void => {
  appendFileSync(join(folder, RECEIVED), lineOfMessage(message));
  if (message.kind === 'start') return;
  const answers = JSON.parse(readFileSync(join(folder, ANSWERS), 'utf8')) as Answers;
  const given = answers[answerKeyOf(message)];
  const { request } = message;
  if (given === 'silence') return;
  process.stdout.write(
    lineOfMessage(
      given === undefined || typeof given === 'string'
        ? { kind: 'refusal', request, problem: given ?? `no ${answerKeyOf(message)}` }
        : { kind: 'recording', request, recording: given },
    ),
  );
};

writeFileSync(join(folder, PID), String(process.pid));
createInterface({ input: process.stdin }).on('line', (line) => {
  answer(JSON.parse(line) as HostToEngineMessage);
});

const parent = process.ppid;
let spoken = 0;
setInterval(() => {
  if (process.ppid !== parent) process.exit(0);
  if (!existsSync(said)) return;
  const text = readFileSync(said, 'utf8');
  const fresh = text.slice(spoken);
  spoken = text.length;
  for (const line of fresh.split('\n').filter((each) => each !== '')) {
    if (line.startsWith('exit ')) process.exit(Number(line.slice('exit '.length)));
    if (line === 'run a test')
      writeFileSync(
        join(folder, TEST_PID),
        String(spawn('sleep', ['600'], { stdio: 'ignore' }).pid),
      );
    else if (line.startsWith('stderr ')) process.stderr.write(`${line.slice('stderr '.length)}\n`);
    else process.stdout.write(`${line}\n`);
  }
}, 10);
