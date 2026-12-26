import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import type { RunState } from './run-folder.ts';

export const ACTION_TIMEOUT = 5_000;
const SETTLE_TIMEOUT = 30_000;
const PAGE_SIZE = { width: 1600, height: 1000 };

export const settled = async (page: Page, timeout = SETTLE_TIMEOUT): Promise<void> => {
  await page.waitForFunction(
    () =>
      document.getElementById('graph')?.getAttribute('aria-busy') === 'false' &&
      document.querySelector('[aria-busy="true"]') === null,
    undefined,
    { timeout },
  );
};

export const withPage = async <Result>(
  { browser: started }: RunState,
  act: (page: Page, errors: readonly string[]) => Promise<Result>,
): Promise<Result> => {
  if (started?.port === undefined) throw new Error('this run has no browser');
  // Without noDefaults, each connection would change the window size and the colour scheme.
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${String(started.port)}`, {
    noDefaults: true,
    timeout: ACTION_TIMEOUT,
  });
  try {
    const pages = browser.contexts().flatMap((context) => context.pages());
    const [page] = pages;
    if (page === undefined || pages.length > 1)
      throw new Error(`the browser of this run has ${String(pages.length)} pages, not 1`);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    return await act(page, errors);
  } finally {
    await browser.close();
  }
};

const pageSizeOf = (page: Page): Promise<{ readonly width: number; readonly height: number }> =>
  page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));

/** Size the window itself, because an emulated size ends with the connection. */
export const sizeWindow = async (page: Page): Promise<void> => {
  const session = await page.context().newCDPSession(page);
  const { windowId, bounds } = await session.send('Browser.getWindowForTarget');
  const inner = await pageSizeOf(page);
  await session.send('Browser.setWindowBounds', {
    windowId,
    bounds: {
      width: PAGE_SIZE.width + (bounds.width ?? inner.width) - inner.width,
      height: PAGE_SIZE.height + (bounds.height ?? inner.height) - inner.height,
    },
  });
  await page.waitForFunction(
    ({ width, height }) => window.innerWidth === width && window.innerHeight === height,
    PAGE_SIZE,
    { timeout: ACTION_TIMEOUT },
  );
};
