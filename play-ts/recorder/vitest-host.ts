import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { withRecorder } from './repo-code.ts';
import { ANSWER_START } from './vitest-messages.ts';
import type { VitestAlias, VitestAnswer, VitestRequest } from './vitest-messages.ts';

interface TransformContainer {
  transform: (text: string, id: string, ...others: readonly unknown[]) => unknown;
}

interface ViteServer {
  readonly config: {
    readonly configFile?: string;
    readonly configFileDependencies?: readonly string[];
    readonly resolve: {
      readonly alias: readonly { readonly find: string | RegExp; readonly replacement: string }[];
    };
  };
  /** Vite 5 has one container, and each later version has one for each environment. */
  readonly pluginContainer: TransformContainer;
  readonly environments?: Readonly<
    Record<string, { readonly pluginContainer: TransformContainer }>
  >;
}

interface ProjectConfig {
  readonly name?: string;
  readonly root: string;
  readonly browser?: { readonly enabled?: boolean };
  readonly setupFiles?: string | readonly string[];
  readonly globalSetup?: string | readonly string[];
  readonly snapshotSerializers?: readonly string[];
  readonly environment?: string;
  readonly typecheck?: { enabled?: boolean };
  runner?: string;
  pool?: string;
  poolMatchGlobs?: readonly unknown[];
  includeTaskLocation?: boolean;
}

interface Project {
  readonly config: ProjectConfig;
  /** Vitest 3 gave `server` the name `vite`. */
  readonly vite?: ViteServer;
  readonly server?: ViteServer;
}

/** Vitest 1 gives a pair, and each later version an object. */
interface TestSpecification {
  readonly 0?: Project;
  readonly 1?: string;
  readonly project?: Project;
  readonly moduleId?: string;
}

type Specifications = readonly TestSpecification[];

interface Vitest {
  readonly projects: Project[];
  readonly globTestSpecifications?: () => Promise<Specifications>;
  readonly globTestSpecs?: () => Promise<Specifications>;
  readonly globTestFiles?: () => Promise<Specifications>;
  readonly standalone?: () => Promise<void>;
  readonly init?: () => Promise<void>;
  readonly runTestSpecifications?: (specifications: Specifications) => Promise<unknown>;
  readonly runFiles?: (specifications: Specifications, isWholeRun: boolean) => Promise<unknown>;
  readonly close: () => Promise<void>;
}

interface VitestModule {
  readonly createVitest: (mode: 'test', options: object) => Promise<Vitest>;
}

const CODE = /\.[cm]?[jt]sx?$/;
const GIVES_NO_CODE = /[?&](raw|url|worker|sharedworker|inline)\b/;

const OPTIONS = {
  ...{ run: true, watch: false, silent: true, ui: false, open: false, cache: false, bail: 0 },
  ...{ allowOnly: true, passWithNoTests: true, fileParallelism: false, reporters: ['default'] },
  coverage: { enabled: false },
  typecheck: { enabled: false },
};

const request = JSON.parse(process.argv[2] ?? '') as VitestRequest;

const serverOf = ({ vite, server }: Project): ViteServer => {
  const own = vite ?? server;
  if (own === undefined) throw new Error('Callmap finds no Vite server in the Vitest project.');
  return own;
};

const isInBrowser = ({ config }: Project): boolean => config.browser?.enabled === true;

const nameOf = ({ config: { name, root } }: Project): string =>
  name === undefined || name === '' ? root : name;

const projectOf = (specification: TestSpecification): Project | undefined =>
  specification[0] ?? specification.project;

const fileOf = (specification: TestSpecification): string =>
  specification.moduleId ?? specification[1] ?? '';

/** The recorder changes the code before each plugin of the repo, also in a project with a Vite config of its own. */
const addRecorder = (server: ViteServer, change: typeof withRecorder): void => {
  const containers = new Set(
    server.environments === undefined
      ? [server.pluginContainer]
      : Object.values(server.environments).map(({ pluginContainer }) => pluginContainer),
  );
  for (const container of containers) {
    const transform = container.transform.bind(container);
    container.transform = (text, id, ...others) => {
      const [path = ''] = id.split('?');
      const isCode = CODE.test(path) && !GIVES_NO_CODE.test(id);
      return transform(isCode ? change(text, path) : text, id, ...others);
    };
  }
};

