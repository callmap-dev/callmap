import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import type { TransformSettings } from '../recorder/transform.ts';
import { recorderFile } from './engine-files.ts';
import { EngineProblem } from './engine-problem.ts';
import type { Guard } from './guard.ts';

export interface JestModuleRules {
  readonly moduleNameMapper: readonly (readonly [string, string | readonly string[]])[];
  readonly modulePaths: readonly string[];
}

export interface JestSetup {
  /** The program of the Jest that the repo installed. */
  readonly program: string;
  readonly folder: string;
  readonly testRunner: string;
  readonly rules: JestModuleRules;
  /** The files of the repo that the config names, from the root of the repo. */
  readonly setupFiles: ReadonlySet<string>;
  /** The config of the repo with the recorder in it. */
  readonly config: Readonly<Record<string, unknown>>;
}

interface ProjectConfig {
  readonly moduleNameMapper: JestModuleRules['moduleNameMapper'];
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

const versionOf = (manifest: string): string =>
  (JSON.parse(readFileSync(manifest, 'utf8')) as { readonly version: string }).version;

const packageManifest = (folder: string, name: string): string | undefined => {
  try {
    return createRequire(join(folder, 'package.json')).resolve(`${name}/package.json`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') return undefined;
    throw error;
  }
};

/** The packages of a workspace can hold Jest and Vitest, and then the manifest of the package tells which one it uses. */
const namesOnlyVitest = (folder: string): boolean => {
  const manifest = join(folder, 'package.json');
  if (!existsSync(manifest)) return false;
  const { dependencies, devDependencies } = JSON.parse(readFileSync(manifest, 'utf8')) as Readonly<
    Record<string, Readonly<Record<string, string>> | undefined>
  >;
  const names = Object.keys({ ...dependencies, ...devDependencies });
  return names.includes('vitest') && !names.includes('jest');
};

const jestProgramIn = (folder: string): string => {
  const jest = packageManifest(folder, 'jest');
  if (namesOnlyVitest(folder) || (jest === undefined && packageManifest(folder, 'vitest')))
    throw new EngineProblem(
      `The tests in ${folder} are for Vitest, and the play engine plays only the tests of Jest.`,
    );
  if (jest === undefined)
    throw new EngineProblem(
      `There is no Jest in ${folder}. Install the packages of the repo, or name the folder that holds the tests.`,
    );
  const version = versionOf(jest);
  if (Number.parseInt(version, 10) < OLDEST_JEST)
    throw new EngineProblem(
      `The repo has Jest ${version}, and the play engine needs Jest ${OLDEST_JEST} or later.`,
    );
  return join(dirname(jest), 'bin', 'jest.js');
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

export const readJestSetup = async (
  { repo, folder, testConfig }: { repo: string; folder: string; testConfig: string | undefined },
  guard: Guard,
  note: (text: string) => void,
): Promise<JestSetup> => {
  const program = jestProgramIn(folder);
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
    program,
    folder,
    testRunner: own.testRunner,
    rules: { moduleNameMapper: own.moduleNameMapper, modulePaths: own.modulePaths ?? [] },
    setupFiles: filesNamedIn(repo, own),
    config: configWithRecorder(own, globalConfig),
  };
};
