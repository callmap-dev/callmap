import { commands, window, workspace } from 'vscode';
import type { Disposable, ViewColumn } from 'vscode';
import type { Location } from '@callmap/editor-link';
import { branchReviewOf, messageOf } from './branch-review.ts';
import type { BranchReview, LanguageReview } from './branch-review.ts';
import type { ChangedFunction } from './changed-functions.ts';
import type { Engines } from './engine.ts';
import { FUNCTION_LIST_VIEW, functionListOf, NO_CHANGE } from './function-list.ts';
import { openFileBeside } from './open-file.ts';
import { reviewMapsOf } from './review-maps.ts';

export interface CallmapSettings {
  readonly engines: Engines;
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

  const review = async (): Promise<void> => {
    try {
      latest = await branchReviewOf(await reviewedFolder(), engines);
    } catch (error) {
      latest = undefined;
      list.showMessage(messageOf(error));
      showError(error);
      return;
    }
    notes.replace(latest.reviews.flatMap((read) => read.notes.map((note) => `${note}\n`)).join(''));
    list.show(latest);
    maps.update(latest);
    for (const { message } of latest.failures) showError(message);
  };

  const refresh = (): Promise<void> => {
    running ??= Promise.resolve(
      window.withProgress({ location: { viewId: FUNCTION_LIST_VIEW } }, review),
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

  const showFunction = async (shown: ChangedFunction): Promise<void> => {
    const mapColumn = maps.select(shown.review, shown.id);
    if (shown.mark !== 'removed') await openFile(shown.review, mapColumn, shown);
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
    commands.registerCommand('callmap.openReview', open),
    commands.registerCommand('callmap.refreshReview', refresh),
    commands.registerCommand('callmap.showFunction', showFunction),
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
