import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExtensionContext } from 'vscode';
import { PAGE_TEMPLATE_FILE } from '@callmap/reader-page/page-template';
import { startCallmap } from './callmap.ts';
import { carriedEnginesOf } from './engine.ts';

export const activate = ({ extensionPath, subscriptions }: ExtensionContext): void => {
  subscriptions.push(
    startCallmap({
      engines: carriedEnginesOf(extensionPath),
      pageTemplate: () => readFileSync(join(extensionPath, 'dist', PAGE_TEMPLATE_FILE), 'utf8'),
      iconFolder: join(extensionPath, 'icons'),
    }),
  );
};
