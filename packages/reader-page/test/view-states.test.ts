import type { FunctionId } from '@callmap/graph-document';
import { hopsOf, oneHopFrom } from '@callmap/review';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readerPageDataOf } from '../page/data.ts';
import type { ReaderPageData } from '../page/data.ts';
import { READER_VIEWS } from '../page/reader-views.ts';
import type { LevelBox, Scene } from '../page/scene.ts';
import type { View } from '../page/view.ts';
import { viewStatesOf } from '../page/view-states.ts';
import type { ViewStates } from '../page/view-states.ts';
import { DIFF_LIMIT, diffView } from '../page/views/diff.ts';
import { reviewInputOfFile } from './review-input-file.ts';

const ORDERS = 'src/orders';
const API = 'src/orders/api';
const SERVICE = 'src/orders/service';
const MONEY_FOLDER = 'src/money';
const NOTIFY = 'src/notify';
const CARRIERS = 'src/shipping/carriers';
const RATE = 'src/tax/rate.ts';
const ROUND_FILE = 'src/money/round.ts';
const CHANNEL = `${NOTIFY}/channel.ts`;
const MONEY = 'src/money.ts';

const DIFF_CALLS = 11;
const LEVELS_DIFF_CALLS = 14;

let levels: ReaderPageData;
let review: ReaderPageData;

beforeAll(async () => {
  levels = readerPageDataOf(await reviewInputOfFile('typescript/levels'), DIFF_LIMIT);
  review = readerPageDataOf(await reviewInputOfFile('typescript/review'), DIFF_LIMIT);
});

const diffViewWithLimit = (limit: number): View => ({ ...diffView, callLimitOf: () => limit });

const viewsWithDiffLimit = (limit: number): readonly [View, ...View[]] => [
  diffViewWithLimit(limit),
  ...READER_VIEWS.slice(1),
];

const statesWithDiffLimit = (data: ReaderPageData, limit: number): ViewStates =>
  viewStatesOf(data, viewsWithDiffLimit(limit));

const levelsOverLimit = (): ViewStates => statesWithDiffLimit(levels, LEVELS_DIFF_CALLS - 1);

const projectStates = (): ViewStates => {
  const states = viewStatesOf(levels, READER_VIEWS);
  states.showView('Whole project');
  return states;
};

const crumbsOf = (states: ViewStates): readonly string[] | undefined =>
  states.openLevel()?.crumbs.map(({ label }) => label);

const levelBoxesOf = (scene: Scene): readonly LevelBox[] =>
  scene.boxes.filter((box): box is LevelBox => box.kind === 'folder' || box.kind === 'file');

const insideBoxIdsOf = (states: ViewStates): readonly string[] =>
  levelBoxesOf(states.frame().scene)
    .filter(({ outside }) => !outside)
    .map(({ id }) => id);

const boxLabelsOf = (states: ViewStates): Readonly<Record<string, string>> =>
  Object.fromEntries(states.frame().scene.boxes.map(({ id, label }) => [id, label]));

const outsideBoxesOf = (states: ViewStates): readonly (readonly [string, string])[] =>
  levelBoxesOf(states.frame().scene)
    .filter(({ outside }) => outside)
    .map(({ id, label }) => [id, label] as const);

const functionBoxIdsOf = (states: ViewStates): readonly string[] =>
  states
    .frame()
    .scene.boxes.filter(({ kind }) => kind === 'function')
    .map(({ id }) => id);

const lineCountsOf = (states: ViewStates): Readonly<Record<string, number>> =>
  Object.fromEntries(
    states
      .frame()
      .scene.lines.filter(({ kind }) => kind === 'bundled' || kind === 'call')
      .map(({ from, to, calls }) => [`${from} -> ${to}`, calls?.length ?? 1]),
  );

const openLevel = (states: ViewStates, path: string): void => {
  states.choose({ kind: 'level', path });
};

const openNextHop = (states: ViewStates, data: ReaderPageData, id: FunctionId): boolean =>
  states.openNextHops([id, ...oneHopFrom(hopsOf(data.review.branch.calls), id)]);

