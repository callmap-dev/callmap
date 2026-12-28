import type { CircusBlock, CircusTest } from './circus.ts';
import { placesIn } from './places.ts';
import type { FoundTest } from './scenario-names.ts';

const testsIn = (block: CircusBlock): readonly CircusTest[] =>
  block.children.flatMap((child) => (child.type === 'test' ? [child] : testsIn(child)));

/** The outermost block is the one that Jest puts around the file, so it gives no name. */
const blocksAround = ({ name, parent }: CircusBlock): readonly string[] =>
  parent === undefined ? [] : [...blocksAround(parent), name];

const lineIn = (file: string, { asyncError }: CircusTest): number =>
  placesIn(asyncError?.stack ?? '').find((place) => place?.file === file)?.line ?? 1;

export const circusTestsIn = (file: string, root: CircusBlock): readonly FoundTest<CircusTest>[] =>
  testsIn(root).map((test) => ({
    test,
    blocks: blocksAround(test.parent),
    line: lineIn(file, test),
  }));
