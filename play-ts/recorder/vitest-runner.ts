import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { expecting } from './checks.ts';
import {
  closeRecording,
  finishScenario,
  finishTestFile,
  keepRefusedAddresses,
} from './scenario-end.ts';
import { scenarioNamesOf } from './scenario-names.ts';
import type { ScenarioName } from './scenario-names.ts';
import { recorderSettings } from './settings.ts';
import { call, openRecording, useRecording } from './trace.ts';
import type { OpenRecording } from './trace.ts';
import { blocksIn, isSetToRun, placedTestsIn } from './vitest-tasks.ts';
import type { PlacedTest, VitestBlock, VitestRunner, VitestTest } from './vitest-tasks.ts';

type RunnerClass = new (config: VitestRunner['config']) => VitestRunner;

Object.defineProperty(globalThis, '__callmap', { value: { call, expecting } });

const { testFile, testRunner, onlyScenario } = recorderSettings();

const own = (await import(pathToFileURL(testRunner).href)) as {
  readonly TestRunner?: RunnerClass;
  readonly VitestTestRunner?: RunnerClass;
};
const OwnRunner = own.TestRunner ?? own.VitestTestRunner;
if (OwnRunner === undefined) throw new Error(`Callmap finds no test runner in ${testRunner}.`);

const { getFn } = (await import(
  pathToFileURL(createRequire(testRunner).resolve('@vitest/runner')).href
)) as { readonly getFn: (test: VitestTest) => (() => unknown) | undefined };

/** Vitest makes one for each worker, and a worker of Callmap runs one test file. */
export default class RecordingRunner extends OwnRunner {
  readonly #recordings = new Map<VitestBlock, OpenRecording>();
  readonly #waiting = new Map<VitestTest, PlacedTest>();
  #tests: ReadonlyMap<VitestTest, PlacedTest> = new Map();
  #names: ReadonlyMap<VitestTest, ScenarioName> = new Map();
  #isLoaded = false;
  #errorsBefore = 0;

  constructor(config: VitestRunner['config']) {
    super(config);
    config.sequence.shuffle = false;
    config.sequence.concurrent = false;
  }

  override async onCollected(files: readonly VitestBlock[]): Promise<void> {
    const tests = files.flatMap((file) => placedTestsIn(file));
    this.#isLoaded = files.every(({ result }) => result?.state !== 'fail');
    this.#tests = new Map(tests.map((placed) => [placed.test, placed]));
    this.#names = scenarioNamesOf(testFile, tests);
    for (const { test } of tests) {
      // Tests that run at the same time would share one recording, so each one waits for its turn.
      test.concurrent = false;
      if (onlyScenario !== undefined && this.#names.get(test)?.id !== onlyScenario)
        test.mode = 'skip';
    }
    for (const block of files.flatMap(blocksIn)) {
      block.concurrent = false;
      block.shuffle = false;
      const inside = placedTestsIn(block);
      if (inside.length > 0 && !inside.some(({ test }) => isSetToRun(test))) block.mode = 'skip';
    }
    for (const placed of tests) if (isSetToRun(placed.test)) this.#waiting.set(placed.test, placed);
    await super.onCollected?.(files);
  }

  override async onBeforeRunSuite(block: VitestBlock): Promise<void> {
    keepRefusedAddresses();
    const [, outer] = this.#aroundOf(block);
    const recording = openRecording(outer === undefined ? undefined : this.#recordings.get(outer));
    this.#recordings.set(block, recording);
    useRecording(recording);
    await super.onBeforeRunSuite?.(block);
  }

  override async onAfterRunSuite(block: VitestBlock): Promise<void> {
    keepRefusedAddresses();
    const [, outer] = this.#aroundOf(block);
    useRecording(outer === undefined ? undefined : this.#recordings.get(outer));
    await super.onAfterRunSuite?.(block);
  }

  override async onBeforeRunTask(test: VitestTest): Promise<void> {
    keepRefusedAddresses();
    await super.onBeforeRunTask?.(test);
    if (isSetToRun(test)) this.#open(test);
  }

  override async onBeforeTryTask(
    test: VitestTest,
    tries: { retry: number; repeats: number },
  ): Promise<void> {
    keepRefusedAddresses();
    if (tries.retry > 0 || tries.repeats > 0) this.#open(test);
    await super.onBeforeTryTask?.(test, tries);
  }

  override async runTask(test: VitestTest): Promise<void> {
    const run = getFn(test);
    if (run === undefined) throw new Error(`Callmap finds no function of the test "${test.name}".`);
    try {
      await run();
    } finally {
      keepRefusedAddresses();
      closeRecording();
    }
  }

  override async onAfterRunTask(test: VitestTest): Promise<void> {
    keepRefusedAddresses();
    this.#finish(test, this.#errorsOfLastTry(test));
    useRecording(this.#blockRecordingOf(test));
    await super.onAfterRunTask?.(test);
  }

  override async onAfterRunFiles(files: readonly VitestBlock[]): Promise<void> {
    // Vitest never starts a test when a hook of a block around it failed.
    for (const [test, { around }] of [...this.#waiting]) {
      const errors = around.find(({ result }) => (result?.errors?.length ?? 0) > 0)?.result?.errors;
      if (errors === undefined) continue;
      this.#open(test);
      this.#finish(test, errors);
    }
    if (this.#isLoaded) finishTestFile();
    await super.onAfterRunFiles?.(files);
  }

  /** The block itself and the blocks around it. */
  #aroundOf(block: VitestBlock): readonly VitestBlock[] {
    for (const { around } of this.#tests.values()) {
      const index = around.indexOf(block);
      if (index !== -1) return around.slice(index);
    }
    return [block];
  }

  #blockRecordingOf(test: VitestTest): OpenRecording | undefined {
    const block = this.#tests.get(test)?.around.find((one) => this.#recordings.has(one));
    return block === undefined ? undefined : this.#recordings.get(block);
  }

  #open(test: VitestTest): void {
    this.#errorsBefore = test.result?.errors?.length ?? 0;
    useRecording(openRecording(this.#blockRecordingOf(test)));
  }

  /** Vitest keeps the errors of each try, also when a later try passes. */
  #errorsOfLastTry({ result }: VitestTest): readonly unknown[] {
    if (result?.state !== 'fail') return [];
    const errors = result.errors ?? [];
    const own = errors.slice(this.#errorsBefore);
    return own.length === 0 ? errors : own;
  }

  #finish(test: VitestTest, errors: readonly unknown[]): void {
    finishScenario(test, this.#names.get(test), errors);
    this.#waiting.delete(test);
  }
}
