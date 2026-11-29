import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import type { UnpackedReviewInput } from '@callmap/review-input';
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
} from './contract-case.ts';
import type { ContractCase, Files } from './contract-case.ts';
import { fixtureRepoAt } from './fixture-repo.ts';
import { lineDiffOf } from './line-diff.ts';
import { maskedReviewInputOfPage } from './masked-review-input.ts';

const EXPECTED_FILE = 'expected-review-input.json';

interface Distribution {
  readonly command: string;
  readonly ownFlagsInUsage: string;
  /** The name of the language in the note for the files of another language. */
  readonly languageName: string;
  /** The smallest files that the walk of the distribution reads. */
  readonly filesOfTheLanguage: Files;
}

const DISTRIBUTIONS: Readonly<Record<string, Distribution>> = {
  go: {
    command: 'callmap-go',
    ownFlagsInUsage: '',
    languageName: 'Go',
    filesOfTheLanguage: {
      'go.mod': 'module example.com/another\n\ngo 1.22\n',
      'main.go': 'package main\n\nfunc main() {}\n',
    },
  },
  typescript: {
    command: 'callmap-ts',
    ownFlagsInUsage: ' [--tsconfig <file>]',
    languageName: 'TypeScript',
    filesOfTheLanguage: { 'total.ts': 'export const total = (): number => 1;\n' },
  },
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
}

const distributionOf = (language: string): Distribution => {
  const distribution = DISTRIBUTIONS[language];
  if (distribution === undefined) throw new Error(`no distribution reads the language ${language}`);
  return distribution;
};

const anotherDistributionOf = (language: string): Distribution => {
  const [another] = Object.entries(DISTRIBUTIONS)
    .filter(([other]) => other !== language)
    .map(([, distribution]) => distribution);
  if (another === undefined)
    throw new Error(`no distribution reads a language other than ${language}`);
  return another;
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

const pageDifferenceOf = (contractCase: ContractCase, work: CaseWork): readonly string[] =>
  contractCase.exitCode !== 0 && existsSync(work.page)
    ? ['the page: a review that cannot run wrote a page']
    : [];

const reviewInputDifferenceOf = async (
  contractCase: ContractCase,
  fixture: string,
  work: CaseWork,
): Promise<readonly string[]> => {
  if (contractCase.reviewInput === undefined) return pageDifferenceOf(contractCase, work);
  if (!existsSync(work.page)) return ['the review input: the review command wrote no page'];
  const expected = canonicalJsonOf(contractCase.reviewInput(fixtureReviewInputOf(fixture)));
  const actual = canonicalJsonOf(await maskedReviewInputOfPage(readFileSync(work.page, 'utf8')));
  return expected === actual ? [] : [`the review input:\n${lineDiffOf(expected, actual)}`];
};

export const contractCaseDifferenceOf = async (
  settings: CaseSettings,
  contractCase: ContractCase,
): Promise<readonly string[]> => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'callmap-contract-case-')));
  const work: CaseWork = {
    repo: join(folder, 'repo'),
    page: join(folder, 'review.html'),
    cacheHome: join(folder, 'cache'),
  };
  try {
    const fixture = smallestFixtureOf(settings.fixtures, settings.language);
    const distribution = distributionOf(settings.language);
    const another = anotherDistributionOf(settings.language);
    fixtureRepoAt(work.repo, fixture);
    contractCase.gitSteps(work.repo, another.filesOfTheLanguage);
    const [program = '', ...programArgs] = settings.reviewCommand;
    const finished = spawnSync(program, [...programArgs, ...argumentsOf(contractCase.args, work)], {
      encoding: 'utf8',
      env: { ...process.env, XDG_CACHE_HOME: work.cacheHome },
    });
    if (finished.error !== undefined) throw finished.error;
    return [
      ...textDifferenceOf('the exit code', String(contractCase.exitCode), String(finished.status)),
      ...textDifferenceOf(
        'standard output',
        expectedTextOf(contractCase.stdout, distribution, another),
        maskedTextOf(finished.stdout, work, distribution),
      ),
      ...textDifferenceOf(
        'standard error',
        expectedTextOf(contractCase.stderr, distribution, another),
        maskedTextOf(finished.stderr, work, distribution),
      ),
      ...(await reviewInputDifferenceOf(contractCase, fixture, work)),
    ];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
