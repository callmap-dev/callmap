import type { EngineToHostMessage } from './messages.ts';

type Fields = Readonly<Record<string, unknown>>;
type Read = (value: unknown, what: string) => void;

const malformed = (what: string, shape: string): never => {
  throw new Error(`${what} is not ${shape}`);
};

const fieldsOf = (value: unknown, what: string): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : malformed(what, 'an object');

const isText: Read = (value, what) => {
  if (typeof value !== 'string') malformed(what, 'a text');
};

const isCount: Read = (value, what) => {
  if (!Number.isSafeInteger(value) || Number(value) < 0) malformed(what, 'a count');
};

const isLine: Read = (value, what) => {
  if (!Number.isSafeInteger(value) || Number(value) < 1) malformed(what, 'a line number');
};

const isTime: Read = (value, what) => {
  if (typeof value !== 'number') malformed(what, 'a time');
};

const isPresent: Read = (value, what) => {
  if (value === undefined) malformed(what, 'there');
};

const isOneOf =
  (...allowed: readonly string[]): Read =>
  (value, what) => {
    if (!allowed.some((each) => each === value)) malformed(what, `one of ${allowed.join(', ')}`);
  };

const isListOf =
  (read: Read): Read =>
  (value, what) => {
    if (!Array.isArray(value)) return malformed(what, 'a list');
    value.forEach((item: unknown, index) => {
      read(item, `${what}[${index}]`);
    });
  };

const isFilledListOf =
  (read: Read): Read =>
  (value, what) => {
    isListOf(read)(value, what);
    if (Array.isArray(value) && value.length === 0) malformed(what, 'a list with an item');
  };

const orAbsent =
  (read: Read): Read =>
  (value, what) => {
    if (value !== undefined) read(value, what);
  };

const hasFields =
  (reads: Readonly<Record<string, Read>>): Read =>
  (value, what) => {
    const fields = fieldsOf(value, what);
    for (const [name, read] of Object.entries(reads)) read(fields[name], `${what}.${name}`);
  };

const isStep: Read = (value, what) => {
  hasFields({
    key: isText,
    function: isText,
    calledAt: orAbsent(hasFields({ file: isText, line: isLine })),
    inputs: isListOf(hasFields({ name: isText, value: isPresent })),
    outcome: isOneOf('returned', 'failed', 'running'),
    error: orAbsent(isText),
    steps: isListOf(isStep),
  })(value, what);
};

const isVersion = isOneOf('old', 'new');

const MESSAGES: Readonly<Record<EngineToHostMessage['kind'], Read>> = {
  state: hasFields({
    phase: isOneOf('reading', 'recording', 'ready', 'failed'),
    testFiles: hasFields({ done: isCount, all: isCount }),
    problem: orAbsent(isText),
    refusedAddresses: orAbsent(isListOf(isText)),
  }),
  scenarios: hasFields({
    version: isVersion,
    file: isText,
    scenarios: isListOf(
      hasFields({
        id: isText,
        path: isFilledListOf(isText),
        file: isText,
        line: isLine,
        outcome: isOneOf('passed', 'failed', 'broken'),
        functions: isListOf(isText),
      }),
    ),
    problem: orAbsent(isText),
  }),
  note: hasFields({ text: isText }),
  recording: hasFields({
    request: isCount,
    recording: hasFields({
      scenario: isText,
      steps: isListOf(isStep),
      checks: isListOf(
        hasFields({
          text: isText,
          file: isText,
          line: isLine,
          value: isPresent,
          failure: orAbsent(isText),
        }),
      ),
      leftOut: isCount,
      refusedAddresses: isListOf(isText),
      playedAt: isTime,
      problem: orAbsent(isText),
    }),
  }),
  refusal: hasFields({ request: isCount, problem: isText }),
};

const isEngineMessage = (value: unknown): value is EngineToHostMessage => {
  const { kind } = fieldsOf(value, 'the message');
  isOneOf(...Object.keys(MESSAGES))(kind, 'the message.kind');
  MESSAGES[kind as EngineToHostMessage['kind']](value, 'the message');
  return true;
};

/** Reads one line of a play engine. A line that is not a message is an error that names the wrong field. */
export const engineMessageOfLine = (line: string): EngineToHostMessage => {
  const value: unknown = JSON.parse(line);
  if (!isEngineMessage(value)) throw new Error('the line is not a message');
  return value;
};
