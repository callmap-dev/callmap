import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { templateWithContentPolicy } from '../build/page-template.ts';
import type { HostMessage, PageMessage } from '../page/page-messages.ts';
import { readerPagesOf, settled } from './reader-pages.ts';

declare global {
  interface Window {
    postedMessages: PageMessage[];
    brokenPolicies: string[];
  }
}

const RECEIPT = 'src/cart.ts#receipt';
const LOOK = { viewport: { width: 1400, height: 900 }, colorScheme: 'light' } as const;

const readerPageOf = readerPagesOf(
  { review: 'typescript/review' },
  {
    html: (page) => templateWithContentPolicy(page, 'dGVzdA'),
    beforeScripts: () => {
      window.postedMessages = [];
      window.brokenPolicies = [];
      document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) => {
        window.brokenPolicies.push(`${violatedDirective} ${blockedURI}`);
      });
      Object.assign(window, {
        acquireVsCodeApi: () => ({
          postMessage: (message: PageMessage) => window.postedMessages.push(message),
        }),
      });
    },
  },
);

const postedMessagesOf = (page: Page): Promise<readonly PageMessage[]> =>
  page.evaluate(() => window.postedMessages);

const sendToPage = (page: Page, message: HostMessage): Promise<void> =>
  page.evaluate((sent) => {
    window.postMessage(sent);
  }, message);

const codePanelOf = (page: Page) => page.getByRole('region', { name: 'Code' });

const selectFromHost = async (page: Page, id: string, name: string): Promise<void> => {
  await sendToPage(page, { kind: 'select-function', id });
  await codePanelOf(page).getByRole('heading', { name, exact: true }).waitFor();
  await settled(page);
};

describe('the reader page in a webview', () => {
  it('draws the graph with ELK in a worker and shows the code, with no break of its content policy', async () => {
    const page = await readerPageOf('review', LOOK);
    await selectFromHost(page, RECEIPT, 'receipt');
    expect(page.workers()).toHaveLength(1);
    expect(await page.locator('.cm-content').count()).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.brokenPolicies)).toEqual([]);
  });

  it('tells the host when it can take a message', async () => {
    const page = await readerPageOf('review', LOOK);
    expect(await postedMessagesOf(page)).toEqual([{ kind: 'page-ready' }]);
  });

  it('selects the function that the host names', async () => {
    const page = await readerPageOf('review', LOOK);
    await selectFromHost(page, RECEIPT, 'receipt');
    expect(await page.locator(`#graph [data-box="${RECEIPT}"]`).getAttribute('class')).toContain(
      'selected',
    );
  });

  it('selects a function that the Diff view does not show yet', async () => {
    const page = await readerPageOf('review', LOOK);
    const box = page.locator('#graph [data-box="src/report.ts#heading"]');
    expect(await box.count()).toBe(0);
    await selectFromHost(page, 'src/report.ts#heading', 'heading');
    expect(await box.getAttribute('class')).toContain('selected');
  });

  it('keeps the selected function in sight when the editor makes the page narrow', async () => {
    const page = await readerPageOf('review', LOOK);
    await selectFromHost(page, RECEIPT, 'receipt');
    await page.setViewportSize({ width: 626, height: 900 });
    await page.getByRole('button', { name: 'Open the left panel' }).waitFor();
    await settled(page);
    const graph = await page.locator('#graph').boundingBox();
    const box = await page.locator(`#graph [data-box="${RECEIPT}"]`).boundingBox();
    if (graph === null || box === null) throw new Error('the page shows no graph or no box');
    expect(graph.width).toBeGreaterThanOrEqual(240);
    expect(box.x).toBeGreaterThanOrEqual(graph.x);
    expect(box.x + box.width).toBeLessThanOrEqual(graph.x + graph.width);
    const panel = await codePanelOf(page).boundingBox();
    expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeLessThanOrEqual(626);
  });

  it('gives the file path and the button a line each when the code panel is too narrow for both', async () => {
    const page = await readerPageOf('review', LOOK);
    await selectFromHost(page, RECEIPT, 'receipt');
    await page.setViewportSize({ width: 394, height: 900 });
    await page.getByRole('button', { name: 'Open the left panel' }).waitFor();
    await settled(page);
    const button = await codePanelOf(page)
      .getByRole('button', { name: 'Open the file' })
      .boundingBox();
    const place = await codePanelOf(page).locator('.code-place').boundingBox();
    if (button === null || place === null) throw new Error('the code panel shows no place');
    expect(button.y).toBeGreaterThan(place.y + button.height);
    expect(place.height).toBeLessThan(80);
  });

  it('does nothing for a message that is not from the list of messages', async () => {
    const page = await readerPageOf('review', LOOK);
    await page.evaluate((id) => {
      window.postMessage({ kind: 'another', id });
      window.postMessage(id);
    }, RECEIPT);
    await selectFromHost(page, RECEIPT, 'receipt');
    expect(await postedMessagesOf(page)).toEqual([{ kind: 'page-ready' }]);
  });

  it('sends the file and the line of the function to the host, and holds no link to an editor', async () => {
    const page = await readerPageOf('review', LOOK);
    await selectFromHost(page, RECEIPT, 'receipt');
    await codePanelOf(page).getByRole('button', { name: 'Open the file' }).click();
    const place = await codePanelOf(page).locator('.code-place').textContent();
    const messages = await postedMessagesOf(page);
    expect(messages.at(-1)).toEqual({
      kind: 'open-file',
      location: { file: 'src/cart.ts', line: Number(/:(\d+)/.exec(place ?? '')?.[1]) },
    });
    expect(await page.getByRole('link').count()).toBe(0);
  });

  it('has no button for a removed function, because its file is not in the working tree', async () => {
    const page = await readerPageOf('review', LOOK);
    const removed = await page
      .locator('#graph [data-box].removed')
      .first()
      .getAttribute('data-box');
    await selectFromHost(page, removed ?? '', removed?.split('#')[1] ?? '');
    expect(await codePanelOf(page).getByRole('button', { name: 'Open the file' }).count()).toBe(0);
  });
});
