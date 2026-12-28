import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { gunzipSync } from 'node:zlib';
import type { CodeVersion, Recording, Scenario } from '@callmap/play';
import {
  FINISHED_FILE,
  RECORDER_VARIABLE,
  recordingFileOf,
  REFUSED_ADDRESSES_FILE,
  SCENARIOS_FILE,
} from '../recorder/settings.ts';
import type { RecorderSettings } from '../recorder/settings.ts';
import { EngineProblem } from './engine-problem.ts';
import type { Guard, Layer } from './guard.ts';
import type { TestTool } from './test-tool.ts';

export interface RecordedFile {
  readonly scenarios: readonly Scenario[];
  /** Why the file did not run to its end. */
  readonly problem: string | undefined;
  /** Each one has its protocol before it. */
  readonly refusedAddresses: readonly string[];
}

/** One version of the code that is ready to run its tests. */
export interface CodeRun {
  readonly version: CodeVersion;
  readonly testFiles: () => Promise<readonly string[]>;
  /** Runs a whole test file and keeps its recordings. */
  readonly record: (testFile: string) => Promise<RecordedFile>;
  readonly recordingOf: (scenario: string) => Recording;
  /** Runs one scenario again. */
  readonly play: (scenario: Scenario) => Promise<Recording>;
}

export interface CodeRunRequest {
  readonly version: CodeVersion;
  readonly repo: string;
  readonly work: string;
  readonly guard: Guard;
  readonly tool: TestTool;
  readonly layer: Layer | undefined;
  readonly reviewedFiles: readonly string[];
}

const LIMIT_MS = 120_000;
const SHOWN_OUTPUT = 1500;

/** Vite and Vitest print these lines before the error, and they hide it. */
const LINES_BEFORE_THE_ERROR =
  /^(Sourcemap for ".*" points to missing source files|(include|exclude): .*)\n?/gm;

const readRecording = (path: string): Recording =>
  JSON.parse(gunzipSync(readFileSync(path)).toString('utf8')) as Recording;

const linesOf = (path: string): readonly string[] =>
  existsSync(path)
    ? readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
    : [];

const outputOf = (errors: string, output: string): string =>
  stripVTControlCharacters(`${errors}\n${output}`)
    .replace(LINES_BEFORE_THE_ERROR, '')
    .trim()
    .slice(0, SHOWN_OUTPUT);

const refusedAddressesIn = (folder: string): readonly string[] => [
  ...new Set(linesOf(join(folder, REFUSED_ADDRESSES_FILE))),
];

const refusalIn = (folder: string): string => {
  const addresses = refusedAddressesIn(folder);
  if (addresses.length === 0) return '';
  return `The guard refused ${addresses.join(', ')}, because the settings do not allow it.\n`;
};

/** The test tool can try a test again when it fails, and then the last try counts. */
const scenariosIn = (folder: string): readonly Scenario[] => [
  ...new Map(
    linesOf(join(folder, SCENARIOS_FILE)).map((line) => {
      const scenario = JSON.parse(line) as Scenario;
      return [scenario.id, scenario] as const;
    }),
  ).values(),
];

export const openCodeRun = ({
  version,
  repo,
  work,
  guard,
  tool,
  layer,
  reviewedFiles,
}: CodeRunRequest): CodeRun => {
  const folder = join(work, version);
  const recordings = join(folder, 'recordings');
  const runs = join(folder, 'runs');
  for (const each of [recordings, runs]) {
    rmSync(each, { recursive: true, force: true });
    mkdirSync(each, { recursive: true });
  }
  const commands = tool.commandsIn(folder);
  const reviewedFilesFile = join(folder, 'reviewed-files.json');
  writeFileSync(reviewedFilesFile, JSON.stringify(reviewedFiles));

  /** `read` gets the folder of the run before the folder goes away. */
  const runTestFile = async <T>(
    testFile: string,
    onlyScenario: string | undefined,
    read: (runFolder: string, problem: string | undefined) => T,
  ): Promise<T> => {
    const runFolder = mkdtempSync(join(runs, 'run-'));
    const settings: RecorderSettings = {
      repo,
      runFolder,
      testFile,
      reviewedFiles: reviewedFilesFile,
      testRunner: tool.testRunner,
      ...(onlyScenario === undefined ? {} : { onlyScenario }),
    };
    try {
      const { output, errors, isOverTime } = await guard.runNode({
        folder: tool.folder,
        ...commands.runTestFile(join(repo, testFile)),
        layer,
        variables: { [RECORDER_VARIABLE]: JSON.stringify(settings) },
        refusedAddresses: join(runFolder, REFUSED_ADDRESSES_FILE),
        limitMs: LIMIT_MS,
      });
      const problem = isOverTime
        ? `It took more than ${LIMIT_MS / 1000} seconds.`
        : existsSync(join(runFolder, FINISHED_FILE))
          ? undefined
          : `${refusalIn(runFolder)}${outputOf(errors, output)}`;
      return read(runFolder, problem);
    } finally {
      rmSync(runFolder, { recursive: true, force: true });
    }
  };

  return {
    version,
    testFiles: async () => {
      const { output, errors } = await guard.runNode({
        folder: tool.folder,
        ...commands.listTestFiles,
        layer,
      });
      const files = commands.testFilesIn(output);
      if (files === undefined)
        throw new EngineProblem(
          `${tool.name} does not list the tests of the ${version} code. ${errors.trim()}`,
        );
      return files.map((file) => relative(repo, file));
    },
    record: (testFile) =>
      runTestFile(testFile, undefined, (runFolder, problem) => {
        const scenarios = scenariosIn(runFolder);
        for (const { id } of scenarios)
          renameSync(join(runFolder, recordingFileOf(id)), join(recordings, recordingFileOf(id)));
        return { scenarios, problem, refusedAddresses: refusedAddressesIn(runFolder) };
      }),
    recordingOf: (scenario) => readRecording(join(recordings, recordingFileOf(scenario))),
    play: ({ id, file }) =>
      runTestFile(file, id, (runFolder, problem) => {
        const path = join(runFolder, recordingFileOf(id));
        if (!existsSync(path))
          throw new EngineProblem(
            `The new run gave no recording. ${problem ?? 'The test is not in the file now.'}`,
          );
        return readRecording(path);
      }),
  };
};
