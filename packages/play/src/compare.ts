import type { FunctionId } from '@callmap/graph-document';
import { changedChecksOf } from './changed-checks.ts';
import type { ChangedCheck } from './changed-checks.ts';
import type { Difference } from './differences.ts';
import { findingsOf, heldBy, noiseOf } from './findings.ts';
import type { Finding } from './findings.ts';
import type { CodeVersion } from './messages.ts';
import type { Recording, Step } from './recording.ts';
import { stepPairsOf } from './step-pairs.ts';
import type { StepPair } from './step-pairs.ts';

export type StepMark = 'same' | Finding['mark'];

/** One step of the merged tree, with the step of the old code and the step of the new code. */
export interface ComparedStep {
  /** It is unique in the comparison. */
  readonly id: string;
  readonly function: FunctionId;
  readonly mark: StepMark;
  readonly differences: readonly Difference[];
  /** A step below this one has a mark. */
  readonly differsInside: boolean;
  readonly old?: Step;
  readonly new?: Step;
  readonly steps: readonly ComparedStep[];
}

export interface Comparison {
  /** The steps of both versions in the order of the new code. A step that is gone stands after the step that came before it. */
  readonly steps: readonly ComparedStep[];
  readonly checks: readonly ChangedCheck[];
}

export interface VersionRecordings {
  readonly old: Recording;
  readonly new: Recording;
}

export interface ComparedRecordings extends VersionRecordings {
  /** More recordings of the old code. What differs between them and the first one is noise. */
  readonly oldAgain?: readonly Recording[];
  /** More recordings of the new code. A difference that one of them does not have is noise. */
  readonly newAgain?: readonly Recording[];
}

const isMarked = ({ mark, differsInside }: ComparedStep): boolean =>
  mark !== 'same' || differsInside;

export const hasDifference = ({ steps, checks }: Comparison): boolean =>
  checks.length > 0 || steps.some(isMarked);

const hasOtherValue = ({ mark, steps }: ComparedStep): boolean =>
  mark === 'differs' || steps.some(hasOtherValue);

/** Without another value, the versions differ only in the calls that they make. */
export const hasOtherValues = ({ steps, checks }: Comparison): boolean =>
  checks.length > 0 || steps.some(hasOtherValue);

const comparedStepsOf = (
  pairs: readonly StepPair[],
  findings: ReadonlyMap<string, Finding>,
): readonly ComparedStep[] =>
  pairs.flatMap((pair) => {
    const finding = findings.get(pair.id);
    const steps = comparedStepsOf(pair.pairs, findings);
    const compared: ComparedStep = {
      id: pair.id,
      function: pair.function,
      mark: finding?.mark ?? 'same',
      differences: finding?.differences ?? [],
      differsInside: steps.some(isMarked),
      ...(pair.old === undefined ? {} : { old: pair.old }),
      ...(pair.new === undefined ? {} : { new: pair.new }),
      steps,
    };
    const isGoneByNoise = pair.new === undefined && !isMarked(compared);
    return isGoneByNoise ? [] : [compared];
  });

const checksOf = ({
  old,
  new: next,
  oldAgain = [],
  newAgain = [],
}: ComparedRecordings): readonly ChangedCheck[] => {
  const others = [
    ...oldAgain.map((again) => changedChecksOf(again, next)),
    ...newAgain.map((again) => changedChecksOf(old, again)),
  ];
  return [...changedChecksOf(old, next)]
    .filter(([key]) => others.every((changed) => changed.has(key)))
    .map(([, changed]) => changed);
};

/** Compares a recording of the old code with a recording of the new code. More recordings take the noise out. */
export const comparisonOf = (recordings: ComparedRecordings): Comparison => {
  const { old, new: next, oldAgain = [], newAgain = [] } = recordings;
  const noise = oldAgain.map((again) => noiseOf(stepPairsOf(old, again), [old, again]));
  const pairs = stepPairsOf(old, next);
  const findings = newAgain.reduce(
    (held, again) => heldBy(held, findingsOf(stepPairsOf(old, again), [old, again], noise)),
    findingsOf(pairs, [old, next], noise),
  );
  return {
    steps: comparedStepsOf(pairs, new Map(findings.map((finding) => [finding.pair.id, finding]))),
    checks: checksOf(recordings),
  };
};

/**
 * Compares the first recordings. It plays each version once more only when they differ, so a
 * scenario with no difference costs no run.
 */
export const comparisonWithoutNoiseOf = async (
  first: VersionRecordings,
  play: (version: CodeVersion) => Promise<Recording>,
): Promise<Comparison> => {
  const found = comparisonOf(first);
  if (!hasDifference(found)) return found;
  const oldAgain = await play('old');
  const newAgain = await play('new');
  return comparisonOf({ ...first, oldAgain: [oldAgain], newAgain: [newAgain] });
};
