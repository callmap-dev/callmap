import type { Shown } from './recording.ts';

/** One place where a value of the old code and a value of the new code are not the same. A side with no value there has no field. */
export interface Difference {
  /** The names from the outside in, with a dot between them, such as `result.total`. */
  readonly path: string;
  readonly old?: Shown;
  readonly new?: Shown;
}

type Nested = Exclude<Shown, null | boolean | number | string>;

const isNested = (value: Shown | undefined): value is Nested =>
  typeof value === 'object' && value !== null;

export const differencesOf = (
  old: Shown | undefined,
  next: Shown | undefined,
  path = '',
): readonly Difference[] => {
  if (old === next) return [];
  if (isNested(old) && isNested(next) && Array.isArray(old) === Array.isArray(next)) {
    const olds = new Map(Object.entries<Shown>(old));
    const news = new Map(Object.entries<Shown>(next));
    return [...new Set([...olds.keys(), ...news.keys()])].flatMap((name) =>
      differencesOf(olds.get(name), news.get(name), path === '' ? name : `${path}.${name}`),
    );
  }
  return [
    { path, ...(old === undefined ? {} : { old }), ...(next === undefined ? {} : { new: next }) },
  ];
};
