import type { ResolveImport } from './module-resolution.ts';
import { modulesNamedIn } from './module-text.ts';
import type { RepoView } from './repo-view.ts';
import { isCode } from './reviewed-files.ts';

/**
 * The test files that reach a changed file with the fewest imports come first, so the user sees the
 * scenarios of the change before the others.
 */
export const inOrderOfDistance = (
  tests: readonly string[],
  changed: ReadonlySet<string>,
  views: readonly RepoView[],
  resolve: ResolveImport,
): readonly string[] => {
  const importReader = (view: RepoView): ((path: string) => readonly string[]) => {
    const known = new Map<string, readonly string[]>();
    return (path) => {
      const found =
        known.get(path) ??
        modulesNamedIn(view.textOf(path) ?? '')
          .map((module) => resolve(view, path, module))
          .filter((target) => target !== undefined)
          .filter(isCode);
      known.set(path, found);
      return found;
    };
  };

  const distanceWith =
    (importsOf: (path: string) => readonly string[]) =>
    (test: string): number => {
      const distances = new Map([[test, 0]]);
      // A map gives the entries that the loop adds too, so this reads the imports level by level.
      for (const [path, distance] of distances) {
        if (changed.has(path)) return distance;
        for (const target of importsOf(path))
          if (!distances.has(target)) distances.set(target, distance + 1);
      }
      return Number.POSITIVE_INFINITY;
    };

  const distances = views.map((view) => distanceWith(importReader(view)));
  return tests
    .map((test) => ({ test, distance: Math.min(...distances.map((distance) => distance(test))) }))
    .sort((one, other) =>
      one.distance === other.distance
        ? one.test.localeCompare(other.test)
        : one.distance - other.distance,
    )
    .map(({ test }) => test);
};
