import { spawnSync } from 'node:child_process';
import { cpSync, globSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contractCasesOf } from '../src/contract-cases.ts';
import { tempDir } from '../../../test/temp-dir.ts';

const SUITE = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const REPLAYED_REVIEW = fileURLToPath(new URL('./replayed-review.ts', import.meta.url));
const FIXTURE_REPOS = fileURLToPath(new URL('../fixture-repos', import.meta.url));
const GO_EXPECTED = join(FIXTURE_REPOS, 'go/review/expected-review-input.json');

const ALWAYS_THE_FIXTURE_REVIEW = new Set([
  'the base: the merge base of HEAD and the base branch, not the tip of the base branch',
  'the base: main comes before master',
  'the base: a change to a file outside the scope leaves the uncommitted mark off',
  'the base cache: a second review of the same base gives the same review input',
  'the base cache: an entry that is not JSON is a miss, and the review reads the base again',
  'the base cache: an entry that is not a graph document is a miss, and the review reads the base again',
  'the base cache: --no-cache writes nothing to the cache home',
  'the scope: with no --tests, a test file stays out of the scope',
  'the walk rules: the walk skips a folder named node_modules, also when git tracks its files',
  'the walk rules: the walk skips a folder named vendor, also when git tracks its files',
  'the walk rules: the walk skips a folder whose name starts with a dot, also when git tracks its files',
  'the walk rules: the Go walk skips a folder named testdata, also when git tracks its files',
  'the walk rules: the Go walk skips a folder whose name starts with _, also when git tracks its files',
  'the walk rules: the walk does not enter a folder that git ignores',
]);

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
type JsonObject = { readonly [key: string]: Json };

const runSuite = (...args: readonly string[]) =>
  spawnSync(process.execPath, [SUITE, ...args], { encoding: 'utf8' });

const runSuiteWithHome = (home: string, ...args: readonly string[]) => {
  const { XDG_CACHE_HOME: _, ...environment } = process.env;
  return spawnSync(process.execPath, [SUITE, ...args], {
    encoding: 'utf8',
    env: { ...environment, HOME: home },
  });
};

const verdictsOf = (stdout: string): readonly string[] =>
  stdout.split('\n').filter((line) => /^(ok|FAIL) /.test(line));

const BASE_CACHE_RULES = contractCasesOf('go')
  .map(({ rule }) => rule)
  .filter((rule) => rule.startsWith('the base cache: '));

const firstLineOf = (text: string): string => text.split('\n')[0] ?? '';

const jsonOf = (text: string): Json => JSON.parse(text) as Json;

const replayedReviewOf = (input: Json): readonly string[] => {
  const replayed = join(tempDir('callmap-replayed-'), 'review-input.json');
  writeFileSync(replayed, JSON.stringify(input));
  return [process.execPath, REPLAYED_REVIEW, replayed];
};

const objectAt = (value: Json | undefined): JsonObject => {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`${JSON.stringify(value)} is not an object`);
  return value as JsonObject;
};

const expectedGoInput = (): JsonObject => objectAt(jsonOf(readFileSync(GO_EXPECTED, 'utf8')));

const withKeysReversed = (value: Json): Json => {
  if (Array.isArray(value)) return value.map(withKeysReversed);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, entry]) => [key, withKeysReversed(entry)]),
  );
};

const keysInSortedOrder = (value: Json): boolean => {
  if (Array.isArray(value)) return value.every(keysInSortedOrder);
  if (typeof value !== 'object' || value === null) return true;
  const keys = Object.keys(value);
  return (
    keys.join('\n') === [...keys].sort().join('\n') && Object.values(value).every(keysInSortedOrder)
  );
};

const goDocumentWith = (document: Json | undefined, checkerVersion: string): JsonObject => {
  const graph = objectAt(document);
  return { ...graph, checker: { ...objectAt(graph['checker']), version: checkerVersion } };
};

