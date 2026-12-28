import { ThemeColor, ThemeIcon, TreeItem, TreeItemCollapsibleState } from 'vscode';
import type { ChangedCheck, CodeVersion, ComparedStep, Difference, Scenario } from '@callmap/play';
import { allowTextOf, hasRowsBelow } from './scenario-rows.ts';
import type {
  AllowRow,
  CheckRow,
  DifferenceRow,
  FactRow,
  GroupName,
  GroupRow,
  MoreDifferencesRow,
  PlayNotesRow,
  ScenarioListRow,
  ScenarioRow,
  StepRow,
} from './scenario-rows.ts';
import { firstLineOf, shortText } from './value-text.ts';

const iconOf = (icon: string, colour: string): ThemeIcon =>
  new ThemeIcon(icon, new ThemeColor(colour));

const PROBLEM_ICON = iconOf('warning', 'problemsWarningIcon.foreground');

const OUTCOME_ICONS: Readonly<Record<Scenario['outcome'], ThemeIcon>> = {
  passed: iconOf('testing-passed-icon', 'testing.iconPassed'),
  failed: iconOf('testing-failed-icon', 'testing.iconFailed'),
  broken: iconOf('testing-error-icon', 'testing.iconErrored'),
};

const DIFFERS_ICON = iconOf('diff-modified', 'gitDecoration.modifiedResourceForeground');

const MARK_ICONS: Readonly<Record<ComparedStep['mark'], ThemeIcon>> = {
  same: new ThemeIcon('symbol-function'),
  differs: DIFFERS_ICON,
  'only-new': iconOf('diff-added', 'gitDecoration.addedResourceForeground'),
  'only-old': iconOf('diff-removed', 'gitDecoration.deletedResourceForeground'),
};

const INSIDE_ICON = iconOf('symbol-function', 'gitDecoration.modifiedResourceForeground');

const GROUP_LABELS: Readonly<Record<GroupName, string>> = {
  differs: 'Something differs',
  calls: 'Only the calls differ',
  changed: 'Runs changed code',
  other: 'Other',
};

const { None, Collapsed, Expanded } = TreeItemCollapsibleState;

const groupItemOf = ({ id, name, scenarios }: GroupRow): TreeItem => {
  const item = new TreeItem(GROUP_LABELS[name], name === 'other' ? Collapsed : Expanded);
  item.id = id;
  item.description = String(scenarios.length);
  return item;
};

const OTHER_VERSION: Readonly<Record<CodeVersion, CodeVersion>> = { old: 'new', new: 'old' };

const waitTextOf = ({ old, new: next }: ScenarioRow['result']): string => {
  if (old !== undefined && next !== undefined) return 'waits for the comparison';
  return `waits for the ${OTHER_VERSION[old === undefined ? 'new' : 'old']} code`;
};

const differenceTextOf = ({ old, new: next }: ScenarioRow['result']): string =>
  old === undefined || next === undefined || old.outcome === next.outcome
    ? 'differs'
    : `${old.outcome} in the old code, ${next.outcome} in the new code`;

const stateTextOf = ({ result, onlyIn }: ScenarioRow): string => {
  const { comparison } = result;
  switch (comparison.kind) {
    case 'waiting':
      return onlyIn === undefined ? waitTextOf(result) : `only in the ${onlyIn} code`;
    case 'comparing':
      return 'comparing';
    case 'same':
      return comparison.facts.length === 0
        ? 'no difference'
        : 'no difference in what the run recorded';
    case 'differs':
      return differenceTextOf(result);
    case 'problem':
      return `not compared: ${firstLineOf(comparison.problem)}`;
  }
};

const scenarioItemOf = (row: ScenarioRow): TreeItem => {
  const { result, id } = row;
  const scenario = result.new ?? result.old;
  const path = scenario?.path ?? [result.id];
  const state = stateTextOf(row);
  const item = new TreeItem(path.at(-1) ?? result.id, hasRowsBelow(row) ? Collapsed : None);
  item.id = id;
  item.description = state;
  item.iconPath =
    result.comparison.kind === 'problem' || scenario === undefined
      ? PROBLEM_ICON
      : OUTCOME_ICONS[scenario.outcome];
  item.tooltip = [
    path.join(', '),
    ...(scenario === undefined ? [] : [`${scenario.file}:${String(scenario.line)}`]),
    ...(result.old === undefined ? [] : [`The old code: ${result.old.outcome}`]),
    ...(result.new === undefined ? [] : [`The new code: ${result.new.outcome}`]),
    state,
  ].join('\n');
  item.accessibilityInformation = {
    label: [path.join(', '), scenario?.outcome, state].filter(Boolean).join(', '),
  };
  return item;
};

const checkTextOf = ({ new: next }: ChangedCheck): string =>
  next?.failure === undefined ? 'fails only in the old code' : 'fails only in the new code';

