import type { UnpackedReviewInput } from '@callmap/review-input';
import { REPO, REVIEW_ARGS, reviewCaseOf } from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';
import { git } from '../fixture-repo.ts';

const REVIEWED = 'reviewed';

const tagOnMainWithTheTreeOfTheBranch = (repo: string): void => {
  git(repo, 'checkout', '--quiet', 'main');
  git(repo, 'read-tree', '-u', '--reset', 'feature');
  git(repo, 'commit', '--quiet', '--message', 'main takes the tree of the branch');
  git(repo, 'tag', REVIEWED);
  git(repo, 'checkout', '--quiet', 'feature');
};

const withTheBranchAsTheBase = (input: UnpackedReviewInput): UnpackedReviewInput => ({
  ...input,
  base: input.branch,
  sources: { ...input.sources, base: {} },
  checkout: { ...input.checkout, baseName: REVIEWED },
});

export const THE_COMMAND: readonly ContractCase[] = [
  reviewCaseOf(
    'the command: --base names the base commit itself, not a merge base, and names the base as the reader typed it',
    tagOnMainWithTheTreeOfTheBranch,
    ['--base', REVIEWED],
    withTheBranchAsTheBase,
  ),
  {
    rule: 'the command: --base with a name that git does not know fails the review',
    gitSteps: () => undefined,
    args: [...REVIEW_ARGS, '--base', 'no-such-commit'],
    exitCode: 1,
    stdout: '',
    stderr: `the base 'no-such-commit' is not a commit in ${REPO}\n`,
  },
];
