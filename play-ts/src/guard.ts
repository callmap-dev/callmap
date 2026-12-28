import { accessSync, constants, existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { addressOf } from '../recorder/addresses.ts';
import { GUARD_VARIABLE } from '../recorder/settings.ts';
import type { GuardSettings } from '../recorder/settings.ts';
import { runToEnd } from './child-processes.ts';
import type { Command, EndedProcess } from './child-processes.ts';
import { addressesOfThisMachineIn, openDoors, readAddress } from './doors.ts';
import { ENGINE_FOLDERS, recorderFile } from './engine-files.ts';
import { envFilesIn } from './env-files.ts';
import { isInside } from './inside.ts';

/** The texts of another version of the code. They lie over the repo in the guard, so there is no checkout. */
export interface Layer {
  readonly texts: string;
  /** A file with the paths that the version does not have. */
  readonly gone: string;
}

export interface GuardedRun {
  readonly folder: string;
  readonly args: readonly string[];
  /** Files that load in each Node process before its own code. */
  readonly preloads?: readonly string[];
  readonly layer: Layer | undefined;
  readonly variables?: Readonly<Record<string, string>>;
  readonly refusedAddresses?: string;
  readonly limitMs?: number;
}

export interface Guard {
  /** Why the system gives no guard. Then the code runs with no protection. */
  readonly problem: string | undefined;
  readonly hasDoors: boolean;
  /** Runs the Node of the user. Code of the repo runs only through it. */
  readonly runNode: (run: GuardedRun) => Promise<EndedProcess>;
  readonly remove: () => void;
}

export interface GuardRequest {
  readonly repo: string;
  readonly work: string;
  readonly node: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly allowedAddresses: readonly string[];
  readonly note: (text: string) => void;
}

const DOORS_IN_THE_GUARD = '/run/callmap';

const SYSTEM_PATH = '/usr/bin:/bin';

const REMOVE_GONE_FILES = `(PATH=${SYSTEM_PATH}; cd "$0" && xargs -0 -r rm -f -- < "$1") && shift && exec "$@"`;

/** The packages can be a link to a folder outside the repo. Vite writes there, so they get an overlay too. */
const linkedPackagesOf = (repo: string, folder: string): readonly string[] => {
  const packages = join(folder, 'node_modules');
  const real = existsSync(packages) ? realpathSync(packages) : repo;
  return [
    ...(isInside(repo, real) ? [] : [real]),
    ...(folder === repo ? [] : linkedPackagesOf(repo, dirname(folder))),
  ];
};

const wallsOf = (
  { repo, work }: GuardRequest,
  folder: string,
  emptyFile: string,
  envFiles: readonly string[],
  doors: string,
  layer: Layer | undefined,
): readonly string[] => [
  '--die-with-parent',
  '--unshare-net',
  '--unshare-pid',
  ...['--ro-bind', '/', '/'],
  ...['--dev', '/dev'],
  ...['--proc', '/proc'],
  // These 2 folders hold the sockets of services, such as the one of Docker.
  ...['--tmpfs', '/tmp'],
  ...['--tmpfs', '/run'],
  ...[...new Set(linkedPackagesOf(repo, folder))].flatMap((packages) => [
    ...['--overlay-src', packages],
    ...['--tmp-overlay', packages],
  ]),
  ...ENGINE_FOLDERS.flatMap((folder) => ['--ro-bind', folder, folder]),
  ...['--ro-bind', doors, DOORS_IN_THE_GUARD],
  ...['--overlay-src', repo],
  ...(layer === undefined ? [] : ['--overlay-src', layer.texts]),
  ...['--tmp-overlay', repo],
  ...envFiles.flatMap((path) => ['--ro-bind', emptyFile, path]),
  ...['--bind', work, work],
];

const nodeOptions = (own: string | undefined, preloads: readonly string[]): string =>
  [
    ...(own === undefined ? [] : [own]),
    ...[recorderFile('guard'), ...preloads].map((file) => `--require ${JSON.stringify(file)}`),
  ].join(' ');

const programFolders = (): readonly string[] =>
  (process.env['PATH'] ?? '').split(delimiter).filter(isAbsolute);

const guardProgram = (): string | undefined =>
  programFolders()
    .map((folder) => join(folder, 'bwrap'))
    .find((path) => {
      try {
        accessSync(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });

const environmentOf = (
  { node, environment, allowedAddresses, work }: GuardRequest,
  { variables, refusedAddresses, preloads = [] }: GuardedRun,
  doors: ReadonlyMap<string, string> | undefined,
): NodeJS.ProcessEnv => {
  const settings: GuardSettings = {
    isClosed: doors !== undefined,
    doors: Object.fromEntries(
      [...(doors ?? [])].map(([address, name]) => [address, `${DOORS_IN_THE_GUARD}/${name}`]),
    ),
    allowedAddresses: allowedAddresses
      .map(readAddress)
      .map(({ host, port }) => addressOf(host, port)),
    ...(refusedAddresses === undefined ? {} : { refusedAddresses }),
  };
  return {
    PATH: [dirname(node), ...programFolders(), SYSTEM_PATH].join(delimiter),
    HOME: doors === undefined ? work : '/tmp',
    LANG: 'C.UTF-8',
    NODE_ENV: 'test',
    ...environment,
    ...variables,
    NODE_OPTIONS: nodeOptions(environment['NODE_OPTIONS'], preloads),
    [GUARD_VARIABLE]: JSON.stringify(settings),
  };
};

/** Runs an empty program in the guard, and gives the reason when that fails. */
const problemOf = async (command: Command): Promise<string | undefined> => {
  const { code, errors } = await runToEnd(command);
  return code === 0 ? undefined : errors.trim();
};

export const openGuard = async (request: GuardRequest): Promise<Guard> => {
  const { repo, work, node, environment, allowedAddresses, note } = request;
  mkdirSync(work, { recursive: true });
  const emptyFile = join(work, 'empty');
  writeFileSync(emptyFile, '');
  const addresses = [
    ...addressesOfThisMachineIn(environment),
    ...allowedAddresses.map(readAddress),
  ];
  const doors = await openDoors(addresses, note);
  const envFiles = envFilesIn(repo);

  const guarded = (program: string, run: GuardedRun): Command => {
    const { folder, args, layer } = run;
    const removal =
      layer === undefined ? [] : ['/bin/sh', '-c', REMOVE_GONE_FILES, repo, layer.gone];
    const walls = wallsOf(request, folder, emptyFile, envFiles, doors.folder, layer);
    return {
      program,
      args: [...walls, '--chdir', folder, '--', ...removal, node, ...args],
      folder,
      environment: environmentOf(request, run, doors.names),
    };
  };
  const unguarded = (run: GuardedRun): Command => ({
    program: node,
    args: run.args,
    folder: run.folder,
    environment: environmentOf(request, run, undefined),
  });

  const program = guardProgram();
  const problem =
    program === undefined
      ? 'There is no "bwrap" on the PATH.'
      : await problemOf(guarded(program, { folder: repo, args: ['-e', ''], layer: undefined }));
  return {
    problem,
    hasDoors: addresses.length > 0,
    runNode: (run) =>
      runToEnd(
        program === undefined || problem !== undefined ? unguarded(run) : guarded(program, run),
        run.limitMs,
      ),
    remove: doors.remove,
  };
};
