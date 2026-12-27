import { isHostMessage } from './page-messages.ts';
import type { HostMessage, PageMessage } from './page-messages.ts';

export interface WebviewHost {
  readonly post: (message: PageMessage) => void;
  readonly onMessage: (handler: (message: HostMessage) => void) => void;
}

declare const acquireVsCodeApi:
  (() => { readonly postMessage: (message: PageMessage) => void }) | undefined;

/** The host exists only in a webview of VS Code. VS Code lets a page acquire its API once. */
export const webviewHostOf = (): WebviewHost | undefined => {
  if (typeof acquireVsCodeApi !== 'function') return undefined;
  const api = acquireVsCodeApi();
  return {
    post: (message) => {
      api.postMessage(message);
    },
    onMessage: (handler) => {
      window.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
        if (isHostMessage(data)) handler(data);
      });
    },
  };
};
