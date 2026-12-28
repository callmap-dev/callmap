import { effectiveScope, inScope, isFileOf, languageOf } from '@callmap/scope';
import { sourceFilesInScope, TYPESCRIPT } from 'callmap-ts/extractor/walk.ts';
import { isInReviewScope } from 'callmap-ts/src/review-scope.ts';
import type { Texts } from './repo-view.ts';

const REVIEW_SCOPE = effectiveScope([], false);
const TYPESCRIPT_FILES = languageOf(TYPESCRIPT);

export const CODE_EXTENSIONS = TYPESCRIPT_FILES.extensions;

export const isCode = (path: string): boolean =>
  isFileOf(TYPESCRIPT_FILES, path) && !/\.d\.[cm]?ts$/.test(path);

export const isTestByName = (path: string): boolean => !inScope(path, REVIEW_SCOPE);

const isReviewed = (path: string): boolean =>
  isFileOf(TYPESCRIPT_FILES, path) && isInReviewScope(path, REVIEW_SCOPE);

/** The files whose functions a graph document of this version of the code holds. */
export const reviewedFilesOf = (repo: string, texts: Texts): readonly string[] => [
  ...sourceFilesInScope(repo, REVIEW_SCOPE).filter((path) => !texts.has(path)),
  ...[...texts]
    .filter(([path, text]) => text !== undefined && isReviewed(path))
    .map(([path]) => path),
];
