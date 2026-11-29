import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REVIEW_ARGS, REVIEW_INPUT_AS_IN_THE_FIXTURE, reviewCaseOf } from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';
import { filesIn } from '../files-in.ts';

const ONE_ENTRY = 1;

const afterAnEarlierReview = (
  rule: string,
  baseCacheSteps: (baseCache: string) => void,
): ContractCase => ({
  ...reviewCaseOf(`the base cache: ${rule}`, () => undefined, [], REVIEW_INPUT_AS_IN_THE_FIXTURE),
  earlierReview: { args: REVIEW_ARGS, baseCacheEntries: ONE_ENTRY, baseCacheSteps },
  baseCacheEntries: ONE_ENTRY,
});

const everyEntryHolds =
  (text: string) =>
  (baseCache: string): void => {
    for (const entry of filesIn(baseCache)) writeFileSync(join(baseCache, entry), text);
  };

export const THE_BASE_CACHE: readonly ContractCase[] = [
  afterAnEarlierReview(
    'a second review of the same base gives the same review input',
    () => undefined,
  ),
  afterAnEarlierReview(
    'an entry that is not JSON is a miss, and the review reads the base again',
    everyEntryHolds('{ "language": '),
  ),
  afterAnEarlierReview(
    'an entry that is not a graph document is a miss, and the review reads the base again',
    everyEntryHolds('{}'),
  ),
  {
    ...reviewCaseOf(
      'the base cache: --no-cache writes nothing to the cache home',
      () => undefined,
      ['--no-cache'],
      REVIEW_INPUT_AS_IN_THE_FIXTURE,
    ),
    baseCacheEntries: 0,
  },
];
