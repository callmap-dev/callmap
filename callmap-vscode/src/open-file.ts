import { Range, Uri, ViewColumn, window } from 'vscode';
import type { Location } from '@callmap/editor-link';
import { repoFileOf } from './repo-file.ts';

const COLUMNS: readonly ViewColumn[] = [
  ViewColumn.One,
  ViewColumn.Two,
  ViewColumn.Three,
  ViewColumn.Four,
  ViewColumn.Five,
  ViewColumn.Six,
  ViewColumn.Seven,
  ViewColumn.Eight,
  ViewColumn.Nine,
];

const besideOf = (column: ViewColumn): ViewColumn =>
  COLUMNS[COLUMNS.indexOf(column) - 1] ?? ViewColumn.Two;

/** Opens the file at its line in the tab group next to the group of the map. */
export const openFileBeside = async (
  mapColumn: ViewColumn,
  repoRoot: string,
  { file, line }: Location,
): Promise<void> => {
  await window.showTextDocument(Uri.file(repoFileOf(repoRoot, file)), {
    viewColumn: besideOf(mapColumn),
    selection: new Range(line - 1, 0, line - 1, 0),
  });
};