describe('the Diff view over the Diff limit', () => {
  it('shows one level at a time, from the deepest folder that holds every function of the Diff view', () => {
    const states = levelsOverLimit();
    expect(states.frame().choice).toEqual({ kind: 'level', path: 'src' });
    expect(crumbsOf(states)).toEqual(['src/']);
    expect(insideBoxIdsOf(states)).toEqual([MONEY_FOLDER, NOTIFY, ORDERS, CARRIERS]);
  });

  it('says that it is over the Diff limit, with the functions and the calls of the Diff view', () => {
    expect(levelsOverLimit().frame().over).toEqual({
      functions: 15,
      calls: LEVELS_DIFF_CALLS,
      limit: LEVELS_DIFF_CALLS - 1,
    });
  });

  it('holds on its levels only the changed functions and their neighbours', () => {
    const states = levelsOverLimit();
    expect(insideBoxIdsOf(states)).not.toContain(RATE);
    openLevel(states, NOTIFY);
    expect(insideBoxIdsOf(states)).toEqual([`${NOTIFY}/mail.ts`, `${NOTIFY}/sms.ts`]);
  });

  it('counts on each box the functions of the Diff view and their changed, added and removed functions', () => {
    const counts = Object.fromEntries(
      levelBoxesOf(levelsOverLimit().frame().scene).map(({ id, counts: boxCounts }) => [
        id,
        boxCounts,
      ]),
    );
    expect(counts[NOTIFY]).toEqual({ functions: 3, changed: 0, added: 1, removed: 0, openEnds: 1 });
    expect(counts[ORDERS]).toMatchObject({ changed: 2, added: 1, removed: 0 });
  });

  it('opens a level of the Diff view, and leads back up with the breadcrumb', () => {
    const states = levelsOverLimit();
    openLevel(states, MONEY_FOLDER);
    openLevel(states, ROUND_FILE);
    expect(crumbsOf(states)).toEqual(['src/', 'money/', 'round.ts']);
    expect(functionBoxIdsOf(states)).toEqual([`${ROUND_FILE}#round`, `${ROUND_FILE}#legacyRound`]);
    expect(states.openLevel()?.parent).toBe(MONEY_FOLDER);
  });

  it('keeps its state when the reader opens another view and comes back', () => {
    const states = levelsOverLimit();
    openLevel(states, MONEY_FOLDER);
    states.showView('Whole project');
    expect(states.frame().over).toBeUndefined();
    states.showView('Diff');
    expect(crumbsOf(states)).toEqual(['src/', 'money/']);
    expect(states.frame().over).toBeDefined();
  });
});

describe('a next hop inside a level of the Diff view', () => {
  it('adds the callers and the callees of the function to the levels, and keeps the open level', () => {
    const states = levelsOverLimit();
    openLevel(states, ROUND_FILE);
    expect(openNextHop(states, levels, `${ROUND_FILE}#round`)).toBe(true);
    expect(crumbsOf(states)).toEqual(['src/', 'money/', 'round.ts']);
    expect(outsideBoxesOf(states).map(([id]) => id)).toContain(RATE);
    openLevel(states, 'src');
    expect(insideBoxIdsOf(states)).toContain(RATE);
  });

  it('adds nothing when the levels already hold its callers and its callees', () => {
    const states = levelsOverLimit();
    openLevel(states, `${CARRIERS}/post.ts`);
    expect(openNextHop(states, levels, `${CARRIERS}/post.ts#measure`)).toBe(false);
    expect(states.frame().opened.size).toBe(0);
  });
});

describe('clearing the next hops on a level that only the next hops hold', () => {
  it('opens the top level again, and keeps the levels while the Diff view stays over the limit', () => {
    const states = levelsOverLimit();
    openLevel(states, ROUND_FILE);
    openNextHop(states, levels, `${ROUND_FILE}#round`);
    openLevel(states, RATE);
    expect(crumbsOf(states)?.at(-1)).toBe('tax/rate.ts');
    expect(states.clearNextHops()).toBe(true);
    expect(crumbsOf(states)).toEqual(['src/']);
    expect(insideBoxIdsOf(states)).toEqual([MONEY_FOLDER, NOTIFY, ORDERS, CARRIERS]);
    expect(states.frame().over).toBeDefined();
    expect(states.clearNextHops()).toBe(false);
  });
});

describe('the Diff view at exactly the Diff limit', () => {
  it('is one drawing, with no level', () => {
    const states = statesWithDiffLimit(review, DIFF_CALLS);
    expect(states.frame().over).toBeUndefined();
    expect(states.openLevel()).toBeUndefined();
    expect(functionBoxIdsOf(states)).toHaveLength(11);
    expect(states.frame().scene.lines).toHaveLength(DIFF_CALLS);
  });

  it('gives the same scene as the default Diff limit', () => {
    expect(statesWithDiffLimit(review, DIFF_CALLS).frame().scene).toEqual(
      viewStatesOf(review, READER_VIEWS).frame().scene,
    );
  });
});

