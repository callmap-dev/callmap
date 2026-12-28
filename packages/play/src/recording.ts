import type { FunctionId } from '@callmap/graph-document';

/**
 * A value of a run as JSON. A field with the name `$type` names what JSON cannot hold, such as a class or a Date.
 * A field with the name `$cut` tells what the recording left out of a large value.
 */
export type Shown =
  null | boolean | number | string | readonly Shown[] | { readonly [field: string]: Shown };

export interface NamedValue {
  readonly name: string;
  readonly value: Shown;
}

export type StepOutcome = 'returned' | 'failed' | 'running';

export interface Step {
  /** It names the same step in 2 recordings of one scenario, when the calls before it are the same. */
  readonly key: string;
  readonly function: FunctionId;
  /** The line of the call, in the file that holds the call. A call from outside the repo has none. */
  readonly calledAt?: { readonly file: string; readonly line: number };
  readonly inputs: readonly NamedValue[];
  readonly outcome: StepOutcome;
  readonly result?: Shown;
  readonly error?: string;
  readonly steps: readonly Step[];
}

export interface Check {
  /** The source text of the check, such as `expect(total).toBe(3)`. */
  readonly text: string;
  readonly file: string;
  readonly line: number;
  readonly value: Shown;
  readonly failure?: string;
}

export interface Recording {
  readonly scenario: string;
  readonly steps: readonly Step[];
  readonly checks: readonly Check[];
  /** The count of the calls that the recording leaves out, because the scenario makes too many. */
  readonly leftOut: number;
  /** Each address that the guard refused, such as `tcp example.com:443`. */
  readonly refusedAddresses: readonly string[];
  /** The time of the start of the run, in milliseconds. */
  readonly playedAt: number;
  /** Why a broken scenario stopped. Only a broken scenario has it. */
  readonly problem?: string;
}
