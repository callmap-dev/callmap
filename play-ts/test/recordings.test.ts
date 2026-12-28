import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effectiveScope } from '@callmap/scope';
import type { ScenariosMessage, Step } from '@callmap/play';
import { extractGraphDocument } from '../../callmap-ts/extractor/index.ts';
import {
  builtEngine,
  notesIn,
  recordingOf,
  scenarioNamed,
  scenariosIn,
  startEngine,
  startMessageFor,
} from './engine-process.ts';
import type { EngineProcess } from './engine-process.ts';
import type { PlayRepo, ToolName } from './play-repo.ts';
import { ORDER, ORDER_TEST, shopRepo } from './shop.ts';

const lineIn = (text: string, part: string): number => {
  const line = text.split('\n').findIndex((one) => one.includes(part));
  expect(line, part).toBeGreaterThan(-1);
  return line + 1;
};

const withoutKeys = ({ key: _key, steps, ...step }: Step): object => ({
  ...step,
  steps: steps.map(withoutKeys),
});

const stepOf = (steps: readonly Step[], id: string): Step => {
  const found = steps.find((step) => step.function === id);
  if (found === undefined) throw new Error(`No step calls ${id}.`);
  return found;
};

const DESK = 'src/order.ts#OrderDesk';
const PRICE_OF = 'src/price.ts#priceOf';
const DISCOUNT_OF = 'src/price.ts#discountOf';

interface ToolTexts {
  readonly failure: string;
  readonly missingFile: string;
}

const TOOLS: readonly (readonly [ToolName, ToolTexts])[] = [
  [
    'Jest',
    {
      failure: 'Expected: 40\nReceived: 35',
      missingFile: "Cannot find module '../src/greeting'",
    },
  ],
  [
    'Vitest',
    {
      failure: 'expected 35 to be 40 // Object.is equality',
      missingFile: '../src/greeting',
    },
  ],
];

