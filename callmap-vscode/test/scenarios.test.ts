import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TreeItem } from 'vscode';
import { lineOfMessage } from '@callmap/play';
import type {
  CodeVersion,
  EngineToHostMessage,
  HostToEngineMessage,
  Recording,
  Scenario,
  Shown,
  StateMessage,
  Step,
} from '@callmap/play';
import { pageTemplate } from '@callmap/reader-page';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitFile, conformanceRepo, git } from '../../test/fixture-repo.ts';
import { tempDir } from '../../test/temp-dir.ts';
import { startCallmap } from '../src/callmap.ts';
import type { Engines } from '../src/engine.ts';
import { testFoldersOf } from '../src/play-folders.ts';
import { channelOf, editor, resetEditor, run, showView, ThemeIcon, viewOf } from './fake-vscode.ts';
import { ANSWERS, PID, RECEIVED, SAID, TEST_PID } from './play-engine-files.ts';
import type { Answers } from './play-engine-files.ts';

const CALLMAP_TS = fileURLToPath(new URL('../../callmap-ts/src/cli.ts', import.meta.url));
const FAKE_ENGINE = fileURLToPath(new URL('fake-play-engine.ts', import.meta.url));

const RECEIPT = 'src/cart.ts#receipt';
const TAXED = 'src/cart.ts#taxed';
const LEGACY_TOTAL = 'src/cart.ts#legacyTotal';
const HEADING = 'src/report.ts#heading';

const PRINT_FILE = 'process.stdout.write(require("node:fs").readFileSync(process.argv[1]))';

let engines: Engines;
let template: string;
let sharedRepo: string;
let repo: string;
let engineFolder: string;
let storage: string;
let dispose: () => void;

beforeAll(async () => {
  template = await pageTemplate();
  sharedRepo = conformanceRepo('typescript/review');
  const review = join(tempDir('callmap-vscode-review-'), 'review.json');
  writeFileSync(
    review,
    execFileSync(process.execPath, [CALLMAP_TS, 'review', sharedRepo, '--print-input'], {
      env: { ...process.env, XDG_CACHE_HOME: tempDir('callmap-vscode-cache-') },
    }),
  );
  // Each run of the tests reads the review again, and the real distribution needs seconds for it.
  engines = {
    'callmap-ts': { program: process.execPath, args: ['-e', PRINT_FILE, review], env: {} },
  };
});

const openEditorAt = (folder: string, settings: Readonly<Record<string, unknown>> = {}): void => {
  repo = folder;
  engineFolder = tempDir('callmap-play-engine-');
  storage = tempDir('callmap-storage-');
  resetEditor(folder);
  editor.settings = { 'callmap.play.packageFolder': '.', ...settings };
  const callmap = startCallmap({
    engines,
    playEngines: {
      'callmap-ts': {
        program: process.execPath,
        args: [FAKE_ENGINE, engineFolder],
        env: {},
        foldersOf: testFoldersOf,
      },
    },
    storageFolder: storage,
    pageTemplate: () => template,
    iconFolder: '/icons',
  });
  dispose = () => {
    callmap.dispose();
  };
};

beforeEach(() => {
  openEditorAt(sharedRepo);
});

afterEach(() => {
  dispose();
});

const sayLine = (line: string): void => {
  appendFileSync(join(engineFolder, SAID), `${line}\n`);
};

const say = (...messages: readonly EngineToHostMessage[]): void => {
  for (const message of messages) sayLine(lineOfMessage(message).trimEnd());
};

const giveAnswers = (answers: Answers): void => {
  writeFileSync(join(engineFolder, ANSWERS), JSON.stringify(answers));
};

const hasEngineStarted = (): boolean => existsSync(join(engineFolder, RECEIVED));

const received = (): readonly HostToEngineMessage[] =>
  hasEngineStarted()
    ? readFileSync(join(engineFolder, RECEIVED), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as HostToEngineMessage)
    : [];

const requests = (): readonly string[] =>
  received().flatMap((message) =>
    message.kind === 'start' ? [] : [`${message.kind} ${message.version} ${message.scenario}`],
  );

const pidIn = (file: string): number => Number(readFileSync(join(engineFolder, file), 'utf8'));

const enginePid = (): number => pidIn(PID);

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const stateOf = (phase: StateMessage['phase'], done = 1, all = 1): StateMessage => ({
  kind: 'state',
  phase,
  testFiles: { done, all },
});

const scenarioOf = (id: string, fields: Partial<Scenario> = {}): Scenario => ({
  id,
  path: ['cart', id],
  file: 'test/cart.test.ts',
  line: 1,
  outcome: 'passed',
  functions: [RECEIPT],
  ...fields,
});

