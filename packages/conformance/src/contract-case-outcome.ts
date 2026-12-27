import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { reviewInputOfJson, reviewInputOfPage } from '@callmap/review-input';
import type { ReviewInput, UnpackedReviewInput } from '@callmap/review-input';
import { LANGUAGES, languageOf } from '@callmap/scope';
import type { Language } from '@callmap/scope';
import { canonicalJsonOf } from './canonical-json.ts';
import {
  ANOTHER_COMMAND,
  ANOTHER_LANGUAGE,
  COMMAND,
  LANGUAGE,
  OWN_FLAGS,
  PAGE,
  PAGE_FROM_THE_CURRENT_FOLDER,
  REPO,
  REVIEW_INPUT,
} from './contract-case.ts';
import type { ContractCase, EarlierReview, Files } from './contract-case.ts';
import { filesIn } from './files-in.ts';
import { fixtureRepoAt } from './fixture-repo.ts';
import { lineDiffOf } from './line-diff.ts';
import { maskedReviewInputOf } from './masked-review-input.ts';

const EXPECTED_FILE = 'expected-review-input.json';

interface Distribution {
  readonly command: string;
  readonly ownFlagsInUsage: string;
  /** The name of the language in the note for the files of another language. */
  readonly languageName: string;
  /** The smallest files that the walk of the distribution reads. */
  readonly filesOfTheLanguage: Files;
}

type OwnRules = Pick<Distribution, 'ownFlagsInUsage' | 'filesOfTheLanguage'>;

const OWN_RULES: Readonly<Record<string, OwnRules>> = {
  go: {
    ownFlagsInUsage: '',
    filesOfTheLanguage: {
      'go.mod': 'module example.com/another\n\ngo 1.22\n',
      'main.go': 'package main\n\nfunc main() {}\n',
    },
  },
  typescript: {
    ownFlagsInUsage: ' [--tsconfig <file>]',
    filesOfTheLanguage: { 'total.ts': 'export const total = (): number => 1;\n' },
  },
};

const distributionOfLanguage = (language: Language): Distribution => {
  const own = OWN_RULES[language.language];
  if (own === undefined)
    throw new Error(`the contract cases know no distribution of the language ${language.language}`);
  return { command: language.command, languageName: language.name, ...own };
};

export interface CaseSettings {
  readonly reviewCommand: readonly string[];
  readonly fixtures: string;
  readonly language: string;
}

interface CaseWork {
  readonly repo: string;
  readonly page: string;
  readonly cacheHome: string;
  readonly baseCache: string;
}

const distributionOf = (language: string): Distribution =>
  distributionOfLanguage(languageOf(language));

const anotherDistributionOf = (language: string): Distribution => {
  const another = LANGUAGES.find((other) => other.language !== language);
  if (another === undefined)
    throw new Error(`no distribution reads a language other than ${language}`);
  return distributionOfLanguage(another);
};

const entryCountOf = (folder: string): number => readdirSync(folder, { recursive: true }).length;

const smallestFixtureOf = (fixtures: string, language: string): string => {
  const folder = join(fixtures, language);
  const [smallest] = readdirSync(folder)
    .map((name) => join(folder, name))
    .sort((one, other) => entryCountOf(one) - entryCountOf(other) || one.localeCompare(other));
  if (smallest === undefined) throw new Error(`${folder} holds no fixture repo`);
  return smallest;
};

const fixtureReviewInputOf = (fixture: string): UnpackedReviewInput =>
  JSON.parse(readFileSync(join(fixture, EXPECTED_FILE), 'utf8')) as UnpackedReviewInput;

const PLACEHOLDER_VALUES: Readonly<Record<string, (work: CaseWork) => string>> = {
  [REPO]: (work) => work.repo,
  [PAGE]: (work) => work.page,
  [PAGE_FROM_THE_CURRENT_FOLDER]: (work) => relative(process.cwd(), work.page),
};

const argumentsOf = (args: readonly string[], work: CaseWork): readonly string[] =>
  args.map((arg) => PLACEHOLDER_VALUES[arg]?.(work) ?? arg);

const maskedTextOf = (text: string, work: CaseWork, distribution: Distribution): string =>
  text
    .replaceAll(work.page, PAGE)
    .replaceAll(work.repo, REPO)
    .replaceAll(distribution.command, COMMAND);

const ONE_JSON_LINE = /^(\{[^\n]*\})\n$/;

const printedReviewInputOf = (stdout: string): string | undefined =>
  ONE_JSON_LINE.exec(stdout)?.[1];

const maskedStdoutOf = (stdout: string, work: CaseWork, distribution: Distribution): string =>
  printedReviewInputOf(stdout) === undefined
    ? maskedTextOf(stdout, work, distribution)
    : `${REVIEW_INPUT}\n`;

const expectedTextOf = (text: string, distribution: Distribution, another: Distribution): string =>
  text
    .replaceAll(OWN_FLAGS, distribution.ownFlagsInUsage)
    .replaceAll(LANGUAGE, distribution.languageName)
    .replaceAll(ANOTHER_COMMAND, another.command)
    .replaceAll(ANOTHER_LANGUAGE, another.languageName);

