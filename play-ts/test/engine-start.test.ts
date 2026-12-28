import {
  chmodSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { StartMessage } from '@callmap/play';
import { tempDir } from '../../test/temp-dir.ts';
import {
  builtEngine,
  failureOf,
  notesIn,
  scenariosIn,
  startEngine,
  startMessageFor,
} from './engine-process.ts';
import type { EngineProcess } from './engine-process.ts';
import { JEST_FILES, playRepo, TOOL_FILES, VITEST_FILES } from './play-repo.ts';
import type { Files, PlayRepo, ToolName } from './play-repo.ts';

const SMALL_REPO: Files = {
  ...JEST_FILES,
  'src/sum.ts': 'export const sum = (a: number, b: number) => a + b;\n',
  'src/sum.test.ts': `import { sum } from './sum';

it('adds', () => {
  expect(sum(1, 2)).toBe(3);
});
`,
};

const programPath = (name: string): string => {
  const folder = (process.env['PATH'] ?? '')
    .split(delimiter)
    .find((one) => one !== '' && readdirIfThere(one).includes(name));
  if (folder === undefined) throw new Error(`The tests need "${name}" on the PATH.`);
  return join(folder, name);
};

const readdirIfThere = (folder: string): readonly string[] => {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
};

const withPrograms = (...names: readonly string[]): NodeJS.ProcessEnv => {
  const folder = tempDir('callmap-play-path-');
  for (const name of names)
    symlinkSync(name === 'node' ? process.execPath : programPath(name), join(folder, name));
  return { ...process.env, PATH: folder };
};

let cli: string;
let smallRepo: PlayRepo;

beforeAll(async () => {
  cli = await builtEngine();
  smallRepo = playRepo({ base: SMALL_REPO });
});

const started = (
  repo: PlayRepo,
  options: Partial<StartMessage> = {},
  environment?: NodeJS.ProcessEnv,
): EngineProcess => {
  const engine = startEngine(cli, environment);
  engine.send(startMessageFor(repo, options));
  return engine;
};

const problemOf = async (engine: EngineProcess): Promise<string | undefined> => {
  const { problem } = await failureOf(engine);
  expect(await engine.exitCode()).toBe(1);
  return problem;
};

describe('an engine with no guard', () => {
  it('runs no test', async () => {
    const engine = started(smallRepo, {}, withPrograms('git', 'node'));
    expect(await problemOf(engine)).toBe(
      'The guard does not start, so no test ran. It needs bubblewrap 0.11 or later. There is no "bwrap" on the PATH.',
    );
    expect(scenariosIn(engine, 'new')).toEqual([]);
  });

  it('runs the new code only when the user accepts that, and a note tells it', async () => {
    const engine = started(smallRepo, { acceptsNoGuard: true }, withPrograms('git', 'node'));
    await engine.ready();
    expect(scenariosIn(engine, 'new')).toMatchObject([
      { outcome: 'passed', functions: ['src/sum.ts#sum'] },
    ]);
    expect(scenariosIn(engine, 'old')).toEqual([]);
    expect(notesIn(engine)).toEqual([
      expect.stringMatching(/^The tests run with no guard, .*The old code cannot run\./),
    ]);
    engine.closeInput();
    expect(await engine.exitCode()).toBe(0);
  });
});

const SNAPSHOT_TEST = `it('adds', () => {
  expect(3).toMatchInlineSnapshot();
});
`;

const TOOLS: readonly ToolName[] = ['Jest', 'Vitest'];

describe('a new inline snapshot in a run with no guard', () => {
  it.each(TOOLS)('changes no file of the engine or of the repo with %s', async (tool) => {
    const dist = dirname(cli);
    const texts = (): readonly string[] =>
      readdirSync(dist, { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('js'))
        .map((name) => readFileSync(join(dist, name), 'utf8'));
    const before = texts();
    const base = {
      ...TOOL_FILES[tool],
      'src/sum.test.ts': SNAPSHOT_TEST,
    };
    const repo = playRepo({ base });
    const engine = started(repo, { acceptsNoGuard: true }, withPrograms('git', 'node'));
    await engine.ready();
    engine.closeInput();
    await engine.exitCode();
    expect(scenariosIn(engine, 'new')).toMatchObject([{ outcome: 'passed' }]);
    expect(texts()).toEqual(before);
    expect(readFileSync(join(repo.folder, 'src/sum.test.ts'), 'utf8')).toBe(SNAPSHOT_TEST);
  });
});

describe('the Node of the tests', () => {
  it('is the one that the PATH gives in the repo, and not the one of the engine', async () => {
    const environment = withPrograms('git', 'bwrap');
    const log = join(tempDir('callmap-play-log-'), 'folders');
    const node = join(environment['PATH'] ?? '', 'node');
    writeFileSync(node, `#!/bin/sh\necho "$PWD" >> '${log}'\nexec '${process.execPath}' "$@"\n`);
    chmodSync(node, 0o755);
    const engine = started(smallRepo, {}, environment);
    await engine.ready();
    engine.closeInput();
    expect(readFileSync(log, 'utf8')).toBe(`${smallRepo.folder}\n`);
  });

  it('must be on the PATH', async () => {
    const engine = started(smallRepo, {}, withPrograms('git', 'bwrap'));
    expect(await problemOf(engine)).toContain('there is no "node" on the PATH');
  });
});

describe('the setup of the tests', () => {
  it('needs Jest or Vitest', async () => {
    const repo = playRepo({ base: SMALL_REPO, hasPackages: false });
    expect(await problemOf(started(repo))).toContain(
      `There is no Jest or Vitest in ${repo.folder}.`,
    );
  });

  it('cannot have a Vitest before 1.6', async () => {
    const repo = playRepo({ base: SMALL_REPO, hasPackages: false });
    const packages = join(repo.folder, 'node_modules', 'vitest');
    mkdirSync(packages, { recursive: true });
    writeFileSync(join(packages, 'package.json'), '{ "name": "vitest", "version": "1.5.3" }');
    expect(await problemOf(started(repo))).toBe(
      'The repo has Vitest 1.5.3, and the play engine needs Vitest 1.6 or later.',
    );
  });

  it('cannot have a test runner of its own', async () => {
    const base = {
      ...VITEST_FILES,
      'vitest.config.mts': `export default { test: { runner: './own-runner.ts' } };\n`,
    };
    expect(await problemOf(started(playRepo({ base })))).toMatch(
      /^The Vitest config chooses the test runner .*own-runner\.ts,/,
    );
  });

  it('is Vitest when the package names both and its test script names Vitest', async () => {
    const manifest = {
      scripts: { test: 'vitest run' },
      devDependencies: { jest: '*', vitest: '*' },
    };
    const base = {
      ...VITEST_FILES,
      'package.json': JSON.stringify(manifest),
      'src/tool.test.ts': `it('is Vitest', () => {\n  expect(process.env.VITEST).toBe('true');\n});\n`,
    };
    const engine = started(playRepo({ base }));
    await engine.ready();
    engine.closeInput();
    expect(scenariosIn(engine, 'new')).toMatchObject([{ outcome: 'passed' }]);
  });

  it('can be in a folder of the repo, with a config of its own', async () => {
    const files = Object.entries(SMALL_REPO).map(([path, text]) => [`app/${path}`, text]);
    const base = {
      ...(Object.fromEntries(files) as Files),
      'app/other.config.cjs': `module.exports = { testMatch: ['**/*.check.ts'] };\n`,
      'app/src/sum.check.ts': SMALL_REPO['src/sum.test.ts'] ?? '',
    };
    const repo = playRepo({ base, hasPackages: false });
    symlinkSync(
      join(import.meta.dirname, '..', '..', 'node_modules'),
      join(repo.folder, 'app', 'node_modules'),
    );
    const engine = started(repo, { packageFolder: 'app', testConfig: 'other.config.cjs' });
    await engine.ready();
    engine.closeInput();
    expect(scenariosIn(engine, 'new')).toMatchObject([
      { file: 'app/src/sum.check.ts', functions: ['app/src/sum.ts#sum'] },
    ]);
  });

  it('gives the first project of a config with more than one, and a note tells it', async () => {
    const base = {
      ...SMALL_REPO,
      'jest.config.cjs': `module.exports = {
  projects: [{ testMatch: ['**/src/*.test.ts'] }, { testMatch: ['**/other/*.test.ts'] }],
};
`,
      'other/other.test.ts': `it('runs', () => undefined);\n`,
    };
    const engine = started(playRepo({ base }));
    await engine.ready();
    engine.closeInput();
    expect(notesIn(engine)).toEqual([expect.stringContaining('The Jest config has 2 projects.')]);
    expect(scenariosIn(engine, 'new').map(({ file }) => file)).toEqual(['src/sum.test.ts']);
  });

  it('gives a note for a test file that does not load', async () => {
    const base = {
      ...SMALL_REPO,
      'src/broken.test.ts': `import './nowhere';\n\nit('runs', () => undefined);\n`,
    };
    const engine = started(playRepo({ base }));
    await engine.ready();
    engine.closeInput();
    expect(notesIn(engine)).toContainEqual(
      expect.stringMatching(
        /^src\/broken\.test\.ts did not run to its end on the new code\.[^]*Cannot find module '\.\/nowhere'/,
      ),
    );
  });
});

describe('the test files that reach no changed file', () => {
  const base = { ...SMALL_REPO, 'src/other.test.ts': `it('runs', () => undefined);\n` };
  const filesPlayed = (engine: EngineProcess): readonly string[] =>
    scenariosIn(engine, 'new').map(({ file }) => file);

  it('do not run, and a note tells how many', async () => {
    const branch = { 'src/sum.ts': 'export const sum = (a: number, b: number) => b + a;\n' };
    const engine = started(playRepo({ base, branch }), { runsAllTests: false });
    await engine.ready();
    engine.closeInput();
    expect(filesPlayed(engine)).toEqual(['src/sum.test.ts']);
    expect(notesIn(engine)).toEqual([
      '1 test file reaches no changed file through the imports, so Callmap does not run it.',
    ]);
  });

  it('leave a run with no test when the change reaches none', async () => {
    const engine = started(playRepo({ base }), { runsAllTests: false });
    await engine.ready();
    engine.closeInput();
    expect(filesPlayed(engine)).toEqual([]);
    expect(notesIn(engine)).toEqual([expect.stringMatching(/^2 test files reach no changed file/)]);
  });
});

describe('a package of the repo that a build made', () => {
  it('keeps its new manifest in the old code, because its built files are the new ones too', async () => {
    const manifest = (...names: readonly string[]): string =>
      JSON.stringify({
        name: 'desk',
        exports: Object.fromEntries(names.map((name) => [`./${name}`, `./dist/${name}.js`])),
      });
    const base = {
      ...VITEST_FILES,
      '.gitignore': 'node_modules\ndist\n',
      'packages/desk/package.json': manifest('desk'),
      'app/price.ts': `import { rows } from 'desk/desk';\n\nexport const price = () => rows;\n`,
      'app/price.test.ts': `import { price } from './price';\n\nit('has a price', () => {\n  expect(price()).toBe(3);\n});\n`,
    };
    const branch = {
      'packages/desk/package.json': manifest('desk', 'rows'),
      'packages/desk/dist/desk.js': `export { rows } from 'desk/rows';\n`,
      'packages/desk/dist/rows.js': 'export const rows = 3;\n',
      'app/price.ts': `import { rows } from 'desk/desk';\n\nexport const price = () => rows + 0;\n`,
    };
    const repo = playRepo({ base, branch });
    mkdirSync(join(repo.folder, 'app/node_modules'));
    symlinkSync(join(repo.folder, 'packages/desk'), join(repo.folder, 'app/node_modules/desk'));
    const engine = started(repo, { runsAllTests: false });
    await engine.ready();
    engine.closeInput();
    for (const version of ['old', 'new'] as const)
      expect(scenariosIn(engine, version)).toMatchObject([{ outcome: 'passed' }]);
    expect(notesIn(engine)).toEqual([
      expect.stringMatching(/^The tests load packages\/desk from built files,/),
    ]);
  });
});

describe('a setup that stops each test file', () => {
  const SETUP = `import { connect } from 'node:net';

export default () =>
  new Promise((resolve, reject) => {
    connect(5432, '127.0.0.1').on('connect', resolve).on('error', () => reject(new Error('no database')));
  });
`;
  const testFiles = (count: number): Files =>
    Object.fromEntries(
      Array.from({ length: count }, (_, index) => [
        `src/a${index}.test.ts`,
        `it('runs', () => undefined);\n`,
      ]),
    );

  it('ends the run after 5 files, and the problem names the address that the guard refused', async () => {
    const base = {
      ...VITEST_FILES,
      ...testFiles(12),
      'global.ts': SETUP,
      'vitest.config.mts': `export default { test: { globals: true, globalSetup: './global.ts' } };\n`,
    };
    const engine = started(playRepo({ base }));
    const { problem, refusedAddresses } = await failureOf(engine);
    expect(await engine.exitCode()).toBe(1);
    expect(refusedAddresses).toEqual(['127.0.0.1:5432']);
    expect(problem).toMatch(
      /^The first 5 test files stopped with the same problem, so the engine stopped\. The guard refused tcp 127\.0\.0\.1:5432, because the settings do not allow it\.\nError: no database$/,
    );
  });
});

describe('a start message', () => {
  it('must name a commit of the repo', async () => {
    const engine = started({ ...smallRepo, base: 'no-such-commit' });
    expect(await problemOf(engine)).toContain('git does not give the old code.');
  });

  it('must name a work folder outside the repo', async () => {
    const engine = started(smallRepo, { work: join(smallRepo.folder, 'work') });
    expect(await problemOf(engine)).toContain('is in the repo, and the engine writes there');
  });

  it('must be a message', async () => {
    const engine = startEngine(cli);
    engine.writeLine('{ "kind": "start", "environment": { "PASSWORD": "secret" } }');
    const problem = await problemOf(engine);
    expect(problem).toContain('is not a message of the play engine');
    expect(problem).not.toContain('secret');
  });
});

describe('the end of the engine', () => {
  const processesWith = (text: string): readonly string[] =>
    readdirSync('/proc')
      .filter((name) => /^\d+$/.test(name))
      .filter((pid) => {
        try {
          return readFileSync(join('/proc', pid, 'cmdline'), 'utf8').includes(text);
        } catch {
          return false;
        }
      });

  const until = async (isTrue: () => boolean): Promise<void> => {
    while (!isTrue()) await new Promise((resolve) => setTimeout(resolve, 20));
  };

  const endless = (): PlayRepo =>
    playRepo({
      base: {
        ...JEST_FILES,
        'src/endless.test.ts': `import { spawn } from 'node:child_process';

it('starts a program and waits', async () => {
  spawn(process.execPath, ['-e', 'setInterval(() => undefined, 1000)', __dirname, 'endless-program']);
  await new Promise(() => undefined);
}, 100_000);
`,
      },
    });

  it.each([
    [
      'the input closes',
      (engine: EngineProcess) => {
        engine.closeInput();
      },
      'bwrap',
    ],
    [
      'it gets SIGTERM',
      (engine: EngineProcess) => {
        engine.signal('SIGTERM');
      },
      'bwrap',
    ],
    [
      'the input closes and there is no guard',
      (engine: EngineProcess) => {
        engine.closeInput();
      },
      undefined,
    ],
  ])('leaves no process when %s', async (_name, end, guard) => {
    const repo = endless();
    const programs = ['git', 'node', ...(guard === undefined ? [] : [guard])];
    const engine = started(
      repo,
      { acceptsNoGuard: guard === undefined },
      withPrograms(...programs),
    );
    await until(
      () => processesWith('endless-program').length > 0 && processesWith(repo.folder).length > 1,
    );
    end(engine);
    expect(await engine.exitCode()).toBe(0);
    await until(() => processesWith(repo.folder).length === 0);
  });
});
