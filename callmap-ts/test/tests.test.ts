import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GraphDocument } from '@callmap/graph-document';
import { effectiveScope } from '@callmap/scope';
import type { Extractor } from '../src/extractor.ts';
import { CALLMAP_TS } from '../src/callmap-ts.ts';
import { runReview } from '../src/review-command.ts';
import { goRepo } from '../../test/fixture-repo.ts';
import { tempDir } from '../../test/temp-dir.ts';

let repo = '';

beforeAll(() => {
  repo = goRepo();
});

describe('the scope that the launcher gives each extractor', () => {
  const scopesOfRun = async (scope: readonly string[], tests: boolean) => {
    const given: (readonly string[])[] = [];
    const recording: Extractor = {
      language: 'typescript',
      dependencyFiles: [],
      options: [],
      version: () => 'recording',
      claimsAnyOf: () => true,
      extract: (_repo, extractedScope) => {
        given.push(extractedScope);
        const document: GraphDocument = {
          language: 'typescript',
          checker: { name: 'TypeScript', version: '0' },
          scope: extractedScope,
          files: [],
          functions: [],
          calls: [],
          openEnds: [],
        };
        return Promise.resolve(document);
      },
    };
    await runReview(
      {
        repo,
        base: undefined,
        scope,
        tsconfig: undefined,
        out: join(tempDir('callmap-out-'), 'review.html'),
        open: false,
        printInput: false,
        cache: false,
        editor: 'vscode',
        tests,
      },
      { ...CALLMAP_TS, extractorsFor: () => [recording] },
    );
    return given;
  };

  it('is the scope of the user with each test glob once, for the branch and for the base', async () => {
    const scope = ['web/**', '!**/*.test.*'];
    expect(await scopesOfRun(scope, false)).toEqual([
      effectiveScope(scope, false),
      effectiveScope(scope, false),
    ]);
  });

  it('is the scope of the user alone with --tests', async () => {
    expect(await scopesOfRun(['web/**'], true)).toEqual([['web/**'], ['web/**']]);
  });
});
