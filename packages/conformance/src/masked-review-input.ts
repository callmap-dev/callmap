import type { GraphDocument } from '@callmap/graph-document';
import { unpackedReviewInputOf } from '@callmap/review-input';
import type { ReviewInput, UnpackedReviewInput } from '@callmap/review-input';

const COMMIT_MASK = '<commit>';
const REPO_ROOT_MASK = '<repo root>';
const CHECKER_VERSION_MASK = '<checker version>';

const withCheckerMasked = (document: GraphDocument): GraphDocument => ({
  ...document,
  checker: { ...document.checker, version: CHECKER_VERSION_MASK },
});

export const maskedReviewInputOf = async (given: ReviewInput): Promise<UnpackedReviewInput> => {
  const input = await unpackedReviewInputOf(given);
  return {
    ...input,
    base: input.base.map(withCheckerMasked),
    branch: input.branch.map(withCheckerMasked),
    checkout: { ...input.checkout, baseCommit: COMMIT_MASK, headCommit: COMMIT_MASK },
    editor: { ...input.editor, repoRoot: REPO_ROOT_MASK },
  };
};
