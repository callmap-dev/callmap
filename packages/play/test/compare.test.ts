import { describe, expect, it, vi } from 'vitest';
import { comparisonOf, comparisonWithoutNoiseOf, hasDifference } from '../src/index.ts';
import type {
  Check,
  CodeVersion,
  ComparedStep,
  Comparison,
  Recording,
  Shown,
  Step,
} from '../src/index.ts';

const PLAYED_AT = Date.parse('2026-12-28T10:00:00.000Z');

type Below = Partial<Pick<Step, 'steps' | 'error' | 'outcome'>>;

const call = (
  name: string,
  inputs: Readonly<Record<string, Shown>>,
  result: Shown | undefined,
  below: Below = {},
): Step => ({
  key: name,
  function: `src/cart.ts#${name}`,
  inputs: Object.entries(inputs).map(([input, value]) => ({ name: input, value })),
  outcome: 'returned',
  ...(result === undefined ? {} : { result }),
  steps: [],
  ...below,
});

const recordingOf = (
  steps: readonly Step[],
  { checks = [], playedAt = PLAYED_AT }: Partial<Pick<Recording, 'checks' | 'playedAt'>> = {},
): Recording => ({
  scenario: 'cart',
  steps,
  checks,
  leftOut: 0,
  refusedAddresses: [],
  playedAt,
});

const check = (text: string, value: Shown, failure?: string): Check => ({
  text,
  file: 'test/cart.test.ts',
  line: 3,
  value,
  ...(failure === undefined ? {} : { failure }),
});

const nameOf = ({ function: id }: ComparedStep): string => id.split('#')[1] ?? id;

const linesOf = (steps: readonly ComparedStep[], indent = ''): readonly string[] =>
  steps.flatMap((step) => [
    `${indent}${nameOf(step)}: ${step.mark}${step.differsInside ? ', inside' : ''}`,
    ...linesOf(step.steps, `${indent}  `),
  ]);

const treeOf = ({ steps }: Comparison): readonly string[] => linesOf(steps);

const allOf = (steps: readonly ComparedStep[]): readonly ComparedStep[] =>
  steps.flatMap((step) => [step, ...allOf(step.steps)]);

const differencesOf = ({ steps }: Comparison) =>
  allOf(steps).flatMap(({ differences }) => differences);

