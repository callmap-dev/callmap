import { dirname, join, relative } from 'node:path';
import { CODE_EXTENSIONS } from './reviewed-files.ts';
import type { RepoView } from './repo-view.ts';
import type { TestTool } from './test-tool.ts';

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

export const importResolver =
  (repo: string, { pathsOf }: Pick<TestTool, 'pathsOf'>): ResolveImport =>
  (view, from, name) => {
    const starts = name.startsWith('.')
      ? [join(dirname(from), name)]
      : pathsOf(name).map((path) => relative(repo, path));
    return starts
      .filter((path) => !path.startsWith('..'))
      .flatMap((path) => [...ENDINGS.map((ending) => `${path}${ending}`), ...sourcesOf(path)])
      .find((path) => view.has(path));
  };
