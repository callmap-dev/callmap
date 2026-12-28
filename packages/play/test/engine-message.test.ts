import { describe, expect, it } from 'vitest';
import { engineMessageOfLine, lineOfMessage } from '../src/index.ts';
import type { EngineToHostMessage } from '../src/index.ts';

const RECORDING: EngineToHostMessage = {
  kind: 'recording',
  request: 1,
  recording: {
    scenario: 'cart',
    steps: [
      {
        key: '1',
        function: 'src/cart.ts#sum',
        calledAt: { file: 'src/shop.ts', line: 3 },
        inputs: [{ name: 'price', value: null }],
        outcome: 'returned',
        result: 1,
        steps: [],
      },
    ],
    checks: [{ text: 'expect(1).toBe(1)', file: 'a.test.ts', line: 1, value: 1 }],
    leftOut: 0,
    refusedAddresses: [],
    playedAt: 1,
  },
};

const MESSAGES: readonly EngineToHostMessage[] = [
  { kind: 'state', phase: 'recording', testFiles: { done: 1, all: 2 } },
  {
    kind: 'scenarios',
    version: 'old',
    file: 'a.test.ts',
    scenarios: [
      {
        id: 'a',
        path: ['adds'],
        file: 'a.test.ts',
        line: 1,
        outcome: 'passed',
        functions: ['src/cart.ts#sum'],
      },
    ],
  },
  { kind: 'note', text: 'one test file gave no recording' },
  RECORDING,
  { kind: 'refusal', request: 2, problem: 'no such scenario' },
];

const WITHOUT_OUTCOME = lineOfMessage(RECORDING).replace('"outcome":"returned",', '');

describe('a line of a play engine', () => {
  it.each(MESSAGES)('gives the message $kind', (message) => {
    expect(engineMessageOfLine(lineOfMessage(message))).toEqual(message);
  });

  it.each([
    ['Jest is slow today', 'JSON'],
    ['[]', 'the message is not an object'],
    ['{"kind":"graph"}', 'the message.kind is not one of'],
    ['{"kind":"note"}', 'the message.text is not a text'],
    ['{"kind":"state","phase":"ready"}', 'the message.testFiles is not an object'],
    [WITHOUT_OUTCOME, 'the message.recording.steps[0].outcome is not one of'],
  ])('is an error that names the wrong field: %s', (line, problem) => {
    expect(() => engineMessageOfLine(line)).toThrow(problem);
  });
});
