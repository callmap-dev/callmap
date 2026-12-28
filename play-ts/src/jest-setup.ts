import { writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import type { TransformSettings } from '../recorder/transform.ts';
import { recorderFile } from './engine-files.ts';
import { EngineProblem } from './engine-problem.ts';
import type { Guard } from './guard.ts';
import { readManifest } from './installed-packages.ts';
import type { TestTool, TestToolRequest, VersionCommands } from './test-tool.ts';

interface ProjectConfig {
  readonly moduleNameMapper: readonly (readonly [string, string | readonly string[]])[];
  readonly modulePaths?: readonly string[];
  readonly setupFiles: readonly string[];
  readonly testRunner: string;
  readonly transform: readonly (readonly [string, string, unknown])[];
  readonly transformIgnorePatterns: readonly string[];
  readonly [option: string]: unknown;
}

interface ShownConfig {
  readonly configs: readonly ProjectConfig[];
  readonly globalConfig: { readonly testTimeout?: number };
}

const OLDEST_JEST = 27;

/** Jest shows more options than it reads, so these are the ones that go back to it. */
const KEPT_OPTIONS = [
  ...['automock', 'clearMocks', 'extensionsToTreatAsEsm', 'fakeTimers', 'globalSetup'],
  ...['globalTeardown', 'globals', 'haste', 'injectGlobals', 'moduleDirectories'],
  ...['moduleFileExtensions', 'modulePathIgnorePatterns', 'modulePaths', 'resetMocks'],
  ...['resetModules', 'resolver', 'restoreMocks', 'rootDir', 'roots', 'sandboxInjectedGlobals'],
  ...['setupFilesAfterEnv', 'snapshotFormat', 'snapshotResolver', 'snapshotSerializers'],
  ...['testEnvironment', 'testEnvironmentOptions', 'testMatch', 'testPathIgnorePatterns'],
  ...['testRegex', 'unmockedModulePathPatterns'],
];

const OPTIONS_WITH_FILES = [
  ...['globalSetup', 'globalTeardown', 'resolver', 'setupFiles', 'setupFilesAfterEnv'],
  ...['snapshotResolver', 'snapshotSerializers', 'testEnvironment'],
];

const EACH_CODE_FILE = '\\.[cm]?[jt]sx?$';

const isSet = (value: unknown): boolean =>
  value !== undefined && value !== null && !(Array.isArray(value) && value.length === 0);

const jestProgramOf = (manifest: string): string => {
  const { version = '' } = readManifest(manifest);
  if (Number.parseInt(version, 10) < OLDEST_JEST)
    throw new EngineProblem(
      `The repo has Jest ${version}, and the play engine needs Jest ${OLDEST_JEST} or later.`,
    );
  return join(dirname(manifest), 'bin', 'jest.js');
};

/** The code of the config can print too, so the answer of Jest is the block that starts and ends on its own line. */
const shownConfigIn = (output: string, errors: string): ShownConfig => {
  const [text] = /^\{$[\s\S]*^\}$/m.exec(output) ?? [];
  if (text === undefined)
    throw new EngineProblem(`Jest does not give its config. ${errors.trim()}`);
  return JSON.parse(text) as ShownConfig;
};

/** ts-jest checks the types of each file, and the recorder needs only the JavaScript. */
const withoutTypeCheck = (path: string, options: unknown): unknown =>
  path.includes('/ts-jest/')
    ? { ...(options as object), isolatedModules: true, diagnostics: false }
    : options;

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const configWithRecorder = (
  own: ProjectConfig,
  { testTimeout }: ShownConfig['globalConfig'],
): Readonly<Record<string, unknown>> => {
  const transformWith = (settings: TransformSettings): readonly [string, TransformSettings] => [
    recorderFile('transform'),
    settings,
  ];
  return {
    ...Object.fromEntries(
      KEPT_OPTIONS.filter((option) => isSet(own[option])).map((option) => [option, own[option]]),
    ),
    ...(testTimeout === undefined ? {} : { testTimeout }),
    moduleNameMapper: Object.fromEntries(own.moduleNameMapper),
    setupFiles: [recorderFile('recorder'), ...own.setupFiles],
    testRunner: recorderFile('runner'),
    transform: {
      ...Object.fromEntries(
        own.transform.map(([pattern, path, options]) => [
          pattern,
          transformWith({ original: { path, options: withoutTypeCheck(path, options) } }),
        ]),
      ),
      // Jest takes the first pattern that fits, so this one gets only the files that the repo does not transform.
      ...(own.transform.some(([pattern]) => pattern === EACH_CODE_FILE)
        ? {}
        : { [EACH_CODE_FILE]: transformWith({}) }),
    },
    transformIgnorePatterns: [
      ...own.transformIgnorePatterns,
      `^${escaped(dirname(recorderFile('recorder')))}/`,
    ],
    watchman: false,
  };
};

const filesNamedIn = (repo: string, config: ProjectConfig): ReadonlySet<string> =>
  new Set(
    OPTIONS_WITH_FILES.flatMap((option) => config[option] as string | readonly string[] | undefined)
      .filter((path) => path?.startsWith(`${repo}/`) === true && !path.includes('/node_modules/'))
      .map((path) => relative(repo, path ?? '')),
  );

const pathsBy =
  ({ moduleNameMapper, modulePaths = [] }: ProjectConfig): TestTool['pathsOf'] =>
  (name) => [
    ...modulePaths.map((folder) => join(folder, name)),
    ...moduleNameMapper.flatMap(([pattern, targets]) => {
      const found = new RegExp(pattern).exec(name);
      if (found === null) return [];
      return [targets]
        .flat()
        .map((target) =>
          target.replace(/\$(\d+)/g, (_all, index: string) => found[Number(index)] ?? ''),
        );
    }),
  ];

/** The code of the config can print too, so the answer is the line with the list. */
const testListIn = (output: string): readonly string[] | undefined => {
  const line = output.split('\n').findLast((one) => one === '[]' || one.startsWith('["'));
  return line === undefined ? undefined : (JSON.parse(line) as readonly string[]);
};

const commandsWith =
  (program: string, config: Readonly<Record<string, unknown>>) =>
  (folder: string): VersionCommands => {
    const configFile = join(folder, 'jest.json');
    writeFileSync(configFile, JSON.stringify({ ...config, cacheDirectory: join(folder, 'cache') }));
    const args = [program, '--config', configFile];
    return {
      listTestFiles: { args: [...args, '--listTests', '--json'] },
      testFilesIn: testListIn,
      runTestFile: (testFile) => ({
        args: [...args, '--runInBand', '--silent', '--forceExit', '--runTestsByPath', testFile],
      }),
    };
  };

export const readJestSetup = async (
  manifest: string,
  { repo, folder, testConfig }: TestToolRequest,
  guard: Guard,
  note: (text: string) => void,
): Promise<TestTool> => {
  const program = jestProgramOf(manifest);
  const { output, errors } = await guard.runNode({
    folder,
    args: [program, '--showConfig', ...(testConfig === undefined ? [] : ['--config', testConfig])],
    layer: undefined,
  });
  const { configs, globalConfig } = shownConfigIn(output, errors);
  const [own] = configs;
  if (own === undefined) throw new EngineProblem('The Jest config has no project.');
  if (configs.length > 1)
    note(
      `The Jest config has ${configs.length} projects. The play engine plays only the first one, in ${String(own['rootDir'])}.`,
    );
  if (!own.testRunner.includes('jest-circus'))
    throw new EngineProblem(
      `The Jest config chooses the test runner ${own.testRunner}, and the play engine plays only the tests of jest-circus.`,
    );
  return {
    name: 'Jest',
    folder,
    testRunner: own.testRunner,
    setupFiles: filesNamedIn(repo, own),
    pathsOf: pathsBy(own),
    commandsIn: commandsWith(program, configWithRecorder(own, globalConfig)),
  };
};