describe('the conformance suite', () => {
  it('masks the commit hashes, the repo root and the checker version before the compare', () => {
    const expected = expectedGoInput();
    const fromAnotherMachine = {
      ...expected,
      base: [goDocumentWith((expected['base'] as readonly Json[])[0], '1.26.4')],
      branch: [goDocumentWith((expected['branch'] as readonly Json[])[0], '1.27.0')],
      checkout: { ...objectAt(expected['checkout']), baseCommit: 'a1b2c3d', headCommit: 'e4f5a6b' },
      editor: { ...objectAt(expected['editor']), repoRoot: '/home/reader/shop' },
    };
    const finished = runSuite('--language', 'go', ...replayedReviewOf(fromAnotherMachine));
    expect(firstLineOf(finished.stdout)).toBe('ok go/review');
  });

  it('compares the review input as JSON values, so the key order is not part of the contract', () => {
    const finished = runSuite(
      '--language',
      'go',
      ...replayedReviewOf(withKeysReversed(expectedGoInput())),
    );
    expect(firstLineOf(finished.stdout)).toBe('ok go/review');
  });

  it('shows a difference as a JSON diff of the review input after the masks', () => {
    const renamed = readFileSync(GO_EXPECTED, 'utf8').replace(
      '"name": "Receipt"',
      '"name": "Invoice"',
    );
    const finished = runSuite('--language', 'go', ...replayedReviewOf(jsonOf(renamed)));
    expect(finished.stdout).toContain(
      [
        'FAIL go/review',
        '--- expected',
        '+++ actual',
        '@@ line 146 of the expected file @@',
        '            "firstLine": 13,',
        '            "id": "checkout/checkout.go#Receipt",',
        '            "lastLine": 15,',
        '-           "name": "Receipt",',
        '+           "name": "Invoice",',
        '            "sourceHash": "1271c9d6fdb3a048619a33bfc3528bf6740f530afa0071292d592a0208623b52"',
        '          },',
        '          {',
      ].join('\n'),
    );
    expect(finished.status).toBe(1);
  });

  it('runs only the fixture repos of the language that --language names', () => {
    const finished = runSuite('--language', 'typescript', ...replayedReviewOf(expectedGoInput()));
    expect(firstLineOf(finished.stdout)).toBe('FAIL typescript/levels');
    expect(finished.stdout).not.toContain('go/review');
    expect(finished.stdout).not.toContain('the Go walk');
  }, 60_000);

  it('writes the expected file with its keys in sorted order on --update', () => {
    const fixtures = tempDir('callmap-fixtures-');
    cpSync(join(FIXTURE_REPOS, 'go'), join(fixtures, 'go'), { recursive: true });
    const expectedFile = join(fixtures, 'go/review/expected-review-input.json');
    writeFileSync(expectedFile, '{}\n');
    const replayed = replayedReviewOf(withKeysReversed(expectedGoInput()));

    const updated = runSuite('--language', 'go', '--fixtures', fixtures, '--update', ...replayed);
    expect(firstLineOf(updated.stdout)).toBe('updated go/review');
    expect(readFileSync(expectedFile, 'utf8')).toBe(readFileSync(GO_EXPECTED, 'utf8'));
    expect(
      firstLineOf(runSuite('--language', 'go', '--fixtures', fixtures, ...replayed).stdout),
    ).toBe('ok go/review');
  });

  it.each([
    ['no review command follows the flags', ['--language', 'go']],
    ['no --language names the language of the distribution', ['callmap-go']],
  ])('prints the usage line when %s', (_, args) => {
    const finished = runSuite(...args);
    expect(finished.stderr).toBe(
      'usage: conformance --language <language> [--fixtures <folder>] [--update] <review command>...\n',
    );
    expect(finished.status).toBe(1);
  });

  it('runs the contract cases after the fixture repos, and fails when a case fails', () => {
    const finished = runSuite('--language', 'go', ...replayedReviewOf(expectedGoInput()));
    expect(verdictsOf(finished.stdout)).toEqual([
      'ok go/review',
      ...contractCasesOf('go').map(({ rule }) =>
        ALWAYS_THE_FIXTURE_REVIEW.has(rule) ? `ok ${rule}` : `FAIL ${rule}`,
      ),
    ]);
    expect(finished.stdout).toContain(
      [
        'FAIL the base: the remote head of origin comes before main',
        'the review input:',
        '--- expected',
        '+++ actual',
        '@@ line 220 of the expected file @@',
        '    ],',
        '    "checkout": {',
        '      "baseCommit": "<commit>",',
        '-     "baseName": "origin/trunk",',
        '+     "baseName": "main",',
      ].join('\n'),
    );
    expect(finished.stdout).toContain(
      [
        'FAIL the error messages: an argument that starts with -- and is no flag',
        'the exit code: expected "1", got "0"',
        'standard output: expected "", got "<page>\\n"',
        'standard error: expected "--nope is not a flag <command> review knows\\n", got ""',
        'the page: a review that cannot run wrote a page',
      ].join('\n'),
    );
    expect(finished.stdout).toContain(
      [
        'FAIL the files of another language: the distribution reads only the files of its own language, and prints one note that names the distribution for the other language',
        'standard error: expected "<command> read only the Go files. Run callmap-ts review for the TypeScript files.\\n", got ""',
      ].join('\n'),
    );
    expect(finished.status).toBe(1);
  }, 60_000);
});