const ran = (version: CodeVersion, ...scenarios: readonly Scenario[]): EngineToHostMessage => ({
  kind: 'scenarios',
  version,
  file: 'test/cart.test.ts',
  scenarios,
});

const ranInBoth = (...scenarios: readonly Scenario[]): readonly EngineToHostMessage[] => [
  ran('old', ...scenarios),
  ran('new', ...scenarios),
];

const call = (id: string, result: Shown, steps: readonly Step[] = []): Step => ({
  key: id,
  function: id,
  inputs: [{ name: 'prices', value: [1, 2] }],
  outcome: 'returned',
  result,
  steps,
});

const recordingOf = (
  steps: readonly Step[],
  fields: Partial<Omit<Recording, 'steps'>> = {},
): Recording => ({
  scenario: 'any',
  steps,
  checks: [],
  leftOut: 0,
  refusedAddresses: [],
  playedAt: 1_798_452_000_000,
  ...fields,
});

const answersFor = (scenario: string, old: Recording, next: Recording): Answers => ({
  [`read-recording old ${scenario}`]: old,
  [`read-recording new ${scenario}`]: next,
  [`play old ${scenario}`]: old,
  [`play new ${scenario}`]: next,
});

const scenarioList = () => viewOf('callmap.scenarios');

const message = (): string => scenarioList().message;

const rowsBelow = async (row?: unknown): Promise<readonly unknown[]> =>
  (await scenarioList().tree.getChildren(row)) ?? [];

const itemOf = (row: unknown): TreeItem => scenarioList().tree.getTreeItem(row) as TreeItem;

const labelOf = ({ label }: TreeItem): string => (typeof label === 'string' ? label : '');

const iconOf = ({ iconPath }: TreeItem): string =>
  iconPath instanceof ThemeIcon ? iconPath.id : '';

const textOf = (row: unknown): string => {
  const item = itemOf(row);
  const { description } = item;
  const text = typeof description === 'string' && description !== '' ? ` | ${description}` : '';
  return `${labelOf(item)}${text}`;
};

const linesBelow = async (row: unknown, indent: string): Promise<readonly string[]> => {
  const below = await Promise.all(
    (await rowsBelow(row)).map(async (each) => [
      `${indent}${textOf(each)}`,
      ...(await linesBelow(each, `${indent}  `)),
    ]),
  );
  return below.flat();
};

const list = (): Promise<readonly string[]> => linesBelow(undefined, '');

const groupsAndScenarios = async (): Promise<readonly string[]> => {
  const groups = await rowsBelow();
  const lines = await Promise.all(
    groups.map(async (group) => [
      textOf(group),
      ...(await rowsBelow(group)).map((row) => `  ${textOf(row)}`),
    ]),
  );
  return lines.flat();
};

const findRow = async (label: string, below?: unknown): Promise<unknown> => {
  for (const row of await rowsBelow(below)) {
    if (labelOf(itemOf(row)) === label) return row;
    const found = await findRow(label, row);
    if (found !== undefined) return found;
  }
  return undefined;
};

const rowNamed = async (label: string): Promise<unknown> => {
  const row = await findRow(label);
  if (row === undefined) throw new Error(`the list has no ${label}`);
  return row;
};

const click = async (label: string): Promise<void> => {
  const { command } = itemOf(await rowNamed(label));
  if (command === undefined) throw new Error(`${label} has no command`);
  await run(command.command, ...((command.arguments ?? []) as readonly unknown[]));
};

const untilShown = (check: () => Promise<void> | void): Promise<void> =>
  vi.waitFor(check, { timeout: 30_000, interval: 20 });

const untilMessage = (text: string): Promise<void> =>
  untilShown(() => {
    expect(message()).toBe(text);
  });

const untilReviewed = (): Promise<void> =>
  untilShown(async () => {
    expect(await viewOf('callmap.changedFunctions').tree.getChildren()).not.toEqual([]);
  });

const startTests = async (): Promise<void> => {
  await run('callmap.runTests');
  await untilShown(() => {
    expect(received()).toHaveLength(1);
  });
  await untilReviewed();
};

const OLD = recordingOf([
  call(RECEIPT, '"a"', [call(LEGACY_TOTAL, 3), call('src/money.ts#round', { total: 3 })]),
]);
const NEW = recordingOf([
  call(RECEIPT, '"a"', [call(TAXED, 4), call('src/money.ts#round', { total: 4 })]),
]);
const PLAIN = recordingOf([call(HEADING, 'A')]);

