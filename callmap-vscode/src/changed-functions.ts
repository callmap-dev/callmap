import type { FunctionId } from '@callmap/graph-document';
import type { FunctionMark } from '@callmap/review';
import type { LanguageReview } from './branch-review.ts';

export interface ChangedFunction {
  readonly kind: 'function';
  readonly review: LanguageReview;
  readonly id: FunctionId;
  readonly name: string;
  readonly mark: Exclude<FunctionMark, 'neighbour'>;
  readonly file: string;
  readonly line: number;
}

export interface ChangedFile {
  readonly kind: 'file';
  readonly file: string;
  readonly repoRoot: string;
  readonly functions: readonly ChangedFunction[];
}

const changedFunctionsOf = (review: LanguageReview): readonly ChangedFunction[] =>
  review.review.functions.flatMap(({ id, name, mark, file, firstLine }) =>
    mark === 'neighbour'
      ? []
      : [{ kind: 'function', review, id, name, mark, file, line: firstLine }],
  );

const functionsByFileOf = (review: LanguageReview): readonly ChangedFile[] => {
  const functions = changedFunctionsOf(review);
  return [...new Set(functions.map(({ file }) => file))].sort().map((file) => ({
    kind: 'file',
    file,
    repoRoot: review.input.editor.repoRoot,
    functions: functions
      .filter((changed) => changed.file === file)
      .sort((left, right) => left.line - right.line),
  }));
};

export const changedFunctionsByFile = (
  reviews: readonly LanguageReview[],
): readonly ChangedFile[] => reviews.flatMap(functionsByFileOf);
