import {
  changedFilesOf,
  defaultBranchOf,
  filesAtCommit,
  mergeBaseOf,
  repoRootOf,
  uncommittedFilesOf,
  workingTreeFilesOf,
} from 'callmap-ts/src/git.ts';
import { LANGUAGE_FILES } from 'callmap-ts/src/languages.ts';
import type { LanguageFiles } from 'callmap-ts/src/languages.ts';
import { isInReviewScope } from 'callmap-ts/src/review-scope.ts';
import { effectiveScope } from '@callmap/scope';

/** What the branch changed since its base, with its uncommitted files. */
export interface BranchChange {
  readonly root: string;
  /** The commit that the review compares the branch with. */
  readonly base: string;
  readonly files: readonly string[];
  /** The languages of the changed files. */
  readonly languages: readonly LanguageFiles[];
}

export const branchChangeOf = (
  folder: string,
  { withTests }: { readonly withTests: boolean },
): BranchChange => {
  const root = repoRootOf(folder);
  const base = mergeBaseOf(root, defaultBranchOf(root));
  const scope = effectiveScope([], withTests);
  const allFiles = [...workingTreeFilesOf(root), ...filesAtCommit(root, base)];
  const files = [...changedFilesOf(root, base), ...uncommittedFilesOf(root)].filter((path) =>
    isInReviewScope(path, scope),
  );
  const languages = LANGUAGE_FILES.filter((language) => language.claimsAnyOf(files, allFiles));
  return { root, base, files, languages };
};