describe('the contract cases of the base cache', () => {
  it('run the review command with a cache home in a temporary folder, not in the cache home of the user', () => {
    const home = tempDir('callmap-home-');
    const finished = runSuiteWithHome(
      home,
      '--language',
      'go',
      ...replayedReviewOf(expectedGoInput()),
    );
    expect(verdictsOf(finished.stdout)).toEqual(
      expect.arrayContaining(BASE_CACHE_RULES.map((rule) => `ok ${rule}`)),
    );
    expect(readdirSync(home)).toEqual([]);
  }, 60_000);

  it('fail when the earlier review leaves no entry in the base cache', () => {
    const finished = runSuite(
      '--language',
      'go',
      ...replayedReviewOf(expectedGoInput()),
      '--no-cache',
    );
    expect(verdictsOf(finished.stdout)).toEqual(
      expect.arrayContaining([
        'FAIL the base cache: a second review of the same base gives the same review input',
        'ok the base cache: --no-cache writes nothing to the cache home',
      ]),
    );
    expect(finished.stdout).toContain(
      [
        'FAIL the base cache: an entry that is not JSON is a miss, and the review reads the base again',
        'the earlier review: expected 1 entries in the base cache, got []',
      ].join('\n'),
    );
  }, 60_000);

  it('fail when the review command writes to the base cache with --no-cache', () => {
    const finished = runSuite(
      '--language',
      'go',
      ...replayedReviewOf(expectedGoInput()),
      '--cache-also-with-no-cache',
    );
    expect(finished.stdout).toContain(
      [
        'FAIL the base cache: --no-cache writes nothing to the cache home',
        'the base cache: expected 0 entries in the base cache, got ["base.json"]',
      ].join('\n'),
    );
  }, 60_000);
});

describe('the expected files', () => {
  const expectedFiles = globSync('*/*/expected-review-input.json', { cwd: FIXTURE_REPOS }).sort();

  it('cover each fixture repo of each language', () => {
    expect(expectedFiles).toEqual([
      'go/review/expected-review-input.json',
      'typescript/levels/expected-review-input.json',
      'typescript/review/expected-review-input.json',
      'typescript/workspace/expected-review-input.json',
    ]);
  });

  it.each(expectedFiles)('%s keeps its keys in sorted order', (file) => {
    expect(keysInSortedOrder(jsonOf(readFileSync(join(FIXTURE_REPOS, file), 'utf8')))).toBe(true);
  });
});
