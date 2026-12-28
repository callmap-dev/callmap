import { chmodSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';
import { RECORDER_FOLDER } from './src/engine-files.ts';

const PACKAGE = import.meta.dirname;

/** These run in the Node and in the Jest of the user, which load each one by its path. */
const RECORDER_PARTS = ['guard', 'instrument', 'recorder', 'runner', 'transform'];

const OLDEST_NODE_OF_THE_USER = 'node18';

/** The files find `typescript` in a `node_modules` folder next to `dist`, or above it. */
export const buildPlayEngine = async (dist: string): Promise<void> => {
  rmSync(dist, { recursive: true, force: true });
  await build({
    input: join(PACKAGE, 'src', 'cli.ts'),
    platform: 'node',
    external: ['typescript'],
    logLevel: 'warn',
    output: { file: join(dist, 'cli.js'), format: 'esm' },
  });
  chmodSync(join(dist, 'cli.js'), 0o755);
  for (const part of RECORDER_PARTS)
    await build({
      input: join(PACKAGE, 'recorder', `${part}.ts`),
      platform: 'node',
      external: ['typescript'],
      logLevel: 'warn',
      transform: { target: OLDEST_NODE_OF_THE_USER },
      output: { file: join(dist, RECORDER_FOLDER, `${part}.cjs`), format: 'cjs', exports: 'named' },
    });
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  await buildPlayEngine(join(PACKAGE, 'dist'));
