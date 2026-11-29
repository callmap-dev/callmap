import { sceneOf } from '../scene.ts';
import type { View } from '../view.ts';

export const routeView: View = {
  name: 'Route',
  sceneOf: (data, _opened, choice) => {
    const from = choice?.kind === 'tree' ? choice.from : data.review.entryPoints[0]?.id;
    if (from === undefined) return sceneOf(data, [], []);
    const { functions, calls } = data.review.routeOf(from);
    return sceneOf(data, functions, calls);
  },
  choiceShowing: (data, id) => ({
    kind: 'tree',
    from: data.review.routeEntryByFunction[id] ?? id,
  }),
};
