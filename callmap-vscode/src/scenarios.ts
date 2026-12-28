import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { commands, window } from 'vscode';
import type { Disposable } from 'vscode';
import type { FunctionId } from '@callmap/graph-document';
import type { StartMessage } from '@callmap/play';
import type { ReviewFunction } from '@callmap/review';
import type { BranchReview, LanguageReview } from './branch-review.ts';
import { branchChangeOf } from './changed-languages.ts';
import type { BranchChange } from './changed-languages.ts';
import { startPlayEngine, STOPPED } from './play-engine.ts';
import type { PlayEngine, PlayEngines } from './play-engine.ts';
import { allowAddresses, playSettingsOf } from './play-settings.ts';
import { SCENARIO_LIST_VIEW, scenarioListOf } from './scenario-list.ts';
import { allowTextOf, runsChangedCode } from './scenario-rows.ts';
import type { ReviewedFunctions, StepRow } from './scenario-rows.ts';
import { stepDocumentsOf } from './step-documents.ts';
import { testRunOf } from './test-run.ts';
import type { TestRun } from './test-run.ts';

export interface ScenariosSettings {
  readonly playEngines: PlayEngines;
  /** A folder that the editor keeps for the workspace, outside the repo. An editor with no folder has none. */
  readonly storageFolder: string | undefined;
  readonly reviewedFolder: () => Promise<string>;
  readonly onRun: (folder: string) => void;
  readonly onShowFunction: (review: LanguageReview, shown: ReviewFunction) => Promise<void>;
  readonly onError: (error: unknown) => void;
}

export interface Scenarios extends Disposable {
  readonly showReview: (review: BranchReview | undefined) => void;
}

interface PlayedLanguage {
  readonly distribution: string;
  readonly engine: PlayEngine;
}

const RUNNING = 'callmap.testsRun';
const NO_ENGINE = 'The branch changed no file of a language that has a play engine.';
const NO_PACKAGE =
  'No folder above a changed file has a package.json and Jest or Vitest. Name the folder in the setting callmap.play.packageFolder.';
const ROOT_LABEL = 'The root of the repo';

const playedLanguageOf = (
  { languages }: BranchChange,
  playEngines: PlayEngines,
): PlayedLanguage => {
  for (const { distribution } of languages) {
    const engine = playEngines[distribution];
    if (engine !== undefined) return { distribution, engine };
  }
  throw new Error(NO_ENGINE);
};

const pickedFolderOf = async (folders: readonly string[]): Promise<string | undefined> => {
  const [only, ...others] = folders;
  if (only === undefined) throw new Error(NO_PACKAGE);
  if (others.length === 0) return only;
  const picked = await window.showQuickPick(
    folders.map((folder) => ({ label: folder === '' ? ROOT_LABEL : folder, folder })),
    {
      title: 'Run the tests of which folder?',
      placeHolder: 'The setting callmap.play.packageFolder answers this question for each run.',
    },
  );
  return picked?.folder;
};

/** One workspace can hold more than one repo, and each repo has its own recordings. */
const workFolderOf = (storageFolder: string | undefined, root: string): string => {
  if (storageFolder === undefined)
    throw new Error('The editor gives no folder for the recordings. Open the folder of the repo.');
  const work = join(
    storageFolder,
    'play',
    createHash('sha256').update(root).digest('hex').slice(0, 16),
  );
  mkdirSync(work, { recursive: true });
  return work;
};