const showOneDifference = async (): Promise<void> => {
  giveAnswers(answersFor('adds', OLD, NEW));
  await startTests();
  say(...ranInBoth(scenarioOf('adds')), stateOf('ready'));
  await untilMessage('Something differs in 1 of 1 scenario.');
};

const PROBLEM = 'The guard refused tcp 127.0.0.1:5432.';
const ALLOWED = 'callmap.play.allowedAddresses';
const refuse = async (): Promise<void> => {
  await startTests();
  say({ ...stateOf('failed'), problem: PROBLEM, refusedAddresses: ['127.0.0.1:5432'] });
};
const untilStartedAgain = (): Promise<void> =>
  untilShown(() => {
    expect(received()).toHaveLength(2);
  });

describe('the tests', () => {
  it('do not run before the user asks for it, also after a review', async () => {
    showView();
    await run('callmap.refreshReview');
    await run('callmap.openReview');
    expect(hasEngineStarted()).toBe(false);
    expect(existsSync(join(engineFolder, PID))).toBe(false);
    expect(await list()).toEqual([]);
    expect(message()).toBe('');
  });

  it('start with the base of the review and the settings, on standard input', async () => {
    dispose();
    openEditorAt(conformanceRepo('typescript/review'), {
      'callmap.play.packageFolder': './src/',
      'callmap.play.testConfig': 'jest.unit.js',
      'callmap.play.environment': { DATABASE_URL: 'postgres://localhost/test' },
      'callmap.play.allowedAddresses': ['127.0.0.1:6379'],
      'callmap.play.runAllTests': true,
      'callmap.play.acceptNoGuard': true,
    });
    commitFile(repo, 'src/late.ts', 'export const late = (): number => 1;\n');
    await startTests();
    const [start] = received();
    if (start?.kind !== 'start') throw new Error('no start message');
    const { work, ...settings } = start;
    expect(settings).toEqual({
      kind: 'start',
      repo,
      base: git(repo, 'merge-base', 'HEAD', 'main').trim(),
      packageFolder: 'src',
      testConfig: 'jest.unit.js',
      environment: { DATABASE_URL: 'postgres://localhost/test' },
      allowedAddresses: ['127.0.0.1:6379'],
      runsAllTests: true,
      acceptsNoGuard: true,
    });
    expect(work.startsWith(storage)).toBe(true);
    expect(existsSync(work)).toBe(true);
  });

  it('have the guard and the root of the repo when the user sets nothing else', async () => {
    await startTests();
    expect(received()[0]).toMatchObject({
      packageFolder: '',
      environment: {},
      allowedAddresses: [],
      runsAllTests: false,
      acceptsNoGuard: false,
    });
    expect(received()[0]).not.toHaveProperty('testConfig');
  });

  it.each([
    ['callmap.play.environment', { PORT: 1 }, 'callmap.play.environment is not an object'],
    ['callmap.play.allowedAddresses', 'all', 'callmap.play.allowedAddresses is not a list'],
    ['callmap.play.runAllTests', 1, 'callmap.play.runAllTests is not true or false'],
    ['callmap.play.acceptNoGuard', 'yes', 'callmap.play.acceptNoGuard is not true or false'],
    ['callmap.play.packageFolder', '../other', '../other is not a file of the repo'],
  ])('do not start with a wrong value of %s', async (name, value, problem) => {
    editor.settings = { 'callmap.play.packageFolder': '.', [name]: value };
    await run('callmap.runTests');
    expect(message()).toContain(problem);
    expect(editor.errors).toEqual([message()]);
    expect(hasEngineStarted()).toBe(false);
    expect(editor.contexts.get('callmap.testsRun')).toBe(false);
  });

  it('do not start for a branch with no file of a language that has a play engine', async () => {
    dispose();
    openEditorAt(conformanceRepo('go/review'));
    await run('callmap.runTests');
    expect(message()).toBe('The branch changed no file of a language that has a play engine.');
    expect(hasEngineStarted()).toBe(false);
  });
});

