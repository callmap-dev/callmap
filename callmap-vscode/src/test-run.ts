import { comparisonOf, comparisonWithoutNoiseOf, hasDifference } from '@callmap/play';
import type {
  CodeVersion,
  ComparedStep,
  Comparison,
  NoteMessage,
  Recording,
  Scenario,
  ScenariosMessage,
  StateMessage,
} from '@callmap/play';
import { messageOf } from './branch-review.ts';
import { STOPPED } from './play-engine.ts';
import type { PlayEvents, PlaySession } from './play-engine.ts';

export type ComparisonState =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'comparing' }
  | { readonly kind: 'same'; readonly facts: readonly string[] }
  | { readonly kind: 'differs'; readonly comparison: Comparison; readonly facts: readonly string[] }
  | { readonly kind: 'problem'; readonly problem: string };

export interface ScenarioResult {
  readonly id: string;
  readonly old?: Scenario;
  readonly new?: Scenario;
  readonly comparison: ComparisonState;
}

export type RunPhase = StateMessage['phase'] | 'stopped';

export interface RunState {
  readonly phase: RunPhase;
  readonly testFiles: StateMessage['testFiles'];
  readonly problem?: string;
  /** The addresses that the user can allow, when the guard stopped the tests. */
  readonly refusedAddresses: readonly string[];
  readonly scenarios: readonly ScenarioResult[];
  /** The test files that did not run to their end on the new code. */
  readonly stoppedFiles: number;
  readonly notes: readonly string[];
}

/** The steps of a scenario that has no comparison to show. */
export interface PlainSteps {
  readonly steps: readonly ComparedStep[];
  readonly facts: readonly string[];
}

export interface TestRun {
  readonly state: () => RunState;
  readonly plainStepsOf: (result: ScenarioResult) => Promise<PlainSteps>;
  /** It ends when each comparison is done, or when the run stops. */
  readonly finished: Promise<void>;
  readonly stop: () => void;
}

export interface TestRunSettings {
  readonly start: (events: PlayEvents) => PlaySession;
  /** The scenarios that run changed code come first. */
  readonly runsChangedCode: (result: ScenarioResult) => boolean;
  readonly onChange: () => void;
  readonly onLog: (text: string) => void;
}

const MOST_COMPARISONS = 2;
const NOT_COMPARED = 'The tests stopped before the comparison of this scenario.';

const factsOf = (version: CodeVersion, recording: Recording): readonly string[] => [
  ...(recording.problem === undefined
    ? []
    : [`The scenario broke in the ${version} code: ${recording.problem}`]),
  ...(recording.leftOut === 0
    ? []
    : [`The recording of the ${version} code leaves out ${String(recording.leftOut)} calls.`]),
  ...recording.refusedAddresses.map(
    (address) => `The guard refused ${address} in the ${version} code.`,
  ),
];

/** The version that has the scenario when the other version does not have it. */
export const onlyVersionOf = ({ old, new: next }: ScenarioResult): CodeVersion | undefined => {
  if (old === undefined) return 'new';
  return next === undefined ? 'old' : undefined;
};

