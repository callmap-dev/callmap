import type { Locator, Page } from 'playwright-core';
import { ACTION_TIMEOUT } from './reader-page.ts';

type Role = Parameters<Page['getByRole']>[0];

export type Target =
  | { readonly kind: 'role'; readonly role: string; readonly name: string }
  | { readonly kind: 'box'; readonly id: string }
  | { readonly kind: 'line'; readonly from: string; readonly to: string };

const quoted = (value: string): string => JSON.stringify(value);

export const wordsOf = (target: Target): string => {
  switch (target.kind) {
    case 'role':
      return `the ${target.role} ${quoted(target.name)}`;
    case 'box':
      return `the box ${quoted(target.id)}`;
    case 'line':
      return `the line from ${quoted(target.from)} to ${quoted(target.to)}`;
  }
};

const shown = ':not([data-mark-hidden])';

const locatorOf = (page: Page, target: Target): Locator => {
  switch (target.kind) {
    case 'role':
      return page.getByRole(target.role as Role, { name: target.name, exact: true });
    case 'box':
      return page.locator(`#graph .box[data-box=${quoted(target.id)}]${shown}`);
    case 'line':
      return page.locator(
        `#graph [data-line][data-from=${quoted(target.from)}][data-to=${quoted(target.to)}]${shown}`,
      );
  }
};

const candidatesOf = async (page: Page, target: Target): Promise<readonly string[]> => {
  switch (target.kind) {
    case 'role': {
      const snapshot = await page.locator('body').ariaSnapshot();
      return snapshot
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith(`- ${target.role} `));
    }
    case 'box':
      return page
        .locator(`#graph .box[data-box]${shown}`)
        .evaluateAll((boxes) => boxes.map((box) => box.getAttribute('data-box') ?? ''));
    case 'line':
      return page
        .locator(`#graph [data-line]${shown}`)
        .evaluateAll((lines) =>
          lines.map((line) =>
            ['data-from', 'data-to'].map((end) => line.getAttribute(end) ?? '').join(' -> '),
          ),
        );
  }
};

export const oneMatchOf = async (page: Page, target: Target): Promise<Locator> => {
  const locator = locatorOf(page, target);
  const count = await locator.count();
  if (count === 1) {
    // A link to an editor opens a dialog that no one can see, and it then takes each later click.
    const link = await locator.evaluate((element) => element.closest('a')?.href);
    if (link !== undefined)
      throw new Error(`the link goes to another program. Check its address instead: ${link}`);
    return locator;
  }
  const candidates = await candidatesOf(page, target);
  throw new Error(
    [
      `${String(count)} matches for ${wordsOf(target)}. The page shows:`,
      ...(candidates.length === 0 ? ['nothing of that kind'] : candidates),
    ].join('\n  '),
  );
};

const clickLine = async (page: Page, line: Locator): Promise<void> => {
  const point = await line.evaluate((group) => {
    const path = group.querySelector<SVGPathElement>('path.line-path');
    const matrix = path?.getScreenCTM();
    if (path === null || matrix === null || matrix === undefined) return undefined;
    const length = path.getTotalLength();
    return [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9]
      .map((share) => path.getPointAtLength(length * share).matrixTransform(matrix))
      .map(({ x, y }) => ({ x, y }))
      .find(({ x, y }) => group.contains(document.elementFromPoint(x, y)));
  });
  if (point === undefined) throw new Error('no part of the line is free for the pointer');
  await page.mouse.click(point.x, point.y);
};

export const clickTarget = async (page: Page, target: Target): Promise<void> => {
  const match = await oneMatchOf(page, target);
  try {
    if (target.kind === 'line') await clickLine(page, match);
    else await match.click({ timeout: ACTION_TIMEOUT });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `the pointer cannot reach ${wordsOf(target)}. If it is past the edge of the graph, click the button "Fit" first. If a calls list covers it, press Escape first.\n${reason}`,
      { cause: error },
    );
  }
};
