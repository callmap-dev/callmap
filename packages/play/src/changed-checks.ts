import type { Check, Recording } from './recording.ts';

/** A check that fails in one version only. A side that did not reach the check has no field. */
export interface ChangedCheck {
  readonly old?: Check;
  readonly new?: Check;
}

/** A check in a loop has the same text each time, so its count is a part of its key. */
const checksByKey = ({ checks }: Recording): ReadonlyMap<string, Check> => {
  const counts = new Map<string, number>();
  return new Map(
    checks.map((check) => {
      const count = counts.get(check.text) ?? 0;
      counts.set(check.text, count + 1);
      return [`${count} ${check.text}`, check];
    }),
  );
};

const fails = (check: Check | undefined): boolean => check?.failure !== undefined;

export const changedChecksOf = (
  old: Recording,
  next: Recording,
): ReadonlyMap<string, ChangedCheck> => {
  const olds = checksByKey(old);
  const news = checksByKey(next);
  return new Map(
    [...new Set([...news.keys(), ...olds.keys()])].flatMap((key) => {
      const [before, after] = [olds.get(key), news.get(key)];
      if (fails(before) === fails(after)) return [];
      return [
        [
          key,
          {
            ...(before === undefined ? {} : { old: before }),
            ...(after === undefined ? {} : { new: after }),
          },
        ],
      ];
    }),
  );
};
