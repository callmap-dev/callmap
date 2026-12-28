import type { FunctionId } from '@callmap/graph-document';
import { differencesOf } from './differences.ts';
import type { Recording, Shown, Step } from './recording.ts';
import { fromRun } from './run-times.ts';

/** One call in 2 recordings. A call that only one recording has is a pair with one side. */
export interface StepPair {
  /** The same call of the first recording has the same id in each comparison with that recording. */
  readonly id: string;
  /** The calls of one function under one call have the same group. */
  readonly group: string;
  readonly caller: FunctionId | undefined;
  readonly function: FunctionId;
  readonly old?: Step;
  readonly new?: Step;
  readonly pairs: readonly StepPair[];
}

export const inputsOf = ({ inputs }: Step): Shown =>
  Object.fromEntries(inputs.map(({ name, value }) => [name, value]));

/** What a comparison reads of one step. The steps below it have their own faces. */
export const faceOf = (step: Step): Shown => ({
  inputs: inputsOf(step),
  outcome: step.outcome,
  ...(step.result === undefined ? {} : { result: step.result }),
  ...(step.error === undefined ? {} : { error: step.error }),
});

export const groupedBy = <Item, Key>(
  items: Iterable<Item>,
  keyOf: (item: Item) => Key,
): ReadonlyMap<Key, Item[]> => {
  const groups = new Map<Key, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
};

interface Caller {
  readonly id: string;
  readonly function: FunctionId | undefined;
}

/** A search for the nearest inputs reads each old call for each new one, so a large group takes the first. */
const MOST_CANDIDATES = 40;

const nearestTo = (step: Step, olds: ReadonlySet<Step>): Step | undefined => {
  const [first, ...others] = olds.size > MOST_CANDIDATES ? [...olds].slice(0, 1) : [...olds];
  if (first === undefined) return undefined;
  const costOf = (old: Step): number => differencesOf(inputsOf(old), inputsOf(step)).length;
  return others.reduce(
    (nearest, old) => {
      const cost = costOf(old);
      return cost < nearest.cost ? { old, cost } : nearest;
    },
    { old: first, cost: costOf(first) },
  ).old;
};

/**
 * Pairs the calls of 2 recordings. Parallel calls end in another order in each run, so the key of a
 * step, which counts the calls before it, can name 2 different calls. The function, the inputs and
 * the result find the same call again.
 */
export const stepPairsOf = (old: Recording, next: Recording): readonly StepPair[] => {
  const matchesOf = (olds: readonly Step[], news: readonly Step[]): ReadonlyMap<Step, Step> => {
    const matches = new Map<Step, Step>();
    const left = new Set(olds);
    const match = (step: Step, found: Step | undefined): void => {
      if (found === undefined) return;
      matches.set(step, found);
      left.delete(found);
    };
    for (const readOf of [faceOf, inputsOf]) {
      const textOf = (step: Step, { playedAt }: Recording): string =>
        JSON.stringify(fromRun(readOf(step), playedAt));
      const oldsByText = groupedBy(left, (step) => textOf(step, old));
      for (const step of news)
        if (!matches.has(step)) match(step, oldsByText.get(textOf(step, next))?.shift());
    }
    for (const step of news) if (!matches.has(step)) match(step, nearestTo(step, left));
    return matches;
  };

  const pairsBelow = (
    olds: readonly Step[],
    news: readonly Step[],
    caller: Caller,
  ): readonly StepPair[] => {
    const oldsByFunction = groupedBy(olds, (step) => step.function);
    const newsByFunction = groupedBy(news, (step) => step.function);
    const matches = new Map(
      [...newsByFunction].flatMap(([id, group]) => [
        ...matchesOf(oldsByFunction.get(id) ?? [], group),
      ]),
    );
    const matched = new Set(matches.values());
    const places = new Map(olds.map((step, index) => [step, index]));
    const countOfNew = new Map<FunctionId, number>();

    const idOf = (step: Step, found: Step | undefined): string => {
      if (found !== undefined) return `${caller.id}/${places.get(found) ?? 0}`;
      const count = countOfNew.get(step.function) ?? 0;
      countOfNew.set(step.function, count + 1);
      return `${caller.id}/new ${step.function} ${count}`;
    };
    const pairOf = (id: string, sides: Pick<StepPair, 'old' | 'new'>, step: Step): StepPair => ({
      id,
      group: `${caller.id}>${step.function}`,
      caller: caller.function,
      function: step.function,
      ...sides,
      pairs: pairsBelow(sides.old?.steps ?? [], sides.new?.steps ?? [], {
        id,
        function: step.function,
      }),
    });

    const goneAfter = new Map<Step | undefined, StepPair[]>([[undefined, []]]);
    let earlier: Step | undefined;
    for (const step of olds) {
      if (matched.has(step)) {
        earlier = step;
        goneAfter.set(step, []);
      } else goneAfter.get(earlier)?.push(pairOf(idOf(step, step), { old: step }, step));
    }
    return [
      ...(goneAfter.get(undefined) ?? []),
      ...news.flatMap((step) => {
        const found = matches.get(step);
        const sides = found === undefined ? { new: step } : { old: found, new: step };
        return [
          pairOf(idOf(step, found), sides, step),
          ...(found === undefined ? [] : (goneAfter.get(found) ?? [])),
        ];
      }),
    ];
  };

  return pairsBelow(old.steps, next.steps, { id: '', function: undefined });
};
