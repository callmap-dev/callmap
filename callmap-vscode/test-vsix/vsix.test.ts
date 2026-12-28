import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NoteMessage, ScenariosMessage, StateMessage } from '@callmap/play';
import { pageOfTemplate, reviewInputOfPage } from '@callmap/review-input';
import { templateWithContentPolicy } from '@callmap/reader-page/page-template';
import { beforeAll, describe, expect, it } from 'vitest';
import { conformanceRepo } from '../../test/fixture-repo.ts';
import { tempDir } from '../../test/temp-dir.ts';
import type { ToolName } from '../../play-ts/test/play-repo.ts';
import { shopRepo } from '../../play-ts/test/shop.ts';
import { carriedEnginesOf, engineReviewOf } from '../src/engine.ts';
import { carriedPlayEnginesOf, startPlayEngine } from '../src/play-engine.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const VSIX = join(REPO_ROOT, 'callmap-vscode', 'out', 'callmap-linux-x64.vsix');

interface Manifest {
  readonly main: string;
  readonly contributes: {
    readonly viewsContainers: { readonly activitybar: readonly { readonly icon: string }[] };
  };
}

let extension: string;

beforeAll(() => {
  execFileSync('npm', ['run', 'vsix'], { cwd: REPO_ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  const folder = tempDir('callmap-vsix-');
  execFileSync('unzip', ['-q', VSIX, '-d', folder]);
  extension = join(folder, 'extension');
});

const fileOf = (path: string): string => readFileSync(join(extension, path), 'utf8');

describe('the .vsix', () => {
  it('is for Linux on x64', () => {
    const manifest = execFileSync('unzip', ['-p', VSIX, 'extension.vsixmanifest'], {
      encoding: 'utf8',
    });
    expect(manifest).toContain('TargetPlatform="linux-x64"');
  });

  it('holds the files that its manifest names, and its code needs no package', () => {
    const { main, contributes } = JSON.parse(fileOf('package.json')) as Manifest;
    const required = [...fileOf(main).matchAll(/\brequire\("([^"]+)"\)/g)].map(([, name]) => name);
    expect(required).toContain('vscode');
    expect(required.filter((name) => name !== 'vscode' && !name?.startsWith('node:'))).toEqual([]);
    for (const { icon } of contributes.viewsContainers.activitybar)
      expect(fileOf(icon)).toContain('<svg');
  });

  it.each([
    ['callmap-ts', 'typescript/review'],
    ['callmap-go', 'go/review'],
  ])('carries a %s that reviews a branch, and a page for the review', async (name, fixture) => {
    const engine = carriedEnginesOf(extension)[name];
    if (engine === undefined) throw new Error(`no engine ${name}`);
    const env = { ...engine.env, XDG_CACHE_HOME: tempDir('callmap-vsix-cache-') };
    const { input } = await engineReviewOf({ ...engine, env }, conformanceRepo(fixture));
    expect(input.branch.flatMap(({ functions }) => functions).length).toBeGreaterThan(0);
    const template = templateWithContentPolicy(fileOf('dist/page-template.html'), 'dGVzdA');
    expect(reviewInputOfPage(pageOfTemplate(template, input))).toEqual(input);
  });

  it.each<ToolName>(['Jest', 'Vitest'])(
    'carries the play engine, which runs the tests of %s on both versions behind its guard',
    async (tool) => {
      const engine = carriedPlayEnginesOf(extension)['callmap-ts'];
      if (engine === undefined) throw new Error('no play engine');
      const { folder: repo, base } = shopRepo(tool);
      const told: (StateMessage | ScenariosMessage | NoteMessage)[] = [];
      await new Promise<void>((resolve, reject) => {
        const session = startPlayEngine(
          engine,
          {
            kind: 'start',
            repo,
            base,
            work: tempDir('callmap-vsix-play-'),
            packageFolder: '',
            environment: {},
            allowedAddresses: [],
            runsAllTests: false,
            acceptsNoGuard: false,
          },
          {
            onMessage: (message) => {
              told.push(message);
              if (message.kind !== 'state' || message.phase !== 'ready') return;
              session.stop();
              resolve();
            },
            onLog: () => undefined,
            onEnd: (problem) => {
              reject(new Error(problem));
            },
          },
        );
      });
      const versions = told.flatMap((message) =>
        message.kind === 'scenarios' && message.scenarios.length > 0 ? [message.version] : [],
      );
      expect([...new Set(versions)].sort()).toEqual(['new', 'old']);
    },
  );

  it('holds one copy of typescript for callmap-ts and the play engine', () => {
    const copies = readdirSync(extension, { recursive: true, encoding: 'utf8' }).filter((path) =>
      path.endsWith('node_modules/typescript/package.json'),
    );
    expect(copies).toEqual(['dist/engines/node_modules/typescript/package.json']);
  });
});