const textDifferenceOf = (what: string, expected: string, actual: string): readonly string[] =>
  expected === actual
    ? []
    : [`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];

const printsReviewInput = ({ stdout }: ContractCase): boolean => stdout === `${REVIEW_INPUT}\n`;

const pageDifferenceOf = (contractCase: ContractCase, work: CaseWork): readonly string[] => {
  if (!existsSync(work.page)) return [];
  if (contractCase.exitCode !== 0) return ['the page: a review that cannot run wrote a page'];
  if (printsReviewInput(contractCase))
    return ['the page: a review that prints its review input wrote a page'];
  return [];
};

const givenReviewInputOf = (
  contractCase: ContractCase,
  stdout: string,
  work: CaseWork,
): ReviewInput | undefined => {
  if (printsReviewInput(contractCase)) {
    const json = printedReviewInputOf(stdout);
    return json === undefined ? undefined : reviewInputOfJson(json);
  }
  return existsSync(work.page) ? reviewInputOfPage(readFileSync(work.page, 'utf8')) : undefined;
};

const reviewInputDifferenceOf = async (
  contractCase: ContractCase,
  fixture: string,
  stdout: string,
  work: CaseWork,
): Promise<readonly string[]> => {
  if (contractCase.reviewInput === undefined) return [];
  const given = givenReviewInputOf(contractCase, stdout, work);
  if (given === undefined) return ['the review input: the review command gave none'];
  const expected = canonicalJsonOf(contractCase.reviewInput(fixtureReviewInputOf(fixture)));
  const actual = canonicalJsonOf(await maskedReviewInputOf(given));
  return expected === actual ? [] : [`the review input:\n${lineDiffOf(expected, actual)}`];
};

const reviewOf = (
  settings: CaseSettings,
  args: readonly string[],
  work: CaseWork,
): SpawnSyncReturns<string> => {
  const [program = '', ...programArgs] = settings.reviewCommand;
  const finished = spawnSync(program, [...programArgs, ...argumentsOf(args, work)], {
    encoding: 'utf8',
    env: { ...process.env, XDG_CACHE_HOME: work.cacheHome },
  });
  if (finished.error !== undefined) throw finished.error;
  return finished;
};

const baseCacheDifferenceOf = (
  what: string,
  expectedCount: number | undefined,
  work: CaseWork,
): readonly string[] => {
  if (expectedCount === undefined) return [];
  const files = filesIn(work.baseCache);
  return files.length === expectedCount
    ? []
    : [
        `${what}: expected ${String(expectedCount)} entries in the base cache, got ${JSON.stringify(files)}`,
      ];
};

const earlierReviewDifferenceOf = (
  settings: CaseSettings,
  earlierReview: EarlierReview | undefined,
  work: CaseWork,
): readonly string[] => {
  if (earlierReview === undefined) return [];
  const finished = reviewOf(settings, earlierReview.args, work);
  if (finished.status !== 0)
    return [
      `the earlier review: exited with ${String(finished.status)}: ${JSON.stringify(finished.stderr)}`,
    ];
  const difference = baseCacheDifferenceOf(
    'the earlier review',
    earlierReview.baseCacheEntries,
    work,
  );
  if (difference.length === 0) earlierReview.baseCacheSteps(work.baseCache);
  return difference;
};

export const contractCaseDifferenceOf = async (
  settings: CaseSettings,
  contractCase: ContractCase,
): Promise<readonly string[]> => {
  const distribution = distributionOf(settings.language);
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'callmap-contract-case-')));
  const cacheHome = join(folder, 'cache');
  const work: CaseWork = {
    repo: join(folder, 'repo'),
    page: join(folder, 'review.html'),
    cacheHome,
    baseCache: join(cacheHome, distribution.command),
  };
  try {
    const fixture = smallestFixtureOf(settings.fixtures, settings.language);
    const another = anotherDistributionOf(settings.language);
    fixtureRepoAt(work.repo, fixture);
    contractCase.gitSteps(work.repo, another.filesOfTheLanguage);
    const earlierDifference = earlierReviewDifferenceOf(settings, contractCase.earlierReview, work);
    if (earlierDifference.length > 0) return earlierDifference;
    const finished = reviewOf(settings, contractCase.args, work);
    return [
      ...textDifferenceOf('the exit code', String(contractCase.exitCode), String(finished.status)),
      ...textDifferenceOf(
        'standard output',
        expectedTextOf(contractCase.stdout, distribution, another),
        maskedStdoutOf(finished.stdout, work, distribution),
      ),
      ...textDifferenceOf(
        'standard error',
        expectedTextOf(contractCase.stderr, distribution, another),
        maskedTextOf(finished.stderr, work, distribution),
      ),
      ...pageDifferenceOf(contractCase, work),
      ...(await reviewInputDifferenceOf(contractCase, fixture, finished.stdout, work)),
      ...baseCacheDifferenceOf('the base cache', contractCase.baseCacheEntries, work),
    ];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
