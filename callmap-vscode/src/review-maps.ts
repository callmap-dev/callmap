import { randomBytes } from 'node:crypto';
import { Uri, ViewColumn, window } from 'vscode';
import type { Disposable, WebviewPanel } from 'vscode';
import type { Location } from '@callmap/editor-link';
import type { FunctionId } from '@callmap/graph-document';
import { isPageMessage } from '@callmap/reader-page/page-messages';
import type { HostMessage } from '@callmap/reader-page/page-messages';
import { templateWithContentPolicy } from '@callmap/reader-page/page-template';
import { pageOfTemplate } from '@callmap/review-input';
import type { BranchReview, LanguageReview } from './branch-review.ts';

export interface MapSettings {
  readonly pageTemplate: () => string;
  readonly iconFolder: string;
  readonly onOpenFile: (review: LanguageReview, column: ViewColumn, location: Location) => void;
}

interface ReviewMap {
  readonly panel: WebviewPanel;
  review: LanguageReview;
  ready: boolean;
  waiting: FunctionId | undefined;
}

export interface ReviewMaps extends Disposable {
  readonly open: (review: LanguageReview) => void;
  readonly select: (review: LanguageReview, id: FunctionId) => ViewColumn;
  /** Gives each open map its new review. A map of a language that failed keeps its last review. */
  readonly update: (review: BranchReview) => void;
}

const columnOf = ({ viewColumn }: WebviewPanel): ViewColumn => viewColumn ?? ViewColumn.One;

export const reviewMapsOf = ({ pageTemplate, iconFolder, onOpenFile }: MapSettings): ReviewMaps => {
  const maps = new Map<string, ReviewMap>();

  const post = ({ panel }: ReviewMap, message: HostMessage): void => {
    void panel.webview.postMessage(message);
  };

  const load = (map: ReviewMap, review: LanguageReview): void => {
    map.review = review;
    map.ready = false;
    const nonce = randomBytes(16).toString('base64');
    map.panel.webview.html = pageOfTemplate(
      templateWithContentPolicy(pageTemplate(), nonce),
      review.input,
    );
  };

  const receive = (map: ReviewMap, message: unknown): void => {
    if (!isPageMessage(message)) return;
    if (message.kind === 'open-file') {
      onOpenFile(map.review, columnOf(map.panel), message.location);
      return;
    }
    map.ready = true;
    if (map.waiting !== undefined) post(map, { kind: 'select-function', id: map.waiting });
    map.waiting = undefined;
  };

  const newMapOf = (review: LanguageReview): ReviewMap => {
    const { distribution, name } = review.language;
    const panel = window.createWebviewPanel(
      'callmap.review',
      `Callmap: ${name}`,
      { viewColumn: ViewColumn.One, preserveFocus: true },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] },
    );
    panel.iconPath = {
      light: Uri.joinPath(Uri.file(iconFolder), 'callmap.svg'),
      dark: Uri.joinPath(Uri.file(iconFolder), 'callmap-dark.svg'),
    };
    const map: ReviewMap = { panel, review, ready: false, waiting: undefined };
    maps.set(distribution, map);
    panel.onDidDispose(() => maps.delete(distribution));
    panel.webview.onDidReceiveMessage((message: unknown) => {
      receive(map, message);
    });
    load(map, review);
    return map;
  };

  const shownMapOf = (review: LanguageReview): ReviewMap => {
    const known = maps.get(review.language.distribution);
    if (known === undefined) return newMapOf(review);
    known.panel.reveal(columnOf(known.panel), true);
    return known;
  };

  const closeAll = (): void => {
    for (const { panel } of [...maps.values()]) panel.dispose();
  };

  return {
    open: (review) => {
      shownMapOf(review);
    },
    select: (review, id) => {
      const map = shownMapOf(review);
      if (map.ready) post(map, { kind: 'select-function', id });
      else map.waiting = id;
      return columnOf(map.panel);
    },
    update: ({ reviews, failures }) => {
      for (const [distribution, map] of [...maps]) {
        const isOfMap = ({ language }: Pick<LanguageReview, 'language'>): boolean =>
          language.distribution === distribution;
        const review = reviews.find(isOfMap);
        if (review !== undefined) load(map, review);
        else if (!failures.some(isOfMap)) map.panel.dispose();
      }
    },
    dispose: closeAll,
  };
};
