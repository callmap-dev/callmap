import type { UnpackedReviewInput } from '@callmap/review-input';

export const REPO = '<repo>';
export const PAGE = '<page>';
export const COMMAND = '<command>';
export const OWN_FLAGS = '<own flags>';
export const PAGE_FROM_THE_CURRENT_FOLDER = '<page from the current folder>';

export interface ContractCase {
  readonly rule: string;
  readonly gitSteps: (repo: string) => void;
  readonly args: readonly string[];
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly reviewInput?: (fixtureReviewInput: UnpackedReviewInput) => UnpackedReviewInput;
}

export const REVIEW_ARGS: readonly string[] = ['review', REPO, '--no-open', '--out', PAGE];

export const REVIEW_INPUT_AS_IN_THE_FIXTURE = (input: UnpackedReviewInput): UnpackedReviewInput =>
  input;

export const withUncommittedMark = (input: UnpackedReviewInput): UnpackedReviewInput => ({
  ...input,
  checkout: { ...input.checkout, uncommitted: true },
});

export const reviewCaseOf = (
  rule: string,
  gitSteps: (repo: string) => void,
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
