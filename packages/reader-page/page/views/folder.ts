import type { FunctionId } from '@callmap/graph-document';
import { byText } from '../order.ts';
import type { ReaderPageData } from '../data.ts';
import { foldersAbove, nestedSceneOf } from '../nested-scene.ts';
import type { View } from '../view.ts';

export const foldersOf = (data: ReaderPageData): readonly string[] =>
  [...new Set(data.review.allFunctions.flatMap(({ file }) => foldersAbove(file)))].sort(byText);

const holds = (folder: string | undefined, file: string): boolean =>
  folder !== undefined && file.startsWith(`${folder}/`);

export const folderView: View = {
  name: 'Folder',
  sceneOf: (data, opened, choice) => {
    const folder = choice?.kind === 'folder' ? choice.folder : undefined;
    const functions = data.review.allFunctions;
    const inside = new Set(functions.filter(({ file }) => holds(folder, file)).map(({ id }) => id));
    const calls = data.review.callsAmong(new Set(functions.map(({ id }) => id)), inside);
    const outside = new Set<FunctionId>(
      [...opened, ...calls.flatMap(({ caller, callee }) => [caller, callee])].filter(
        (id) => !inside.has(id),
      ),
    );
    return nestedSceneOf(
      data,
      functions.filter(({ id }) => inside.has(id) || outside.has(id)),
      calls,
      outside,
    );
  },
};