export const testRunOf = ({
  start,
  runsChangedCode,
  onChange,
  onLog,
}: TestRunSettings): TestRun => {
  const results = new Map<string, ScenarioResult>();
  const plainSteps = new Map<string, Promise<PlainSteps>>();
  const notes: string[] = [];
  let phase: RunPhase = 'reading';
  let testFiles: StateMessage['testFiles'] = { done: 0, all: 0 };
  let problem: string | undefined;
  let comparing = 0;
  let stoppedFiles = 0;
  let refusedAddresses: readonly string[] = [];
  let finish = (): void => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const hasEnded = (): boolean => phase === 'failed' || phase === 'stopped';

  const setComparison = (id: string, comparison: ComparisonState): void => {
    const result = results.get(id);
    if (result !== undefined) results.set(id, { ...result, comparison });
  };

  const comparedStateOf = async (
    id: string,
    old: Scenario,
    next: Scenario,
  ): Promise<ComparisonState> => {
    const [oldRecording, newRecording] = await Promise.all([
      session.readRecording('old', id),
      session.readRecording('new', id),
    ]);
    const comparison = await comparisonWithoutNoiseOf(
      { old: oldRecording, new: newRecording },
      (version) => session.play(version, id),
    );
    const facts = [...factsOf('old', oldRecording), ...factsOf('new', newRecording)];
    return hasDifference(comparison) || old.outcome !== next.outcome
      ? { kind: 'differs', comparison, facts }
      : { kind: 'same', facts };
  };

  const compare = async (id: string, old: Scenario, next: Scenario): Promise<void> => {
    comparing += 1;
    setComparison(id, { kind: 'comparing' });
    try {
      setComparison(id, await comparedStateOf(id, old, next));
    } catch (error) {
      setComparison(id, { kind: 'problem', problem: messageOf(error) });
    }
    comparing -= 1;
    onChange();
    compareNext();
  };

  const compareNext = (): void => {
    if (hasEnded()) return;
    const waiting = [...results.values()].flatMap((result) => {
      const { id, old, new: next, comparison } = result;
      if (comparison.kind !== 'waiting' || old === undefined || next === undefined) return [];
      return [{ id, old, next, comesFirst: runsChangedCode(result) }];
    });
    const inOrder = [
      ...waiting.filter(({ comesFirst }) => comesFirst),
      ...waiting.filter(({ comesFirst }) => !comesFirst),
    ];
    for (const { id, old, next } of inOrder.slice(0, MOST_COMPARISONS - comparing))
      void compare(id, old, next);
    if (phase === 'ready' && comparing === 0) finish();
  };

  const end = (reached: 'failed' | 'stopped', reason: string): void => {
    if (hasEnded()) return;
    phase = reached;
    problem = reason;
    for (const { id, comparison } of [...results.values()])
      if (comparison.kind === 'waiting')
        setComparison(id, { kind: 'problem', problem: NOT_COMPARED });
    finish();
    onChange();
  };

  const add = ({ version, scenarios, problem: stop }: ScenariosMessage): void => {
    if (version === 'new' && stop !== undefined) stoppedFiles += 1;
    for (const scenario of scenarios) {
      const known: ScenarioResult = results.get(scenario.id) ?? {
        id: scenario.id,
        comparison: { kind: 'waiting' },
      };
      results.set(scenario.id, { ...known, [version]: scenario });
    }
  };

  const receive = (message: StateMessage | ScenariosMessage | NoteMessage): void => {
    switch (message.kind) {
      case 'state':
        testFiles = message.testFiles;
        refusedAddresses = message.refusedAddresses ?? [];
        if (message.phase === 'failed') return;
        phase = message.phase;
        break;
      case 'scenarios':
        add(message);
        break;
      case 'note':
        notes.push(message.text);
        onLog(`${message.text}\n`);
        break;
    }
    onChange();
    compareNext();
  };

  const session = start({
    onMessage: receive,
    onLog,
    onEnd: (reason) => {
      end('failed', reason);
    },
  });

  const readPlainSteps = async (result: ScenarioResult): Promise<PlainSteps> => {
    const version = onlyVersionOf(result) ?? 'new';
    const recording = await session.readRecording(version, result.id);
    return {
      steps: comparisonOf({ old: recording, new: recording }).steps,
      facts:
        result.comparison.kind === 'same' ? result.comparison.facts : factsOf(version, recording),
    };
  };

  return {
    state: () => ({
      phase,
      testFiles,
      ...(problem === undefined ? {} : { problem }),
      scenarios: [...results.values()],
      stoppedFiles,
      refusedAddresses,
      notes,
    }),
    plainStepsOf: (result) => {
      const known = plainSteps.get(result.id);
      if (known !== undefined) return known;
      const read = readPlainSteps(result);
      plainSteps.set(result.id, read);
      read.catch(() => plainSteps.delete(result.id));
      return read;
    },
    finished,
    stop: () => {
      session.stop();
      end('stopped', STOPPED);
    },
  };
};
