import type * as vscode from 'vscode';

type Listener<T> = (event: T) => unknown;

export class EventEmitter<T> {
  private readonly listeners = new Set<Listener<T>>();

  readonly event = (listener: Listener<T>): vscode.Disposable => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };

  fire(event: T): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  dispose(): void {
    this.listeners.clear();
  }
}

export class ThemeColor {
  readonly id: string;

  constructor(id: string) {
    this.id = id;
  }
}

export class ThemeIcon {
  static readonly File = new ThemeIcon('file');
  readonly id: string;
  readonly color: ThemeColor | undefined;

  constructor(id: string, color?: ThemeColor) {
    this.id = id;
    this.color = color;
  }
}

export const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 } as const;

export class TreeItem {
  readonly label: string;
  readonly collapsibleState: number;

  constructor(label: string, collapsibleState: number = TreeItemCollapsibleState.None) {
    this.label = label;
    this.collapsibleState = collapsibleState;
  }
}

export const ViewColumn = {
  One: 1,
  Two: 2,
  Three: 3,
  Four: 4,
  Five: 5,
  Six: 6,
  Seven: 7,
  Eight: 8,
  Nine: 9,
} as const;

export class Range {
  readonly startLine: number;

  constructor(startLine: number) {
    this.startLine = startLine;
  }
}

export interface FakeUri {
  readonly fsPath: string;
}

export const Uri = {
  file: (fsPath: string): FakeUri => ({ fsPath }),
  joinPath: ({ fsPath }: FakeUri, ...parts: readonly string[]): FakeUri => ({
    fsPath: [fsPath, ...parts].join('/'),
  }),
};

export interface FakePanel {
  readonly title: string;
  viewColumn: number | undefined;
  readonly webview: {
    html: string;
    readonly posted: unknown[];
    readonly postMessage: (message: unknown) => Promise<boolean>;
    readonly onDidReceiveMessage: (listener: Listener<unknown>) => vscode.Disposable;
  };
  readonly send: (message: unknown) => void;
  readonly reveal: (column: number) => void;
  readonly onDidDispose: (listener: Listener<undefined>) => vscode.Disposable;
  readonly dispose: () => void;
}

export interface OpenedFile {
  readonly path: string;
  readonly column: number;
  readonly line: number;
}

interface TreeOptions {
  readonly treeDataProvider: vscode.TreeDataProvider<unknown>;
}

const freshEditor = () => ({
  panels: [] as FakePanel[],
  openedFiles: [] as OpenedFile[],
  errors: [] as string[],
  information: [] as string[],
  notes: '',
  notesShown: 0,
  message: '',
  tree: undefined as vscode.TreeDataProvider<unknown> | undefined,
  commands: new Map<string, (...args: readonly unknown[]) => unknown>(),
  folders: [] as readonly string[],
  visible: false,
  visibility: new EventEmitter<{ readonly visible: boolean }>(),
});

/** What the extension did in the editor, and what the test does as the person at the editor. */
export const editor = freshEditor();

export const resetEditor = (...folders: readonly string[]): void => {
  Object.assign(editor, freshEditor(), { folders });
};

export const showView = (): void => {
  editor.visible = true;
  editor.visibility.fire({ visible: true });
};

export const run = async (command: string, ...args: readonly unknown[]): Promise<void> => {
  const registered = editor.commands.get(command);
  if (registered === undefined) throw new Error(`no command ${command}`);
  await registered(...args);
};

const createWebviewPanel = (
  _type: string,
  title: string,
  { viewColumn }: { readonly viewColumn: number },
): FakePanel => {
  const received = new EventEmitter<unknown>();
  const disposed = new EventEmitter<undefined>();
  const posted: unknown[] = [];
  const panel: FakePanel = {
    title,
    viewColumn,
    webview: {
      html: '',
      posted,
      postMessage: (message) => {
        posted.push(message);
        return Promise.resolve(true);
      },
      onDidReceiveMessage: received.event,
    },
    send: (message) => {
      received.fire(message);
    },
    reveal: (column) => {
      panel.viewColumn = column;
    },
    onDidDispose: disposed.event,
    dispose: () => {
      editor.panels.splice(editor.panels.indexOf(panel), 1);
      disposed.fire(undefined);
    },
  };
  editor.panels.push(panel);
  return panel;
};

export const window = {
  createWebviewPanel,
  createOutputChannel: () => ({
    replace: (text: string) => {
      editor.notes = text;
    },
    show: () => {
      editor.notesShown += 1;
    },
    dispose: () => undefined,
  }),
  createTreeView: (_id: string, { treeDataProvider }: TreeOptions) => {
    editor.tree = treeDataProvider;
    return {
      get visible() {
        return editor.visible;
      },
      set message(message: string) {
        editor.message = message;
      },
      onDidChangeVisibility: editor.visibility.event,
      dispose: () => undefined,
    };
  },
  showErrorMessage: (message: string) => {
    editor.errors.push(message);
    return Promise.resolve(undefined);
  },
  showInformationMessage: (message: string) => {
    editor.information.push(message);
    return Promise.resolve(undefined);
  },
  showWorkspaceFolderPick: () => Promise.resolve(undefined),
  showTextDocument: (
    { fsPath }: FakeUri,
    { viewColumn, selection }: { readonly viewColumn: number; readonly selection: Range },
  ) => {
    editor.openedFiles.push({ path: fsPath, column: viewColumn, line: selection.startLine + 1 });
    return Promise.resolve(undefined);
  },
  withProgress: (_options: unknown, task: () => Promise<void>) => task(),
};

export const workspace = {
  get workspaceFolders() {
    return editor.folders.map((folder) => ({ uri: Uri.file(folder) }));
  },
};

export const commands = {
  registerCommand: (name: string, handler: (...args: readonly unknown[]) => unknown) => {
    editor.commands.set(name, handler);
    return { dispose: () => editor.commands.delete(name) };
  },
};
