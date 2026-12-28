import { readFileSync } from 'node:fs';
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

export const ConfigurationTarget = { Global: 1, Workspace: 2, WorkspaceFolder: 3 } as const;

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
  readonly scheme?: string;
  readonly path?: string;
  readonly query?: string;
}

export const Uri = {
  file: (fsPath: string): FakeUri => ({ fsPath }),
  joinPath: ({ fsPath }: FakeUri, ...parts: readonly string[]): FakeUri => ({
    fsPath: [fsPath, ...parts].join('/'),
  }),
  from: (parts: Pick<FakeUri, 'scheme' | 'path' | 'query'>): FakeUri => ({ fsPath: '', ...parts }),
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

export interface FakeView {
  readonly tree: vscode.TreeDataProvider<unknown>;
  message: string;
}

export interface FakeChannel {
  text: string;
  shown: number;
}

export interface OpenedDiff {
  readonly title: string;
  readonly old: string;
  readonly new: string;
  readonly paths: readonly string[];
}

interface Manifest {
  readonly contributes: {
    readonly configuration: {
      readonly properties: Readonly<Record<string, { readonly default: unknown }>>;
    };
  };
}

const { contributes } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as Manifest;

const freshEditor = () => ({
  panels: [] as FakePanel[],
  openedFiles: [] as OpenedFile[],
  errors: [] as string[],
  information: [] as string[],
  channels: new Map<string, FakeChannel>(),
  views: new Map<string, FakeView>(),
  diffs: [] as OpenedDiff[],
  contexts: new Map<string, unknown>(),
  settings: {} as Readonly<Record<string, unknown>>,
  /** The settings that come from the repo, and not from the user. */
  repoSettings: {} as Readonly<Record<string, unknown>>,
  savedSettings: [] as {
    readonly name: string;
    readonly value: unknown;
    readonly target: number;
  }[],
  /** The buttons of each error. */
  buttons: [] as (readonly string[])[],
  /** The person presses the first button of the next error. */
  pressesButton: false,
  quickPicks: [] as (readonly string[])[],
  /** What the person picks in the next quick pick. With no text, the person closes it. */
  pick: undefined as string | undefined,
  documentProviders: new Map<string, vscode.TextDocumentContentProvider>(),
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

export const viewOf = (id: string): FakeView => {
  const view = editor.views.get(id);
  if (view === undefined) throw new Error(`no view ${id}`);
  return view;
};

export const channelOf = (name: string): FakeChannel => {
  const channel = editor.channels.get(name);
  if (channel === undefined) throw new Error(`no output channel ${name}`);
  return channel;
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
  createOutputChannel: (name: string) => {
    const channel: FakeChannel = { text: '', shown: 0 };
    editor.channels.set(name, channel);
    return {
      append: (text: string) => {
        channel.text += text;
      },
      replace: (text: string) => {
        channel.text = text;
      },
      clear: () => {
        channel.text = '';
      },
      show: () => {
        channel.shown += 1;
      },
      dispose: () => undefined,
    };
  },
  createTreeView: (id: string, { treeDataProvider }: TreeOptions) => {
    const view: FakeView = { tree: treeDataProvider, message: '' };
    editor.views.set(id, view);
    return {
      get visible() {
        return editor.visible;
      },
      set message(message: string) {
        view.message = message;
      },
      onDidChangeVisibility: editor.visibility.event,
      dispose: () => undefined,
    };
  },
  showErrorMessage: (message: string, ...buttons: readonly string[]) => {
    editor.errors.push(message);
    editor.buttons.push(buttons);
    const presses = editor.pressesButton && buttons.length > 0;
    if (presses) editor.pressesButton = false;
    return Promise.resolve(presses ? buttons[0] : undefined);
  },
  showInformationMessage: (message: string) => {
    editor.information.push(message);
    return Promise.resolve(undefined);
  },
  showQuickPick: (items: readonly { readonly label: string }[]) => {
    editor.quickPicks.push(items.map(({ label }) => label));
    return Promise.resolve(items.find(({ label }) => label === editor.pick));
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
  getConfiguration: (section: string) => ({
    get: (name: string) => {
      const key = `${section}.${name}`;
      const held = { ...editor.settings, ...editor.repoSettings };
      return key in held ? held[key] : contributes.configuration.properties[key]?.default;
    },
    inspect: (name: string) => ({ workspaceValue: editor.repoSettings[`${section}.${name}`] }),
    update: (name: string, value: unknown, target: number) => {
      const key = `${section}.${name}`;
      editor.savedSettings.push({ name: key, value, target });
      if (target === ConfigurationTarget.Global)
        editor.settings = { ...editor.settings, [key]: value };
      else editor.repoSettings = { ...editor.repoSettings, [key]: value };
      return Promise.resolve();
    },
  }),
  registerTextDocumentContentProvider: (
    scheme: string,
    provider: vscode.TextDocumentContentProvider,
  ) => {
    editor.documentProviders.set(scheme, provider);
    return { dispose: () => editor.documentProviders.delete(scheme) };
  },
};

const NEVER: vscode.CancellationToken = {
  isCancellationRequested: false,
  onCancellationRequested: () => ({ dispose: () => undefined }),
};

const documentTextOf = async (uri: FakeUri): Promise<string> => {
  const provider = editor.documentProviders.get(uri.scheme ?? '');
  const text = await provider?.provideTextDocumentContent(uri as vscode.Uri, NEVER);
  if (typeof text !== 'string') throw new Error(`no document ${uri.path ?? ''}`);
  return text;
};

const openDiff = async (left: FakeUri, right: FakeUri, title: string): Promise<void> => {
  editor.diffs.push({
    title,
    old: await documentTextOf(left),
    new: await documentTextOf(right),
    paths: [left.path ?? '', right.path ?? ''],
  });
};

export const commands = {
  registerCommand: (name: string, handler: (...args: readonly unknown[]) => unknown) => {
    editor.commands.set(name, handler);
    return { dispose: () => editor.commands.delete(name) };
  },
  executeCommand: async (name: string, ...args: readonly unknown[]): Promise<void> => {
    if (name === 'setContext') editor.contexts.set(String(args[0]), args[1]);
    else if (name === 'vscode.diff')
      await openDiff(...(args as [left: FakeUri, right: FakeUri, title: string]));
    else throw new Error(`no command ${name}`);
  },
};