describe('the folder of the tests', () => {
  const addPackage = (folder: string, dependency: string): void => {
    mkdirSync(join(repo, folder, 'node_modules', dependency), { recursive: true });
    writeFileSync(join(repo, folder, 'package.json'), '{}');
    writeFileSync(join(repo, folder, 'node_modules', dependency, 'package.json'), '{}');
  };

  beforeEach(() => {
    dispose();
    openEditorAt(conformanceRepo('typescript/review'));
    editor.settings = {};
  });

  it.each(['jest', 'vitest'])('is the only folder above a changed file with %s', async (tool) => {
    addPackage('src', tool);
    addPackage('', 'mocha');
    await startTests();
    expect(received()[0]).toMatchObject({ packageFolder: 'src' });
    expect(editor.quickPicks).toEqual([]);
  });

  it('is what the user picks when more than one folder has a test tool', async () => {
    addPackage('src', 'vitest');
    addPackage('', 'jest');
    editor.pick = 'The root of the repo';
    await startTests();
    expect(editor.quickPicks).toEqual([['src', 'The root of the repo']]);
    expect(received()[0]).toMatchObject({ packageFolder: '' });
  });

  it('is the same one when the user allows an address and runs the tests again', async () => {
    addPackage('src', 'vitest');
    addPackage('', 'jest');
    editor.pick = 'src';
    editor.settings = { ...editor.settings, [ALLOWED]: ['127.0.0.1:6379'] };
    editor.pressesButton = true;
    await refuse();
    await untilStartedAgain();
    expect(editor.buttons).toContainEqual(['Allow 127.0.0.1:5432 and run again']);
    const value = ['127.0.0.1:6379', '127.0.0.1:5432'];
    expect(editor.savedSettings).toEqual([{ name: ALLOWED, value, target: 1 }]);
    expect(received()[1]).toMatchObject({ packageFolder: 'src', allowedAddresses: value });
    expect(editor.quickPicks).toHaveLength(1);
  });

  it('stays open when the user closes the question, and no test runs', async () => {
    addPackage('src', 'jest');
    addPackage('', 'jest');
    await run('callmap.runTests');
    expect(hasEngineStarted()).toBe(false);
    expect(message()).toBe('');
    expect(editor.errors).toEqual([]);
    expect(editor.contexts.get('callmap.testsRun')).toBe(false);
  });

  it('is a problem to show when no folder has Jest or Vitest', async () => {
    await run('callmap.runTests');
    expect(message()).toContain('callmap.play.packageFolder');
    expect(hasEngineStarted()).toBe(false);
  });
});