describe('a next hop that takes the Diff view over the Diff limit', () => {
  it('opens the level of the file of the function', () => {
    const states = statesWithDiffLimit(review, DIFF_CALLS);
    openNextHop(states, review, `${MONEY}#format`);
    expect(crumbsOf(states)).toEqual(['src/', 'money.ts']);
    expect(states.functionBoxOf(`${MONEY}#format`)).toBeDefined();
    expect(states.frame().over).toEqual({ functions: 12, calls: 13, limit: DIFF_CALLS });
  });

  it('gives one drawing again after the reader clears the next hops', () => {
    const states = statesWithDiffLimit(review, DIFF_CALLS);
    openNextHop(states, review, `${MONEY}#format`);
    states.clearNextHops();
    expect(states.openLevel()).toBeUndefined();
    expect(states.frame().over).toBeUndefined();
    expect(functionBoxIdsOf(states)).toHaveLength(11);
  });
});

describe('a search that takes the Diff view over the Diff limit', () => {
  it('opens the level of the file of the found function', () => {
    const states = statesWithDiffLimit(review, DIFF_CALLS);
    expect(states.reveal(`${MONEY}#round`)).toBe(true);
    expect(crumbsOf(states)).toEqual(['src/', 'money.ts']);
    expect(states.functionBoxOf(`${MONEY}#round`)).toBeDefined();
    expect(states.frame().over).toEqual({ functions: 12, calls: 13, limit: DIFF_CALLS });
  });

  it('changes nothing for a function that the Diff view already shows', () => {
    const states = statesWithDiffLimit(review, DIFF_CALLS);
    expect(states.reveal(`${MONEY}#format`)).toBe(false);
    expect(states.frame().opened.size).toBe(0);
  });
});

describe('the scene of a view', () => {
  it('is computed one time for each change of the view', () => {
    const sceneOf = vi.fn(diffView.sceneOf);
    const states = viewStatesOf(review, [{ ...diffView, sceneOf }]);
    states.frame();
    states.frame();
    states.openLevel();
    expect(sceneOf).toHaveBeenCalledTimes(1);
    openNextHop(states, review, `${MONEY}#format`);
    states.frame();
    states.frame();
    expect(sceneOf).toHaveBeenCalledTimes(2);
  });
});

describe('the top level of the Whole project view', () => {
  it('is the deepest folder that holds every file, with one box for each top folder of the scope', () => {
    const states = projectStates();
    expect(crumbsOf(states)).toEqual(['src/']);
    expect(boxLabelsOf(states)).toEqual({
      [MONEY_FOLDER]: 'money/',
      [NOTIFY]: 'notify/',
      [ORDERS]: 'orders/',
      [CARRIERS]: 'shipping/carriers/',
      [RATE]: 'tax/rate.ts',
    });
    expect(states.openLevel()?.parent).toBeUndefined();
  });

  it('draws one line from a caller box to a callee box, with all their calls', () => {
    expect(lineCountsOf(projectStates())).toEqual({
      [`${NOTIFY} -> ${ORDERS}`]: 1,
      [`${ORDERS} -> ${MONEY_FOLDER}`]: 4,
      [`${ORDERS} -> ${NOTIFY}`]: 1,
      [`${ORDERS} -> ${CARRIERS}`]: 1,
      [`${RATE} -> ${MONEY_FOLDER}`]: 1,
    });
  });

  it('counts the changed, added and removed functions inside each box', () => {
    const counts = Object.fromEntries(
      levelBoxesOf(projectStates().frame().scene).map(({ id, counts: boxCounts }) => [
        id,
        boxCounts,
      ]),
    );
    expect(counts[ORDERS]).toMatchObject({ changed: 2, added: 1, removed: 0 });
    expect(counts[MONEY_FOLDER]).toMatchObject({ changed: 0, added: 0, removed: 1 });
    expect(counts[RATE]).toMatchObject({ changed: 0, added: 0, removed: 0 });
  });
});

