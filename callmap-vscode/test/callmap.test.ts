import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TreeItem } from 'vscode';
import { pageTemplate } from '@callmap/reader-page';
import { reviewInputOfPage } from '@callmap/review-input';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitFile, conformanceRepo, git, goRepo } from '../../test/fixture-repo.ts';
import { tempDir } from '../../test/temp-dir.ts';
import { buildCallmapGo } from '../build-callmap-go.ts';
import { startCallmap } from '../src/callmap.ts';
import type { Engines } from '../src/engine.ts';
import { channelOf, editor, resetEditor, run, showView, ThemeIcon, viewOf } from './fake-vscode.ts';
import type { FakePanel } from './fake-vscode.ts';

const CALLMAP_TS = fileURLToPath(new URL('../../callmap-ts/src/cli.ts', import.meta.url));
const RECEIPT = 'src/cart.ts#receipt';

let engines: Engines;
let template: string;
let stop: () => void;

beforeAll(async () => {
  template = await pageTemplate();
  const callmapGo = join(tempDir('callmap-vscode-go-'), 'callmap-go');
  buildCallmapGo(callmapGo);
  const env = { XDG_CACHE_HOME: tempDir('callmap-vscode-cache-') };
  engines = {
    'callmap-ts': { program: process.execPath, args: [CALLMAP_TS], env },
    'callmap-go': { program: callmapGo, args: [], env },
  };
});

beforeEach(() => {
  stop = () => undefined;
});

afterEach(() => {
  stop();
});

const openEditorAt = (...folders: readonly string[]): void => {
  resetEditor(...folders);
  const callmap = startCallmap({
    engines,
    playEngines: {},
    storageFolder: undefined,
    pageTemplate: () => template,
    iconFolder: '/icons',
  });
  stop = () => {
    callmap.dispose();
  };
};

const functionList = () => viewOf('callmap.changedFunctions');

const childrenOf = (row?: unknown): readonly unknown[] =>
  (functionList().tree.getChildren(row) ?? []) as readonly unknown[];

const itemOf = (row: unknown): TreeItem => functionList().tree.getTreeItem(row) as TreeItem;

const iconOf = ({ iconPath }: TreeItem): string => {
  if (!(iconPath instanceof ThemeIcon)) return '';
  return [iconPath.id, iconPath.color?.id ?? ''].join(' ').trim();
};

const textOf = (text: unknown): string => (typeof text === 'string' ? text : '');

const list = (): readonly string[] =>
  childrenOf().flatMap((file) => [
    textOf(itemOf(file).tooltip),
    ...childrenOf(file).map((row) => `  ${textOf(itemOf(row).label)}: ${iconOf(itemOf(row))}`),
  ]);

const clickInList = async (name: string): Promise<void> => {
  const item = childrenOf()
    .flatMap(childrenOf)
    .map(itemOf)
    .find(({ label }) => label === name);
  if (item?.command === undefined) throw new Error(`the list has no ${name}`);
  await run(item.command.command, ...((item.command.arguments ?? []) as readonly unknown[]));
};

const onlyMap = (): FakePanel => {
  const [map] = editor.panels;
  if (map === undefined || editor.panels.length > 1) throw new Error('not one map');
  return map;
};

const ADDED = 'diff-added gitDecoration.addedResourceForeground';
const CHANGED = 'diff-modified gitDecoration.modifiedResourceForeground';
const REMOVED = 'diff-removed gitDecoration.deletedResourceForeground';

const TYPESCRIPT_LIST = [
  'src/alerts.ts',
  `  alert: ${CHANGED}`,
  `  relay: ${ADDED}`,
  'src/cart.ts',
  `  legacyTotal: ${REMOVED}`,
  `  taxed: ${ADDED}`,
  `  receipt: ${CHANGED}`,
];

describe('the list of changed functions', () => {
  it('shows each changed function of a TypeScript branch with its mark, when the reader first looks at it', async () => {
    openEditorAt(conformanceRepo('typescript/review'));
    expect(list()).toEqual([]);
    showView();
    await vi.waitFor(() => {
      expect(list()).toEqual(TYPESCRIPT_LIST);
    }, 60_000);
    expect(editor.errors).toEqual([]);
    expect(editor.panels).toEqual([]);
  });

  it('shows the changed functions of a Go branch, with no error for the other language', async () => {
    openEditorAt(conformanceRepo('go/review'));
    await run('callmap.refreshReview');
    const marks = list().filter((row) => row.startsWith('  '));
    for (const mark of [ADDED, CHANGED, REMOVED])
      expect(
        marks.some((row) => row.endsWith(mark)),
        mark,
      ).toBe(true);
    expect(editor.errors).toEqual([]);
  });

  it('says that the branch changed no function', async () => {
    const repo = conformanceRepo('typescript/review');
    git(repo, 'checkout', '--quiet', 'main');
    openEditorAt(repo);
    await run('callmap.openReview');
    expect(list()).toEqual([]);
    expect(functionList().message).toBe('The branch changed no function.');
    expect(editor.information).toEqual(['The branch changed no function.']);
    expect(editor.panels).toEqual([]);
  });
});

