import type { FunctionId } from '@callmap/graph-document';
import type { FunctionMark } from '@callmap/review';
import type { ReaderPageData } from './data.ts';
import { drawingOf } from './drawing.ts';
import { viewLayoutsOf } from './layout.ts';
import type { Laid, LaidFunction, Rect } from './layout.ts';
import type { ReaderPage } from './reader-page.ts';
import { isHiddenBy } from './scene.ts';
import type { FunctionBox } from './scene.ts';
import { tabBarOf } from './tabs.ts';
import { choiceTextOf } from './view.ts';
import type { Choice, OverLimit, View } from './view.ts';
import { viewStatesOf } from './view-states.ts';

export interface Interaction {
  readonly page: Omit<ReaderPage, 'sources' | 'host'>;
  readonly render: () => Promise<void>;
}

export interface PageElements {
  readonly graph: HTMLElement;
  readonly panels: HTMLElement;
  readonly tabs: HTMLElement;
}

const middleOf = ({ y, height }: Rect): number => y + height / 2;

const nextAlongCalls = (
  { boxes, lines }: Laid,
  from: string,
  along: 'callers' | 'callees',
  hidden: ReadonlySet<FunctionMark>,
): LaidFunction | undefined => {
  const start = boxes.find(({ id }) => id === from);
  if (start === undefined) return undefined;
  const ends = new Set(
    lines.flatMap((line) => {
      if (along === 'callees') return line.from === from ? [line.to] : [];
      return line.to === from ? [line.from] : [];
    }),
  );
  const distanceOf = (box: Rect): number => Math.abs(middleOf(box) - middleOf(start));
  return boxes
    .filter(
      (box): box is LaidFunction =>
        box.kind === 'function' && ends.has(box.id) && !isHiddenBy(hidden, box),
    )
    .sort((left, right) => distanceOf(left) - distanceOf(right) || left.x - right.x)[0];
};

