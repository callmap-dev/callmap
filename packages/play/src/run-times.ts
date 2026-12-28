import type { Shown } from './recording.ts';

const MINUTE = 60_000;
/** A run has a length, so a time that it asks for is a little later than its start. */
const SLACK = 30_000;
const NEAR_RUN = 10 * MINUTE;

const TIME = /\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.(\d+))?(?:Z|[+-]\d\d:?\d\d)/g;

const minutesFromRun = (distance: number): string =>
  `run ${Math.floor((distance + SLACK) / MINUTE)}`;

/** Nobody writes a time with a part of a second by hand, so it comes from the clock of the run. */
const isFromClock = (partOfSecond: string | undefined): boolean =>
  partOfSecond !== undefined && partOfSecond.length > 2 && /[1-9]/.test(partOfSecond);

const textFromRun = (text: string, playedAt: number): string =>
  text.replace(TIME, (time: string, partOfSecond: string | undefined) => {
    const distance = Date.parse(time) - playedAt;
    if (Number.isNaN(distance)) return time;
    return isFromClock(partOfSecond) || Math.abs(distance) < NEAR_RUN
      ? minutesFromRun(distance)
      : time;
  });

/**
 * The value with each time of the clock as minutes from the start of its run. A test that asks for
 * the time gets another answer in each run, and this value stays the same.
 */
export const fromRun = (value: Shown, playedAt: number): Shown => {
  if (typeof value === 'string') return textFromRun(value, playedAt);
  if (typeof value === 'number')
    return Math.abs(value - playedAt) < NEAR_RUN ? minutesFromRun(value - playedAt) : value;
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((item: Shown) => fromRun(item, playedAt));
  return Object.fromEntries(
    Object.entries<Shown>(value as Readonly<Record<string, Shown>>).map(([name, held]) => [
      name,
      fromRun(held, playedAt),
    ]),
  );
};
