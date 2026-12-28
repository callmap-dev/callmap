/** The part of the types of Vitest that the recorder reads. Each version of Vitest from 1.6 has it. */

import type { FoundTest } from './scenario-names.ts';

interface TaskResult {
  readonly state?: string;
  readonly errors?: readonly unknown[];
}

interface Task {
  readonly name: string;
  readonly location?: { readonly line: number };
  readonly result?: TaskResult;
  mode: string;
  concurrent?: boolean;
  shuffle?: boolean;
}

export interface VitestTest extends Task {
  /** Vitest 1 and 2 give a test of another package the type `custom`. */
  readonly type: 'test' | 'custom';
}

/** A test file is a block too. */
export interface VitestBlock extends Task {
  readonly type: 'suite';
  readonly tasks: readonly (VitestTest | VitestBlock)[];
}

export interface PlacedTest extends FoundTest<VitestTest> {
  /** The blocks around the test, the innermost first. The last one is the file. */
  readonly around: readonly VitestBlock[];
}

export interface VitestRunner {
  readonly config: {
    readonly sequence: { shuffle?: unknown; concurrent?: boolean };
  };
  onCollected?(files: readonly VitestBlock[]): unknown;
  onBeforeRunSuite?(block: VitestBlock): unknown;
  onAfterRunSuite?(block: VitestBlock): unknown;
  onBeforeRunTask?(test: VitestTest): unknown;
  onBeforeTryTask?(test: VitestTest, tries: { retry: number; repeats: number }): unknown;
  runTask?(test: VitestTest): unknown;
  onAfterRunTask?(test: VitestTest): unknown;
  onAfterRunFiles?(files: readonly VitestBlock[]): unknown;
}

export const isSetToRun = ({ mode }: Task): boolean => mode === 'run' || mode === 'queued';

export const blocksIn = (block: VitestBlock): readonly VitestBlock[] => [
  block,
  ...block.tasks.flatMap((task) => (task.type === 'suite' ? blocksIn(task) : [])),
];

export const placedTestsIn = (
  block: VitestBlock,
  outer: readonly VitestBlock[] = [],
): readonly PlacedTest[] => {
  const around = [block, ...outer];
  return block.tasks.flatMap((task) =>
    task.type === 'suite'
      ? placedTestsIn(task, around)
      : [
          {
            test: task,
            around,
            blocks: around
              .slice(0, -1)
              .map(({ name }) => name)
              .reverse(),
            line: task.location?.line ?? 1,
          },
        ],
  );
};
