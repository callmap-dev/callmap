import {
  PAGE,
  PAGE_FROM_THE_CURRENT_FOLDER,
  REPO,
  REVIEW_ARGS,
  REVIEW_INPUT,
  REVIEW_INPUT_AS_IN_THE_FIXTURE,
} from '../contract-case.ts';
import type { ContractCase } from '../contract-case.ts';

export const THE_OUTPUT: readonly ContractCase[] = [
  {
    rule: 'the output: a review that passes exits with 0 and prints the absolute path of the page as one line, also for an --out path that starts at the current folder',
    gitSteps: () => undefined,
    args: ['review', REPO, '--no-open', '--out', PAGE_FROM_THE_CURRENT_FOLDER],
    exitCode: 0,
    stdout: `${PAGE}\n`,
    stderr: '',
    reviewInput: REVIEW_INPUT_AS_IN_THE_FIXTURE,
  },
  {
    rule: 'the output: --print-input prints the review input as one line of JSON, and the command writes no page',
    gitSteps: () => undefined,
    args: [...REVIEW_ARGS, '--print-input'],
    exitCode: 0,
    stdout: `${REVIEW_INPUT}\n`,
    stderr: '',
    reviewInput: REVIEW_INPUT_AS_IN_THE_FIXTURE,
  },
];