export const interactionOf = (
  data: ReaderPageData,
  { graph, panels, tabs }: PageElements,
  views: readonly [View, ...View[]],
): Interaction => {
  const drawing = drawingOf(graph);
  const boxHandlers: ((box: FunctionBox) => void)[] = [];
  const viewHandlers: ((view: View) => void)[] = [];
  const choiceHandlers: ((view: View, choice: Choice) => void)[] = [];
  const overLimitHandlers: ((over: OverLimit | undefined) => void)[] = [];
  const hiddenMarkHandlers: ((hidden: ReadonlySet<FunctionMark>) => void)[] = [];
  const hiddenMarks = new Set<FunctionMark>();
  const overviewMapHandlers: ((collapsed: boolean) => void)[] = [];
  let overviewMapCollapsed = false;
  const states = viewStatesOf(data, views);
  const laidByView = new Map<View, Promise<Laid>>();
  let selected: FunctionId | undefined;
  let hovered: string | undefined;
  let drawn: View | undefined;
  const layouts = viewLayoutsOf(graph);

  const tellOverLimit = (over: OverLimit | undefined): void => {
    for (const handler of overLimitHandlers) handler(over);
  };

  const tellChoice = (): void => {
    const { view, choice } = states.frame();
    drawn = undefined;
    if (choice !== undefined) for (const handler of choiceHandlers) handler(view, choice);
  };

  const paint = (view: View, laid: Laid, anchor?: FunctionId): void => {
    if (states.currentView() !== view) return;
    tellOverLimit(states.frame().over);
    drawing.draw(laid, anchor);
    hovered = undefined;
    drawing.highlight(selected, hovered);
    if (drawn !== view) drawing.camera.open(selected);
    drawn = view;
  };

  const render = (anchor?: FunctionId): Promise<void> => {
    const { view, choice, opened, scene } = states.frame();
    const layout = layouts.layoutOf({ view, choice, opened, scene });
    laidByView.set(view, layout);
    return layouts.whileBusy(async () => {
      paint(view, await layout, anchor);
    });
  };

  const renderChange = (change: () => boolean, anchor?: FunctionId): Promise<void> => {
    const before = choiceTextOf(states.frame().choice);
    if (!change()) return layouts.idle();
    if (choiceTextOf(states.frame().choice) !== before) tellChoice();
    return render(anchor);
  };

  const highlight = (id: FunctionId | undefined): void => {
    selected = id;
    drawing.highlight(selected, hovered);
  };

  drawing.onBoxHover((id) => {
    if (id === hovered) return;
    hovered = id;
    drawing.highlight(selected, hovered);
  });

  const select = (box: FunctionBox): void => {
    highlight(box.id);
    for (const handler of boxHandlers) handler(box);
  };
  drawing.onBoxClick(select);
  drawing.onLevelBoxClick(({ opens }) => {
    void choose(opens);
  });
  drawing.onEmptyClick(() => {
    highlight(undefined);
  });
  graph.ownerDocument.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') highlight(undefined);
  });
  const step = (along: 'callers' | 'callees'): void => {
    if (selected === undefined) return;
    const next = nextAlongCalls(drawing.level(), selected, along, hiddenMarks);
    if (next === undefined) return;
    select(next);
    drawing.camera.keepInView(next.id);
    graph.querySelector<SVGElement>(`[data-box="${CSS.escape(next.id)}"]`)?.focus();
  };
  const graphKeys: Readonly<Record<string, () => void>> = {
    f: drawing.camera.fit,
    F: drawing.camera.fit,
    0: drawing.camera.reset,
    ArrowLeft: () => {
      step('callers');
    },
    ArrowRight: () => {
      step('callees');
    },
  };
  const isOnDrawing = (target: EventTarget | null): boolean =>
    target instanceof Element && target.closest('svg.drawing') !== null;
  graph.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !isOnDrawing(event.target)) return;
    const act = graphKeys[event.key];
    if (act === undefined) return;
    event.preventDefault();
    act();
  });

  const toggleMark = (mark: FunctionMark): void => {
    if (hiddenMarks.has(mark)) hiddenMarks.delete(mark);
    else hiddenMarks.add(mark);
    for (const handler of hiddenMarkHandlers) handler(hiddenMarks);
  };

  const keepSelectionInView = (): void => {
    if (selected !== undefined) drawing.camera.keepInView(selected);
  };

  const toggleOverviewMap = (): void => {
    overviewMapCollapsed = !overviewMapCollapsed;
    // The CSS reads this attribute, so the map and the zoom controls move before any handler measures them.
    graph.toggleAttribute('data-overview-map-collapsed', overviewMapCollapsed);
    for (const handler of overviewMapHandlers) handler(overviewMapCollapsed);
    if (!overviewMapCollapsed) keepSelectionInView();
  };

  const show = (ids: readonly FunctionId[], anchor?: FunctionId): Promise<void> =>
    renderChange(() => states.openNextHops(ids), anchor);

  const clearNextHops = (): Promise<void> => renderChange(states.clearNextHops);

  const choose = (choice: Choice): Promise<void> => {
    states.choose(choice);
    tellChoice();
    return render();
  };

  const open = async (id: FunctionId): Promise<void> => {
    await renderChange(() => states.reveal(id));
    const box = states.functionBoxOf(id);
    if (box === undefined) return;
    drawing.camera.focus(id);
    select(box);
  };

  const showView = (name: string): Promise<void> => {
    if (!states.showView(name)) return layouts.idle();
    const view = states.currentView();
    tabBar.select(name);
    for (const handler of viewHandlers) handler(view);
    tellOverLimit(states.frame().over);
    const laid = laidByView.get(view);
    if (laid === undefined) return render();
    return layouts.whileBusy(async () => {
      paint(view, await laid);
    });
  };

  const tabBar = tabBarOf(
    tabs,
    views.map(({ name, countOf }) => ({ name, count: countOf?.(data) })),
    graph.id,
    (name) => {
      void showView(name);
    },
  );
  tabBar.select(states.currentView().name);

  const page: Omit<ReaderPage, 'sources' | 'host'> = {
    data,
    graph,
    camera: drawing.camera,
    level: drawing.level,
    onLevelChange: drawing.onLevelChange,
    panels,
    onBoxClick: (handler) => {
      boxHandlers.push(handler);
    },
    onLineClick: drawing.onLineClick,
    onHighlight: drawing.onHighlight,
    onViewChange: (handler) => {
      viewHandlers.push(handler);
    },
    onChoiceChange: (handler) => {
      choiceHandlers.push(handler);
    },
    currentView: states.currentView,
    openLevel: states.openLevel,
    hasNextHops: () => states.frame().opened.size > 0,
    clearNextHops,
    onOverLimitChange: (handler) => {
      overLimitHandlers.push(handler);
    },
    hiddenMarks: () => hiddenMarks,
    toggleMark,
    onHiddenMarksChange: (handler) => {
      hiddenMarkHandlers.push(handler);
    },
    overviewMapCollapsed: () => overviewMapCollapsed,
    toggleOverviewMap,
    onOverviewMapToggle: (handler) => {
      overviewMapHandlers.push(handler);
    },
    show,
    open,
    keepSelectionInView,
    showView,
    choose,
  };
  return {
    page,
    render: () => {
      if (states.frame().choice !== undefined) tellChoice();
      return render();
    },
  };
};
