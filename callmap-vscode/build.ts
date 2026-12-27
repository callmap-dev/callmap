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
const CALLMAP_TS_MANIFEST = createRequire(import.meta.url).resolve('callmap-ts/package.json');
const TYPESCRIPT_MANIFEST = createRequire(CALLMAP_TS_MANIFEST).resolve('typescript/package.json');

const carryCallmapTs = (): void => {
  const carried = join(ENGINES, 'callmap-ts');
  mkdirSync(carried, { recursive: true });
  copyFileSync(CALLMAP_TS_MANIFEST, join(carried, 'package.json'));
  cpSync(join(dirname(CALLMAP_TS_MANIFEST), 'dist'), join(carried, 'dist'), { recursive: true });
  cpSync(dirname(TYPESCRIPT_MANIFEST), join(carried, 'node_modules', 'typescript'), {
    recursive: true,
  });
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
carryCallmapTs();
carryCallmapGo();
copyFileSync(join(PACKAGE, '..', 'LICENSE'), join(PACKAGE, 'LICENSE'));
