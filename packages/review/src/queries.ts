import type { FunctionId } from '@callmap/graph-document';
import type { MarkedCall } from './calls.ts';
import { callTreeOf } from './entry-points.ts';
import { oneHopFrom } from './hops.ts';
import type { Hops } from './hops.ts';
import type { ReviewFunction } from './whole-graph.ts';

export interface Route {
  readonly functions: readonly ReviewFunction[];
  readonly calls: readonly MarkedCall[];
}

export interface ReviewQueries {
  readonly functionOf: (id: FunctionId) => ReviewFunction | undefined;
  readonly callsAmong: (
    functions: ReadonlySet<FunctionId>,
    touching?: ReadonlySet<FunctionId>,
  ) => readonly MarkedCall[];
  readonly nextHopOf: (id: FunctionId) => readonly FunctionId[];
  readonly routeOf: (entry: FunctionId) => Route;
}

export interface QueriedGraph {
  readonly branchHops: Hops;
  readonly allFunctions: readonly ReviewFunction[];
  readonly allCalls: readonly MarkedCall[];
}

export const queriesOf = ({ branchHops, allFunctions, allCalls }: QueriedGraph): ReviewQueries => {
  const functionsById = new Map(allFunctions.map((shown) => [shown.id, shown]));
  const routes = new Map<FunctionId, Route>();

  const functionOf = (id: FunctionId): ReviewFunction | undefined => functionsById.get(id);

  const callsAmong = (
    functions: ReadonlySet<FunctionId>,
    touching: ReadonlySet<FunctionId> = functions,
  ): readonly MarkedCall[] =>
    allCalls.filter(
      ({ caller, callee }) =>
        functions.has(caller) &&
        functions.has(callee) &&
        (touching.has(caller) || touching.has(callee)),
    );

  const routeOf = (entry: FunctionId): Route => {
    const known = routes.get(entry);
    if (known !== undefined) return known;
    const tree = new Set(callTreeOf(branchHops, entry));
    const route = {
      functions: [...tree].flatMap((id) => functionOf(id) ?? []),
      calls: callsAmong(tree),
    };
    routes.set(entry, route);
    return route;
  };

  return {
    functionOf,
    callsAmong,
    nextHopOf: (id) => oneHopFrom(branchHops, id),
    routeOf,
  };
};
