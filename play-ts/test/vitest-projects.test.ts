import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Scenario } from '@callmap/play';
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
import { playRepo, VITEST_FILES } from './play-repo.ts';

const CONFIG = `export default {
  test: {
    globals: true,
    globalSetup: ['./src/open-shop.ts'],
    projects: [
      { extends: true, test: { name: 'unit', include: ['src/*.test.ts'] } },
      { extends: true, test: { name: 'again', include: ['src/twice.test.ts'] } },
      './web/vitest.config.mts',
    ],
  },
};
`;

const WEB_CONFIG = `import { prefix } from './prefix.mts';

export default {
  resolve: { alias: [{ find: /^@web\\//, replacement: import.meta.dirname + '/src/' }] },
  test: { name: prefix + 'web', globals: true, include: ['src/*.test.ts'] },
};
`;

const CUPS = `export const cups = (count: number) => Array.from({ length: count }, (_one, index) => index);
`;

const CUPS_TEST = `import { cups } from './cups';

let tries = 0;

it('has 3 cups in a chain of checks', () => {
  expect(cups(3)).to.be.an('array').that.includes(2);
});

it('has a chain with a check that fails', () => {
  expect(cups(3)).to.be.an('array').that.includes(7);
});

it('has the keys of a check in a check', () => {
  expect({ red: cups(1), blue: 2 }).to.include.all.keys('red', 'blue');
});

it('passes in its second try', { retry: 1 }, () => {
  tries += 1;
  cups(tries);
  expect(tries).toBe(2);
});

it('fails in each try with another error', { retry: 1 }, () => {
  tries += 1;
  throw new Error('try ' + tries);
});

it('runs in a try that must fail', { fails: true }, () => {
  expect(cups(1)).toEqual([]);
});

it('stops itself', ({ skip }) => {
  cups(5);
  skip();
});

it.skip('does not run', () => undefined);

describe('a block that does not start', () => {
  beforeAll(() => {
    cups(4);
    throw new Error('the kitchen is closed');
  });

  describe('with a block in it', () => {
    it('waits for the kitchen', () => undefined);
  });
});

afterEach(() => {
  cups(9);
});
`;

const WEB_TEST = `import { page } from '@web/page';

it('shows a page', () => {
  expect(page('tea')).toBe('tea');
});
`;

const NEW_WEB_TEST = `import { page, title } from '@web/page';

it('shows a page', () => {
  expect(page('tea') + title()).toBe('teashop');
});
`;

const PATHS_TEST = `import { cups } from '#shop/cups';

it('finds a file by the tsconfig', () => {
  expect(cups(1)).toEqual([0]);
});
`;

let engine: EngineProcess;

beforeAll(async () => {
  const { folder, base } = playRepo({
    base: {
      ...VITEST_FILES,
      'vitest.config.mts': CONFIG.replace("'./web/vitest.config.mts'", ''),
      'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '#shop/*': ['./src/*'] } } }),
      'src/open-shop.ts': `export default function openShop() {\n  process.env.SHOP = 'open';\n}\n`,
      'src/cups.ts': CUPS,
      'src/cups.test.ts': CUPS_TEST,
      'src/twice.test.ts': `it('is in 2 projects', () => {\n  expect(process.env.SHOP).toBe('open');\n});\n`,
      'web/src/page.ts': 'export const page = (text: string) => text;\n',
      'web/src/page.test.ts': WEB_TEST,
    },
    branch: {
      'vitest.config.mts': CONFIG.replace(
        'export default {',
        'export default {\n  resolve: { tsconfigPaths: true },',
      ),
      'web/vitest.config.mts': WEB_CONFIG,
      'web/prefix.mts': `export const prefix = 'the ';\n`,
      'web/src/page.ts': `export const page = (text: string) => text;\nexport const title = () => 'shop';\n`,
      'web/src/page.test.ts': NEW_WEB_TEST,
      'src/paths.test.ts': PATHS_TEST,
      'src/new-paths.ts': 'export const fresh = 1;\n',
      'src/new-paths.test.ts': `import { fresh } from '#shop/new-paths';\n\nit('is new', () => {\n  expect(fresh).toBe(1);\n});\n`,
    },
  });
  engine = startEngine(await builtEngine());
  engine.send(startMessageFor({ folder, base }));
  await engine.ready();
});