describe('the comparison of 2 recordings', () => {
  it('gives the path, the old value and the new value of a changed result', () => {
    const comparison = comparisonOf({
      old: recordingOf([
        call('checkout', {}, 'ok', { steps: [call('sum', { prices: [1, 2] }, { total: 3 })] }),
      ]),
      new: recordingOf([
        call('checkout', {}, 'ok', { steps: [call('sum', { prices: [1, 2] }, { total: 4 })] }),
      ]),
    });
    expect(treeOf(comparison)).toEqual(['checkout: same, inside', '  sum: differs']);
    expect(differencesOf(comparison)).toEqual([{ path: 'result.total', old: 3, new: 4 }]);
    expect(hasDifference(comparison)).toBe(true);
  });

  it('gives no difference for the same recording', () => {
    const recording = recordingOf([call('sum', { prices: [1] }, 1)]);
    const comparison = comparisonOf({ old: recording, new: recording });
    expect(treeOf(comparison)).toEqual(['sum: same']);
    expect(hasDifference(comparison)).toBe(false);
  });

  it('gives a changed input, a new error and a field that only one side has', () => {
    const comparison = comparisonOf({
      old: recordingOf([call('sum', { price: 1 }, { total: 1 })]),
      new: recordingOf([call('sum', { price: 2 }, undefined, { outcome: 'failed', error: 'no' })]),
    });
    expect(differencesOf(comparison)).toEqual([
      { path: 'inputs.price', old: 1, new: 2 },
      { path: 'outcome', old: 'returned', new: 'failed' },
      { path: 'result', old: { total: 1 } },
      { path: 'error', new: 'no' },
    ]);
  });

  it('gives one tree with a new step and a gone step at their places', () => {
    const comparison = comparisonOf({
      old: recordingOf([
        call('first', {}, 1),
        call('legacyTotal', {}, 2, { steps: [call('round', {}, 2)] }),
        call('last', {}, 3),
      ]),
      new: recordingOf([call('first', {}, 1), call('last', {}, 3), call('taxed', {}, 2)]),
    });
    expect(treeOf(comparison)).toEqual([
      'first: same',
      'legacyTotal: only-old, inside',
      '  round: only-old',
      'last: same',
      'taxed: only-new',
    ]);
  });

  it('pairs a repeated call with the same inputs, and marks only the extra one', () => {
    const comparison = comparisonOf({
      old: recordingOf([call('label', { name: 'a' }, 'A'), call('label', { name: 'c' }, 'C')]),
      new: recordingOf([
        call('label', { name: 'a' }, 'A'),
        call('label', { name: 'b' }, 'B'),
        call('label', { name: 'c' }, 'C'),
      ]),
    });
    expect(treeOf(comparison)).toEqual(['label: same', 'label: only-new', 'label: same']);
    expect(new Set(comparison.steps.map(({ id }) => id)).size).toBe(3);
  });

  it('gives no difference for parallel calls in another order', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((name) =>
      call('load', { name }, name.toUpperCase(), { steps: [call('read', { name }, name)] }),
    ) as [Step, Step, Step];
    const comparison = comparisonOf({
      old: recordingOf([a, b, c]),
      new: recordingOf([c, a, b]),
    });
    expect(hasDifference(comparison)).toBe(false);
  });

  it('gives no difference for a call that a parallel run puts below another call', () => {
    const read = call('read', { name: 'a' }, 'A');
    const comparison = comparisonOf({
      old: recordingOf([
        call('load', { name: 'a' }, 1, { steps: [read] }),
        call('load', { name: 'b' }, 2),
      ]),
      new: recordingOf([
        call('load', { name: 'a' }, 1),
        call('load', { name: 'b' }, 2, { steps: [read] }),
      ]),
    });
    expect(hasDifference(comparison)).toBe(false);
    expect(treeOf(comparison)).toEqual(['load: same', 'load: same', '  read: same']);
  });

  it('gives no difference for a time of the clock, and a difference for a later time', () => {
    const at = (minutes: number, playedAt: number): Recording =>
      recordingOf(
        [
          call(
            'stamp',
            { now: playedAt + 40 },
            {
              $type: 'Date',
              value: new Date(playedAt + minutes * 60_000 + 123).toISOString(),
            },
          ),
        ],
        { playedAt },
      );
    const later = PLAYED_AT + 5 * 60_000;
    expect(hasDifference(comparisonOf({ old: at(60, PLAYED_AT), new: at(60, later) }))).toBe(false);
    expect(
      differencesOf(comparisonOf({ old: at(60, PLAYED_AT), new: at(90, later) })),
    ).toHaveLength(1);
  });

  it('gives a changed fixed time as a difference', () => {
    const on = (day: string): Recording => recordingOf([call('open', {}, `${day}T00:00:00.000Z`)]);
    expect(hasDifference(comparisonOf({ old: on('2020-01-01'), new: on('2020-01-02') }))).toBe(
      true,
    );
  });

  it('gives no difference for a random id that differs in 2 runs of the old code', () => {
    const withId = (id: string, total: number): Recording =>
      recordingOf([call('order', {}, { lines: [{ id, total }] })]);
    const recordings = {
      old: withId('a1', 3),
      oldAgain: [withId('b2', 3)],
      newAgain: [withId('d4', 3)],
    };
    expect(hasDifference(comparisonOf({ ...recordings, new: withId('c3', 3) }))).toBe(false);
    expect(
      differencesOf(
        comparisonOf({ ...recordings, new: withId('c3', 4), newAgain: [withId('d4', 4)] }),
      ),
    ).toEqual([{ path: 'result.lines.0.total', old: 3, new: 4 }]);
  });

  it('keeps a result that is gone when only a random id in it is noise', () => {
    const comparison = comparisonOf({
      old: recordingOf([call('order', {}, { id: 'a1' })]),
      oldAgain: [recordingOf([call('order', {}, { id: 'b2' })])],
      new: recordingOf([call('order', {}, null)]),
      newAgain: [recordingOf([call('order', {}, null)])],
    });
    expect(differencesOf(comparison)).toEqual([{ path: 'result', old: { id: 'a1' }, new: null }]);
  });

  it('takes out a difference that a second run of the new code does not repeat', () => {
    const steady = recordingOf([call('sum', {}, 1)]);
    const once = recordingOf([call('sum', {}, 2), call('retry', {}, 0)]);
    expect(hasDifference(comparisonOf({ old: steady, new: once }))).toBe(true);
    expect(
      hasDifference(
        comparisonOf({ old: steady, oldAgain: [steady], new: once, newAgain: [steady] }),
      ),
    ).toBe(false);
  });

  it('takes out a call that the old code makes only sometimes, with the calls below it', () => {
    const steady = recordingOf([call('sum', {}, 1)]);
    const withRetry = recordingOf([
      call('sum', {}, 1),
      call('retry', {}, 0, { steps: [call('wait', {}, 1)] }),
    ]);
    const comparison = comparisonOf({
      old: withRetry,
      oldAgain: [steady],
      new: steady,
      newAgain: [steady],
    });
    expect(treeOf(comparison)).toEqual(['sum: same']);
  });

  it('gives a check that now fails, and no check that fails in both versions', () => {
    const total = 'expect(total).toBe(3)';
    const other = check('expect(name).toBe("a")', 'b', 'not a');
    const comparison = comparisonOf({
      old: recordingOf([], { checks: [check(total, 3), check(total, 3), other] }),
      new: recordingOf([], { checks: [check(total, 3), check(total, 4, 'got 4'), other] }),
    });
    expect(comparison.checks).toEqual([{ old: check(total, 3), new: check(total, 4, 'got 4') }]);
    expect(hasDifference(comparison)).toBe(true);
  });

  it('takes out a check whose outcome changes between 2 runs of one version', () => {
    const passes = recordingOf([], { checks: [check('expect(a).toBe(1)', 1)] });
    const fails = recordingOf([], { checks: [check('expect(a).toBe(1)', 2, 'got 2')] });
    const isChanged = (again: Partial<Record<'oldAgain' | 'newAgain', readonly Recording[]>>) =>
      hasDifference(comparisonOf({ old: passes, new: fails, ...again }));
    expect(isChanged({ oldAgain: [passes], newAgain: [fails] })).toBe(true);
    expect(isChanged({ oldAgain: [fails], newAgain: [fails] })).toBe(false);
    expect(isChanged({ oldAgain: [passes], newAgain: [passes] })).toBe(false);
  });
});

