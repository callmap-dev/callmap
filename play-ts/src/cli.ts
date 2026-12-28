#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { lineOfMessage } from '@callmap/play';
import type { EngineToHostMessage } from '@callmap/play';
import { killChildProcesses } from './child-processes.ts';
import { engineOf } from './engine.ts';
import type { Engine } from './engine.ts';
import { EngineProblem, textOfError } from './engine-problem.ts';
import { readHostMessage } from './host-messages.ts';

let engine: Engine | undefined;
let testFiles = { done: 0, all: 0 };

const stop = (code: number): never => {
  killChildProcesses();
  engine?.stop();
  process.exit(code);
};

const send = (message: EngineToHostMessage): void => {
  if (message.kind === 'state') testFiles = message.testFiles;
  process.stdout.write(lineOfMessage(message));
};

const fail = (error: unknown): void => {
  const refusedAddresses = error instanceof EngineProblem ? error.refusedAddresses : [];
  send({
    ...{ kind: 'state', phase: 'failed', testFiles, problem: textOfError(error) },
    ...(refusedAddresses.length === 0 ? {} : { refusedAddresses }),
  });
  stop(1);
};

const receive = (line: string): void => {
  const message = readHostMessage(line);
  if (message.kind === 'start') {
    if (engine !== undefined) throw new Error('The engine started already.');
    engine = engineOf(message, send);
    engine.start().catch(fail);
    return;
  }
  if (engine === undefined) throw new Error('The first message is not a start message.');
  void engine.answer(message);
};

// The host is gone, so nobody reads the answers.
process.stdout.on('error', () => {
  stop(0);
});
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const)
  process.on(signal, () => {
    stop(0);
  });

createInterface({ input: process.stdin })
  .on('line', (line) => {
    try {
      receive(line);
    } catch (error) {
      fail(error);
    }
  })
  .on('close', () => {
    stop(0);
  });
