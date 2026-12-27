import { basename, dirname, join } from 'node:path';
import {
  EventEmitter,
  ThemeColor,
  ThemeIcon,
  TreeItem,
  TreeItemCollapsibleState,
  Uri,
  window,
} from 'vscode';
import type { Disposable, TreeView } from 'vscode';
import type { BranchReview } from './branch-review.ts';
import { changedFunctionsByFile } from './changed-functions.ts';
import type { ChangedFile, ChangedFunction } from './changed-functions.ts';

export const FUNCTION_LIST_VIEW = 'callmap.changedFunctions';

interface NoteCount {
  readonly kind: 'notes';
  readonly count: number;
}

export type ListRow = ChangedFile | ChangedFunction | NoteCount;

const iconOf = (icon: string, colour: string): ThemeIcon =>
  new ThemeIcon(icon, new ThemeColor(colour));

const MARK_ICONS: Readonly<Record<ChangedFunction['mark'], ThemeIcon>> = {
  added: iconOf('diff-added', 'gitDecoration.addedResourceForeground'),
  changed: iconOf('diff-modified', 'gitDecoration.modifiedResourceForeground'),
  removed: iconOf('diff-removed', 'gitDecoration.deletedResourceForeground'),
};

const fileRowOf = ({ file, repoRoot }: ChangedFile): TreeItem => {
  const item = new TreeItem(basename(file), TreeItemCollapsibleState.Expanded);
  const folder = dirname(file);
  item.id = file;
  item.resourceUri = Uri.file(join(repoRoot, file));
  item.iconPath = ThemeIcon.File;
  item.description = folder === '.' ? '' : folder;
  item.tooltip = file;
  return item;
};

const functionRowOf = (shown: ChangedFunction): TreeItem => {
  const { id, name, mark, file, line } = shown;
  const item = new TreeItem(name);
  item.id = id;
  item.iconPath = MARK_ICONS[mark];
  item.tooltip = `${name}, ${mark}\n${file}:${String(line)}`;
  item.accessibilityInformation = { label: `${name}, ${mark}` };
  item.command = {
    command: 'callmap.showFunction',
    title: 'Show the function',
    arguments: [shown],
  };
  return item;
};

const noteRowOf = ({ count }: NoteCount): TreeItem => {
  const item = new TreeItem(count === 1 ? '1 note' : `${String(count)} notes`);
  item.id = 'notes';
  item.iconPath = new ThemeIcon('info');
  item.tooltip = 'Show the notes of the review';
  item.command = { command: 'callmap.showNotes', title: 'Show the notes of the review' };
  return item;
};

const rowOf = (row: ListRow): TreeItem => {
  switch (row.kind) {
    case 'file':
      return fileRowOf(row);
    case 'function':
      return functionRowOf(row);
    case 'notes':
      return noteRowOf(row);
  }
};

const rowsOf = ({ reviews }: BranchReview): readonly ListRow[] => {
  const count = reviews.reduce((sum, { notes }) => sum + notes.length, 0);
  return [
    ...changedFunctionsByFile(reviews),
    ...(count === 0 ? [] : [{ kind: 'notes', count } as const]),
  ];
};

export const NO_CHANGE = 'The branch changed no function.';

const messageOfReview = ({ reviews, failures }: BranchReview): string => {
  if (failures.length > 0) return failures.map(({ message }) => message).join('\n\n');
  return changedFunctionsByFile(reviews).length === 0 ? NO_CHANGE : '';
};

export interface FunctionList extends Disposable {
  readonly view: TreeView<ListRow>;
  readonly show: (review: BranchReview) => void;
  readonly showMessage: (message: string) => void;
}

export const functionListOf = (): FunctionList => {
  const changed = new EventEmitter<undefined>();
  let rows: readonly ListRow[] = [];
  const view = window.createTreeView<ListRow>(FUNCTION_LIST_VIEW, {
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getChildren: (row) => {
        if (row === undefined) return [...rows];
        return row.kind === 'file' ? [...row.functions] : [];
      },
      getTreeItem: rowOf,
    },
  });
  const showRows = (next: readonly ListRow[], message: string): void => {
    rows = next;
    view.message = message;
    changed.fire(undefined);
  };
  return {
    view,
    show: (review) => {
      showRows(rowsOf(review), messageOfReview(review));
    },
    showMessage: (message) => {
      showRows([], message);
    },
    dispose: () => {
      view.dispose();
      changed.dispose();
    },
  };
};
