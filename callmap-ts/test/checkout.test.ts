import { describe, expect, it } from 'vitest';
import { commitFile, featureBranchRepo, git } from '../../test/fixture-repo.ts';
import { reviewInputOf } from './callmap-ts-run.ts';

const checkoutOf = (repo: string, ...flags: readonly string[]) =>
  reviewInputOf(repo, ...flags).checkout;

const shortOf = (repo: string, revision: string): string =>
  git(repo, 'rev-parse', '--short=7', revision);

describe('the checkout of the review input', () => {
  it('starts the range at the merge base and ends it at HEAD, in short commits', () => {
    const repo = featureBranchRepo();
    git(repo, 'checkout', '--quiet', 'main');
    commitFile(repo, 'README.md', 'after the branch point\n');
    git(repo, 'checkout', '--quiet', 'feature');
    expect(checkoutOf(repo)).toMatchObject({
      baseCommit: shortOf(repo, 'feature~1'),
      headCommit: shortOf(repo, 'HEAD'),
    });
  });

  it('names the base as the reader typed it, and starts the range at that commit', () => {
    const repo = featureBranchRepo();
    commitFile(
      repo,
      'src/money.ts',
      'export const half = (amount: number): number => amount / 2;\n',
    );
    expect(checkoutOf(repo, '--base', 'HEAD~1')).toMatchObject({
      baseName: 'HEAD~1',
      baseCommit: shortOf(repo, 'HEAD~1'),
      headCommit: shortOf(repo, 'HEAD'),
    });
  });
});
