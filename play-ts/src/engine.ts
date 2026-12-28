import { mkdirSync, realpathSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type {
  CodeVersion,
  EngineToHostMessage,
  PlayMessage,
  ReadRecordingMessage,
  Scenario,
  StartMessage,
} from '@callmap/play';
import { openCodeRun } from './code-run.ts';
import type { CodeRun } from './code-run.ts';
import { EngineProblem, textOfError } from './engine-problem.ts';
import { openGuard } from './guard.ts';
import type { Guard } from './guard.ts';
import { isInside } from './inside.ts';
import { missingImportFinder } from './missing-imports.ts';
import { importResolver } from './module-resolution.ts';
import { areIgnored, textsAt, writeLayer } from './old-code.ts';
import { oldTextsWithNewTests, testOfSnapshot } from './old-tests.ts';
import { readTestTool } from './read-test-tool.ts';
import { AS_ON_THE_DISK, viewOf } from './repo-view.ts';
import type { Texts } from './repo-view.ts';
import { isTestByName, reviewedFilesOf } from './reviewed-files.ts';
import { testOrderOf } from './test-order.ts';
import type { TestTool } from './test-tool.ts';
import { turnsOf } from './turns.ts';
import type { Turns } from './turns.ts';
import { userNodeIn } from './user-node.ts';
import { workspacePackagesOf } from './workspace-packages.ts';

export interface Engine {
  /** Reads the code and records each test. It ends when each test ran. */
  readonly start: () => Promise<void>;
  readonly answer: (message: PlayMessage | ReadRecordingMessage) => Promise<void>;
  readonly stop: () => void;
}

interface RecordedCode {
  readonly run: CodeRun;
  readonly testFiles: readonly string[];
  readonly scenarios: Map<string, Scenario>;
}

interface Folders {
  readonly repo: string;
  readonly work: string;
  readonly packageFolder: string;
}

const MOST_WORKERS = 4;
const MOST_FILES_WITH_ONE_PROBLEM = 5;

/** The guard gives each name of this machine as one address. */
const REFUSAL_ON_THIS_MACHINE = /^tcp (127\.0\.0\.1:\d+)$/;

const withoutStack = (problem: string): string => problem.replace(/\n\s+at [^]*$/, '');

const countOfFiles = (count: number): string =>
  count === 1 ? '1 test file' : `${count} test files`;

const realFolder = (path: string): string => {
  try {
    return realpathSync(path);
  } catch (error) {
    throw new EngineProblem(`The engine cannot open the folder ${path}. ${textOfError(error)}`);
  }
};

/** The test tool and the graph document name each file by its real path. */
const foldersOf = ({ repo, work, packageFolder }: StartMessage): Folders => {
  const root = realFolder(repo);
  const tests = realFolder(join(root, packageFolder));
  if (!isInside(root, tests))
    throw new EngineProblem(`The package folder ${packageFolder} is not in the repo.`);
  mkdirSync(work, { recursive: true });
  const outside = realFolder(work);
  if (isInside(root, outside))
    throw new EngineProblem(`The work folder ${work} is in the repo, and the engine writes there.`);
  return { repo: root, work: outside, packageFolder: tests };
};

const workersFor = ({ hasDoors }: Guard): number =>
  // Tests that reach a service can share a database, and then 2 of them disturb each other.
  hasDoors ? 1 : Math.max(1, Math.min(MOST_WORKERS, Math.floor(availableParallelism() / 2)));

export const engineOf = (
  message: StartMessage,
  send: (message: EngineToHostMessage) => void,
): Engine => {
  const codes = new Map<CodeVersion, RecordedCode>();
  let guard: Guard | undefined;
  let turns: Turns = turnsOf(1);
  const problems: string[] = [];
  const refused = new Set<string>();

  const note = (text: string): void => {
    send({ kind: 'note', text });
  };

  const guardFor = async ({ repo, work }: Folders): Promise<Guard> => {
    const { environment, allowedAddresses, acceptsNoGuard } = message;
    const node = await userNodeIn(repo);
    guard = await openGuard({ repo, work, node, environment, allowedAddresses, note });
    if (guard.problem === undefined) return guard;
    if (!acceptsNoGuard)
      throw new EngineProblem(
        `The guard does not start, so no test ran. It needs bubblewrap 0.11 or later. ${guard.problem}`,
      );
    note(
      `The tests run with no guard, because you accepted that. A test can write to your disk, read your .env files and reach the services of this machine. The old code cannot run. ${guard.problem}`,
    );
    return guard;
  };

  const oldTexts = (
    { repo }: Folders,
    tool: TestTool,
    newTestFiles: readonly string[],
    old: Texts,
  ): Texts => {
    const testFiles = new Set(newTestFiles);
    const isTest = (path: string): boolean =>
      isTestByName(path) || tool.setupFiles.has(path) || testFiles.has(testOfSnapshot(path));
    const findMissing = missingImportFinder(importResolver(repo, tool));
    const { texts, kept } = oldTextsWithNewTests(repo, old, isTest, findMissing);
    for (const { path, reason } of kept)
      note(
        old.get(path) === undefined
          ? `The old code does not run ${path}, because ${reason}.`
          : `The old code runs the old text of ${path}, because ${reason}.`,
      );
    return texts;
  };

  const addCode = async (run: CodeRun): Promise<readonly string[]> => {
    const testFiles = await run.testFiles();
    codes.set(run.version, { run, testFiles, scenarios: new Map() });
    return testFiles;
  };

  const noteWhenEmpty = (tool: TestTool, testFiles: readonly string[]): void => {
    if (testFiles.length === 0)
      note(`${tool.name} finds no test in ${message.packageFolder || 'the repo'}.`);
  };

  const read = async (): Promise<readonly string[]> => {
    const folders = foldersOf(message);
    const { repo, work } = folders;
    const opened = await guardFor(folders);
    turns = turnsOf(workersFor(opened));
    const tool = await readTestTool(
      { repo, folder: folders.packageFolder, testConfig: message.testConfig },
      opened,
      note,
    );
    const shared = { repo, work, guard: opened, tool };
    const newTestFiles = await addCode(
      openCodeRun({
        ...shared,
        version: 'new',
        layer: undefined,
        reviewedFiles: reviewedFilesOf(repo, AS_ON_THE_DISK),
      }),
    );
    if (opened.problem !== undefined) {
      noteWhenEmpty(tool, newTestFiles);
      return newTestFiles;
    }

    const changed = textsAt(repo, message.base);
    const packages = workspacePackagesOf(repo, changed.keys(), (paths) => areIgnored(repo, paths));
    // Both versions load the same built files, and those need the manifest that they were built with.
    const old: Texts = new Map(
      [...changed].filter(
        ([path]) => basename(path) !== 'package.json' || !packages.isBuilt(dirname(path)),
      ),
    );
    const texts = oldTexts(folders, tool, newTestFiles, old);
    const oldTestFiles = await addCode(
      openCodeRun({
        ...shared,
        version: 'old',
        layer: writeLayer(join(work, 'old'), texts),
        reviewedFiles: reviewedFilesOf(repo, texts),
      }),
    );
    const tests = [...new Set([...newTestFiles, ...oldTestFiles])];
    noteWhenEmpty(tool, tests);
    const { near, far, builtPackages } = testOrderOf({
      tests,
      setupFiles: tool.setupFiles,
      changed: changed.keys(),
      views: [viewOf(repo, AS_ON_THE_DISK), viewOf(repo, texts)],
      resolve: importResolver(repo, tool),
      packages,
    });
    if (builtPackages.length > 0)
      note(
        `The tests load ${builtPackages.join(', ')} from built files, and both versions of the code use the same ones. So the changes there show no difference in these tests.`,
      );
    if (message.runsAllTests) return [...near, ...far];
    if (far.length > 0)
      note(
        `${countOfFiles(far.length)} ${far.length === 1 ? 'reaches' : 'reach'} no changed file through the imports, so Callmap does not run ${far.length === 1 ? 'it' : 'them'}.`,
      );
    return near;
  };

  /** A setup that cannot work stops each test file, and then a large repo runs for hours with no result. */
  const stopWithoutScenarios = (ended: number, all: number): void => {
    if (ended !== Math.min(all, MOST_FILES_WITH_ONE_PROBLEM)) return;
    if ([...codes.values()].some(({ scenarios }) => scenarios.size > 0)) return;
    const [problem, ...others] = new Set(problems.map(withoutStack));
    if (problem === undefined || others.length > 0) return;
    throw new EngineProblem(
      ended === 1
        ? `The test file does not run. ${problem}`
        : `The first ${countOfFiles(ended)} stopped with the same problem, so the engine stopped. ${problem}`,
      [...refused].flatMap((refusal) => REFUSAL_ON_THIS_MACHINE.exec(refusal)?.[1] ?? []),
    );
  };

  const recordFile = async ({ run, scenarios }: RecordedCode, file: string): Promise<void> => {
    const recorded = await run.record(file);
    for (const scenario of recorded.scenarios) scenarios.set(scenario.id, scenario);
    const { problem } = recorded;
    if (problem !== undefined) {
      note(`${file} did not run to its end on the ${run.version} code. ${problem}`);
      if (run.version === 'new') problems.push(problem);
      for (const address of recorded.refusedAddresses) refused.add(address);
    }
    send({
      ...{ kind: 'scenarios', version: run.version, file, scenarios: recorded.scenarios },
      ...(problem === undefined ? {} : { problem }),
    });
  };

  const start = async (): Promise<void> => {
    send({ kind: 'state', phase: 'reading', testFiles: { done: 0, all: 0 } });
    const testFiles = await read();
    const all = testFiles.length;
    let done = 0;
    send({ kind: 'state', phase: 'recording', testFiles: { done, all } });
    await Promise.all(
      testFiles.map(async (file) => {
        await Promise.all(
          [...codes.values()]
            .filter((code) => code.testFiles.includes(file))
            .map((code) => turns.take(false, () => recordFile(code, file))),
        );
        done += 1;
        stopWithoutScenarios(done, all);
        send({
          kind: 'state',
          phase: done === all ? 'ready' : 'recording',
          testFiles: { done, all },
        });
      }),
    );
    if (all === 0) send({ kind: 'state', phase: 'ready', testFiles: { done, all } });
  };

  const answer = async ({
    kind,
    request,
    version,
    scenario: id,
  }: PlayMessage | ReadRecordingMessage): Promise<void> => {
    try {
      const code = codes.get(version);
      const scenario = code?.scenarios.get(id);
      if (code === undefined || scenario === undefined)
        throw new EngineProblem(`The ${version} code has no scenario ${id}.`);
      const recording =
        kind === 'play'
          ? await turns.take(true, () => code.run.play(scenario))
          : code.run.recordingOf(id);
      send({ kind: 'recording', request, recording });
    } catch (error) {
      send({ kind: 'refusal', request, problem: textOfError(error) });
    }
  };

  return {
    start,
    answer,
    stop: () => {
      guard?.remove();
    },
  };
};
