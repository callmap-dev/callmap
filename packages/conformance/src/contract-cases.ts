import type { ContractCase } from './contract-case.ts';
import { THE_BASE } from './contract-cases/the-base.ts';
import { THE_BASE_CACHE } from './contract-cases/the-base-cache.ts';
import { THE_FILES_OF_ANOTHER_LANGUAGE } from './contract-cases/the-files-of-another-language.ts';
import { THE_COMMAND } from './contract-cases/the-command.ts';
import { THE_ERROR_MESSAGES } from './contract-cases/the-error-messages.ts';
import { THE_OUTPUT } from './contract-cases/the-output.ts';
import { THE_SCOPE } from './contract-cases/the-scope.ts';
import { THE_WALK_RULES } from './contract-cases/the-walk-rules.ts';

export const CONTRACT_CASES: readonly ContractCase[] = [
  ...THE_COMMAND,
  ...THE_BASE,
  ...THE_BASE_CACHE,
  ...THE_SCOPE,
  ...THE_WALK_RULES,
  ...THE_FILES_OF_ANOTHER_LANGUAGE,
  ...THE_OUTPUT,
  ...THE_ERROR_MESSAGES,
];

/** The contract cases that the distribution of the language must pass, in the order of the run. */
export const contractCasesOf = (language: string): readonly ContractCase[] =>
  CONTRACT_CASES.filter((contractCase) => (contractCase.language ?? language) === language);