const openVitest = async (): Promise<Vitest> => {
  const { vitest: path, config } = request;
  const { createVitest } = (await import(pathToFileURL(path).href)) as VitestModule;
  const vitest = await createVitest('test', {
    ...OPTIONS,
    ...(config === undefined ? {} : { config }),
  });
  return vitest;
};

/** Vitest starts a browser for each such project, so they go away before it starts. */
const takeBrowserProjects = ({ projects }: Vitest): readonly Project[] => {
  const inBrowser = projects.filter(isInBrowser);
  for (const project of inBrowser) projects.splice(projects.indexOf(project), 1);
  return inBrowser;
};

const specificationsOf = async (vitest: Vitest): Promise<Specifications> =>
  (await (vitest.globTestSpecifications?.() ??
    vitest.globTestSpecs?.() ??
    vitest.globTestFiles?.())) ?? [];

const aliasOf = ({
  find,
  replacement,
}: ViteServer['config']['resolve']['alias'][number]): VitestAlias =>
  typeof find === 'string'
    ? { find, replacement }
    : { find: { pattern: find.source, flags: find.flags }, replacement };

const filesNamedBy = (project: Project): readonly string[] => {
  const { setupFiles, globalSetup, snapshotSerializers, environment } = project.config;
  const { configFile, configFileDependencies } = serverOf(project).config;
  return [setupFiles, globalSetup, snapshotSerializers, environment, configFile]
    .flat()
    .concat(configFileDependencies ?? [])
    .filter((path) => path !== undefined);
};

const notesOf = (inBrowser: readonly Project[], specifications: Specifications): string[] => {
  const files = specifications.map(fileOf);
  const twice = [...new Set(files.filter((file, index) => files.indexOf(file) !== index))];
  return [
    ...inBrowser.map(
      (project) =>
        `The Vitest project ${nameOf(project)} runs in a browser, and the play engine does not play it.`,
    ),
    ...(twice.length === 0
      ? []
      : [
          `Vitest runs ${twice.length} test ${twice.length === 1 ? 'file' : 'files'} in more than one project. The play engine plays each one only in its first project, such as ${twice[0] ?? ''}.`,
        ]),
  ];
};

const setupOf = async (
  vitest: Vitest,
  inBrowser: readonly Project[],
): Promise<VitestAnswer<'setup'>> => {
  const { projects } = vitest;
  const runner = projects.map(({ config }) => config.runner).find((path) => path !== undefined);
  return {
    aliases: projects.flatMap((project) => serverOf(project).config.resolve.alias.map(aliasOf)),
    files: projects.flatMap(filesNamedBy),
    notes: notesOf(inBrowser, await specificationsOf(vitest)),
    ...(runner === undefined ? {} : { runner }),
  };
};

const runTestFile = async (vitest: Vitest, testFile: string): Promise<void> => {
  const { withRecorder: change } = createRequire(__filename)('./repo-code.cjs') as {
    readonly withRecorder: typeof withRecorder;
  };
  for (const project of vitest.projects) {
    addRecorder(serverOf(project), change);
    const { config } = project;
    config.runner = join(__dirname, 'vitest-runner.mjs');
    config.pool = 'forks';
    config.poolMatchGlobs = [];
    config.includeTaskLocation = true;
  }
  await (vitest.standalone?.() ?? vitest.init?.());
  const found = (await specificationsOf(vitest)).filter(
    (specification) => fileOf(specification) === testFile,
  );
  // The projects finish their search in any order, and each run must use the same project.
  const [first] = vitest.projects.flatMap((project) =>
    found.filter((specification) => projectOf(specification) === project),
  );
  if (first === undefined) throw new Error(`Vitest does not find the test file ${testFile}.`);
  await (vitest.runTestSpecifications?.([first]) ?? vitest.runFiles?.([first], true));
};

const answer = async (): Promise<void> => {
  const vitest = await openVitest();
  const inBrowser = takeBrowserProjects(vitest);
  for (const { config } of vitest.projects)
    if (config.typecheck !== undefined) config.typecheck.enabled = false;
  if (request.action === 'run') await runTestFile(vitest, request.testFile);
  else {
    const result =
      request.action === 'setup'
        ? await setupOf(vitest, inBrowser)
        : [...new Set((await specificationsOf(vitest)).map(fileOf))];
    console.log(`${ANSWER_START}${JSON.stringify(result)}`);
  }
  await vitest.close();
};

answer().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
