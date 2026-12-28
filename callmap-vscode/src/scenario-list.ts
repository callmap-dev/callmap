import { EventEmitter, window } from 'vscode';
import type { Disposable } from 'vscode';
import { itemOfRow } from './scenario-items.ts';
import { rowsBelow, rowsOfRun } from './scenario-rows.ts';
import type { ReviewedFunctions, ScenarioListRow } from './scenario-rows.ts';
import type { RunState, TestRun } from './test-run.ts';

export const SCENARIO_LIST_VIEW = 'callmap.scenarios';

/** Many comparisons can end in one second, and each refresh of a view draws it again. */
const TIME_BETWEEN_REFRESHES = 200;

export interface ShownRun {
  readonly number: number;
  readonly run: TestRun;
}

export interface ScenarioList extends Disposable {
  readonly showRun: (shown: ShownRun) => void;
  readonly showMessage: (message: string) => void;
  readonly showReviewed: (reviewed: ReviewedFunctions) => void;
  /** Draws the rows and the message of the run again. */
  readonly refresh: () => void;
}

const countText = (count: number, one: string, more: string): string =>
  count === 1 ? `1 ${one}` : `${String(count)} ${more}`;

const comparisonTextOf = ({ phase, scenarios, stoppedFiles, notes }: RunState): string => {
  if (scenarios.length === 0) return ['The tests gave no scenario.', ...notes.slice(-1)].join(' ');
  const countOf = (...kinds: readonly string[]): number =>
    scenarios.filter(({ comparison }) => kinds.includes(comparison.kind)).length;
  const both = scenarios.filter(({ old, new: next }) => old !== undefined && next !== undefined);
  const compared = countOf('same', 'differs', 'problem');
  if (phase === 'ready' && compared < both.length)
    return `Compared ${String(compared)} of ${countText(both.length, 'scenario', 'scenarios')}.`;
  const [differing, problems] = [countOf('differs'), countOf('problem')];
  return [
    `Something differs in ${String(differing)} of ${countText(scenarios.length, 'scenario', 'scenarios')}.`,
    ...(problems === 0
      ? []
      : [`${countText(problems, 'scenario has', 'scenarios have')} no comparison.`]),
    ...(stoppedFiles === 0
      ? []
      : [
          `${countText(stoppedFiles, 'test file', 'test files')} did not run to the end, and the output "Callmap: tests" tells why.`,
        ]),
  ].join(' ');
};

const messageOfRun = (state: RunState): string => {
  const { phase, testFiles, problem = '', scenarios } = state;
  switch (phase) {
    case 'reading':
      return 'The play engine reads the repo.';
    case 'recording':
      return `${String(testFiles.done)} of ${countText(testFiles.all, 'test file', 'test files')}.`;
    case 'ready':
      return comparisonTextOf(state);
    case 'failed':
    case 'stopped':
      return scenarios.length === 0 ? problem : `${problem} ${comparisonTextOf(state)}`;
  }
};

export const scenarioListOf = (): ScenarioList => {
  const changed = new EventEmitter<undefined>();
  let reviewed: ReviewedFunctions = { isChanged: () => false, nameOf: (id) => id };
  let shown: ShownRun | undefined;
  let waiting: NodeJS.Timeout | undefined;

  const view = window.createTreeView<ScenarioListRow>(SCENARIO_LIST_VIEW, {
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getChildren: async (row) => {
        if (shown === undefined) return [];
        const rows =
          row === undefined
            ? rowsOfRun(shown.run.state(), shown.number, reviewed)
            : rowsBelow(row, shown.run, reviewed);
        return [...(await rows)];
      },
      getTreeItem: itemOfRow,
    },
  });

  const draw = (): void => {
    waiting = undefined;
    if (shown !== undefined) view.message = messageOfRun(shown.run.state());
    changed.fire(undefined);
  };
  const refresh = (): void => {
    waiting ??= setTimeout(draw, TIME_BETWEEN_REFRESHES);
  };

  return {
    showRun: (next) => {
      shown = next;
      draw();
    },
    showMessage: (message) => {
      shown = undefined;
      view.message = message;
      changed.fire(undefined);
    },
    showReviewed: (next) => {
      reviewed = next;
      refresh();
    },
    refresh,
    dispose: () => {
      clearTimeout(waiting);
      view.dispose();
      changed.dispose();
    },
  };
};
