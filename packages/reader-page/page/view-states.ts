import type { FunctionId } from '@callmap/graph-document';
import type { ReaderPageData } from './data.ts';
import type { Crumb, Levels } from './levels.ts';
import type { FunctionBox, Scene } from './scene.ts';
import { overLimitOf } from './view.ts';
import type { Choice, OverLimit, View } from './view.ts';

export interface OpenLevel {
  readonly path: string;
  readonly crumbs: readonly Crumb[];
  readonly parent: string | undefined;
  readonly scene: Scene;
}

export interface ViewFrame {
  readonly view: View;
  readonly choice: Choice | undefined;
  readonly opened: ReadonlySet<FunctionId>;
  readonly over: OverLimit | undefined;
  readonly scene: Scene;
}

export interface ViewStates {
  readonly currentView: () => View;
  readonly frame: () => ViewFrame;
  readonly openLevel: () => OpenLevel | undefined;
  readonly functionBoxOf: (id: FunctionId) => FunctionBox | undefined;
  readonly showView: (name: string) => boolean;
  readonly choose: (choice: Choice) => void;
  readonly openNextHops: (ids: readonly FunctionId[]) => boolean;
  readonly clearNextHops: () => boolean;
  readonly reveal: (id: FunctionId) => boolean;
}

interface ViewState {
  readonly view: View;
  readonly opened: Set<FunctionId>;
  choice: Choice | undefined;
  over: OverLimit | undefined;
  scene: Scene | undefined;
  fitted: boolean;
}

const levelHolds = (levels: Levels, level: string, id: FunctionId): boolean =>
  levels.sceneOf(level).boxes.some((box) => box.kind === 'function' && box.id === id);

const levelChoiceOf = (
  open: string | undefined,
  levels: Levels,
  place: FunctionId | undefined,
): Choice => {
  if (place !== undefined && (open === undefined || !levelHolds(levels, open, place))) {
    const file = levels.fileOf(place);
    if (file !== undefined) return { kind: 'level', path: file };
  }
  if (open !== undefined && levels.holds(open)) return { kind: 'level', path: open };
  return { kind: 'level', path: levels.top };
};

export const viewStatesOf = (
  data: ReaderPageData,
  views: readonly [View, ...View[]],
): ViewStates => {
  const states = views.map((view): ViewState => ({
    view,
    opened: new Set(),
    choice: view.firstChoice?.(data),
    over: undefined,
    scene: undefined,
    fitted: false,
  })) as [ViewState, ...ViewState[]];
  let current = states[0];

  const fit = (state: ViewState, place?: FunctionId): void => {
    const { view, opened } = state;
    state.fitted = true;
    state.scene = undefined;
    if (view.callLimitOf === undefined || view.levelsOf === undefined) return;
    const whole = view.sceneOf(data, opened, undefined);
    state.over = overLimitOf(view, data, whole);
    if (state.over === undefined) {
      state.choice = undefined;
      state.scene = whole;
      return;
    }
    const open = state.choice?.kind === 'level' ? state.choice.path : undefined;
    state.choice = levelChoiceOf(open, view.levelsOf(data, opened), place);
  };

  const frame = (): ViewFrame => {
    if (!current.fitted) fit(current);
    const { view, choice, opened, over } = current;
    current.scene ??= view.sceneOf(data, opened, choice);
    return { view, choice, opened, over, scene: current.scene };
  };

  const levelsOpen = (): Levels | undefined => {
    const { view, choice, opened } = frame();
    return choice?.kind === 'level' ? view.levelsOf?.(data, opened) : undefined;
  };

  const openLevel = (): OpenLevel | undefined => {
    const levels = levelsOpen();
    const { choice, scene } = frame();
    if (levels === undefined || choice?.kind !== 'level') return undefined;
    const crumbs = levels.crumbsOf(choice.path);
    return { path: choice.path, crumbs, parent: crumbs.at(-2)?.path, scene };
  };

  const functionBoxOf = (id: FunctionId): FunctionBox | undefined =>
    frame().scene.boxes.find((box): box is FunctionBox => box.kind === 'function' && box.id === id);

  const choose = (choice: Choice): void => {
    current.choice = choice;
    if (choice.kind !== 'level') current.opened.clear();
    fit(current);
  };

  const openNextHops = (ids: readonly FunctionId[]): boolean => {
    const levels = levelsOpen();
    const fresh = ids.filter(
      (id) =>
        !current.opened.has(id) &&
        functionBoxOf(id) === undefined &&
        levels?.fileOf(id) === undefined,
    );
    if (fresh.length === 0) return false;
    for (const id of fresh) current.opened.add(id);
    fit(current, ids[0]);
    return true;
  };

  const clearNextHops = (): boolean => {
    if (current.opened.size === 0) return false;
    current.opened.clear();
    fit(current);
    return true;
  };

  const reveal = (id: FunctionId): boolean => {
    if (functionBoxOf(id) !== undefined) return false;
    const file = levelsOpen()?.fileOf(id);
    const choice: Choice | undefined =
      file === undefined ? current.view.choiceShowing?.(data, id) : { kind: 'level', path: file };
    if (choice === undefined) return openNextHops([id]);
    choose(choice);
    return true;
  };

  const showView = (name: string): boolean => {
    const target = states.find(({ view }) => view.name === name);
    if (target === undefined || target === current) return false;
    current = target;
    return true;
  };

  return {
    currentView: () => current.view,
    frame,
    openLevel,
    functionBoxOf,
    showView,
    choose,
    openNextHops,
    clearNextHops,
    reveal,
  };
};
