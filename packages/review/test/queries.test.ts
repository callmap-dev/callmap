import { describe, expect, it } from 'vitest';
import type { Call, GraphDocument, GraphFunction } from '@callmap/graph-document';
import { reviewOf } from '../src/index.ts';
import type { Review } from '../src/index.ts';

const fn = (id: string, sourceHash = `${id}@1`, firstLine = 1): GraphFunction => {
  const [file = '', name = ''] = id.split('#');
  return { id, name, file, firstLine, lastLine: firstLine + 2, sourceHash };
};

const call = (caller: string, callee: string, line = 2): Call => ({ caller, callee, line });

const graph = (
  functions: readonly GraphFunction[],
  calls: readonly Call[] = [],
): GraphDocument => ({
  language: 'example',
  checker: { name: 'Example', version: '1.0.0' },
  scope: [],
  files: [...new Set(functions.map(({ file }) => file))],
  functions,
  calls,
  openEnds: [],
});

const reviewOfSides = (base: GraphDocument, branch: GraphDocument): Review =>
  reviewOf({ base: [base], branch: [branch] });

const unchanged = (document: GraphDocument): Review => reviewOfSides(document, document);

const A = 'src/a.ts#a';
const B = 'src/a.ts#b';
const C = 'src/c.ts#c';
const D = 'src/d.ts#d';
const E = 'lib/e.go#e';

describe('the function of an id', () => {
  it('gives a function of the branch with no mark when the branch did not change it', () => {
    expect(unchanged(graph([fn(A)])).functionOf(A)).toEqual(fn(A));
  });

  it('gives a function of every graph document of each side', () => {
    const review = reviewOf({
      base: [graph([]), { ...graph([fn(D)]), language: 'second' }],
      branch: [graph([]), { ...graph([fn(E)]), language: 'second' }],
    });
    expect(review.functionOf(D)).toEqual({ ...fn(D), mark: 'removed' });
    expect(review.functionOf(E)).toEqual({ ...fn(E), mark: 'added' });
  });

  it('gives a removed function with its mark and its place in the base', () => {
    expect(reviewOfSides(graph([fn(A, 'a', 7)]), graph([])).functionOf(A)).toEqual({
      ...fn(A, 'a', 7),
      mark: 'removed',
    });
  });

  it('gives no function for an id that no side holds', () => {
    expect(unchanged(graph([fn(A)])).functionOf(B)).toBeUndefined();
  });
});

describe('the calls among a set of functions', () => {
  const review = reviewOfSides(
    graph([fn(A, 'old'), fn(B), fn(C), fn(D)], [call(A, B), call(B, C)]),
    graph([fn(A, 'new'), fn(B), fn(C), fn(D)], [call(A, C), call(B, C), call(C, D)]),
  );

  it('holds each call with both ends in the set, with its mark', () => {
    expect(review.callsAmong(new Set([A, B, C]))).toEqual([
      { caller: A, callee: B, mark: 'removed' },
      { caller: A, callee: C, mark: 'added' },
      { caller: B, callee: C, mark: 'kept' },
    ]);
  });

  it('holds a kept call of the branch that no changed function makes', () => {
    expect(review.callsAmong(new Set([C, D]))).toEqual([{ caller: C, callee: D, mark: 'kept' }]);
  });

  it('holds no call with one end out of the set', () => {
    expect(review.callsAmong(new Set([A, D]))).toEqual([]);
  });

  it('holds only the calls with an end in the touched functions, when the reader gives them', () => {
    expect(review.callsAmong(new Set([A, B, C, D]), new Set([D]))).toEqual([
      { caller: C, callee: D, mark: 'kept' },
    ]);
  });
});

describe('the next hop of a function', () => {
  it('holds the callers and then the callees of the function in the branch graph', () => {
    const review = unchanged(graph([fn(A), fn(B), fn(C)], [call(B, C), call(A, B)]));
    expect(review.nextHopOf(B)).toEqual([A, C]);
  });

  it('holds no function of a call that only the base holds', () => {
    const review = reviewOfSides(
      graph([fn(A), fn(B, 'old')], [call(A, B)]),
      graph([fn(A), fn(B, 'new')]),
    );
    expect(review.nextHopOf(A)).toEqual([]);
  });
});

describe('the route of an entry point', () => {
  it('holds the entry point and every function that it reaches, down to the last callee', () => {
    const review = unchanged(graph([fn(A), fn(B), fn(C), fn(D)], [call(A, B), call(B, C)]));
    expect(review.routeOf(A).functions.map(({ id }) => id)).toEqual([A, B, C]);
  });

  it('holds each function once, so a cycle ends', () => {
    const review = unchanged(
      graph([fn(A), fn(B), fn(C)], [call(A, B), call(B, C), call(C, B), call(C, C)]),
    );
    expect(review.routeOf(A).functions.map(({ id }) => id)).toEqual([A, B, C]);
  });

  it('holds only the entry point when it calls nothing', () => {
    const review = unchanged(graph([fn(A), fn(B)]));
    expect(review.routeOf(A)).toEqual({ functions: [fn(A)], calls: [] });
  });

  it('holds the calls among the functions of the route, with their marks', () => {
    const review = reviewOfSides(
      graph([fn(A, 'old'), fn(B), fn(C)], [call(A, B), call(C, B)]),
      graph([fn(A, 'new'), fn(B), fn(C)], [call(A, C), call(C, B)]),
    );
    expect(review.routeOf(A).calls).toEqual([
      { caller: A, callee: B, mark: 'removed' },
      { caller: A, callee: C, mark: 'added' },
      { caller: C, callee: B, mark: 'kept' },
    ]);
  });

  it('gives the same route each time, so a render does not walk the calls again', () => {
    const review = unchanged(graph([fn(A), fn(B)], [call(A, B)]));
    expect(review.routeOf(A)).toBe(review.routeOf(A));
  });
});
