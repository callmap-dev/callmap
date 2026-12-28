import { dirname, join, relative } from 'node:path';
import type { JestModuleRules } from './jest-setup.ts';
import { CODE_EXTENSIONS } from './reviewed-files.ts';
import type { RepoView } from './repo-view.ts';

/** Gives the file of the repo that an import names, or nothing for a package. */
export type ResolveImport = (view: RepoView, from: string, name: string) => string | undefined;

const ENDINGS = [
  '',
  ...CODE_EXTENSIONS,
  ...CODE_EXTENSIONS.map((extension) => `/index${extension}`),
];

/** An import can name the JavaScript file that the compiler makes from a TypeScript file. */
const sourcesOf = (path: string): readonly string[] =>
  /\.[cm]?js$/.test(path) ? [path.replace(/js$/, 'ts'), path.replace(/js$/, 'tsx')] : [];

const mapped = (name: string, { moduleNameMapper }: JestModuleRules): readonly string[] =>
  moduleNameMapper.flatMap(([pattern, targets]) => {
    const found = new RegExp(pattern).exec(name);
    if (found === null) return [];
    return [targets]
      .flat()
      .map((target) =>
        target.replace(/\$(\d+)/g, (_all, index: string) => found[Number(index)] ?? ''),
      );
  });

export const importResolver =
  (repo: string, rules: JestModuleRules): ResolveImport =>
  (view, from, name) => {
    const starts = name.startsWith('.')
      ? [join(dirname(from), name)]
      : [...rules.modulePaths.map((folder) => join(folder, name)), ...mapped(name, rules)].map(
          (path) => relative(repo, path),
        );
    return starts
      .filter((path) => !path.startsWith('..'))
      .flatMap((path) => [...ENDINGS.map((ending) => `${path}${ending}`), ...sourcesOf(path)])
      .find((path) => view.has(path));
  };
