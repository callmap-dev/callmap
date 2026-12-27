import { inScope, isSkippedDirectory } from '@callmap/scope';

const inSkippedDirectory = (path: string): boolean =>
  path.split('/').slice(0, -1).some(isSkippedDirectory);

export const isInReviewScope = (path: string, scope: readonly string[]): boolean =>
  !inSkippedDirectory(path) && inScope(path, scope);
