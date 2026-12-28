import { createHash } from 'node:crypto';
import type { Scenario } from '@callmap/play';
import type { CircusBlock, CircusTest } from './circus.ts';
import { placesIn } from './places.ts';

export type ScenarioName = Pick<Scenario, 'id' | 'path' | 'file' | 'line'>;

const testsIn = (block: CircusBlock): readonly CircusTest[] =>
  block.children.flatMap((child) => (child.type === 'test' ? [child] : testsIn(child)));

/** The outermost block is the one that Jest puts around the file, so it gives no name. */
const blocksAround = ({ name, parent }: CircusBlock): readonly string[] =>
  parent === undefined ? [] : [...blocksAround(parent), name];

const lineIn = (file: string, { asyncError }: CircusTest): number =>
  placesIn(asyncError?.stack ?? '').find((place) => place?.file === file)?.line ?? 1;

const idOf = (file: string, path: readonly string[]): string =>
  createHash('sha1')
    .update(JSON.stringify([file, ...path]))
    .digest('hex')
    .slice(0, 16);

/** 2 tests can have the same names, and then the second one gets a number. */
export const scenarioNamesIn = (
  file: string,
  root: CircusBlock,
): ReadonlyMap<CircusTest, ScenarioName> => {
  const counts = new Map<string, number>();
  return new Map(
    testsIn(root).map((test) => {
      const names = [...blocksAround(test.parent), test.name];
      const key = JSON.stringify(names);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      const path = count === 1 ? names : [...names.slice(0, -1), `${test.name} (${count})`];
      return [test, { id: idOf(file, path), path, file, line: lineIn(file, test) }];
    }),
  );
};
