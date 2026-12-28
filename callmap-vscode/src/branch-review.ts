import type { LanguageFiles } from 'callmap-ts/src/languages.ts';
import { reviewOf } from '@callmap/review';
import type { Review } from '@callmap/review';
import type { ReviewInput } from '@callmap/review-input';
import { branchChangeOf } from './changed-languages.ts';
import { engineReviewOf } from './engine.ts';
import type { Engines } from './engine.ts';

export interface LanguageReview {
  readonly language: LanguageFiles;
  readonly input: ReviewInput;
  readonly review: Review;
  readonly notes: readonly string[];
}

export interface FailedReview {
  readonly language: LanguageFiles;
  readonly message: string;
}

/** The review of each language that the branch changed. A language that fails does not stop another one. */
export interface BranchReview {
  readonly reviews: readonly LanguageReview[];
  readonly failures: readonly FailedReview[];
}

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const languageReviewOf = async (
  language: LanguageFiles,
  engines: Engines,
  folder: string,
): Promise<LanguageReview> => {
  const engine = engines[language.distribution];
  if (engine === undefined)
    throw new Error(`The extension carries no ${language.distribution} for ${language.name}.`);
  const { input, notes } = await engineReviewOf(engine, folder);
  return { language, input, review: reviewOf(input), notes };
};

export const branchReviewOf = async (folder: string, engines: Engines): Promise<BranchReview> => {
  const outcomes = await Promise.all(
    branchChangeOf(folder, { withTests: false }).languages.map((language) =>
      languageReviewOf(language, engines, folder).catch((error: unknown): FailedReview => ({
        language,
        message: messageOf(error),
      })),
    ),
  );
  return {
    reviews: outcomes.filter((outcome) => 'review' in outcome),
    failures: outcomes.filter((outcome) => 'message' in outcome),
  };
};
