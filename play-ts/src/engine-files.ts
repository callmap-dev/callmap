import { join } from 'node:path';

/** The folder that holds `dist` and the `typescript` package. The build puts this file in `dist`. */
export const ENGINE_FOLDER = join(import.meta.dirname, '..');

/**
 * Jest leaves out each frame of `node_modules` when it looks for the test file in a stack. Without
 * that it writes a new inline snapshot into the recorder.
 */
export const RECORDER_FOLDER = join('node_modules', 'callmap-recorder');

export type RecorderPart = 'guard' | 'recorder' | 'runner' | 'transform';

/** Jest and Node load these files by their path. */
export const recorderFile = (part: RecorderPart): string =>
  join(import.meta.dirname, RECORDER_FOLDER, `${part}.cjs`);
