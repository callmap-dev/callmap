import type { FunctionId } from '@callmap/graph-document';
import { hasOtherValues } from '@callmap/play';
import type { ChangedCheck, CodeVersion, ComparedStep, Difference } from '@callmap/play';
import { messageOf } from './branch-review.ts';
import { onlyVersionOf } from './test-run.ts';
import type { RunState, ScenarioResult, TestRun } from './test-run.ts';

export type GroupName = 'differs' | 'calls' | 'changed' | 'other';

export interface GroupRow {
  readonly kind: 'group';
  readonly id: string;
  readonly name: GroupName;
  readonly scenarios: readonly ScenarioRow[];
}

export interface ScenarioRow {
  readonly kind: 'scenario';
  readonly id: string;
  readonly result: ScenarioResult;
  /** The version that has the scenario when the other one does not have it. It is absent while the tests run. */
  readonly onlyIn?: CodeVersion;
}

export interface CheckRow {
  readonly kind: 'check';
  readonly id: string;
  readonly check: ChangedCheck;
}

export interface StepRow {
  readonly kind: 'step';
  readonly id: string;
  /** The id of the row of its scenario. */
  readonly scenario: string;
  readonly name: string;
  readonly step: ComparedStep;
  /** The step is the first difference of its scenario, or the first difference is below it. */
  readonly leadsToFirst: boolean;
}

export interface DifferenceRow {
  readonly kind: 'difference';
  readonly id: string;
  readonly of: StepRow;
  readonly difference: Difference;
}

/** It stands for the differences that the list leaves out. */
export interface MoreDifferencesRow {
  readonly kind: 'more';
  readonly id: string;
  readonly of: StepRow;
  readonly count: number;
}

export interface FactRow {
  readonly kind: 'fact' | 'problem';
  readonly id: string;
  readonly text: string;
}

/** A click allows the addresses that the guard refused, and runs the tests again. */
export interface AllowRow {
  readonly kind: 'allow';
  readonly id: string;
  readonly addresses: readonly string[];
}

export interface PlayNotesRow {
  readonly kind: 'notes';
  readonly id: string;
  readonly count: number;
}

export type ScenarioListRow =
  | GroupRow
  | ScenarioRow
  | CheckRow
  | StepRow
  | DifferenceRow
  | MoreDifferencesRow
  | FactRow
  | AllowRow
  | PlayNotesRow;

/** What the list reads of the latest review. */
export interface ReviewedFunctions {
  readonly isChanged: (id: FunctionId) => boolean;
  readonly nameOf: (id: FunctionId) => string;
}

const MOST_DIFFERENCES = 30;

export const allowTextOf = (addresses: readonly string[]): string =>
  `Allow ${addresses.join(', ')} and run again`;

const GROUPS: readonly GroupName[] = ['differs', 'calls', 'changed', 'other'];

export const runsChangedCode = (
  { old, new: next }: ScenarioResult,
  { isChanged }: ReviewedFunctions,
): boolean => [old, next].some((scenario) => scenario?.functions.some(isChanged) ?? false);

const groupOf = (result: ScenarioResult, reviewed: ReviewedFunctions): GroupName => {
  const { comparison: state, old, new: next } = result;
  if (state.kind === 'differs')
    return hasOtherValues(state.comparison) || old?.outcome !== next?.outcome ? 'differs' : 'calls';
  return runsChangedCode(result, reviewed) ? 'changed' : 'other';
};

const placeOf = ({ old, new: next }: ScenarioResult): string => {
  const { file, line } = next ?? old ?? { file: '', line: 0 };
  return `${file} ${String(line).padStart(8, '0')}`;
};