const checkItemOf = ({ id, check }: CheckRow): TreeItem => {
  const shown = check.new ?? check.old;
  const failure = check.new?.failure ?? check.old?.failure ?? '';
  const item = new TreeItem(shown?.text ?? '');
  item.id = id;
  item.description = checkTextOf(check);
  item.iconPath = check.new?.failure === undefined ? OUTCOME_ICONS.passed : OUTCOME_ICONS.failed;
  item.tooltip = [failure, `${shown?.file ?? ''}:${String(shown?.line ?? '')}`].join('\n');
  return item;
};

const MARK_TEXTS: Readonly<Record<ComparedStep['mark'], string>> = {
  same: '',
  differs: 'differs',
  'only-new': 'only in the new code',
  'only-old': 'only in the old code',
};

const markTextOf = ({ mark, differsInside }: ComparedStep): string => {
  if (mark !== 'same') return MARK_TEXTS[mark];
  return differsInside ? 'something inside differs' : '';
};

const endTextOf = ({ old, new: next }: ComparedStep): string => {
  const step = next ?? old;
  if (step === undefined) return '';
  if (step.outcome === 'failed') return `failed: ${firstLineOf(step.error ?? 'no message')}`;
  if (step.outcome === 'running') return 'did not end';
  return step.result === undefined ? '' : shortText(step.result);
};

const inputsTextOf = (step: ComparedStep): string => {
  const { inputs } = step.new ?? step.old ?? { inputs: [] };
  return inputs.map(({ name, value }) => `${name}: ${shortText(value)}`).join('\n');
};

const stepStateOf = ({ step, leadsToFirst }: StepRow): TreeItemCollapsibleState => {
  if (step.steps.length === 0 && step.differences.length === 0) return None;
  return leadsToFirst && step.mark !== 'only-new' && step.mark !== 'only-old'
    ? Expanded
    : Collapsed;
};

const stepItemOf = (row: StepRow): TreeItem => {
  const { id, name, step } = row;
  const [mark, end] = [markTextOf(step), endTextOf(step)];
  const item = new TreeItem(name, stepStateOf(row));
  item.id = id;
  item.description = [end, mark === '' ? '' : `(${mark})`].filter(Boolean).join(' ');
  item.iconPath = step.mark === 'same' && step.differsInside ? INSIDE_ICON : MARK_ICONS[step.mark];
  item.tooltip = [step.function, inputsTextOf(step), end, mark].filter(Boolean).join('\n');
  item.accessibilityInformation = { label: [name, end, mark].filter(Boolean).join(', ') };
  item.command = { command: 'callmap.showStep', title: 'Show the function', arguments: [row] };
  return item;
};

const textOfDifference = ({ path, old, new: next }: Difference): string =>
  `${path}: ${shortText(old)} → ${shortText(next)}`;

const compareCommandOf = (row: StepRow): NonNullable<TreeItem['command']> => ({
  command: 'callmap.compareStep',
  title: 'Compare the old and the new values',
  arguments: [row],
});

const differenceItemOf = ({ id, of: row, difference }: DifferenceRow): TreeItem => {
  const item = new TreeItem(textOfDifference(difference));
  item.id = id;
  item.iconPath = new ThemeIcon('diff');
  item.command = compareCommandOf(row);
  return item;
};

const moreItemOf = ({ id, of: row, count }: MoreDifferencesRow): TreeItem => {
  const item = new TreeItem(
    count === 1 ? '1 more difference' : `${String(count)} more differences`,
  );
  item.id = id;
  item.iconPath = new ThemeIcon('ellipsis');
  item.command = compareCommandOf(row);
  return item;
};

const factItemOf = ({ kind, id, text }: FactRow): TreeItem => {
  const item = new TreeItem(firstLineOf(text));
  item.id = id;
  item.iconPath = kind === 'problem' ? PROBLEM_ICON : new ThemeIcon('info');
  item.tooltip = text;
  return item;
};

const allowItemOf = ({ id, addresses }: AllowRow): TreeItem => {
  const title = allowTextOf(addresses);
  const item = new TreeItem(title);
  item.id = id;
  item.iconPath = new ThemeIcon('unlock');
  item.tooltip =
    'Save the address in the setting callmap.play.allowedAddresses, and run the tests again';
  item.command = { command: 'callmap.allowAddresses', title };
  return item;
};

const notesItemOf = ({ id, count }: PlayNotesRow): TreeItem => {
  const item = new TreeItem(count === 1 ? '1 note' : `${String(count)} notes`);
  item.id = id;
  item.iconPath = new ThemeIcon('info');
  item.tooltip = 'Show the notes of the tests';
  item.command = { command: 'callmap.showPlayNotes', title: 'Show the notes of the tests' };
  return item;
};

export const itemOfRow = (row: ScenarioListRow): TreeItem => {
  switch (row.kind) {
    case 'group':
      return groupItemOf(row);
    case 'scenario':
      return scenarioItemOf(row);
    case 'check':
      return checkItemOf(row);
    case 'step':
      return stepItemOf(row);
    case 'difference':
      return differenceItemOf(row);
    case 'more':
      return moreItemOf(row);
    case 'fact':
    case 'problem':
      return factItemOf(row);
    case 'allow':
      return allowItemOf(row);
    case 'notes':
      return notesItemOf(row);
  }
};
