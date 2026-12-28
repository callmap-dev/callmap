import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { engineMessageOfLine, lineOfMessage } from '@callmap/play';
import type {
  CodeVersion,
  EngineToHostMessage,
  HostToEngineMessage,
  NoteMessage,
  Recording,
  ScenariosMessage,
  StartMessage,
  StateMessage,
} from '@callmap/play';
import { AS_NODE, endOf, engineFolderOf } from './engine.ts';
import type { Engine } from './engine.ts';
import { testFoldersOf } from './play-folders.ts';

export interface PlayEngine extends Engine {
  /** The folders whose tests the engine can run, from the root of the repo. */
  readonly foldersOf: (root: string, changedFiles: readonly string[]) => readonly string[];
}

/** The play engine of each distribution that has one, by the command of the distribution. */
export type PlayEngines = Readonly<Record<string, PlayEngine>>;

export const carriedPlayEnginesOf = (extensionFolder: string): PlayEngines => ({
  'callmap-ts': {
    program: process.execPath,
    args: [join(engineFolderOf(extensionFolder), 'play-ts', 'dist', 'cli.js')],
    env: AS_NODE,
    foldersOf: testFoldersOf,
  },
});

export interface PlayEvents {
  readonly onMessage: (message: StateMessage | ScenariosMessage | NoteMessage) => void;
  /** Text that the engine writes on standard error. */
  readonly onLog: (text: string) => void;
  /** The engine stopped, and nobody asked it to. */
  readonly onEnd: (problem: string) => void;
}

export interface PlaySession {
  /** Runs the scenario again. */
  readonly play: (version: CodeVersion, scenario: string) => Promise<Recording>;
  /** Gives the recording of the first run. */
  readonly readRecording: (version: CodeVersion, scenario: string) => Promise<Recording>;
  readonly stop: () => void;
}

export const STOPPED = 'The tests stopped.';

const TIME_TO_STOP = 3_000;
const LONGEST_SHOWN_LINE = 200;

const isGone = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ESRCH';

interface WaitingRequest {
  readonly resolve: (recording: Recording) => void;
  readonly reject: (error: Error) => void;
}

const messageOf = (line: string): EngineToHostMessage => {
  try {
    return engineMessageOfLine(line);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The play engine sent a line that Callmap cannot read: ${reason}\n${line.slice(0, LONGEST_SHOWN_LINE)}`,
      { cause: error },
    );
  }
};

/** Starts the engine, and sends it the settings on standard input, because each user of the computer can read a process list. */
export const startPlayEngine = (
  { program, args, env }: Engine,
  start: StartMessage,
  { onMessage, onLog, onEnd }: PlayEvents,
): PlaySession => {
  // The engine leads its own process group, so a stop reaches the test processes below it too.
  const child = spawn(program, args, {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: true,
  });
  const waiting = new Map<number, WaitingRequest>();
  let requests = 0;
  let problem: string | undefined;

  const signalGroup = (signal: NodeJS.Signals): void => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, signal);
    } catch (error) {
      if (!isGone(error)) throw error;
    }
  };

  const end = (reason: string): boolean => {
    if (problem !== undefined) return false;
    problem = reason;
    for (const { reject } of waiting.values()) reject(new Error(reason));
    waiting.clear();
    child.stdin.end();
    signalGroup('SIGTERM');
    setTimeout(() => {
      signalGroup('SIGKILL');
    }, TIME_TO_STOP).unref();
    return true;
  };

  const fail = (reason: string): void => {
    if (end(reason)) onEnd(reason);
  };

  const answerOf = (request: number): WaitingRequest => {
    const answered = waiting.get(request);
    if (answered === undefined)
      throw new Error(
        `The play engine answered the request ${String(request)}, which nobody made.`,
      );
    waiting.delete(request);
    return answered;
  };

  const receive = (message: EngineToHostMessage): void => {
    switch (message.kind) {
      case 'recording':
        answerOf(message.request).resolve(message.recording);
        return;
      case 'refusal':
        answerOf(message.request).reject(new Error(message.problem));
        return;
      case 'state':
        onMessage(message);
        if (message.phase === 'failed')
          fail(message.problem ?? 'The play engine failed, and it gave no reason.');
        return;
      case 'scenarios':
      case 'note':
        onMessage(message);
    }
  };

  const readLine = (line: string): void => {
    if (problem !== undefined || line.trim() === '') return;
    try {
      receive(messageOf(line));
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  };

  // readline also ends a line at U+2028, which JSON leaves in a text as it is.
  let unread: string[] = [];
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    const [first = '', ...others] = text.split('\n');
    unread.push(first);
    for (const next of others) {
      const line = unread.join('');
      unread = [next];
      readLine(line);
    }
  });
  child.stderr.setEncoding('utf8').on('data', onLog);
  // A write to an engine that stopped fails here. The end of the process tells the reason.
  child.stdin.on('error', () => undefined);
  child.on('error', ({ message }) => {
    fail(message);
  });
  child.on('close', (code, signal) => {
    fail(
      `The play engine stopped with ${endOf(code, signal)}. The output channel has its messages.`,
    );
  });

  const send = (message: HostToEngineMessage): void => {
    child.stdin.write(lineOfMessage(message));
  };

  const ask = (
    kind: 'play' | 'read-recording',
    version: CodeVersion,
    scenario: string,
  ): Promise<Recording> =>
    new Promise((resolve, reject) => {
      if (problem !== undefined) {
        reject(new Error(problem));
        return;
      }
      requests += 1;
      waiting.set(requests, { resolve, reject });
      send({ kind, request: requests, version, scenario });
    });

  send(start);
  return {
    play: (version, scenario) => ask('play', version, scenario),
    readRecording: (version, scenario) => ask('read-recording', version, scenario),
    stop: () => {
      end(STOPPED);
    },
  };
};
