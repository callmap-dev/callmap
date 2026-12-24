import { AsyncLocalStorage } from 'node:async_hooks';
import { expressionOf, instance, instanceExpressionOf, setOnStubCall, shownOf, stub } from './expression.ts';

export interface Step {
  readonly id: string;
  readonly nth: number;
  readonly args: readonly string[];
  readonly expressions: readonly string[] | null;
  readonly unwritable?: string;
  changed?: Change['kind'];
  outcome: 'running' | 'returned' | 'threw';
  isAsync: boolean;
  value: string;
  valueExpression: string | null;
  ms: number;
  readonly steps: Step[];
}

export interface Change {
  readonly id: string;
  readonly nth: number;
  readonly kind: 'returns' | 'throws' | 'args';
  readonly texts: readonly string[];
  readonly isAsync: boolean;
}

interface Frame {
  readonly step: Step;
  readonly self: unknown;
}

const isTest = process.env['PLAYGROUND_TESTS'] !== undefined;
const isRecording = process.env['PLAYGROUND_RECORD'] !== undefined;
const MAX_STEPS = isTest ? 300 : 1500;
const SHOWN = isTest ? 1500 : 12000;
const MAX_RECORDED = 4;
const MAX_RECORDED_LENGTH = 6000;

export const recorded = new Map<string, Set<string>>();
export const dropped = { count: 0 };
const frames = new AsyncLocalStorage<Frame>();
const exposed = new Map<string, () => unknown>();
const scopes = new Map<string, (text: string) => unknown>();
let counts = new Map<string, number>();
let changes: readonly Change[] = [];
let scopeFile = '';
let stepCount = 0;
let outermost: Step[] | undefined;
let isRedirected = false;

export const startTrace = (next: readonly Change[], file: string, roots?: Step[]): void => {
  counts = new Map();
  changes = next;
  scopeFile = file;
  stepCount = 0;
  dropped.count = 0;
  outermost = roots;
};

export const evaluatedIn = (file: string, text: string): unknown => (scopes.get(file) ?? ((plain: string): unknown => (0, eval)(plain)))(text);
export const exposedFunction = (id: string): unknown => exposed.get(id)?.();

const written = (args: readonly unknown[], owner?: string): { expressions: string[] | null; unwritable?: string } => {
  try {
    return { expressions: args.map((arg, at) => (owner !== undefined && at === 0 ? instanceExpressionOf(arg, owner) : expressionOf(arg))) };
  } catch (error) {
    return { expressions: null, unwritable: (error as Error).message };
  }
};
const shortExpressionOf = (value: unknown): string | null => {
  try {
    const text = expressionOf(value);
    return text.length > 4000 ? null : text;
  } catch {
    return null;
  }
};

const record = (id: string, args: readonly unknown[], owner?: string): void => {
  const known = recorded.get(id) ?? new Set();
  if (known.size >= MAX_RECORDED) return;
  const { expressions } = written(args, owner);
  if (expressions === null) return;
  const text = JSON.stringify(expressions);
  if (text.length > MAX_RECORDED_LENGTH) return;
  recorded.set(id, known.add(text));
};

const isPromise = (value: unknown): value is Promise<unknown> =>
  typeof value === 'object' && value !== null && Object.prototype.toString.call(value) === '[object Promise]';

const messageOf = (error: unknown): string => {
  const { name, message } = Object(error) as { name?: unknown; message?: unknown };
  return typeof message === 'string' ? `${String(name ?? 'Error')}: ${message}` : shownOf(error, 2, SHOWN);
};

