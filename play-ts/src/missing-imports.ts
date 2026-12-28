import type { ResolveImport } from './module-resolution.ts';
import { readModule } from './module-text.ts';
import type { ModuleText } from './module-text.ts';
import type { RepoView } from './repo-view.ts';
import { isCode } from './reviewed-files.ts';

export interface MissingImport {
  /** The file of the repo that the import names. */
  readonly target: string;
  /** The names that it does not export. It is empty when there is no such file. */
  readonly names: readonly string[];
}

export type FindMissingImports = (
  world: RepoView,
  own: RepoView,
  path: string,
) => readonly MissingImport[];

const cachedModules = (): ((view: RepoView, path: string) => ModuleText) => {
  const byView = new WeakMap<RepoView, Map<string, ModuleText>>();
  return (view, path) => {
    const modules = byView.get(view) ?? new Map<string, ModuleText>();
    byView.set(view, modules);
    const known = modules.get(path);
    if (known !== undefined) return known;
    const read = readModule(path, view.textOf(path) ?? '');
    modules.set(path, read);
    return read;
  };
};

/**
 * Finds what a test cannot load in a version of the code. `own` is the version that the text of the
 * test comes from. It tells which file an import means, and that a name is not only a type.
 */
export const missingImportFinder = (resolve: ResolveImport): FindMissingImports => {
  const moduleAt = cachedModules();

  const kindOf = (
    view: RepoView,
    path: string,
    name: string,
    seen: ReadonlySet<string> = new Set(),
  ): 'value' | 'type' | undefined => {
    if (seen.has(path)) return undefined;
    const visited = new Set([...seen, path]);
    const { own, passedOn, wholeModules, isOpen } = moduleAt(view, path).exports;
    const direct = own.get(name);
    if (direct !== undefined) return direct;
    const passed = passedOn.get(name);
    if (passed !== undefined) {
      const target = resolve(view, path, passed.module);
      return target === undefined ? 'value' : kindOf(view, target, passed.name, visited);
    }
    if (isOpen) return 'value';
    for (const module of wholeModules) {
      const target = resolve(view, path, module);
      const kind = target === undefined ? undefined : kindOf(view, target, name, visited);
      if (kind !== undefined) return kind;
    }
    return undefined;
  };

  return (world, own, path) =>
    moduleAt(world, path).imports.flatMap(({ module, names, isWhole }) => {
      const target = resolve(own, path, module);
      if (target === undefined || !isCode(target)) return [];
      const wanted = names.filter((name) => kindOf(own, target, name) === 'value');
      if (!world.has(target)) return wanted.length > 0 || isWhole ? [{ target, names: [] }] : [];
      const missing = wanted.filter((name) => kindOf(world, target, name) === undefined);
      return missing.length > 0 ? [{ target, names: missing }] : [];
    });
};