const byPlace = (left: ScenarioResult, right: ScenarioResult): number => {
  const [a, b] = [placeOf(left), placeOf(right)];
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

const problemsFirst = (scenarios: readonly ScenarioResult[]): readonly ScenarioResult[] => [
  ...scenarios.filter(({ comparison }) => comparison.kind === 'problem'),
  ...scenarios.filter(({ comparison }) => comparison.kind !== 'problem'),
];

export const rowsOfRun = (
  { phase, scenarios, notes, refusedAddresses }: RunState,
  run: number,
  reviewed: ReviewedFunctions,
): readonly ScenarioListRow[] => {
  const inOrder = problemsFirst([...scenarios].sort(byPlace));
  const rowOf = (result: ScenarioResult): ScenarioRow => {
    const onlyIn = phase === 'ready' ? onlyVersionOf(result) : undefined;
    return {
      kind: 'scenario',
      id: `${String(run)} ${result.id}`,
      result,
      ...(onlyIn === undefined ? {} : { onlyIn }),
    };
  };
  const groups = GROUPS.map((name): GroupRow => ({
    kind: 'group',
    id: name,
    name,
    scenarios: inOrder.filter((result) => groupOf(result, reviewed) === name).map(rowOf),
  }));
  return [
    ...(refusedAddresses.length === 0
      ? []
      : [{ kind: 'allow', id: 'allow', addresses: refusedAddresses } as const]),
    ...groups.filter((group) => group.scenarios.length > 0),
    ...(notes.length === 0 ? [] : [{ kind: 'notes', id: 'notes', count: notes.length } as const]),
  ];
};

const isMarked = ({ mark, differsInside }: ComparedStep): boolean =>
  mark !== 'same' || differsInside;

const stepRowsOf = (
  steps: readonly ComparedStep[],
  scenario: string,
  holdsFirst: boolean,
  { nameOf }: ReviewedFunctions,
): readonly StepRow[] => {
  const first = holdsFirst ? steps.find(isMarked) : undefined;
  return steps.map((step) => ({
    kind: 'step',
    id: `${scenario} step ${step.id}`,
    scenario,
    name: nameOf(step.function),
    step,
    leadsToFirst: step === first,
  }));
};

const factRowsOf = (facts: readonly string[], scenario: string): readonly FactRow[] =>
  facts.map((text, index) => ({
    kind: 'fact',
    id: `${scenario} fact ${String(index)}`,
    text,
  }));

export const hasRowsBelow = ({ result, onlyIn }: ScenarioRow): boolean => {
  const { kind } = result.comparison;
  return onlyIn !== undefined || (kind !== 'waiting' && kind !== 'comparing');
};

const rowsBelowScenario = async (
  { id, result }: ScenarioRow,
  run: TestRun,
  reviewed: ReviewedFunctions,
): Promise<readonly ScenarioListRow[]> => {
  const { comparison: state } = result;
  const problemRow = (text: string): FactRow => ({ kind: 'problem', id: `${id} problem`, text });
  if (state.kind === 'problem') return [problemRow(state.problem)];
  if (state.kind === 'differs')
    return [
      ...factRowsOf(state.facts, id),
      ...state.comparison.checks.map((check, index): CheckRow => ({
        kind: 'check',
        id: `${id} check ${String(index)}`,
        check,
      })),
      ...stepRowsOf(state.comparison.steps, id, true, reviewed),
    ];
  try {
    const { steps, facts } = await run.plainStepsOf(result);
    return [...factRowsOf(facts, id), ...stepRowsOf(steps, id, false, reviewed)];
  } catch (error) {
    return [problemRow(messageOf(error))];
  }
};

const rowsBelowStep = (row: StepRow, reviewed: ReviewedFunctions): readonly ScenarioListRow[] => {
  const { step, id, scenario, leadsToFirst } = row;
  const { differences, mark, steps } = step;
  const left = differences.length - MOST_DIFFERENCES;
  return [
    ...differences.slice(0, MOST_DIFFERENCES).map((difference): DifferenceRow => ({
      kind: 'difference',
      id: `${id} at ${difference.path}`,
      of: row,
      difference,
    })),
    ...(left > 0 ? [{ kind: 'more', id: `${id} more`, of: row, count: left } as const] : []),
    ...stepRowsOf(steps, scenario, leadsToFirst && mark === 'same', reviewed),
  ];
};

export const rowsBelow = (
  row: ScenarioListRow,
  run: TestRun,
  reviewed: ReviewedFunctions,
): readonly ScenarioListRow[] | Promise<readonly ScenarioListRow[]> => {
  switch (row.kind) {
    case 'group':
      return row.scenarios;
    case 'scenario':
      return rowsBelowScenario(row, run, reviewed);
    case 'step':
      return rowsBelowStep(row, reviewed);
    default:
      return [];
  }
};
