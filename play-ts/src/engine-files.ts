import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** The folders that the recorder loads its code from: the one that holds `dist`, and the `typescript` package, which can be outside it. */
export const ENGINE_FOLDERS: readonly string[] = [
  join(import.meta.dirname, '..'),
  dirname(createRequire(import.meta.url).resolve('typescript/package.json')),
];

/**
 * Jest and Vitest leave out each frame of `node_modules` when they look for the test file in a stack. Without
 * that they write a new inline snapshot into the recorder.
 */
export const RECORDER_FOLDER = join('node_modules', 'callmap-recorder');

export type RecorderPart =
  'guard' | 'idle-recorder' | 'recorder' | 'runner' | 'transform' | 'vitest-host';

/** Jest, Vitest and Node load these files by their path. */
export const recorderFile = (part: RecorderPart): string =>
  join(import.meta.dirname, RECORDER_FOLDER, `${part}.cjs`);
