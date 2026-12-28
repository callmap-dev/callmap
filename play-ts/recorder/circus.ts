/** The part of the types of jest-circus that the recorder reads. Each version of Jest from 27 has it. */

export interface CircusTest {
  readonly type: 'test';
  readonly name: string;
  readonly parent: CircusBlock;
  readonly errors: readonly unknown[];
  readonly asyncError?: { readonly stack?: string };
  mode?: 'skip' | 'only' | 'todo' | undefined | null;
  concurrent?: boolean;
}

export interface CircusBlock {
  readonly type: 'describeBlock';
  readonly name: string;
  readonly parent?: CircusBlock;
  readonly children: readonly (CircusBlock | CircusTest)[];
}

export type CircusEvent =
  | {
      readonly name:
        | 'run_start'
        | 'run_finish'
        | 'run_describe_start'
        | 'run_describe_finish'
        | 'test_fn_success'
        | 'test_fn_failure'
        | 'test_skip'
        | 'test_todo';
    }
  | { readonly name: 'hook_start'; readonly hook: { readonly type: string } }
  | { readonly name: 'test_start' | 'test_done'; readonly test: CircusTest };

export interface CircusState {
  readonly rootDescribeBlock: CircusBlock;
}

export type HandleTestEvent = (event: CircusEvent, state: CircusState) => void | Promise<void>;
