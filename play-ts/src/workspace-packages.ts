import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { isInside } from './inside.ts';
import { readManifest } from './installed-packages.ts';
import type { Manifest } from './installed-packages.ts';

/** A package of the repo that an import finds through `node_modules`. */
export interface WorkspacePackage {
  /** The folder, from the root of the repo. */
  readonly folder: string;
  /** Git ignores each file that the package gives, so a build made them. */
  readonly isBuilt: boolean;
}

export interface WorkspacePackages {
  /** Git ignores each file that the package in this folder gives, so a build made them. */
  readonly isBuilt: (folder: string) => boolean;
  /** The changed packages that an import of `name` loads, also through another package. */
  readonly changedBehind: (from: string, name: string) => readonly WorkspacePackage[];
}

const PACKAGE_NAME = /^(@[^/]+\/)?[^/]+/;

const textsIn = (value: unknown): readonly string[] => {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(textsIn) : [];
};

const filesGivenBy = ({ main, module, exports }: Manifest): readonly string[] =>
  [main, module, exports]
    .flatMap(textsIn)
    .filter((path) => !/\.d\.[cm]?ts$/.test(path) && !path.endsWith('.json'));

export const workspacePackagesOf = (
  repo: string,
  changed: Iterable<string>,
  areIgnored: (paths: readonly string[]) => boolean,
): WorkspacePackages => {
  const changedFiles = [...changed];
  const folders = new Map<string, string | undefined>();
  const behind = new Map<string, readonly WorkspacePackage[]>();

  const folderOf = (from: string, name: string): string | undefined => {
    const key = `${from}\0${name}`;
    if (folders.has(key)) return folders.get(key);
    const link = join(repo, from, 'node_modules', name);
    const find = (): string | undefined => {
      if (!existsSync(link)) return from === '.' ? undefined : folderOf(dirname(from), name);
      const real = realpathSync(link);
      if (!isInside(repo, real) || real.split('/').includes('node_modules')) return undefined;
      return relative(repo, real);
    };
    const folder = find();
    folders.set(key, folder);
    return folder;
  };

  const packageIn = (
    folder: string,
  ): { readonly others: readonly string[]; readonly isBuilt: boolean } => {
    const manifest = readManifest(join(repo, folder, 'package.json'));
    const given = filesGivenBy(manifest).map((path) => join(folder, path.replace('*', 'any')));
    const names = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies });
    return {
      others: names.map((name) => folderOf(folder, name)).filter((other) => other !== undefined),
      isBuilt: given.length > 0 && areIgnored(given),
    };
  };

  const changedFrom = (start: string): readonly WorkspacePackage[] => {
    const known = behind.get(start);
    if (known !== undefined) return known;
    const reached = new Set([start]);
    const found: WorkspacePackage[] = [];
    // A set gives the entries that the loop adds too, and two packages can name each other.
    for (const folder of reached) {
      const { others, isBuilt } = packageIn(folder);
      if (changedFiles.some((path) => path.startsWith(`${folder}/`)))
        found.push({ folder, isBuilt });
      for (const other of others) reached.add(other);
    }
    behind.set(start, found);
    return found;
  };

  return {
    isBuilt: (folder) => packageIn(folder).isBuilt,
    changedBehind: (from, name) => {
      const [packageName] = PACKAGE_NAME.exec(name) ?? [];
      if (packageName === undefined || /^[./#]|:/.test(name)) return [];
      const folder = folderOf(dirname(from), packageName);
      return folder === undefined ? [] : changedFrom(folder);
    },
  };
};
