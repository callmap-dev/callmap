import type { ResolveImport } from './module-resolution.ts';
import { modulesNamedIn } from './module-text.ts';
import { testOfSnapshot } from './old-tests.ts';
import type { RepoView } from './repo-view.ts';
import { isCode } from './reviewed-files.ts';
import type { WorkspacePackages } from './workspace-packages.ts';

export interface TestOrder {
  /** The test files that reach a changed file, the ones with the fewest imports to it first. */
  readonly near: readonly string[];
  /** Both versions run the same code in these test files, as far as the imports tell. */
  readonly far: readonly string[];
  /** The changed packages that a test loads from built files, so no version shows their change. */
  readonly builtPackages: readonly string[];
}

export interface TestOrderRequest {
  readonly tests: readonly string[];
  /** The files that load before each test. */
  readonly setupFiles: Iterable<string>;
  readonly changed: Iterable<string>;
  readonly views: readonly RepoView[];
  readonly resolve: ResolveImport;
  readonly packages: WorkspacePackages;
}

interface Imports {
  readonly files: readonly string[];
  readonly reachesChange: boolean;
}

export const testOrderOf = ({
  tests,
  setupFiles,
  changed: changedPaths,
  views,
  resolve,
  packages,
}: TestOrderRequest): TestOrder => {
  const changed = new Set([...changedPaths].map(testOfSnapshot));
  const builtPackages = new Set<string>();

  const importReader = (view: RepoView): ((path: string) => Imports) => {
    const known = new Map<string, Imports>();
    const read = (path: string): Imports => {
      const names = isCode(path) ? modulesNamedIn(view.textOf(path) ?? '') : [];
      const targets = names.map((name) => ({ name, file: resolve(view, path, name) }));
      const behind = targets
        .filter(({ file }) => file === undefined)
        .flatMap(({ name }) => packages.changedBehind(path, name));
      for (const { folder, isBuilt } of behind) if (isBuilt) builtPackages.add(folder);
      return {
        files: targets.map(({ file }) => file).filter((file) => file !== undefined),
        reachesChange: behind.some(({ isBuilt }) => !isBuilt),
      };
    };
    return (path) => {
      const found = known.get(path) ?? read(path);
      known.set(path, found);
      return found;
    };
  };

  const distanceWith =
    (importsOf: (path: string) => Imports) =>
    (start: string): number => {
      const distances = new Map([[start, 0]]);
      let nearest = Number.POSITIVE_INFINITY;
      // A map gives the entries that the loop adds too, so this reads the imports level by level. It
      // goes on after the first change, because it also finds the built packages.
      for (const [path, distance] of distances) {
        const { files, reachesChange } = importsOf(path);
        if (changed.has(path)) nearest = Math.min(nearest, distance);
        else if (reachesChange) nearest = Math.min(nearest, distance + 1);
        for (const file of files) if (!distances.has(file)) distances.set(file, distance + 1);
      }
      return nearest;
    };

  const distancesInViews = views.map((view) => distanceWith(importReader(view)));
  const distanceOf = (path: string): number =>
    Math.min(...distancesInViews.map((distance) => distance(path)));

  const isSetupChanged = [...setupFiles].some((path) => Number.isFinite(distanceOf(path)));
  const inOrder = tests
    .map((test) => ({ test, distance: distanceOf(test) }))
    .sort((one, other) =>
      one.distance === other.distance
        ? one.test.localeCompare(other.test)
        : one.distance - other.distance,
    );
  const isNear = ({ distance }: { readonly distance: number }): boolean =>
    isSetupChanged || Number.isFinite(distance);
  return {
    near: inOrder.filter(isNear).map(({ test }) => test),
    far: inOrder.filter((one) => !isNear(one)).map(({ test }) => test),
    builtPackages: [...builtPackages].sort(),
  };
};