describe('the list of scenarios', () => {
  it('puts what differs first, then what runs changed code, then the others', async () => {
    giveAnswers({
      ...answersFor('adds', OLD, NEW),
      ...answersFor('prints', PLAIN, PLAIN),
      ...answersFor('titles', PLAIN, PLAIN),
    });
    await startTests();
    say(
      ...ranInBoth(
        scenarioOf('titles', { functions: [HEADING] }),
        scenarioOf('prints', { line: 2 }),
        scenarioOf('adds', { line: 9 }),
      ),
      stateOf('ready'),
    );
    await untilMessage('Something differs in 1 of 3 scenarios.');
    expect(await groupsAndScenarios()).toEqual([
      'Something differs | 1',
      '  adds | differs',
      'Runs changed code | 1',
      '  prints | no difference',
      'Other | 1',
      '  titles | no difference',
    ]);
    const groups = (await rowsBelow()).map((group) => itemOf(group).collapsibleState);
    expect(groups).toEqual([2, 2, 1]);
  });

  it('keeps a scenario that only calls another function below one with another value or outcome', async () => {
    const withNewCall = recordingOf([call(HEADING, 'A', [call(TAXED, 4)])]);
    giveAnswers({
      ...answersFor('adds', OLD, NEW),
      ...answersFor('prints', PLAIN, withNewCall),
      ...answersFor('titles', PLAIN, withNewCall),
    });
    await startTests();
    say(
      ran('old', scenarioOf('prints'), scenarioOf('titles', { line: 2 }), scenarioOf('adds')),
      ran(
        'new',
        scenarioOf('prints'),
        scenarioOf('titles', { line: 2, outcome: 'failed' }),
        scenarioOf('adds'),
      ),
      stateOf('ready'),
    );
    await untilMessage('Something differs in 3 of 3 scenarios.');
    expect(await groupsAndScenarios()).toEqual([
      'Something differs | 2',
      '  adds | differs',
      '  titles | passed in the old code, failed in the new code',
      'Only the calls differ | 1',
      '  prints | differs',
    ]);
  });

  it('shows the scenarios and the progress while the other tests run', async () => {
    await startTests();
    expect(message()).toBe('The play engine reads the repo.');
    expect(editor.contexts.get('callmap.testsRun')).toBe(true);
    say(stateOf('recording', 12, 40), ran('old', scenarioOf('adds')));
    await untilMessage('12 of 40 test files.');
    expect(await groupsAndScenarios()).toEqual([
      'Runs changed code | 1',
      '  adds | waits for the new code',
    ]);
  });

  it('says that only one version has a scenario, and shows its steps with no mark', async () => {
    giveAnswers({ 'read-recording old gone': PLAIN });
    await startTests();
    say(ran('old', scenarioOf('gone')), stateOf('ready'));
    await untilMessage('Something differs in 0 of 1 scenario.');
    expect(await list()).toEqual([
      'Runs changed code | 1',
      '  gone | only in the old code',
      '    heading | "A"',
    ]);
  });

  it('has its own icon for a failed and for a broken scenario, and says that the outcome changed', async () => {
    const names = ['fails', 'breaks', 'passes'] as const;
    giveAnswers(
      Object.assign({}, ...names.map((name) => answersFor(name, PLAIN, PLAIN))) as Answers,
    );
    await startTests();
    say(
      ran('old', ...names.map((name) => scenarioOf(name))),
      ran(
        'new',
        scenarioOf('fails', { outcome: 'failed' }),
        scenarioOf('breaks', { outcome: 'broken' }),
        scenarioOf('passes'),
      ),
      stateOf('ready'),
    );
    await untilMessage('Something differs in 2 of 3 scenarios.');
    const rows = await Promise.all(names.map(rowNamed));
    expect(rows.map((row) => `${textOf(row)} | ${iconOf(itemOf(row))}`)).toEqual([
      'fails | passed in the old code, failed in the new code | testing-failed-icon',
      'breaks | passed in the old code, broken in the new code | testing-error-icon',
      'passes | no difference | testing-passed-icon',
    ]);
  });

  it('compares 2 scenarios at a time, those that run changed code first', async () => {
    giveAnswers({
      'read-recording old b': 'silence',
      'read-recording new b': 'silence',
      ...answersFor('c', PLAIN, PLAIN),
      'read-recording old a': 'silence',
      'read-recording new a': 'silence',
      'read-recording old d': 'silence',
      'read-recording new d': 'silence',
    });
    await startTests();
    const other = { functions: [HEADING] };
    say(
      ran('old', scenarioOf('a', other), scenarioOf('d', other), scenarioOf('b'), scenarioOf('c')),
      ran('new', scenarioOf('a', other), scenarioOf('d', other), scenarioOf('b'), scenarioOf('c')),
    );
    await untilShown(() => {
      expect(requests()).toHaveLength(6);
    });
    expect(requests()).toEqual(
      ['b', 'c', 'a'].flatMap((id) => [`read-recording old ${id}`, `read-recording new ${id}`]),
    );
  });

  it('plays a scenario again only when the first recordings differ', async () => {
    giveAnswers({ ...answersFor('adds', OLD, NEW), ...answersFor('prints', PLAIN, PLAIN) });
    await startTests();
    say(...ranInBoth(scenarioOf('adds'), scenarioOf('prints')), stateOf('ready'));
    await untilMessage('Something differs in 1 of 2 scenarios.');
    expect(requests().filter((request) => request.startsWith('play'))).toEqual([
      'play old adds',
      'play new adds',
    ]);
  });
});