describe('the comparison without noise', () => {
  const steady = recordingOf([call('sum', {}, 1)]);
  const changed = recordingOf([call('sum', {}, 2)]);

  it('plays nothing when the first recordings have no difference', async () => {
    const play = vi.fn<(version: CodeVersion) => Promise<Recording>>();
    const comparison = await comparisonWithoutNoiseOf({ old: steady, new: steady }, play);
    expect(hasDifference(comparison)).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it('plays each version once more when they differ', async () => {
    const play = vi.fn((version: CodeVersion) =>
      Promise.resolve(version === 'old' ? steady : changed),
    );
    const comparison = await comparisonWithoutNoiseOf({ old: steady, new: changed }, play);
    expect(play.mock.calls).toEqual([['old'], ['new']]);
    expect(differencesOf(comparison)).toEqual([{ path: 'result', old: 1, new: 2 }]);
  });

  it('gives no difference when the second run does not repeat it', async () => {
    const comparison = await comparisonWithoutNoiseOf({ old: steady, new: changed }, () =>
      Promise.resolve(steady),
    );
    expect(hasDifference(comparison)).toBe(false);
  });

  it('fails when a new run fails', async () => {
    await expect(
      comparisonWithoutNoiseOf({ old: steady, new: changed }, () =>
        Promise.reject(new Error('the guard is not there')),
      ),
    ).rejects.toThrow('the guard is not there');
  });
});