export const scenariosOf = ({
  playEngines,
  storageFolder,
  reviewedFolder,
  onRun,
  onShowFunction,
  onError,
}: ScenariosSettings): Scenarios => {
  const log = window.createOutputChannel('Callmap: tests');
  const list = scenarioListOf();
  const documents = stepDocumentsOf();
  let latest: BranchReview | undefined;
  let played: string | undefined;
  let reviewed: ReviewedFunctions = { isChanged: () => false, nameOf: (id) => id };
  let functions: ReadonlyMap<FunctionId, ReviewFunction> = new Map();
  let current: TestRun | undefined;
  let allowRefused: (() => Promise<void>) | undefined;
  let runs = 0;
  let running = false;

  const setRunning = (isRunning: boolean): void => {
    running = isRunning;
    void commands.executeCommand('setContext', RUNNING, isRunning);
  };

  const playedReview = (): LanguageReview | undefined =>
    latest?.reviews.find(({ language }) => language.distribution === played);

  const readReview = (): void => {
    functions = new Map(playedReview()?.review.allFunctions.map((shown) => [shown.id, shown]));
    reviewed = {
      isChanged: (id) => {
        const mark = functions.get(id)?.mark;
        return mark !== undefined && mark !== 'neighbour';
      },
      nameOf: (id) => functions.get(id)?.name ?? id,
    };
    list.showReviewed(reviewed);
  };

  const startMessageOf = async (
    folder: string,
    { root, base, files }: BranchChange,
    { foldersOf }: PlayEngine,
    earlier: StartMessage | undefined,
  ): Promise<StartMessage | undefined> => {
    const { packageFolder, ...settings } = playSettingsOf(folder, root);
    const again = earlier?.repo === root ? earlier.packageFolder : undefined;
    const picked = packageFolder ?? again ?? (await pickedFolderOf(foldersOf(root, files)));
    if (picked === undefined) return undefined;
    return {
      kind: 'start',
      repo: root,
      base,
      work: workFolderOf(storageFolder, root),
      packageFolder: picked,
      ...settings,
    };
  };

  const offerToAllow = async (
    folder: string,
    message: StartMessage,
    problem: string,
    addresses: readonly string[],
  ): Promise<void> => {
    const allow = async (): Promise<void> => {
      // The list and the error offer the same, and the second click must not stop the new run.
      if (allowRefused !== allow) return;
      allowRefused = undefined;
      try {
        await allowAddresses(folder, addresses);
      } catch (error) {
        allowRefused = allow;
        onError(error);
        return;
      }
      await runTests(message);
    };
    allowRefused = allow;
    const button = allowTextOf(addresses);
    if ((await window.showErrorMessage(problem, button)) === button) await allow();
  };

  const startRun = (
    folder: string,
    number: number,
    engine: PlayEngine,
    message: StartMessage,
  ): void => {
    const isShown = (): boolean => number === runs;
    const run = testRunOf({
      start: (events) => startPlayEngine(engine, message, events),
      runsChangedCode: (result) => runsChangedCode(result, reviewed),
      onChange: () => {
        if (isShown()) list.refresh();
      },
      onLog: (text) => {
        log.append(text);
      },
    });
    current = run;
    list.showRun({ number, run });
    void window.withProgress({ location: { viewId: SCENARIO_LIST_VIEW } }, () => run.finished);
    void run.finished.then(() => {
      const { phase, problem = '', refusedAddresses } = run.state();
      if (!isShown()) return;
      setRunning(false);
      if (phase !== 'failed') return;
      if (refusedAddresses.length === 0) onError(new Error(problem));
      else void offerToAllow(folder, message, problem, refusedAddresses);
    });
  };

  const stopCurrent = (): void => {
    current?.stop();
    current = undefined;
  };

  const runTests = async (earlier?: StartMessage): Promise<void> => {
    stopCurrent();
    allowRefused = undefined;
    runs += 1;
    const number = runs;
    log.clear();
    setRunning(true);
    list.showMessage('The tests start.');
    try {
      const folder = await reviewedFolder();
      const change = branchChangeOf(folder, { withTests: true });
      const { distribution, engine } = playedLanguageOf(change, playEngines);
      const message = await startMessageOf(folder, change, engine, earlier);
      if (number !== runs) return;
      if (message === undefined) {
        setRunning(false);
        list.showMessage('');
        return;
      }
      played = distribution;
      readReview();
      onRun(folder);
      startRun(folder, number, engine, message);
    } catch (error) {
      if (number !== runs) return;
      setRunning(false);
      list.showMessage(error instanceof Error ? error.message : String(error));
      onError(error);
    }
  };

  const stopTests = (): void => {
    if (!running) return;
    if (current !== undefined) {
      current.stop();
      return;
    }
    runs += 1;
    setRunning(false);
    list.showMessage(STOPPED);
  };

  const showStep = async ({ name, step }: StepRow): Promise<void> => {
    const [review, shown] = [playedReview(), functions.get(step.function)];
    if (review === undefined || shown === undefined) {
      void window.showInformationMessage(
        `The review does not hold ${name}, so the map cannot show it.`,
      );
      return;
    }
    await onShowFunction(review, shown);
  };

  const compareStep = async (row: StepRow): Promise<void> => {
    try {
      await documents.compare(row);
    } catch (error) {
      onError(error);
    }
  };

  const showNotes = (): void => {
    log.show();
  };

  const parts: readonly Disposable[] = [
    log,
    list,
    documents,
    commands.registerCommand('callmap.runTests', () => runTests()),
    commands.registerCommand('callmap.stopTests', stopTests),
    commands.registerCommand('callmap.showStep', showStep),
    commands.registerCommand('callmap.compareStep', compareStep),
    commands.registerCommand('callmap.allowAddresses', () => allowRefused?.()),
    commands.registerCommand('callmap.showPlayNotes', showNotes),
  ];
  return {
    showReview: (review) => {
      latest = review;
      readReview();
    },
    dispose: () => {
      runs += 1;
      stopCurrent();
      for (const part of parts) part.dispose();
    },
  };
};
