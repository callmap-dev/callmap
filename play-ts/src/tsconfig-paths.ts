import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as ts from 'typescript';

interface PathRule {
  readonly folder: string;
  readonly start: string;
  readonly end: string;
  readonly targets: readonly string[];
}

const CONFIG_ONLY: ts.ParseConfigHost = {
  fileExists: (path) => ts.sys.fileExists(path),
  readFile: (path) => ts.sys.readFile(path),
  useCaseSensitiveFileNames: true,
  // The rules do not depend on the files, and a search for them takes long in a large repo.
  readDirectory: () => [],
};

const rulesIn = (file: string): readonly PathRule[] => {
  const { config } = ts.readConfigFile(file, (path) => ts.sys.readFile(path)) as {
    readonly config?: unknown;
  };
  const { options, projectReferences } = ts.parseJsonConfigFileContent(
    config ?? {},
    CONFIG_ONLY,
    dirname(file),
    undefined,
    file,
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- A repo with an older TypeScript can have it.
  const folder = (options['baseUrl'] ?? options['pathsBasePath']) as string | undefined;
  return [
    ...Object.entries(options.paths ?? {}).map(([pattern, targets]) => {
      const [start = '', end = ''] = pattern.split('*');
      return { folder: folder ?? dirname(file), start, end, targets };
    }),
    ...(projectReferences ?? [])
      .map((reference) => ts.resolveProjectReferencePath(reference))
      .filter((path) => path !== file && existsSync(path))
      .flatMap(rulesIn),
  ];
};

/** A plugin of Vite can read the `paths` of the tsconfig, and the config of Vite does not show them. */
export const tsconfigPathsIn = (folder: string): ((name: string) => readonly string[]) => {
  const file = join(folder, 'tsconfig.json');
  const rules = existsSync(file) ? rulesIn(file) : [];
  return (name) =>
    rules
      .filter(
        ({ start, end }) =>
          name.startsWith(start) && name.endsWith(end) && name.length >= start.length + end.length,
      )
      .flatMap(({ folder: base, start, end, targets }) =>
        targets.map((target) =>
          resolve(
            base,
            target.replace('*', () => name.slice(start.length, name.length - end.length)),
          ),
        ),
      );
};
