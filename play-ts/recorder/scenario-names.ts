import { createHash } from 'node:crypto';
import type { Scenario } from '@callmap/play';

export type ScenarioName = Pick<Scenario, 'id' | 'path' | 'file' | 'line'>;

export interface FoundTest<Test> {
  readonly test: Test;
  /** The names of the blocks around the test, the outermost first. */
  readonly blocks: readonly string[];
  readonly line: number;
}

const idOf = (file: string, path: readonly string[]): string =>
  createHash('sha1')
    .update(JSON.stringify([file, ...path]))
    .digest('hex')
    .slice(0, 16);

/** 2 tests can have the same names, and then the second one gets a number. */
export const scenarioNamesOf = <Test extends { readonly name: string }>(
  file: string,
  tests: readonly FoundTest<Test>[],
): ReadonlyMap<Test, ScenarioName> => {
  const counts = new Map<string, number>();
  return new Map(
    tests.map(({ test, blocks, line }) => {
      const names = [...blocks, test.name];
      const key = JSON.stringify(names);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      const path = count === 1 ? names : [...blocks, `${test.name} (${count})`];
      return [test, { id: idOf(file, path), path, file, line }];
    }),
  );
};