describe.each(TOOLS)('with %s', (tool, { failure, missingFile }) => {
  let repo: PlayRepo;
  let engine: EngineProcess;

  beforeAll(async () => {
    repo = shopRepo(tool);
    engine = startEngine(await builtEngine());
    engine.send(startMessageFor(repo));
    await engine.ready();
  });

  afterAll(() => {
    engine.closeInput();
  });

  describe('the scenarios', () => {
    it('come from each test, in both versions of the code, with the same id', () => {
      const [old, next] = (['old', 'new'] as const).map((version) =>
        scenarioNamed(engine, version, 'costs 40 for 4 cups'),
      );
      expect(old).toMatchObject({
        path: ['an order', 'costs 40 for 4 cups'],
        file: 'test/order.test.ts',
        line: lineIn(ORDER_TEST, 'costs 40'),
        outcome: 'passed',
        functions: [PRICE_OF],
      });
      expect(next).toMatchObject({ outcome: 'failed', functions: [DISCOUNT_OF, PRICE_OF] });
      expect(next?.id).toBe(old?.id);
    });

    it('tell a test that stopped from a test with a failed check', () => {
      expect(scenarioNamed(engine, 'new', 'stops before its check').outcome).toBe('broken');
    });

    it('name each function as the extractor does', () => {
      const { functions } = extractGraphDocument({
        repo: repo.folder,
        scope: effectiveScope([], false),
      });
      const ids = new Set(functions.map(({ id }) => id));
      const played = new Set(scenariosIn(engine, 'new').flatMap((scenario) => scenario.functions));
      expect(played).toContain(`${DESK}.place`);
      expect([...played].filter((id) => !ids.has(id))).toEqual([]);
    });

    it('come first from the test files that are near the change', () => {
      const files = engine.messages
        .filter((message): message is ScenariosMessage => message.kind === 'scenarios')
        .map(({ file }) => file);
      expect(files.at(-1)).toBe('src/about.test.ts');
    });

    it('come also from a test file that chooses its own environment', () => {
      expect(scenarioNamed(engine, 'new', 'has a name').functions).toContain(
        'src/about.ts#shopName',
      );
    });

    it('come from a test that takes a new inline snapshot, and the disk keeps its text', () => {
      expect(scenarioNamed(engine, 'new', 'takes a new inline snapshot').outcome).toBe('passed');
      expect(readFileSync(join(repo.folder, 'test/order.test.ts'), 'utf8')).toBe(ORDER_TEST);
    });

    it('do not mix 2 tests that Jest can run at the same time', () => {
      expect(scenarioNamed(engine, 'old', 'asks for the name').functions).toEqual([
        'src/about.ts#shopName',
      ]);
      expect(scenarioNamed(engine, 'old', 'asks for a price').functions).toEqual([PRICE_OF]);
    });

    it('have no scenario of a test that only the old code has', () => {
      const names = scenariosIn(engine, 'old').map(({ path }) => path.at(-1));
      expect(names).not.toContain('costs forty for 4 cups');
    });
  });

  describe('the old code', () => {
    it('runs the old text of a test that needs a new export, and a note tells why', () => {
      expect(scenarioNamed(engine, 'old', 'has a price').outcome).toBe('passed');
      expect(notesIn(engine)).toContain(
        'The old code runs the old text of test/price.test.ts, because it imports discountOf from src/price.ts, and the old code does not export it.',
      );
    });

    it('does not run a new test that needs a new file, and a note tells why', () => {
      expect(scenariosIn(engine, 'old').map(({ file }) => file)).not.toContain(
        'test/greeting.test.ts',
      );
      expect(notesIn(engine)).toContain(
        'The old code does not run test/greeting.test.ts, because it imports src/greeting.ts, and the old code has no such file.',
      );
    });
  });

  describe('the notes', () => {
    it('are only about these 2 tests, so each other test file ran to its end', () => {
      expect(notesIn(engine)).toHaveLength(2);
    });
  });

  describe('a recording', () => {
    it('holds the steps below each step, with the inputs, the result and the line of the call', async () => {
      const { steps } = await recordingOf(engine, 'new', 'has the total of its lines');
      const place = stepOf(steps, `${DESK}.place`);
      expect(place).toMatchObject({
        calledAt: { file: 'test/order.test.ts', line: lineIn(ORDER_TEST, 'desk.place([') },
        inputs: [
          {
            name: 'lines',
            value: [
              { name: 'tea', count: 1 },
              { name: 'cups', count: 4 },
            ],
          },
        ],
        outcome: 'returned',
      });
      expect(place.steps.map((step) => step.function)).toEqual([
        `${DESK}.check`,
        'src/order.ts#newId',
        'src/order.ts#totalOf',
      ]);
      const total = stepOf(place.steps, 'src/order.ts#totalOf');
      expect(total.result).toBe(45);
      expect(total.steps.map(withoutKeys)[1]).toEqual({
        function: PRICE_OF,
        calledAt: { file: 'src/order.ts', line: lineIn(ORDER, 'priceOf(count)') },
        inputs: [{ name: 'count', value: 4 }],
        outcome: 'returned',
        result: 35,
        steps: [
          {
            function: DISCOUNT_OF,
            calledAt: { file: 'src/price.ts', line: 1 },
            inputs: [{ name: 'count', value: 4 }],
            outcome: 'returned',
            result: 5,
            steps: [],
          },
        ],
      });
    });

    it('names an input that the function takes apart', async () => {
      const { steps } = await recordingOf(engine, 'new', 'has the total of its lines');
      const check = stepOf(stepOf(steps, `${DESK}.place`).steps, `${DESK}.check`);
      expect(check.inputs).toMatchObject([{ name: 'input', value: { isUrgent: false } }]);
      expect(check.result).toBe(false);
    });

    it('starts with the steps of the hooks of its block', async () => {
      const { steps } = await recordingOf(engine, 'new', 'costs 40 for 4 cups');
      expect(steps.map(({ inputs }) => inputs[0]?.value)).toEqual([1, 4]);
    });

    it('holds the error of an async call that failed', async () => {
      const { steps } = await recordingOf(engine, 'new', 'needs a line');
      const place = stepOf(steps, `${DESK}.place`);
      const error = 'an order of corner shop has no lines';
      expect(place).toMatchObject({ outcome: 'failed', error });
      expect(place.steps).toMatchObject([{ function: `${DESK}.check`, outcome: 'failed', error }]);
      expect(place).not.toHaveProperty('result');
    });

    it('holds each check with its text, its value and its failure', async () => {
      const passed = await recordingOf(engine, 'old', 'costs 40 for 4 cups');
      const check = {
        text: 'expect(priceOf(4)).toBe(40)',
        file: 'test/order.test.ts',
        line: lineIn(ORDER_TEST, 'expect(priceOf(4))'),
      };
      expect(passed.checks).toEqual([{ ...check, value: 40 }]);
      const failed = await recordingOf(engine, 'new', 'costs 40 for 4 cups');
      expect(failed.checks).toEqual([{ ...check, value: 35, failure }]);
      expect(failed).not.toHaveProperty('problem');
    });

    it('holds a check of a promise with the value that the promise gave', async () => {
      const { checks } = await recordingOf(engine, 'new', 'needs a line');
      expect(checks).toMatchObject([
        { value: { $type: 'Error', message: 'an order of corner shop has no lines' } },
      ]);
    });

    it('tells why a broken scenario stopped', async () => {
      const { problem, checks } = await recordingOf(engine, 'new', 'stops before its check');
      expect(problem).toBe('the test is not ready');
      expect(checks).toEqual([]);
    });

    it('leaves a function alone that would change with the recorder in it', async () => {
      const { checks, steps } = await recordingOf(
        engine,
        'new',
        'keeps a variable with the name of a parameter',
      );
      expect(checks).toMatchObject([{ value: 3 }]);
      expect(steps.map((step) => step.function)).toEqual([PRICE_OF]);
    });
  });

  describe('a play', () => {
    it('gives a fresh recording, with a random id and a time as they are in this run', async () => {
      const name = 'has the total of its lines';
      const first = await recordingOf(engine, 'new', name);
      const second = await recordingOf(engine, 'new', name, 'play');
      const orders = [first, second].map(
        ({ steps }) =>
          stepOf(steps, `${DESK}.place`).result as { id: string; at: { value: string } },
      );
      for (const order of orders)
        expect(order).toEqual({
          id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f-]{27}$/) as string,
          at: { $type: 'Date', value: expect.stringMatching(/^\d{4}-.*Z$/) as string },
          total: 45,
        });
      expect(orders[1]?.id).not.toBe(orders[0]?.id);
      expect(second.playedAt).toBeGreaterThan(first.playedAt);
      expect(Date.parse(orders[1]?.at.value ?? '')).toBeGreaterThanOrEqual(second.playedAt);
      expect(second.steps.map(({ key }) => key)).toEqual(first.steps.map(({ key }) => key));
    });

    it('runs the code of the version that the message names', async () => {
      const { checks } = await recordingOf(engine, 'old', 'costs 40 for 4 cups', 'play');
      expect(checks).toMatchObject([{ value: 40 }]);
    });

    it('answers 2 requests that are open at the same time', async () => {
      const recordings = await Promise.all([
        recordingOf(engine, 'new', 'needs a line', 'play'),
        recordingOf(engine, 'new', 'has a price for 1', 'play'),
      ]);
      expect(recordings.map(({ scenario }) => scenario)).toEqual([
        scenarioNamed(engine, 'new', 'needs a line').id,
        scenarioNamed(engine, 'new', 'has a price for 1').id,
      ]);
    });

    it('gets a refusal for a scenario that the version does not have', async () => {
      const { id } = scenarioNamed(engine, 'new', 'greets');
      for (const kind of ['play', 'read-recording'] as const)
        expect(await engine.ask(kind, 'old', id)).toMatchObject({
          kind: 'refusal',
          problem: `The old code has no scenario ${id}.`,
        });
    });

    it('gets a refusal when the test file does not run', async () => {
      const { id } = scenarioNamed(engine, 'new', 'greets');
      rmSync(join(repo.folder, 'src/greeting.ts'));
      const answer = await engine.ask('play', 'new', id);
      expect(answer).toMatchObject({
        kind: 'refusal',
        problem: expect.stringContaining(missingFile) as string,
      });
    });
  });
});
