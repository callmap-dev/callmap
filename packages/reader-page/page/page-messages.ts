import type { Location } from '@callmap/editor-link';
import type { FunctionId } from '@callmap/graph-document';

/** The page tells the host that it can take a message. */
export interface PageReadyMessage {
  readonly kind: 'page-ready';
}

export interface OpenFileMessage {
  readonly kind: 'open-file';
  readonly location: Location;
}

/** What the page sends to the host of its webview. */
export type PageMessage = PageReadyMessage | OpenFileMessage;

/** What the host of the webview sends to the page. */
export interface SelectFunctionMessage {
  readonly kind: 'select-function';
  readonly id: FunctionId;
}

export type HostMessage = SelectFunctionMessage;

const fieldOf = (value: unknown, name: string): unknown =>
  typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined;

const isLocation = (value: unknown): value is Location => {
  const line = fieldOf(value, 'line');
  return (
    typeof fieldOf(value, 'file') === 'string' && Number.isSafeInteger(line) && Number(line) > 0
  );
};

export const isPageMessage = (value: unknown): value is PageMessage => {
  const kind = fieldOf(value, 'kind');
  return kind === 'page-ready' || (kind === 'open-file' && isLocation(fieldOf(value, 'location')));
};

export const isHostMessage = (value: unknown): value is HostMessage =>
  fieldOf(value, 'kind') === 'select-function' && typeof fieldOf(value, 'id') === 'string';
