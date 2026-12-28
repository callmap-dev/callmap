import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExtensionContext } from 'vscode';
import { PAGE_TEMPLATE_FILE } from '@callmap/reader-page/page-template';
import { startCallmap } from './callmap.ts';
import { carriedEnginesOf } from './engine.ts';
import { carriedPlayEnginesOf } from './play-engine.ts';

export const activate = ({ extensionPath, storageUri, subscriptions }: ExtensionContext): void => {
  subscriptions.push(
    startCallmap({
      engines: carriedEnginesOf(extensionPath),
      playEngines: carriedPlayEnginesOf(extensionPath),
      storageFolder: storageUri?.fsPath,
      pageTemplate: () => readFileSync(join(extensionPath, 'dist', PAGE_TEMPLATE_FILE), 'utf8'),
      iconFolder: join(extensionPath, 'icons'),
    }),
  );
};
