import type { GraphDocument } from '@callmap/graph-document';
import type { UnpackedReviewInput } from '@callmap/review-input';

export const REPO = '<repo>';
export const PAGE = '<page>';
/** The line on standard output of a review with `--print-input`, in place of the JSON. */
export const REVIEW_INPUT = '<review input>';
export const COMMAND = '<command>';
export const OWN_FLAGS = '<own flags>';
export const PAGE_FROM_THE_CURRENT_FOLDER = '<page from the current folder>';
export const LANGUAGE = '<language>';
export const ANOTHER_COMMAND = '<another command>';
export const ANOTHER_LANGUAGE = '<another language>';

/** The files of a repo by their repo-relative paths, with their texts. */
export type Files = Readonly<Record<string, string>>;

/** A review of the same repo with the same cache home, before the review of the case. */
export interface EarlierReview {
  readonly args: readonly string[];
  readonly baseCacheEntries: number;
  /** The steps get the folder of the base cache of the distribution in the cache home. */
  readonly baseCacheSteps: (baseCache: string) => void;
}

export interface ContractCase {
  readonly rule: string;
  /** The one language whose distribution has the rule. With no language, every distribution has it. */
  readonly language?: string;
  /** The steps get files that hold the language of another distribution, for the cases that need them. */
  readonly gitSteps: (repo: string, filesOfAnotherLanguage: Files) => void;
  readonly earlierReview?: EarlierReview;
  readonly args: readonly string[];
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly reviewInput?: (fixtureReviewInput: UnpackedReviewInput) => UnpackedReviewInput;
  /** The count of files in the base cache of the distribution after the review of the case. */
  readonly baseCacheEntries?: number;
}

export const REVIEW_ARGS: readonly string[] = ['review', REPO, '--no-open', '--out', PAGE];

export const REVIEW_INPUT_AS_IN_THE_FIXTURE = (input: UnpackedReviewInput): UnpackedReviewInput =>
  input;

export const withUncommittedMark = (input: UnpackedReviewInput): UnpackedReviewInput => ({
  ...input,
  checkout: { ...input.checkout, uncommitted: true },
});

export const withNoFileOfTheLanguage = (input: UnpackedReviewInput): UnpackedReviewInput => ({
  ...input,
  base: [],
  branch: [],
  sources: { base: {}, branch: {} },
});

export const withEachScope =
  (scopeOf: (fixtureScope: readonly string[]) => readonly string[]) =>
  (input: UnpackedReviewInput): UnpackedReviewInput => {
    const withScope = (document: GraphDocument): GraphDocument => ({
      ...document,
      scope: scopeOf(document.scope),
    });
    return { ...input, base: input.base.map(withScope), branch: input.branch.map(withScope) };
  };

export const withUserScope = (userScope: readonly string[]) =>
  withEachScope((testGlobs) => [
    ...userScope,
    ...testGlobs.filter((glob) => !userScope.includes(glob)),
  ]);

export const reviewCaseOf = (
  rule: string,
  gitSteps: (repo: string, filesOfAnotherLanguage: Files) => void,
  flags: readonly string[],
  reviewInput: (input: UnpackedReviewInput) => UnpackedReviewInput,
): ContractCase => ({
  rule,
  gitSteps,
  args: [...REVIEW_ARGS, ...flags],
  exitCode: 0,
  stdout: `${PAGE}\n`,
  stderr: '',
  reviewInput,
});