export const traced = (id: string, args: readonly unknown[], run: () => unknown, parent: Step[], owner?: string, nth = 1, changed?: Change['kind']): unknown => {
  const step: Step = {
    id, nth, args: args.map((arg, at) => shownOf(arg, owner !== undefined && at === 0 ? 1 : 4, SHOWN)), ...written(args, owner),
    ...(changed && { changed }), outcome: 'running', isAsync: false, value: '', valueExpression: null, ms: 0, steps: [],
  };
  parent.push(step);
  const start = performance.now();
  const end = (outcome: 'returned' | 'threw', value: unknown): void => {
    step.outcome = outcome;
    step.value = outcome === 'threw' ? messageOf(value) : shownOf(value, 4, SHOWN);
    step.valueExpression = outcome === 'threw' ? null : shortExpressionOf(value);
    step.ms = performance.now() - start;
  };
  try {
    const value = frames.run({ step, self: owner === undefined ? undefined : args[0] }, run);
    if (isPromise(value)) {
      step.isAsync = true;
      return value.then(
        (settled) => { end('returned', settled); return settled; },
        (error: unknown) => { end('threw', error); throw error; },
      );
    }
    end('returned', value);
    return value;
  } catch (error) {
    end('threw', error);
    throw error;
  }
};

const changedRun = (change: Change, self: unknown, hasSelf: boolean): (() => unknown) => {
  const file = change.id.includes('#') && scopes.has(`${process.env['PLAYGROUND_REPO'] ?? ''}/${change.id.split('#')[0]}`)
    ? `${process.env['PLAYGROUND_REPO'] ?? ''}/${change.id.split('#')[0]}`
    : scopeFile;
  const values = change.texts.map((text) => evaluatedIn(file, `(${text.trim() === '' ? 'undefined' : text}\n)`));
  if (change.kind === 'args')
    return () => {
      isRedirected = true;
      return (exposedFunction(change.id) as (...args: unknown[]) => unknown)(...(hasSelf ? [self] : []), ...values);
    };
  if (change.kind === 'throws')
    return () => {
      if (change.isAsync) return Promise.reject(values[0]);
      throw values[0];
    };
  return () => (change.isAsync ? Promise.resolve(values[0]) : values[0]);
};

export const call = (id: string, given: ArrayLike<unknown>, run: () => unknown, owner?: string, self?: unknown): unknown => {
  if (isRedirected) {
    isRedirected = false;
    return run();
  }
  const args = owner === undefined ? Array.from(given) : [self, ...Array.from(given)];
  if (isRecording) record(id, args, owner);
  const parent = frames.getStore()?.step.steps ?? outermost;
  if (parent === undefined) return run();
  if (stepCount >= MAX_STEPS) { dropped.count += 1; return run(); }
  stepCount += 1;
  const nth = (counts.get(id) ?? 0) + 1;
  counts.set(id, nth);
  const change = changes.find((one) => one.id === id && one.nth === nth);
  if (change === undefined) return traced(id, args, run, parent, owner, nth);
  const next = changedRun(change, self, owner !== undefined);
  return traced(id, change.kind === 'args' ? [...(owner === undefined ? [] : [self]), ...change.texts.map((text) => evaluatedIn(scopeFile, `(${text}\n)`))] : args, next, parent, owner, nth, change.kind);
};
setOnStubCall(call);

const wrap = (id: string, fn: (...args: unknown[]) => unknown, owner?: string): unknown => {
  const wrapped = function (this: unknown, ...args: unknown[]): unknown {
    return call(id, args, () => fn.apply(this, args), owner, this);
  };
  Object.defineProperty(wrapped, 'name', { value: fn.name || id.split('#')[1] });
  Object.defineProperty(wrapped, 'length', { value: fn.length });
  return wrapped;
};

const mockName = (mock: unknown, self: unknown): string => {
  const keyOf = (holder: unknown, wanted: unknown): string | undefined =>
    typeof holder === 'object' && holder !== null ? Object.keys(holder).find((key) => (holder as Record<string, unknown>)[key] === wanted) : undefined;
  const field = keyOf(frames.getStore()?.self, self);
  return `${field === undefined ? '' : `${field}.`}${keyOf(self, mock) ?? 'function'}`;
};
export const callMock = (mock: object, self: unknown, args: readonly unknown[], run: () => unknown): unknown =>
  frames.getStore() === undefined ? run() : call(`mock#${mockName(mock, self)}`, args, run);

Object.assign(globalThis, {
  stub,
  instance,
  __callmap: { call, wrap, callMock, expose: (id: string, get: () => unknown) => exposed.set(id, get), scope: (file: string, evaluate: (text: string) => unknown) => scopes.set(file, evaluate) },
});