describe('the steps of a scenario', () => {
  it('show the changed checks, the marks, the results and the differences', async () => {
    const check = { text: 'expect(total).toBe(3)', file: 'test/cart.test.ts', line: 4 };
    giveAnswers(
      answersFor(
        'adds',
        { ...OLD, checks: [{ ...check, value: 3 }] },
        { ...NEW, checks: [{ ...check, value: 4, failure: 'got 4' }], leftOut: 7 },
      ),
    );
    await startTests();
    say(...ranInBoth(scenarioOf('adds')), stateOf('ready'));
    await untilMessage('Something differs in 1 of 1 scenario.');
    expect(await list()).toEqual([
      'Something differs | 1',
      '  adds | differs',
      '    The recording of the new code leaves out 7 calls.',
      '    expect(total).toBe(3) | fails only in the new code',
      '    receipt | "\\"a\\"" (something inside differs)',
      '      legacyTotal | 3 (only in the old code)',
      '      taxed | 4 (only in the new code)',
      '      round | {"total": 4} (differs)',
      '        result.total: 3 → 4',
    ]);
  });

  it('show the start of a large value, and the name of what JSON cannot hold', async () => {
    const values: readonly Shown[] = [
      { $type: 'undefined' },
      { $type: 'Date', value: '2026-12-28T00:00:00.000Z' },
      { $type: 'Money', amount: 3 },
      Array.from({ length: 20 }, (_, index) => index),
      'x'.repeat(200),
      { a: { b: { c: { d: 1 } } } },
    ];
    const recording = recordingOf(values.map((value) => call(HEADING, value)));
    giveAnswers(answersFor('values', recording, recording));
    await startTests();
    say(...ranInBoth(scenarioOf('values')), stateOf('ready'));
    await untilMessage('Something differs in 0 of 1 scenario.');
    const steps = await rowsBelow(await rowNamed('values'));
    expect(steps.map((row) => itemOf(row).description)).toEqual([
      'undefined',
      'Date("2026-12-28T00:00:00.000Z")',
      'Money {"amount": 3}',
      '[0, 1, 2, 3, 4, 5, 6, 7, …]',
      `"${'x'.repeat(59)}…`,
      '{"a": {"b": {"c": …}}}',
    ]);
  });

  it('come after the reason that a scenario broke, and the addresses that the guard refused', async () => {
    giveAnswers(
      answersFor('breaks', PLAIN, {
        ...PLAIN,
        problem: 'TypeError: no price',
        refusedAddresses: ['tcp example.com:443'],
      }),
    );
    await startTests();
    say(...ranInBoth(scenarioOf('breaks')), stateOf('ready'));
    await untilMessage('Something differs in 0 of 1 scenario.');
    expect(await list()).toEqual([
      'Runs changed code | 1',
      '  breaks | no difference in what the run recorded',
      '    The scenario broke in the new code: TypeError: no price',
      '    The guard refused tcp example.com:443 in the new code.',
      '    heading | "A"',
    ]);
  });

  it('open the path to the first difference, and no other step', async () => {
    const old = recordingOf([
      call(HEADING, 1, [call(HEADING, 1)]),
      call(RECEIPT, 1, [call(TAXED, 3, [call(HEADING, 1)])]),
      call(HEADING, 5, [call(HEADING, 1)]),
    ]);
    const next = recordingOf([
      call(HEADING, 1, [call(HEADING, 1)]),
      call(RECEIPT, 1, [call(TAXED, 4, [call(HEADING, 1)])]),
      call(HEADING, 6, [call(HEADING, 1)]),
    ]);
    giveAnswers(answersFor('adds', old, next));
    await startTests();
    say(...ranInBoth(scenarioOf('adds')), stateOf('ready'));
    await untilMessage('Something differs in 1 of 1 scenario.');
    const steps = await rowsBelow(await rowNamed('adds'));
    expect(steps.map((row) => itemOf(row).collapsibleState)).toEqual([1, 2, 1]);
    expect(itemOf(await rowNamed('taxed')).collapsibleState).toBe(2);
  });

  it('have an id of their own in the whole list', async () => {
    await showOneDifference();
    const idsBelow = async (row?: unknown): Promise<readonly (string | undefined)[]> => {
      const rows = await rowsBelow(row);
      const below = await Promise.all(rows.map((each) => idsBelow(each)));
      return [...rows.map((each) => itemOf(each).id), ...below.flat()];
    };
    const ids = await idsBelow();
    expect(ids).not.toContain(undefined);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('a click on a step', () => {
  it('selects its function on the map, and opens its file at its line', async () => {
    await showOneDifference();
    await click('taxed');
    const [map] = editor.panels;
    map?.send({ kind: 'page-ready' });
    expect(map?.webview.posted).toEqual([{ kind: 'select-function', id: TAXED }]);
    expect(editor.openedFiles).toEqual([{ path: join(repo, 'src/cart.ts'), column: 2, line: 6 }]);
  });

  it('opens no file for a function that the branch removed', async () => {
    await showOneDifference();
    await click('legacyTotal');
    const [map] = editor.panels;
    map?.send({ kind: 'page-ready' });
    expect(map?.webview.posted).toEqual([{ kind: 'select-function', id: LEGACY_TOTAL }]);
    expect(editor.openedFiles).toEqual([]);
    expect(editor.errors).toEqual([]);
  });

  it('works for a function that the change does not touch', async () => {
    giveAnswers(answersFor('titles', PLAIN, PLAIN));
    await startTests();
    say(...ranInBoth(scenarioOf('titles')), stateOf('ready'));
    await untilMessage('Something differs in 0 of 1 scenario.');
    await click('heading');
    expect(editor.openedFiles).toEqual([{ path: join(repo, 'src/report.ts'), column: 2, line: 1 }]);
  });

  it('says that the review does not hold the function', async () => {
    const helper = recordingOf([call('test/helper.ts#seed', 1)]);
    giveAnswers(answersFor('seeds', helper, helper));
    await startTests();
    say(...ranInBoth(scenarioOf('seeds')), stateOf('ready'));
    await untilMessage('Something differs in 0 of 1 scenario.');
    await click('test/helper.ts#seed');
    expect(editor.information).toEqual([
      'The review does not hold test/helper.ts#seed, so the map cannot show it.',
    ]);
    expect(editor.panels).toEqual([]);
  });
});

describe('a click on a difference', () => {
  it('opens the diff editor with the old and the new inputs and result as JSON', async () => {
    await showOneDifference();
    await click('result.total: 3 → 4');
    const [diff] = editor.diffs;
    if (diff === undefined) throw new Error('no diff editor');
    expect(diff.title).toBe('round: the old code and the new code');
    expect(diff.paths).toEqual(['/round.json', '/round.json']);
    expect([JSON.parse(diff.old), JSON.parse(diff.new)]).toEqual([
      { inputs: { prices: [1, 2] }, outcome: 'returned', result: { total: 3 } },
      { inputs: { prices: [1, 2] }, outcome: 'returned', result: { total: 4 } },
    ]);
    expect(diff.old.split('\n').length).toBeGreaterThan(5);
  });
});

describe('a comparison that fails', () => {
  it('shows its problem on the row, and never says that there is no difference', async () => {
    giveAnswers({
      ...answersFor('adds', OLD, NEW),
      'play new adds': 'the database is not there\nat connect',
    });
    await startTests();
    say(...ranInBoth(scenarioOf('adds')), stateOf('ready'));
    await untilMessage('Something differs in 0 of 1 scenario. 1 scenario has no comparison.');
    expect(await list()).toEqual([
      'Runs changed code | 1',
      '  adds | not compared: the database is not there',
      '    the database is not there',
    ]);
    expect(iconOf(itemOf(await rowNamed('adds')))).toBe('warning');
  });
});

describe('an engine that fails', () => {
  const untilFailed = async (problem: string): Promise<void> => {
    await untilShown(() => {
      expect(editor.errors).toHaveLength(1);
    });
    expect(editor.errors[0]).toContain(problem);
    await untilShown(() => {
      expect(message()).toContain(problem);
    });
    expect(editor.contexts.get('callmap.testsRun')).toBe(false);
    const pid = enginePid();
    await untilShown(() => {
      expect(isAlive(pid)).toBe(false);
    });
  };

  it('shows the problem that it names', async () => {
    await startTests();
    say({ ...stateOf('failed'), problem: 'bwrap is not on the PATH' });
    await untilFailed('bwrap is not on the PATH');
  });

  it('shows its exit code, and keeps its messages in the output channel', async () => {
    await startTests();
    say(ran('old', scenarioOf('adds')));
    sayLine('stderr Cannot find module');
    await untilShown(() => {
      expect(channelOf('Callmap: tests').text).toBe('Cannot find module\n');
    });
    sayLine('exit 3');
    await untilFailed('The play engine stopped with exit code 3.');
    expect(await groupsAndScenarios()).toEqual([
      'Runs changed code | 1',
      '  adds | not compared: The tests stopped before the comparison of this scenario.',
    ]);
  });

  it('shows a line that is not a message', async () => {
    await startTests();
    sayLine('PASS test/cart.test.ts');
    await untilFailed('PASS test/cart.test.ts');
  });

  it('says that its program is not there', async () => {
    dispose();
    resetEditor(repo);
    editor.settings = { 'callmap.play.packageFolder': '.' };
    const callmap = startCallmap({
      engines,
      playEngines: {
        'callmap-ts': { program: '/no/such/engine', args: [], env: {}, foldersOf: testFoldersOf },
      },
      storageFolder: storage,
      pageTemplate: () => template,
      iconFolder: '/icons',
    });
    dispose = () => {
      callmap.dispose();
    };
    await run('callmap.runTests');
    await untilShown(() => {
      expect(editor.errors).toEqual(['spawn /no/such/engine ENOENT']);
    });
  });
});

describe('an address that the guard refused', () => {
  it('goes to the settings of the repo when the repo has the list, because that list wins', async () => {
    editor.repoSettings = { [ALLOWED]: ['127.0.0.1:6379'] };
    editor.pressesButton = true;
    await refuse();
    await untilStartedAgain();
    expect(editor.savedSettings).toMatchObject([{ target: 2 }]);
  });

  it('has a row in the list that does the same, also when the error is gone', async () => {
    await refuse();
    await untilMessage(PROBLEM);
    await click('Allow 127.0.0.1:5432 and run again');
    await untilStartedAgain();
    expect(received()[1]).toMatchObject({ allowedAddresses: ['127.0.0.1:5432'] });
    expect(await list()).toEqual([]);
  });

  it('stays refused when the user closes the error', async () => {
    await refuse();
    await untilMessage(PROBLEM);
    await untilShown(() => {
      expect(editor.errors).toEqual([PROBLEM]);
    });
    expect(editor.savedSettings).toEqual([]);
    expect(received()).toHaveLength(1);
  });
});

describe('a run with test files that stop', () => {
  it('counts those of the new code, because the old code cannot have a new feature', async () => {
    await startTests();
    say(
      ran('new', scenarioOf('adds')),
      ...(['old', 'new'] as const).map((version) => ({
        ...ran(version),
        problem: 'Error: no such module',
      })),
      stateOf('ready'),
    );
    await untilMessage(
      'Something differs in 0 of 1 scenario. 1 test file did not run to the end, and the output "Callmap: tests" tells why.',
    );
  });

  it('shows the last note when there is no scenario', async () => {
    await startTests();
    say({ kind: 'note', text: '2 test files reach no changed file.' }, stateOf('ready', 0, 0));
    await untilMessage('The tests gave no scenario. 2 test files reach no changed file.');
  });
});

describe('the notes of the engine', () => {
  it('are in the output channel, and the last row of the list opens it', async () => {
    await startTests();
    const text = 'One test file gave no recording:\u2028test/slow.test.ts';
    say({ kind: 'note', text });
    await untilShown(async () => {
      expect(await list()).toEqual(['1 note']);
    });
    expect(channelOf('Callmap: tests').text).toBe(`${text}\n`);
    await click('1 note');
    expect(channelOf('Callmap: tests').shown).toBe(1);
  });
});

describe('a stop', () => {
  it('ends the process, and does not call a scenario equal that nobody compared', async () => {
    giveAnswers({ 'read-recording old adds': 'silence', 'read-recording new adds': 'silence' });
    await startTests();
    say(...ranInBoth(scenarioOf('adds')));
    await untilShown(() => {
      expect(requests()).toHaveLength(2);
    });
    const pid = enginePid();
    expect(isAlive(pid)).toBe(true);
    await run('callmap.stopTests');
    await untilShown(() => {
      expect(isAlive(pid)).toBe(false);
    });
    await untilShown(async () => {
      expect(await groupsAndScenarios()).toEqual([
        'Runs changed code | 1',
        '  adds | not compared: The tests stopped.',
      ]);
    });
    expect(editor.contexts.get('callmap.testsRun')).toBe(false);
    expect(editor.errors).toEqual([]);
  });

  it('ends the test processes below the engine', async () => {
    await startTests();
    sayLine('run a test');
    await untilShown(() => {
      expect(pidIn(TEST_PID)).toBeGreaterThan(0);
    });
    const pid = pidIn(TEST_PID);
    expect(isAlive(pid)).toBe(true);
    await run('callmap.stopTests');
    await untilShown(() => {
      expect(isAlive(pid)).toBe(false);
    });
  });

  it('comes with the end of the extension too', async () => {
    await startTests();
    const pid = enginePid();
    dispose();
    await untilShown(() => {
      expect(isAlive(pid)).toBe(false);
    });
  });
});

describe('a new run', () => {
  it('ends the engine of the last run and clears its results', async () => {
    await showOneDifference();
    const pid = enginePid();
    expect(isAlive(pid)).toBe(true);
    expect(editor.contexts.get('callmap.testsRun')).toBe(false);
    writeFileSync(join(engineFolder, SAID), '');
    await run('callmap.runTests');
    expect(await list()).toEqual([]);
    await untilShown(() => {
      expect(isAlive(pid)).toBe(false);
      expect(enginePid()).not.toBe(pid);
    });
    expect(editor.contexts.get('callmap.testsRun')).toBe(true);
    expect(editor.errors).toEqual([]);
  });
});

describe('the manifest', () => {
  const { contributes } = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as {
    readonly contributes: {
      readonly commands: readonly { readonly command: string }[];
      readonly viewsWelcome: readonly { readonly view: string; readonly contents: string }[];
      readonly configuration: {
        readonly properties: Readonly<Record<string, { readonly scope: string }>>;
      };
    };
  };

  it('names the commands that the extension registers, and no other', () => {
    expect(contributes.commands.map(({ command }) => command).sort()).toEqual(
      [...editor.commands.keys()].sort(),
    );
  });

  it('offers to run the tests in the empty view', () => {
    expect(contributes.viewsWelcome).toEqual([
      expect.objectContaining({
        view: 'callmap.scenarios',
        contents: expect.stringContaining('[Run the tests](command:callmap.runTests)') as string,
      }),
    ]);
  });

  it('lets no repo turn the guard off', () => {
    const { properties } = contributes.configuration;
    expect(properties['callmap.play.acceptNoGuard']?.scope).toBe('machine');
    for (const { scope } of Object.values(properties))
      expect(['resource', 'machine']).toContain(scope);
  });
});
