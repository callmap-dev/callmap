import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import type { Check, NamedValue, Shown, Step, StepOutcome } from '@callmap/play';
import type { FunctionId } from '@callmap/graph-document';
import { placeOfCaller } from './places.ts';
import type { Place } from './places.ts';
import { isPromise, shownOf } from './value.ts';

const MAX_STEPS = 6000;
const MAX_CALLS_OF_ONE_FUNCTION = 60;

interface OpenStep extends Step {
  outcome: StepOutcome;
  result?: Shown;
  error?: string;
  readonly steps: OpenStep[];
}

/** What the recorder keeps while a scenario runs. */
export interface OpenRecording {
  /** The recording of the block around it. It holds what the hooks of the block did for each test in it. */
  readonly outer: OpenRecording | undefined;
  readonly steps: OpenStep[];
  readonly checks: Check[];
  readonly functions: Set<FunctionId>;
  readonly callsOf: Map<FunctionId, number>;
  readonly refusedAddresses: Set<string>;
  readonly startedAt: number;
  stepCount: number;
  leftOut: number;
  isClosed: boolean;
}

interface Frame {
  readonly recording: OpenRecording;
  /** A call that the recording leaves out has no step. */
  readonly step: OpenStep | undefined;
  readonly callsOf: Map<FunctionId, number>;
}

// A test can put a fake clock in the place of the real one.
const { now } = Date;

const frames = new AsyncLocalStorage<Frame>();

const session: { current: OpenRecording | undefined; isReadingAValue: boolean } = {
  current: undefined,
  isReadingAValue: false,
};

export const currentRecording = (): OpenRecording | undefined => session.current;

export const useRecording = (recording: OpenRecording | undefined): void => {
  session.current = recording;
};

export const openRecording = (outer: OpenRecording | undefined): OpenRecording => ({
  outer,
  steps: [...(outer?.steps ?? [])],
  checks: [...(outer?.checks ?? [])],
  functions: new Set(outer?.functions),
  callsOf: new Map(outer?.callsOf),
  refusedAddresses: new Set(outer?.refusedAddresses),
  startedAt: now(),
  stepCount: outer?.stepCount ?? 0,
  leftOut: outer?.leftOut ?? 0,
  isClosed: false,
});

export const readValue = (value: unknown): Shown => {
  // A value can run code of the repo when the recorder reads it, and that is not a step of the test.
  const before = session.isReadingAValue;
  session.isReadingAValue = true;
  try {
    return shownOf(value);
  } finally {
    session.isReadingAValue = before;
  }
};

export const messageOf = (error: unknown): string => {
  const { message } = Object(error) as { readonly message?: unknown };
  const text = typeof message === 'string' && message !== '' ? message : String(error);
  // eslint-disable-next-line no-control-regex -- The messages of Jest have colors for a terminal.
  return text.replace(/\u001b\[[\d;]*m/g, '');
};

const keyOf = (parent: OpenStep | undefined, id: FunctionId, count: number): string =>
  createHash('sha1')
    .update(`${parent?.key ?? ''}>${id}~${count}`)
    .digest('hex')
    .slice(0, 16);

const isWithin = (recording: OpenRecording, other: OpenRecording): boolean =>
  recording === other || (recording.outer !== undefined && isWithin(recording.outer, other));

const openStep = (
  recording: OpenRecording,
  parent: Frame | undefined,
  id: FunctionId,
  inputs: () => readonly NamedValue[],
  calledAt: Place | undefined,
): OpenStep | undefined => {
  const { callsOf } = parent ?? recording;
  const count = (callsOf.get(id) ?? 0) + 1;
  callsOf.set(id, count);
  if (count > MAX_CALLS_OF_ONE_FUNCTION || recording.stepCount >= MAX_STEPS) {
    recording.leftOut += 1;
    return undefined;
  }
  recording.stepCount += 1;
  const step: OpenStep = {
    key: keyOf(parent?.step, id, count),
    function: id,
    ...(calledAt === undefined ? {} : { calledAt }),
    inputs: inputs(),
    outcome: 'running',
    steps: [],
  };
  (parent?.step ?? recording).steps.push(step);
  return step;
};

const returned = (step: OpenStep | undefined, value: unknown): void => {
  if (step === undefined) return;
  if (value !== undefined) step.result = readValue(value);
  step.outcome = 'returned';
};

const failed = (step: OpenStep | undefined, error: unknown): void => {
  if (step === undefined) return;
  step.error = messageOf(error);
  step.outcome = 'failed';
};

/** The changed code of the repo runs the body of each function through it. */
export const call = (
  id: FunctionId,
  names: readonly string[],
  values: readonly unknown[],
  run: () => unknown,
): unknown => {
  const recording = session.current;
  if (recording === undefined || recording.isClosed || session.isReadingAValue) return run();
  const active = frames.getStore();
  // Work that an earlier test left behind can still run, and it is not a step of this test.
  if (active !== undefined && !isWithin(recording, active.recording)) return run();
  const parent = active?.recording === recording ? active : undefined;
  recording.functions.add(id);
  if (parent !== undefined && parent.step === undefined) {
    recording.leftOut += 1;
    return run();
  }
  const step = openStep(
    recording,
    parent,
    id,
    () => values.map((value, index) => ({ name: names[index] ?? '', value: readValue(value) })),
    placeOfCaller(),
  );
  try {
    const value = frames.run({ recording, step, callsOf: new Map() }, run);
    if (!isPromise(value)) {
      returned(step, value);
      return value;
    }
    // The caller gets the promise of the function itself, because it can have more fields than a promise.
    value.then(
      (settled) => {
        returned(step, settled);
      },
      (error: unknown) => {
        failed(step, error);
      },
    );
    return value;
  } catch (error) {
    failed(step, error);
    throw error;
  }
};
