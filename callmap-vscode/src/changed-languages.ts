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

/** The languages of the files that the branch changed, with its uncommitted files. */
export const changedLanguagesOf = (folder: string): readonly LanguageFiles[] => {
  const root = repoRootOf(folder);
  const base = mergeBaseOf(root, defaultBranchOf(root));
  const scope = effectiveScope([], false);
  const files = [...workingTreeFilesOf(root), ...filesAtCommit(root, base)];
  const changed = [...changedFilesOf(root, base), ...uncommittedFilesOf(root)].filter((path) =>
    isInReviewScope(path, scope),
  );
  return LANGUAGE_FILES.filter((language) => language.claimsAnyOf(changed, files));
};
