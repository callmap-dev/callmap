import { commands, window, workspace } from 'vscode';
import type { Disposable, ViewColumn } from 'vscode';
import type { Location } from '@callmap/editor-link';
import type { FunctionMark } from '@callmap/review';
import { branchReviewOf, messageOf } from './branch-review.ts';
import type { BranchReview, LanguageReview } from './branch-review.ts';
import type { ChangedFunction } from './changed-functions.ts';
import type { Engines } from './engine.ts';
import { FUNCTION_LIST_VIEW, functionListOf, NO_CHANGE } from './function-list.ts';
import { openFileBeside } from './open-file.ts';
import type { PlayEngines } from './play-engine.ts';
import { reviewMapsOf } from './review-maps.ts';
import { scenariosOf } from './scenarios.ts';

export interface CallmapSettings {
  readonly engines: Engines;
  readonly playEngines: PlayEngines;
  readonly storageFolder: string | undefined;
  readonly pageTemplate: () => string;
  readonly iconFolder: string;
}

const NO_FOLDER = 'Open the folder of a git repo to review its branch.';

const reviewedFolder = async (): Promise<string> => {
  const [first, ...others] = workspace.workspaceFolders ?? [];
  const folder = others.length === 0 ? first : await window.showWorkspaceFolderPick();
  if (folder === undefined) throw new Error(NO_FOLDER);
  return folder.uri.fsPath;
};

const showError = (error: unknown): void => {
  void window.showErrorMessage(messageOf(error));
};

export const startCallmap = ({
  engines,
  playEngines,
  storageFolder,
  pageTemplate,
  iconFolder,
}: CallmapSettings): Disposable => {
  let latest: BranchReview | undefined;
  let running: Promise<void> | undefined;
  const notes = window.createOutputChannel('Callmap');
  const list = functionListOf();

  const openFile = async (
    { input }: LanguageReview,
    mapColumn: ViewColumn,
    location: Location,
  ): Promise<void> => {
    try {
      await openFileBeside(mapColumn, input.editor.repoRoot, location);
    } catch (error) {
      showError(error);
    }
  };

  const maps = reviewMapsOf({
    pageTemplate,
    iconFolder,
    onOpenFile: (review, mapColumn, location) => {
      void openFile(review, mapColumn, location);
    },
  });

  const showFunction = async (
    shownReview: LanguageReview,
    {
      id,
      file,
      line,
      mark,
    }: Pick<ChangedFunction, 'id' | 'file' | 'line'> & {
      readonly mark?: FunctionMark;
    },
  ): Promise<void> => {
    const mapColumn = maps.select(shownReview, id);
    if (mark !== 'removed') await openFile(shownReview, mapColumn, { file, line });
  };

  const scenarios = scenariosOf({
    playEngines,
    storageFolder,
    reviewedFolder,
    onRun: (folder) => {
      void refresh(folder);
    },
    onShowFunction: (shownReview, { firstLine, ...shown }) =>
      showFunction(shownReview, { ...shown, line: firstLine }),
    onError: showError,
  });

  const review = async (folder: string | undefined): Promise<void> => {
    try {
      latest = await branchReviewOf(folder ?? (await reviewedFolder()), engines);
    } catch (error) {
      latest = undefined;
      scenarios.showReview(latest);
      list.showMessage(messageOf(error));
      showError(error);
      return;
    }
    scenarios.showReview(latest);
    notes.replace(latest.reviews.flatMap((read) => read.notes.map((note) => `${note}\n`)).join(''));
    list.show(latest);
    maps.update(latest);
    for (const { message } of latest.failures) showError(message);
  };

  const refresh = (folder?: string): Promise<void> => {
    running ??= Promise.resolve(
      window.withProgress({ location: { viewId: FUNCTION_LIST_VIEW } }, () => review(folder)),
    ).finally(() => {
      running = undefined;
    });
    return running;
  };

  const open = async (): Promise<void> => {
    if (latest === undefined || running !== undefined) await refresh();
    if (latest === undefined) return;
    if (latest.reviews.length === 0 && latest.failures.length === 0)
      void window.showInformationMessage(NO_CHANGE);
    for (const read of latest.reviews) maps.open(read);
  };

  let looked = false;
  const reviewOnFirstLook = (): void => {
    if (looked || !list.view.visible) return;
    looked = true;
    if (latest === undefined) void refresh();
  };
  const looks = list.view.onDidChangeVisibility(reviewOnFirstLook);
  reviewOnFirstLook();

  const parts: readonly Disposable[] = [
    notes,
    list,
    maps,
    looks,
    scenarios,
    commands.registerCommand('callmap.openReview', open),
    commands.registerCommand('callmap.refreshReview', () => refresh()),
    commands.registerCommand('callmap.showFunction', (shown: ChangedFunction) =>
      showFunction(shown.review, shown),
    ),
    commands.registerCommand('callmap.showNotes', () => {
      notes.show();
    }),
  ];
  return {
    dispose: () => {
      for (const part of parts) part.dispose();
    },
  };
};