describe('the map', () => {
  it('opens in one tab for each language, with the review that the engine printed', async () => {
    openEditorAt(goRepo());
    await run('callmap.openReview');
    expect(editor.panels.map(({ title }) => title)).toEqual(['Callmap: TypeScript', 'Callmap: Go']);
    for (const { webview } of editor.panels) {
      expect(reviewInputOfPage(webview.html).branch.length).toBeGreaterThan(0);
      expect(webview.html).toContain('Content-Security-Policy');
    }
  });

  it('has a new nonce for each page', async () => {
    openEditorAt(conformanceRepo('typescript/review'));
    await run('callmap.openReview');
    const nonce = (): string => /'nonce-([^']+)'/.exec(onlyMap().webview.html)?.[1] ?? '';
    const first = nonce();
    await run('callmap.refreshReview');
    expect(first).not.toBe('');
    expect(nonce()).not.toBe(first);
  });

  it('gets the new review when the reader refreshes', async () => {
    const repo = conformanceRepo('typescript/review');
    openEditorAt(repo);
    await run('callmap.openReview');
    commitFile(repo, 'src/late.ts', 'export const late = (): number => 1;\n');
    await run('callmap.refreshReview');
    expect(list()).toContain(`  late: ${ADDED}`);
    expect(onlyMap().webview.html).toContain('src/late.ts');
  });
});

describe('a click in the list', () => {
  it('opens the map, selects the function when the page is ready, and opens the file at its line', async () => {
    const repo = conformanceRepo('typescript/review');
    openEditorAt(repo);
    await run('callmap.refreshReview');
    await clickInList('receipt');
    const map = onlyMap();
    expect(map.webview.posted).toEqual([]);
    map.send({ kind: 'page-ready' });
    expect(map.webview.posted).toEqual([{ kind: 'select-function', id: RECEIPT }]);
    expect(editor.openedFiles).toEqual([{ path: join(repo, 'src/cart.ts'), column: 2, line: 8 }]);
  });

  it('uses the open map, and the tab group next to it', async () => {
    openEditorAt(conformanceRepo('typescript/review'));
    await run('callmap.openReview');
    const map = onlyMap();
    map.send({ kind: 'page-ready' });
    map.viewColumn = 3;
    await clickInList('taxed');
    expect(onlyMap()).toBe(map);
    expect(map.webview.posted).toEqual([{ kind: 'select-function', id: 'src/cart.ts#taxed' }]);
    expect(editor.openedFiles.map(({ column }) => column)).toEqual([2]);
  });

  it('shows a removed function on the map only', async () => {
    openEditorAt(conformanceRepo('typescript/review'));
    await run('callmap.refreshReview');
    await clickInList('legacyTotal');
    onlyMap().send({ kind: 'page-ready' });
    expect(onlyMap().webview.posted).toEqual([
      { kind: 'select-function', id: 'src/cart.ts#legacyTotal' },
    ]);
    expect(editor.openedFiles).toEqual([]);
    expect(editor.errors).toEqual([]);
  });
});

describe('a message of the page', () => {
  it('opens the file at its line next to the map', async () => {
    const repo = conformanceRepo('typescript/review');
    openEditorAt(repo);
    await run('callmap.openReview');
    onlyMap().send({ kind: 'open-file', location: { file: 'src/money.ts', line: 3 } });
    await vi.waitFor(() => {
      expect(editor.openedFiles).toEqual([
        { path: join(repo, 'src/money.ts'), column: 2, line: 3 },
      ]);
    });
  });

  it.each(['../outside.ts', '/etc/hostname', 'src/../../outside.ts', ''])(
    'opens no file for the path %j, because it leaves the repo',
    async (file) => {
      openEditorAt(conformanceRepo('typescript/review'));
      await run('callmap.openReview');
      onlyMap().send({ kind: 'open-file', location: { file, line: 1 } });
      await vi.waitFor(() => {
        expect(editor.errors).toHaveLength(1);
      });
      expect(editor.errors[0]).toContain('is not a file of the repo');
      expect(editor.openedFiles).toEqual([]);
    },
  );
});

describe('the notes of an engine', () => {
  it('are in the output channel, and the last row of the list opens it', async () => {
    openEditorAt(goRepo());
    await run('callmap.refreshReview');
    const { text } = channelOf('Callmap');
    const notes = text.trim().split('\n');
    expect(notes).toHaveLength(2);
    expect(text).toContain('callmap-go');
    const last = itemOf(childrenOf().at(-1));
    expect(last.label).toBe('2 notes');
    await run(last.command?.command ?? '');
    expect(channelOf('Callmap').shown).toBe(1);
  });
});

describe('a review that cannot run', () => {
  it('shows the message of the engine as it is, in a message and above the list', async () => {
    const repo = conformanceRepo('typescript/review');
    writeFileSync(join(repo, 'tsconfig.json'), '{ "extends": ');
    openEditorAt(repo);
    await run('callmap.openReview');
    expect(editor.errors).toHaveLength(1);
    expect(editor.errors[0]).toContain('tsconfig.json');
    expect(functionList().message).toBe(editor.errors[0]);
    expect(editor.panels).toEqual([]);
  });

  it('shows the message of git for a folder that is in no repo', async () => {
    openEditorAt(tempDir('callmap-vscode-no-repo-'));
    await run('callmap.openReview');
    expect(editor.errors).toHaveLength(1);
    expect(functionList().message).toBe(editor.errors[0]);
  });

  it('asks for a folder when none is open', async () => {
    openEditorAt();
    await run('callmap.openReview');
    expect(editor.errors).toEqual(['Open the folder of a git repo to review its branch.']);
  });

  it('shows the review of the other language', async () => {
    const repo = goRepo();
    writeFileSync(join(repo, 'tsconfig.json'), '{ "extends": ');
    openEditorAt(repo);
    await run('callmap.openReview');
    expect(editor.errors).toHaveLength(1);
    expect(editor.panels.map(({ title }) => title)).toEqual(['Callmap: Go']);
    expect(list().length).toBeGreaterThan(0);
  });

  it('says that a program is not there', async () => {
    const real = engines;
    engines = { ...real, 'callmap-ts': { program: '/no/such/program', args: [], env: {} } };
    openEditorAt(conformanceRepo('typescript/review'));
    engines = real;
    await run('callmap.openReview');
    expect(editor.errors).toEqual(['spawn /no/such/program ENOENT']);
  });
});
