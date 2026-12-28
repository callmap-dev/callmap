import type { FunctionId } from '@callmap/graph-document';
import type { Recording } from './recording.ts';

/** The code of the merge base, or the code that is on disk now. */
export type CodeVersion = 'old' | 'new';

export interface Scenario {
  /** The same test has the same id in both versions. */
  readonly id: string;
  /** The names of the blocks of the test and of the test itself, from the outside in. */
  readonly path: readonly string[];
  readonly file: string;
  readonly line: number;
  /** A broken scenario stopped before a check failed. */
  readonly outcome: 'passed' | 'failed' | 'broken';
  /** Each function of the repo that the scenario ran, sorted. */
  readonly functions: readonly FunctionId[];
}

/** The first message to an engine. It comes on standard input, so no value of `environment` is in a process list. */
export interface StartMessage {
  readonly kind: 'start';
  readonly repo: string;
  /** The commit with the old code. */
  readonly base: string;
  /** A folder outside the repo. The engine keeps its recordings and its caches there. */
  readonly work: string;
  /** The folder with the test setup, from the root of the repo. It is empty for the root. */
  readonly packageFolder: string;
  readonly testConfig?: string;
  /** The only variables that the tests get. An address of this machine in a value is an allowed address. */
  readonly environment: Readonly<Record<string, string>>;
  /** More addresses that the tests can reach, such as `127.0.0.1:6379`. */
  readonly allowedAddresses: readonly string[];
  /** Also runs the test files that reach no changed file. */
  readonly runsAllTests: boolean;
  /** Runs the tests with no guard when the system cannot give one. */
  readonly acceptsNoGuard: boolean;
}

/** A new run of one scenario. */
export interface PlayMessage {
  readonly kind: 'play';
  readonly request: number;
  readonly version: CodeVersion;
  readonly scenario: string;
}

/** The recording that the engine made at the start. */
export interface ReadRecordingMessage {
  readonly kind: 'read-recording';
  readonly request: number;
  readonly version: CodeVersion;
  readonly scenario: string;
}

export type HostToEngineMessage = StartMessage | PlayMessage | ReadRecordingMessage;

export interface StateMessage {
  readonly kind: 'state';
  /** `failed` is the end: the engine stops after it. */
  readonly phase: 'reading' | 'recording' | 'ready' | 'failed';
  readonly testFiles: { readonly done: number; readonly all: number };
  readonly problem?: string;
  /** The addresses of this machine that the guard refused, when the tests can stop because of that. */
  readonly refusedAddresses?: readonly string[];
}

/** The scenarios of one test file. The engine sends it when the file has run. */
export interface ScenariosMessage {
  readonly kind: 'scenarios';
  readonly version: CodeVersion;
  readonly file: string;
  readonly scenarios: readonly Scenario[];
  /** Why the file did not run to its end. */
  readonly problem?: string;
}

/** A fact that limits what the user sees, such as a test file that gave no recording. */
export interface NoteMessage {
  readonly kind: 'note';
  readonly text: string;
}

export interface RecordingMessage {
  readonly kind: 'recording';
  readonly request: number;
  readonly recording: Recording;
}

export interface RefusalMessage {
  readonly kind: 'refusal';
  readonly request: number;
  readonly problem: string;
}

export type EngineToHostMessage =
  StateMessage | ScenariosMessage | NoteMessage | RecordingMessage | RefusalMessage;

export const lineOfMessage = (message: HostToEngineMessage | EngineToHostMessage): string =>
  `${JSON.stringify(message)}\n`;
