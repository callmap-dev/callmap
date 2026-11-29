import type { ContractCase } from './contract-case.ts';
import { THE_BASE } from './contract-cases/the-base.ts';
import { THE_COMMAND } from './contract-cases/the-command.ts';
import { THE_ERROR_MESSAGES } from './contract-cases/the-error-messages.ts';
import { THE_OUTPUT } from './contract-cases/the-output.ts';
import { THE_SCOPE } from './contract-cases/the-scope.ts';

export const CONTRACT_CASES: readonly ContractCase[] = [
  ...THE_COMMAND,
  ...THE_BASE,
  ...THE_SCOPE,
  ...THE_OUTPUT,
  ...THE_ERROR_MESSAGES,
];
