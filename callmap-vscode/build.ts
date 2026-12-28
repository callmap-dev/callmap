import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pageTemplate } from '@callmap/reader-page';
import { PAGE_TEMPLATE_FILE } from '@callmap/reader-page/page-template';
import { build } from 'rolldown';
import { buildCallmapGo } from './build-callmap-go.ts';

const PACKAGE = import.meta.dirname;
const DIST = join(PACKAGE, 'dist');
const ENGINES = join(DIST, 'engines');
const { resolve } = createRequire(import.meta.url);
const CALLMAP_TS_MANIFEST = resolve('callmap-ts/package.json');
const PLAY_TS_MANIFEST = resolve('@callmap/play-ts/package.json');

const typescriptOf = (manifest: string): string =>
  dirname(createRequire(manifest).resolve('typescript/package.json'));

const carryBuildOf = (manifest: string, name: string): void => {
  const carried = join(ENGINES, name);
  mkdirSync(carried, { recursive: true });
  copyFileSync(manifest, join(carried, 'package.json'));
  cpSync(join(dirname(manifest), 'dist'), join(carried, 'dist'), { recursive: true });
};

/** `callmap-ts` and `play-ts` both find it above their folders, so the `.vsix` holds one copy. */
const carryTypescript = (): void => {
  const typescript = typescriptOf(CALLMAP_TS_MANIFEST);
  if (typescript !== typescriptOf(PLAY_TS_MANIFEST))
    throw new Error('callmap-ts and play-ts need the same version of typescript');
  cpSync(typescript, join(ENGINES, 'node_modules', 'typescript'), { recursive: true });
};

const carryCallmapGo = (): void => {
  const carried = join(ENGINES, 'callmap-go');
  mkdirSync(carried, { recursive: true });
  buildCallmapGo(join(carried, 'callmap-go'));
};

rmSync(DIST, { recursive: true, force: true });
await build({
  input: join(PACKAGE, 'src', 'extension.ts'),
  platform: 'node',
  external: ['vscode'],
  logLevel: 'warn',
  output: { file: join(DIST, 'extension.cjs'), format: 'cjs' },
});
writeFileSync(join(DIST, PAGE_TEMPLATE_FILE), await pageTemplate());
carryBuildOf(CALLMAP_TS_MANIFEST, 'callmap-ts');
carryBuildOf(PLAY_TS_MANIFEST, 'play-ts');
carryTypescript();
carryCallmapGo();
copyFileSync(join(PACKAGE, '..', 'LICENSE'), join(PACKAGE, 'LICENSE'));
