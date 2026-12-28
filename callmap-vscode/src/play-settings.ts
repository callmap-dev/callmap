import { posix } from 'node:path';
import { Uri, workspace } from 'vscode';
import type { StartMessage } from '@callmap/play';
import { repoFileOf } from './repo-file.ts';

const SECTION = 'callmap.play';

export type PlaySettings = Pick<
  StartMessage,
  'testConfig' | 'environment' | 'allowedAddresses' | 'runsAllTests' | 'acceptsNoGuard'
> & {
  /** It is absent when the user names no folder, and empty for the root. */
  readonly packageFolder?: string;
};

const isTextList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isTextByName = (value: unknown): value is Readonly<Record<string, string>> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((held) => typeof held === 'string');

const isText = (value: unknown): value is string => typeof value === 'string';

const isFlag = (value: unknown): value is boolean => typeof value === 'boolean';

const packageFolderOf = (root: string, setting: string): string => {
  const folder = posix.join(setting, '.').replace(/\/$/, '');
  if (folder === '.') return '';
  repoFileOf(root, folder);
  return folder;
};

/** Reads the settings `callmap.play`. VS Code only warns about a value of a wrong type, so a wrong type is an error here. */
export const playSettingsOf = (folder: string, root: string): PlaySettings => {
  const settings = workspace.getConfiguration(SECTION, Uri.file(folder));
  const valueOf = <T>(name: string, shape: string, fits: (value: unknown) => value is T): T => {
    const value: unknown = settings.get(name);
    if (!fits(value)) throw new Error(`The setting ${SECTION}.${name} is not ${shape}.`);
    return value;
  };
  const packageFolder = valueOf('packageFolder', 'a text', isText).trim();
  const testConfig = valueOf('testConfig', 'a text', isText).trim();
  return {
    ...(packageFolder === '' ? {} : { packageFolder: packageFolderOf(root, packageFolder) }),
    ...(testConfig === '' ? {} : { testConfig }),
    environment: valueOf('environment', 'an object with texts', isTextByName),
    allowedAddresses: valueOf('allowedAddresses', 'a list of texts', isTextList),
    runsAllTests: valueOf('runAllTests', 'true or false', isFlag),
    acceptsNoGuard: valueOf('acceptNoGuard', 'true or false', isFlag),
  };
};
