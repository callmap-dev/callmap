import { mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importResolver } from '../src/module-resolution.ts';
import { areIgnored, textsAt } from '../src/old-code.ts';
import { AS_ON_THE_DISK, viewOf } from '../src/repo-view.ts';
import { testOrderOf } from '../src/test-order.ts';
import type { TestOrder } from '../src/test-order.ts';
import { workspacePackagesOf } from '../src/workspace-packages.ts';
import { playRepo } from './play-repo.ts';
import type { Files } from './play-repo.ts';

const FILES: Files = {
  '.gitignore': 'node_modules\ndist\n',
  'app/price.ts': 'export const price = 1;\n',
  'app/order.ts': `export { price } from './price';\n`,
  'app/about.ts': `export const about = 'a shop';\n`,
  'app/words.json': '{}',
  'app/setup.ts': `import './about';\n`,
  'app/a-order.test.ts': `import './order';\n`,
  'app/b-price.test.ts': `import './price';\n`,
  'app/about.test.ts': `import './about';\n`,
  'app/words.test.ts': `import words from './words.json';\n`,
  'app/__snapshots__/about.test.ts.snap': 'old',
};

const TESTS = [
  'app/a-order.test.ts',
  'app/b-price.test.ts',
  'app/about.test.ts',
  'app/words.test.ts',
];

const orderFor = (
  branch: Files,
  {
    base = {},
    links = {},
    tests = TESTS,
  }: { readonly base?: Files; readonly links?: Files; readonly tests?: readonly string[] } = {},
): TestOrder => {
  const { folder, base: commit } = playRepo({
    base: { ...FILES, ...base },
    branch,
    hasPackages: false,
  });
  for (const [link, target] of Object.entries(links)) {
    mkdirSync(dirname(join(folder, link)), { recursive: true });
    symlinkSync(join(folder, target), join(folder, link));
  }
  const old = textsAt(folder, commit);
  return testOrderOf({
    tests,
    setupFiles: ['app/setup.ts'],
    changed: old.keys(),
    views: [viewOf(folder, AS_ON_THE_DISK), viewOf(folder, old)],
    resolve: importResolver(folder, { pathsOf: () => [] }),
    packages: workspacePackagesOf(folder, old.keys(), (paths) => areIgnored(folder, paths)),
  });
};

describe('the test files near a change', () => {
  it('are those that reach a changed file, the ones with the fewest imports first', () => {
    expect(orderFor({ 'app/price.ts': 'export const price = 2;\n' })).toEqual({
      near: ['app/b-price.test.ts', 'app/a-order.test.ts'],
      far: ['app/about.test.ts', 'app/words.test.ts'],
      builtPackages: [],
    });
  });

  it('are also those that reached the file in the old code', () => {
    const { near } = orderFor({
      'app/order.ts': 'export const price = 1;\n',
      'app/price.ts': 'export const price = 2;\n',
    });
    expect(near).toEqual(['app/a-order.test.ts', 'app/b-price.test.ts']);
  });

  it('are those that load a changed file with no code', () => {
    expect(orderFor({ 'app/words.json': '{ "a": 1 }' }).near).toEqual(['app/words.test.ts']);
  });

  it('are those with a changed snapshot', () => {
    expect(orderFor({ 'app/__snapshots__/about.test.ts.snap': 'new' }).near).toEqual([
      'app/about.test.ts',
    ]);
  });

  it('are all of them when the setup of the tests reaches the change', () => {
    expect(orderFor({ 'app/about.ts': `export const about = 'a café';\n` })).toMatchObject({
      near: expect.arrayContaining([...TESTS]) as unknown,
      far: [],
    });
  });
});

describe('a changed package of the repo', () => {
  const tests = ['app/desk.test.ts', 'app/about.test.ts'];
  const links = {
    'app/node_modules/@shop/desk': 'packages/desk',
    'packages/desk/node_modules/@shop/db': 'packages/db',
    'packages/db/node_modules/@shop/desk': 'packages/desk',
  };
  const baseWith = (main: string): Files => ({
    'app/desk.test.ts': `import '@shop/desk/orders';\n`,
    'packages/desk/package.json': JSON.stringify({ main, dependencies: { '@shop/db': '*' } }),
    'packages/desk/src/index.ts': 'export {};\n',
    'packages/db/package.json': JSON.stringify({
      exports: { '.': { types: './dist/index.d.ts', default: main } },
      dependencies: { '@shop/desk': '*' },
    }),
    'packages/db/src/index.ts': 'export const rows = 1;\n',
  });
  const branch = { 'packages/db/src/index.ts': 'export const rows = 2;\n' };

  it('makes a test near when the test loads the source, also through another package', () => {
    expect(orderFor(branch, { base: baseWith('./src/index.ts'), links, tests })).toEqual({
      near: ['app/desk.test.ts'],
      far: ['app/about.test.ts'],
      builtPackages: [],
    });
  });

  it('makes no test near when the test loads files of a build, and the answer names it', () => {
    expect(orderFor(branch, { base: baseWith('./dist/index.js'), links, tests })).toEqual({
      near: [],
      far: ['app/about.test.ts', 'app/desk.test.ts'],
      builtPackages: ['packages/db'],
    });
  });
});
