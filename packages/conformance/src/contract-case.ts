import type { UnpackedReviewInput } from '@callmap/review-input';

export const REPO = '<repo>';
export const PAGE = '<page>';
export const COMMAND = '<command>';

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
