import { differencesOf } from './differences.ts';
import type { Difference } from './differences.ts';
import type { Recording, Shown } from './recording.ts';
import { fromRun } from './run-times.ts';
import { faceOf, groupedBy } from './step-pairs.ts';
import type { StepPair } from './step-pairs.ts';

/** A pair of steps with something to show. */
export interface Finding {
  readonly pair: StepPair;
  readonly mark: 'differs' | 'only-new' | 'only-old';
  /** It is empty for a call that only one side has. */
  readonly differences: readonly Difference[];
}

/** The fields of each group of calls that differ. A call that only one side has gives its mark as a field. */
export type FieldsByGroup = ReadonlyMap<string, ReadonlySet<string>>;

const NO_FIELDS: ReadonlySet<string> = new Set();

/** Each item of a list has the same field, because a random list has another length or order in each run. */
const fieldOf = (path: string): string => path.replace(/(^|\.)\d+(?=\.|$)/g, '$1*');

const isAtOrBelow = (field: string, above: string): boolean =>
  field === above || field.startsWith(`${above}.`);

const fieldsOf = ({ mark, differences }: Finding): readonly string[] =>
  mark === 'differs' ? differences.map(({ path }) => fieldOf(path)) : [mark];

const fieldsByGroupOf = (findings: readonly Finding[]): FieldsByGroup =>
  new Map(
    [...groupedBy(findings, ({ pair }) => pair.group)].map(([group, found]) => [
      group,
      new Set(found.flatMap(fieldsOf)),
    ]),
  );

const differencesIn = (
  { old, new: next }: StepPair,
  recordings: readonly [Recording, Recording],
): readonly Difference[] => {
  if (old === undefined || next === undefined) return [];
  const isSameTime = (difference: Difference): boolean => {
    const [before, after] = [difference.old, difference.new];
    if (before === undefined || after === undefined) return false;
    return fromRun(before, recordings[0].playedAt) === fromRun(after, recordings[1].playedAt);
  };
  return differencesOf(faceOf(old), faceOf(next)).filter((difference) => !isSameTime(difference));
};

const rawFindingsOf = (
  pairs: readonly StepPair[],
  recordings: readonly [Recording, Recording],
  noise: readonly FieldsByGroup[],
): readonly Finding[] => {
  const isNoise = ({ group }: StepPair, field: string): boolean =>
    noise.some((fields) =>
      [...(fields.get(group) ?? NO_FIELDS)].some((above) => isAtOrBelow(field, above)),
    );
  const isUnsteady = (pair: StepPair): boolean =>
    isNoise(pair, 'only-old') || isNoise(pair, 'only-new');

  const visit = (pair: StepPair, isBelowOneSided: boolean): readonly Finding[] => {
    if (pair.old !== undefined && pair.new !== undefined) {
      const differences = differencesIn(pair, recordings).filter(
        ({ path }) => !isNoise(pair, fieldOf(path)),
      );
      return [
        ...(differences.length === 0 ? [] : [{ pair, mark: 'differs', differences } as const]),
        ...pair.pairs.flatMap((below) => visit(below, false)),
      ];
    }
    if (!isBelowOneSided && isUnsteady(pair)) return [];
    const mark = pair.old === undefined ? 'only-new' : 'only-old';
    return [{ pair, mark, differences: [] }, ...pair.pairs.flatMap((below) => visit(below, true))];
  };
  return pairs.flatMap((pair) => visit(pair, false));
};

/**
 * Takes out the calls that only moved. Parallel calls can come below another call in each run, so 2
 * marked calls with one face and one calling function are one call.
 */
const withoutMoved = (
  findings: readonly Finding[],
  [old, next]: readonly [Recording, Recording],
): readonly Finding[] => {
  const textOf = ({ caller, function: called }: StepPair, face: Shown, playedAt: number): string =>
    JSON.stringify([caller ?? null, called, fromRun(face, playedAt)]);
  const oldsByText = groupedBy(
    findings.filter(({ mark }) => mark !== 'only-new'),
    ({ pair }) => (pair.old === undefined ? '' : textOf(pair, faceOf(pair.old), old.playedAt)),
  );
  const movedOlds = new Set<Finding>();
  const movedNews = new Set<Finding>();
  for (const finding of findings) {
    const { pair } = finding;
    if (pair.new === undefined) continue;
    const found = oldsByText.get(textOf(pair, faceOf(pair.new), next.playedAt))?.shift();
    if (found === undefined) continue;
    movedNews.add(finding);
    movedOlds.add(found);
  }
  return findings.filter((finding) => {
    if (finding.mark === 'only-new') return !movedNews.has(finding);
    if (finding.mark === 'only-old') return !movedOlds.has(finding);
    return !movedNews.has(finding) || !movedOlds.has(finding);
  });
};

/** What differs between 2 recordings of the same code is noise: a time, a random id, or a call that comes only sometimes. */
export const noiseOf = (
  pairs: readonly StepPair[],
  recordings: readonly [Recording, Recording],
): FieldsByGroup => fieldsByGroupOf(rawFindingsOf(pairs, recordings, []));

export const findingsOf = (
  pairs: readonly StepPair[],
  recordings: readonly [Recording, Recording],
  noise: readonly FieldsByGroup[],
): readonly Finding[] => withoutMoved(rawFindingsOf(pairs, recordings, noise), recordings);

/** Keeps only what a second run of the new code gives too, because the new code can take another path in each run. */
export const heldBy = (
  findings: readonly Finding[],
  again: readonly Finding[],
): readonly Finding[] => {
  const seen = fieldsByGroupOf(again);
  const isSeen = ({ group }: StepPair, field: string): boolean =>
    [...(seen.get(group) ?? NO_FIELDS)].some(
      (other) => isAtOrBelow(field, other) || isAtOrBelow(other, field),
    );
  return findings.flatMap((finding) => {
    const { pair, mark } = finding;
    if (mark !== 'differs') return isSeen(pair, mark) ? [finding] : [];
    const differences = finding.differences.filter(({ path }) => isSeen(pair, fieldOf(path)));
    return differences.length === 0 ? [] : [{ ...finding, differences }];
  });
};
