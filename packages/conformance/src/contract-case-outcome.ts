import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { UnpackedReviewInput } from '@callmap/review-input';
import { canonicalJsonOf } from './canonical-json.ts';
import { COMMAND, PAGE, REPO } from './contract-case.ts';
import type { ContractCase } from './contract-case.ts';
import { fixtureRepoAt } from './fixture-repo.ts';
import { lineDiffOf } from './line-diff.ts';
import { maskedReviewInputOfPage } from './masked-review-input.ts';

const EXPECTED_FILE = 'expected-review-input.json';

const COMMAND_NAMES: Readonly<Record<string, string>> = {
  go: 'callmap-go',
  typescript: 'callmap-ts',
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

const commandNameOf = (language: string): string => {
  const name = COMMAND_NAMES[language];
  if (name === undefined) throw new Error(`no distribution reads the language ${language}`);
  return name;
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

const argumentsOf = (args: readonly string[], work: CaseWork): readonly string[] =>
  args.map((arg) => (arg === REPO ? work.repo : arg === PAGE ? work.page : arg));

const maskedTextOf = (text: string, work: CaseWork, commandName: string): string =>
  text.replaceAll(work.page, PAGE).replaceAll(work.repo, REPO).replaceAll(commandName, COMMAND);

const textDifferenceOf = (what: string, expected: string, actual: string): readonly string[] =>
  expected === actual
    ? []
    : [`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`];

const reviewInputDifferenceOf = async (
  contractCase: ContractCase,
  fixture: string,
  work: CaseWork,
): Promise<readonly string[]> => {
  if (contractCase.reviewInput === undefined) return [];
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
    fixtureRepoAt(work.repo, fixture);
    contractCase.gitSteps(work.repo);
    const [program = '', ...programArgs] = settings.reviewCommand;
    const finished = spawnSync(program, [...programArgs, ...argumentsOf(contractCase.args, work)], {
      encoding: 'utf8',
      env: { ...process.env, XDG_CACHE_HOME: work.cacheHome },
    });
    if (finished.error !== undefined) throw finished.error;
    const commandName = commandNameOf(settings.language);
    return [
      ...textDifferenceOf('the exit code', String(contractCase.exitCode), String(finished.status)),
      ...textDifferenceOf(
        'standard output',
        contractCase.stdout,
        maskedTextOf(finished.stdout, work, commandName),
      ),
      ...textDifferenceOf(
        'standard error',
        contractCase.stderr,
        maskedTextOf(finished.stderr, work, commandName),
      ),
      ...(await reviewInputDifferenceOf(contractCase, fixture, work)),
    ];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
