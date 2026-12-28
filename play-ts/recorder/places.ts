import { existsSync } from 'node:fs';
import { recorderSettings } from './settings.ts';

export interface Place {
  readonly file: string;
  readonly line: number;
}

const { repo } = recorderSettings();
const FRAME = /(?:\(|at (?:async )?|file:\/\/)(\/[^():]+):(\d+):\d+\)?$/;

const isThere = new Map<string, boolean>();

/** The source map of a package can lead to a path in the repo where there is no file. */
const existsInRepo = (path: string): boolean => {
  const known = isThere.get(path);
  if (known !== undefined) return known;
  const found = existsSync(path);
  isThere.set(path, found);
  return found;
};

/** The place of each frame, from the inside out. A frame that is not code of the repo has none. */
export const placesIn = (stack: string): readonly (Place | undefined)[] =>
  stack.split('\n').flatMap((line) => {
    const found = FRAME.exec(line);
    if (found === null) return [];
    const [, path = '', number] = found;
    const isOfRepo =
      path.startsWith(`${repo}/`) && !path.includes('/node_modules/') && existsInRepo(path);
    return [isOfRepo ? { file: path.slice(repo.length + 1), line: Number(number) } : undefined];
  });

const FRAMES_TO_THE_CALLER = 10;

/** The first frame of the repo is the traced function, and the frame after it is the code that called it. */
export const placeOfCaller = (): Place | undefined => {
  const before = Error.stackTraceLimit;
  Error.stackTraceLimit = FRAMES_TO_THE_CALLER;
  const places = placesIn(new Error().stack ?? '');
  Error.stackTraceLimit = before;
  return places[places.findIndex((place) => place !== undefined) + 1];
};
