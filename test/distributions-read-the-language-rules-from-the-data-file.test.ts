import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import languages from '../packages/scope/languages.json' with { type: 'json' };

const REPO_ROOT = join(import.meta.dirname, '..');

const SOURCE_FOLDERS: readonly string[] = ['callmap-ts/src', 'callmap-ts/extractor', 'callmap-go'];

const LEFT_OUT_FOLDERS: readonly string[] = ['callmap-go/vendor', 'callmap-go/test'];

const isSource = (path: string): boolean =>
  (path.endsWith('.ts') || path.endsWith('.go')) && !path.endsWith('_test.go');

const sourceFilesOf = (folder: string): readonly string[] =>
  LEFT_OUT_FOLDERS.includes(folder)
    ? []
    : readdirSync(join(REPO_ROOT, folder)).flatMap((entry) => {
        const path = `${folder}/${entry}`;
        if (statSync(join(REPO_ROOT, path)).isDirectory()) return sourceFilesOf(path);
        return isSource(path) ? [path] : [];
      });

const LANGUAGE_RULES: readonly string[] = [
  ...languages.everyWalk.skippedFolders,
  ...languages.languages.flatMap((language) => [
    ...language.extensions,
    ...language.skippedFolders,
    ...('markerFile' in language ? [language.markerFile] : []),
  ]),
];

/**
 * A name that is a language rule in a walk can also be a name of another rule. `node_modules` is
 * also the package folder of the module resolution of Node, and the build of callmap-ts hashes its
 * own `.ts` files.
 */
const OTHER_RULES: readonly string[] = [
  'callmap-ts/src/typescript-extractor.ts node_modules',
  'callmap-ts/extractor/missing-packages.ts node_modules',
  'callmap-ts/extractor/workspace-package.ts node_modules',
  'callmap-ts/src/clone-assets.ts .ts',
];

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const literalsOf = (text: string, rule: string): boolean =>
  new RegExp(`["'\`/]${escaped(rule)}["'\`]`).test(text);

describe('the distributions', () => {
  it('read every file extension, marker file and skipped folder of a language from the languages data file', () => {
    const files = SOURCE_FOLDERS.flatMap(sourceFilesOf);
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.flatMap((path) => {
      const text = readFileSync(join(REPO_ROOT, path), 'utf8');
      return LANGUAGE_RULES.filter((rule) => literalsOf(text, rule))
        .map((rule) => `${path} ${rule}`)
        .filter((offender) => !OTHER_RULES.includes(offender));
    });
    expect(offenders).toEqual([]);
  });
});
