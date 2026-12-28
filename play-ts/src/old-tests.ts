import type { FindMissingImports, MissingImport } from './missing-imports.ts';
import { viewOf } from './repo-view.ts';
import type { Texts } from './repo-view.ts';
import { isCode } from './reviewed-files.ts';

export interface KeptTest {
  readonly path: string;
  readonly reason: string;
}

const SNAPSHOT = /(^|\/)__snapshots__\/(.*)\.snap$/;

/** Jest and Vitest keep the snapshots of `a/b.test.ts` in `a/__snapshots__/b.test.ts.snap`. */
export const testOfSnapshot = (path: string): string => path.replace(SNAPSHOT, '$1$2');

const reasonOf = ({ target, names }: MissingImport): string =>
  names.length === 0
    ? `it imports ${target}, and the old code has no such file`
    : `it imports ${names.join(', ')} from ${target}, and the old code does not export it`;

/**
 * The old code runs the new tests, because only the same test makes a fair comparison. A new test
 * that asks for code that the old code does not have cannot load, so it keeps its old text. A
 * helper that such a test needs in its old text keeps its old text too, and that can stop another
 * test, so the search goes on until no test is added.
 */
export const oldTextsWithNewTests = (
  repo: string,
  old: Texts,
  isTest: (path: string) => boolean,
  missingImports: FindMissingImports,
): { readonly texts: Texts; readonly kept: readonly KeptTest[] } => {
  const oldView = viewOf(repo, old);
  const newView = viewOf(repo, new Map());
  const tests = [...old.keys()].filter(isTest);
  const reasons = new Map<string, string>();
  for (;;) {
    const texts: Texts = new Map(
      [...old].filter(([path]) => !isTest(path) || reasons.has(testOfSnapshot(path))),
    );
    const world = viewOf(repo, texts);
    const count = reasons.size;
    for (const path of tests.filter((test) => isCode(test) && world.has(test))) {
      const isKept = reasons.has(path);
      const missing = missingImports(world, isKept ? oldView : newView, path);
      if (missing.length === 0) continue;
      if (!isKept) reasons.set(path, missing.map(reasonOf).join(', and '));
      for (const { target } of missing)
        if (tests.includes(target) && !reasons.has(target))
          reasons.set(target, `${path} needs its old text`);
    }
    if (reasons.size === count)
      return { texts, kept: [...reasons].map(([path, reason]) => ({ path, reason })) };
  }
};