afterAll(() => {
  engine.closeInput();
});

const scenario = (name: string): Scenario => scenarioNamed(engine, 'new', name);

describe('the projects of a Vitest config', () => {
  it('all give their scenarios, also one with a config file of its own', () => {
    expect(scenario('shows a page')).toMatchObject({
      file: 'web/src/page.test.ts',
      functions: ['web/src/page.ts#page', 'web/src/page.ts#title'],
      outcome: 'passed',
    });
    expect(scenario('has 3 cups in a chain of checks').outcome).toBe('passed');
  });

  it('give one scenario for a test in 2 projects, and a note tells it', () => {
    const twice = scenariosIn(engine, 'new').filter(({ file }) => file === 'src/twice.test.ts');
    expect(twice).toMatchObject([{ outcome: 'passed' }]);
    expect(notesIn(engine)).toContainEqual(
      expect.stringContaining('Vitest runs 1 test file in more than one project.'),
    );
  });

  it('are those of the new config for the old code too', () => {
    expect(scenarioNamed(engine, 'old', 'shows a page')).toMatchObject({
      outcome: 'passed',
      functions: ['web/src/page.ts#page'],
    });
    expect(scenarioNamed(engine, 'old', 'finds a file by the tsconfig').outcome).toBe('passed');
  });

  it('show which new test the old code cannot load, by an alias and by the tsconfig', () => {
    expect(notesIn(engine)).toEqual(
      expect.arrayContaining([
        'The old code runs the old text of web/src/page.test.ts, because it imports title from web/src/page.ts, and the old code does not export it.',
        'The old code does not run src/new-paths.test.ts, because it imports src/new-paths.ts, and the old code has no such file.',
      ]),
    );
    expect(notesIn(engine)).toHaveLength(3);
  });
});

describe('a scenario of Vitest', () => {
  it('holds each check of a chain, and the one that fails', async () => {
    const text = `expect(cups(3)).to.be.an('array').that.includes(2)`;
    const { checks } = await recordingOf(engine, 'new', 'has 3 cups in a chain of checks');
    expect(checks).toMatchObject([
      { text, value: [0, 1, 2] },
      { text, value: [0, 1, 2] },
    ]);
    expect(scenario('has a chain with a check that fails').outcome).toBe('failed');
    expect(scenario('has the keys of a check in a check').outcome).toBe('passed');
  });

  it('holds only the last try', async () => {
    const { steps, checks } = await recordingOf(engine, 'new', 'passes in its second try');
    expect(steps.map(({ inputs }) => inputs[0]?.value)).toEqual([2]);
    expect(checks).toMatchObject([{ value: 2 }]);
    expect(scenario('passes in its second try').outcome).toBe('passed');
  });

  it('has the error of its last try', async () => {
    const name = 'fails in each try with another error';
    expect((await recordingOf(engine, 'new', name)).problem).toBe('try 4');
  });

  it('passes when it must fail', () => {
    expect(scenario('runs in a try that must fail').outcome).toBe('passed');
  });

  it('is broken when a hook of a block around it failed', async () => {
    const name = 'waits for the kitchen';
    expect(scenario(name)).toMatchObject({
      path: ['a block that does not start', 'with a block in it', name],
      outcome: 'broken',
    });
    const { problem, steps } = await recordingOf(engine, 'new', name);
    expect(problem).toBe('the kitchen is closed');
    expect(steps.map(({ inputs }) => inputs[0]?.value)).toEqual([4]);
  });

  it('is not there for a test that did not run', () => {
    const names = scenariosIn(engine, 'new').map(({ path }) => path.at(-1));
    expect(names).not.toContain('does not run');
    expect(names).not.toContain('stops itself');
  });
});