describe('a folder level', () => {
  it('opens from the box of the folder, with its child folders and the outside boxes', () => {
    const states = projectStates();
    const orders = levelBoxesOf(states.frame().scene).find(({ id }) => id === ORDERS);
    if (orders === undefined) throw new Error('the top level holds no box of src/orders');
    states.choose(orders.opens);
    expect(crumbsOf(states)).toEqual(['src/', 'orders/']);
    expect(boxLabelsOf(states)).toEqual({
      [API]: 'api/',
      [SERVICE]: 'service/',
      [MONEY_FOLDER]: 'src/money/',
      [NOTIFY]: 'src/notify/',
      [CARRIERS]: 'src/shipping/carriers/',
    });
    expect(outsideBoxesOf(states).map(([id]) => id)).toEqual([MONEY_FOLDER, NOTIFY, CARRIERS]);
    expect(states.frame().scene.frames.map(({ label }) => label)).toEqual(['src/orders/']);
  });

  it('shows the files of a folder as boxes', () => {
    const states = projectStates();
    openLevel(states, API);
    expect(boxLabelsOf(states)).toEqual({
      [`${API}/cancel.ts`]: 'cancel.ts',
      [`${API}/place.ts`]: 'place.ts',
      [MONEY_FOLDER]: 'src/money/',
      [SERVICE]: 'src/orders/service/',
    });
  });

  it('shows a chain of folders with one child each as one box', () => {
    const states = projectStates();
    openLevel(states, CARRIERS);
    expect(crumbsOf(states)).toEqual(['src/', 'shipping/carriers/']);
    expect(Object.keys(boxLabelsOf(states))).toEqual([
      `${CARRIERS}/courier.ts`,
      `${CARRIERS}/post.ts`,
      ORDERS,
    ]);
  });

  it('shows a folder with only one file as the box of that file', () => {
    const states = projectStates();
    expect(levelBoxesOf(states.frame().scene).find(({ id }) => id === RATE)?.kind).toBe('file');
    expect(boxLabelsOf(states)['src/tax']).toBeUndefined();
  });

  it('collapses an outside box like the box of that path at its parent level', () => {
    const states = projectStates();
    openLevel(states, MONEY_FOLDER);
    expect(outsideBoxesOf(states)).toEqual([
      [ORDERS, 'src/orders/'],
      [RATE, 'src/tax/rate.ts'],
    ]);
  });

  it('never holds a single box on a level of a folder', () => {
    const states = projectStates();
    const folderLevelsBelow = (path: string): readonly string[] => {
      openLevel(states, path);
      const folders = levelBoxesOf(states.frame().scene).filter(
        ({ kind, outside }) => kind === 'folder' && !outside,
      );
      return [path, ...folders.flatMap(({ id }) => folderLevelsBelow(id))];
    };
    const insideCounts = folderLevelsBelow('src').map((path) => {
      openLevel(states, path);
      return insideBoxIdsOf(states).length;
    });
    expect(insideCounts.length).toBeGreaterThan(3);
    expect(insideCounts.filter((count) => count < 2)).toEqual([]);
  });

  it('leads back up to the parent level', () => {
    const states = projectStates();
    openLevel(states, API);
    expect(crumbsOf(states)).toEqual(['src/', 'orders/', 'api/']);
    expect(states.openLevel()?.parent).toBe(ORDERS);
  });
});

describe('the file level', () => {
  it('shows the functions of the file as boxes, and ends a call out of the file at an outside box', () => {
    const states = projectStates();
    openLevel(states, CHANNEL);
    expect(crumbsOf(states)).toEqual(['src/', 'notify/', 'channel.ts']);
    expect(functionBoxIdsOf(states)).toEqual([
      `${CHANNEL}#Letter.deliver`,
      `${CHANNEL}#Push.deliver`,
      `${CHANNEL}#broadcast`,
      `${CHANNEL}#announce`,
      `${CHANNEL}#urgent`,
    ]);
    expect(outsideBoxesOf(states)).toEqual([[`${NOTIFY}/mail.ts`, `${NOTIFY}/mail.ts`]]);
    expect(lineCountsOf(states)[`${CHANNEL}#announce -> ${NOTIFY}/mail.ts`]).toBe(1);
  });
});

describe('a search in the Whole project view', () => {
  it('opens the level of the file of the found function', () => {
    const states = projectStates();
    expect(states.reveal(`${SERVICE}/refund.ts#refund`)).toBe(true);
    expect(crumbsOf(states)).toEqual(['src/', 'orders/', 'service/', 'refund.ts']);
    expect(states.functionBoxOf(`${SERVICE}/refund.ts#refund`)).toBeDefined();
  });

  it('finds a function in another folder from a file level', () => {
    const states = projectStates();
    openLevel(states, CHANNEL);
    states.reveal(`${CARRIERS}/courier.ts#express`);
    expect(crumbsOf(states)).toEqual(['src/', 'shipping/carriers/', 'courier.ts']);
  });
});
