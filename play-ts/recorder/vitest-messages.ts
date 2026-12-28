/** What the engine asks the program that opens the Vitest of the repo. */
export type VitestRequest = {
  /** The file of `vitest/node` in the packages of the repo. */
  readonly vitest: string;
  readonly config?: string;
} & (
  | { readonly action: 'setup' | 'list' }
  | { readonly action: 'run'; /** The full path. */ readonly testFile: string }
);

export interface VitestAlias {
  readonly find: string | { readonly pattern: string; readonly flags: string };
  readonly replacement: string;
}

interface VitestSetupAnswer {
  readonly aliases: readonly VitestAlias[];
  /** The full paths and the packages that the config names. */
  readonly files: readonly string[];
  readonly notes: readonly string[];
  /** The test runner that the config chooses. */
  readonly runner?: string;
}

export type VitestAnswer<Action extends 'setup' | 'list'> = Action extends 'setup'
  ? VitestSetupAnswer
  : readonly string[];

/** The config of the repo can print too, so the answer has a start of its own. */
export const ANSWER_START = 'callmap-answer:';
