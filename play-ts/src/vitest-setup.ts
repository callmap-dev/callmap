import { readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { ANSWER_START } from '../recorder/vitest-messages.ts';
import type { VitestAlias, VitestAnswer, VitestRequest } from '../recorder/vitest-messages.ts';
import { recorderFile } from './engine-files.ts';
import { EngineProblem } from './engine-problem.ts';
import type { Guard } from './guard.ts';
import { readManifest } from './installed-packages.ts';
import type { TestTool, TestToolRequest, ToolCommand } from './test-tool.ts';
import { tsconfigPathsIn } from './tsconfig-paths.ts';

interface VitestProgram {
  readonly node: string;
  readonly testRunner: string;
  readonly major: number;
}

const OLDEST_VITEST = '1.6';
const NEWEST_VITEST = 4;

/** Vitest finds these files by their name, so the config does not name them. */
const LISTS_PROJECTS = /^vitest\.(workspace|projects)\./;

const isBefore = (version: string, other: string): boolean => {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  const [otherMajor = 0, otherMinor = 0] = other.split('.').map(Number);
  return major < otherMajor || (major === otherMajor && minor < otherMinor);
};

const programOf = (manifest: string): VitestProgram => {
  const { version = '', exports = {} } = readManifest(manifest);
  if (isBefore(version, OLDEST_VITEST))
    throw new EngineProblem(
      `The repo has Vitest ${version}, and the play engine needs Vitest ${OLDEST_VITEST} or later.`,
    );
  const fileOf = (name: string): string => {
    const entry = exports[name] as string | { readonly default?: string } | undefined;
    const path = typeof entry === 'string' ? entry : entry?.default;
    if (path === undefined)
      throw new EngineProblem(`Vitest ${version} has no "${name}", and the play engine needs it.`);
    return join(dirname(manifest), path);
  };
  return {
    node: fileOf('./node'),
    // Vitest 4.1 moved the runner to its main module, and it warns about the old place.
    testRunner: isBefore(version, '4.1')
      ? fileOf('./runners')
      : join(dirname(manifest), 'dist', 'index.js'),
    major: Number.parseInt(version, 10),
  };
};

const answerIn = <Action extends 'setup' | 'list'>(
  output: string,
): VitestAnswer<Action> | undefined => {
  const line = output.split('\n').findLast((one) => one.startsWith(ANSWER_START));
  return line === undefined
    ? undefined
    : (JSON.parse(line.slice(ANSWER_START.length)) as VitestAnswer<Action>);
};

const pathByAlias = (name: string, { find, replacement }: VitestAlias): readonly string[] => {
  if (typeof find === 'string')
    return name === find || name.startsWith(`${find}/`)
      ? [`${replacement}${name.slice(find.length)}`]
      : [];
  const pattern = new RegExp(find.pattern, find.flags);
  return name.search(pattern) === -1 ? [] : [name.replace(pattern, replacement)];
};

const filesOfRepo = (repo: string, paths: readonly string[]): readonly string[] =>
  paths
    .filter((path) => path.startsWith(`${repo}/`) && !path.includes('/node_modules/'))
    .map((path) => relative(repo, path));

const projectListsIn = (folder: string): readonly string[] =>
  readdirSync(folder)
    .filter((name) => LISTS_PROJECTS.test(name))
    .map((name) => join(folder, name));

export const readVitestSetup = async (
  manifest: string,
  { repo, folder, testConfig }: TestToolRequest,
  guard: Guard,
  note: (text: string) => void,
): Promise<TestTool> => {
  const { node, testRunner, major } = programOf(manifest);
  if (major > NEWEST_VITEST)
    note(
      `The repo has Vitest ${major}, and Callmap was tested only with Vitest ${OLDEST_VITEST} to ${NEWEST_VITEST}.`,
    );
  const program = {
    vitest: node,
    ...(testConfig === undefined ? {} : { config: testConfig }),
  };
  const commandFor = (request: VitestRequest): ToolCommand => ({
    args: [recorderFile('vitest-host'), JSON.stringify(request)],
    preloads: [recorderFile('idle-recorder')],
  });
  const { output, errors } = await guard.runNode({
    folder,
    ...commandFor({ ...program, action: 'setup' }),
    layer: undefined,
  });
  const setup = answerIn<'setup'>(output);
  if (setup === undefined)
    throw new EngineProblem(`Vitest does not give its config. ${errors.trim()}`);
  if (setup.runner !== undefined)
    throw new EngineProblem(
      `The Vitest config chooses the test runner ${setup.runner}, and the play engine plays only the tests of the runner of Vitest.`,
    );
  for (const text of setup.notes) note(text);
  const pathsByTsconfig = tsconfigPathsIn(folder);
  return {
    name: 'Vitest',
    folder,
    testRunner,
    setupFiles: new Set(filesOfRepo(repo, [...setup.files, ...projectListsIn(folder)])),
    pathsOf: (name) => [
      ...setup.aliases.flatMap((alias) => pathByAlias(name, alias)).filter(isAbsolute),
      ...pathsByTsconfig(name),
    ],
    commandsIn: () => ({
      listTestFiles: commandFor({ ...program, action: 'list' }),
      testFilesIn: answerIn<'list'>,
      runTestFile: (testFile) => commandFor({ ...program, action: 'run', testFile }),
    }),
  };
};
