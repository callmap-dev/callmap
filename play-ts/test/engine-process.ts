import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { lineOfMessage } from '@callmap/play';
import type {
  CodeVersion,
  EngineToHostMessage,
  HostToEngineMessage,
  NoteMessage,
  Recording,
  RecordingMessage,
  RefusalMessage,
  Scenario,
  ScenariosMessage,
  StartMessage,
  StateMessage,
} from '@callmap/play';
import { tempDir } from '../../test/temp-dir.ts';
import { buildPlayEngine } from '../build.ts';
import type { PlayRepo } from './play-repo.ts';

/** Builds the engine as the extension carries it: `dist` next to a `node_modules` with `typescript`. */
export const builtEngine = async (): Promise<string> => {
  const folder = tempDir('callmap-play-engine-');
  await buildPlayEngine(join(folder, 'dist'));
  writeFileSync(join(folder, 'package.json'), '{ "type": "module" }');
  mkdirSync(join(folder, 'node_modules'));
  symlinkSync(
    dirname(fileURLToPath(import.meta.resolve('typescript/package.json'))),
    join(folder, 'node_modules', 'typescript'),
  );
  return join(folder, 'dist', 'cli.js');
};

type RequestMessage = Exclude<HostToEngineMessage, StartMessage>;
export type Answer = RecordingMessage | RefusalMessage;

export interface EngineProcess {
  readonly pid: number;
  readonly messages: readonly EngineToHostMessage[];
  readonly send: (message: HostToEngineMessage) => void;
  readonly writeLine: (line: string) => void;
  readonly until: <T extends EngineToHostMessage>(
    fits: (message: EngineToHostMessage) => message is T,
  ) => Promise<T>;
  /** Waits for the phase `ready`, and fails when the engine fails. */
  readonly ready: () => Promise<void>;
  readonly ask: (
    kind: RequestMessage['kind'],
    version: CodeVersion,
    scenario: string,
  ) => Promise<Answer>;
  readonly closeInput: () => void;
  readonly signal: (signal: NodeJS.Signals) => void;
  readonly exitCode: () => Promise<number | null>;
}

const isState = (message: EngineToHostMessage): message is StateMessage => message.kind === 'state';

export const startEngine = (
  cli: string,
  environment: NodeJS.ProcessEnv = process.env,
): EngineProcess => {
  const child = spawn(process.execPath, [cli], {
    env: environment,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const exited = once(child, 'close') as Promise<[number | null]>;
  const messages: EngineToHostMessage[] = [];
  const listeners = new Set<() => void>();
  createInterface({ input: child.stdout }).on('line', (line) => {
    messages.push(JSON.parse(line) as EngineToHostMessage);
    for (const listener of listeners) listener();
  });
  let requests = 0;

  const send = (message: HostToEngineMessage): void => {
    child.stdin.write(lineOfMessage(message));
  };
  const until: EngineProcess['until'] = (fits) =>
    new Promise((resolve, reject) => {
      const look = (): void => {
        const found = messages.find(fits);
        if (found === undefined) return;
        listeners.delete(look);
        resolve(found);
      };
      listeners.add(look);
      look();
      void exited.then(() => {
        reject(new Error(`The engine ended. ${JSON.stringify(messages.at(-1))}`));
      });
    });

  return {
    pid: child.pid ?? 0,
    messages,
    send,
    writeLine: (line) => {
      child.stdin.write(`${line}\n`);
    },
    until,
    ready: async () => {
      await until(
        (message): message is StateMessage => isState(message) && message.phase === 'ready',
      );
    },
    ask: (kind, version, scenario) => {
      requests += 1;
      const request = requests;
      send({ kind, request, version, scenario });
      return until(
        (message): message is Answer =>
          (message.kind === 'recording' || message.kind === 'refusal') &&
          message.request === request,
      );
    },
    closeInput: () => {
      child.stdin.end();
    },
    signal: (signal) => {
      child.kill(signal);
    },
    exitCode: async () => (await exited)[0],
  };
};

export const startMessageFor = (
  { folder, base }: PlayRepo,
  options: Partial<StartMessage> = {},
): StartMessage => ({
  kind: 'start',
  repo: folder,
  base,
  work: tempDir('callmap-play-work-'),
  packageFolder: '',
  environment: {},
  allowedAddresses: [],
  runsAllTests: true,
  acceptsNoGuard: false,
  ...options,
});

export const notesIn = ({ messages }: EngineProcess): readonly string[] =>
  messages
    .filter((message): message is NoteMessage => message.kind === 'note')
    .map(({ text }) => text);

export const scenariosIn = (
  { messages }: EngineProcess,
  version: CodeVersion,
): readonly Scenario[] =>
  messages
    .filter((message): message is ScenariosMessage => message.kind === 'scenarios')
    .filter((message) => message.version === version)
    .flatMap(({ scenarios }) => scenarios);

export const scenarioNamed = (
  engine: EngineProcess,
  version: CodeVersion,
  name: string,
): Scenario => {
  const found = scenariosIn(engine, version).find(({ path }) => path.at(-1) === name);
  if (found === undefined) throw new Error(`The ${version} code has no scenario "${name}".`);
  return found;
};

export const recordingOf = async (
  engine: EngineProcess,
  version: CodeVersion,
  name: string,
  kind: RequestMessage['kind'] = 'read-recording',
): Promise<Recording> => {
  const answer = await engine.ask(kind, version, scenarioNamed(engine, version, name).id);
  if (answer.kind === 'refusal') throw new Error(answer.problem);
  return answer.recording;
};

/** The last state tells why the engine failed. */
export const failureOf = async (engine: EngineProcess): Promise<StateMessage> => {
  const failed = await engine.until(
    (message): message is StateMessage => isState(message) && message.phase === 'failed',
  );
  return failed;
};
