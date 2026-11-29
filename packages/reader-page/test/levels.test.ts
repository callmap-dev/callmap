import { fireEvent, within } from '@testing-library/dom';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  boxElementOf,
  boxesOf,
  clickBox,
  framesAround,
  linesOf,
  loadReaderPage,
  openTab,
  settled,
} from './reader-page.ts';
import type { LoadedPage } from './reader-page.ts';
import { readerPageOfFile } from './review-input-file.ts';

const ORDERS = 'src/orders';
const MONEY = 'src/money';
const NOTIFY = 'src/notify';
const CARRIERS = 'src/shipping/carriers';
const API = 'src/orders/api';
const SERVICE = 'src/orders/service';
const TAX = 'src/tax';
const RATE = `${TAX}/rate.ts`;

let html = '';

beforeAll(async () => {
  html = await readerPageOfFile('typescript/levels');
});

const bodyOf = ({ window }: LoadedPage) => within(window.document.body);

const projectPage = async (): Promise<LoadedPage> => {
  const page = await loadReaderPage(html);
  await openTab(page, 'Whole project');
  return page;
};

const lineLabelsOf = (page: LoadedPage): Readonly<Record<string, string>> =>
  Object.fromEntries(linesOf(page).map(({ from, to, label }) => [`${from} -> ${to}`, label]));

const boxLabelsOf = (page: LoadedPage): Readonly<Record<string, string>> =>
  Object.fromEntries(boxesOf(page).map(({ id, label }) => [id, label]));

const ordersPage = async (): Promise<LoadedPage> => {
  const page = await projectPage();
  await clickBox(page, ORDERS);
  return page;
};

const breadcrumbOf = ({ window }: LoadedPage) =>
  within(within(window.document.body).getByRole('navigation', { name: 'Level' }));

describe('a folder level', () => {
  it('opens after a click on a folder box, with its child folders and the outside boxes', async () => {
    const page = await ordersPage();
    expect(boxLabelsOf(page)).toEqual({
      [API]: 'api/',
      [SERVICE]: 'service/',
      [MONEY]: 'src/money/',
      [NOTIFY]: 'src/notify/',
      [CARRIERS]: 'src/shipping/carriers/',
    });
    expect(framesAround(page, API).map(({ label }) => label)).toEqual(['src/orders/']);
    expect(framesAround(page, MONEY)).toEqual([]);
    expect(
      boxesOf(page)
        .filter(({ classes }) => classes.includes('outside'))
        .map(({ id }) => id),
    ).toEqual([MONEY, NOTIFY, CARRIERS]);
  });

  it('opens after Enter on a folder box', async () => {
    const page = await projectPage();
    fireEvent.keyDown(bodyOf(page).getByRole('button', { name: /^orders\// }), { key: 'Enter' });
    await settled(page);
    expect(boxLabelsOf(page)[API]).toBe('api/');
  });
});

describe('the breadcrumb', () => {
  it('shows only in the Whole project view', async () => {
    const page = await loadReaderPage(html);
    expect(bodyOf(page).queryByRole('navigation', { name: 'Level' })).toBeNull();
    await openTab(page, 'Whole project');
    expect(
      breadcrumbOf(page)
        .getAllByRole('button')
        .map((crumb) => crumb.textContent),
    ).toEqual(['src/']);
  });

  it('shows the way from the top level to the open level, and marks the open level', async () => {
    const page = await ordersPage();
    await clickBox(page, API);
    const crumbs = breadcrumbOf(page).getAllByRole('button');
    expect(crumbs.map((crumb) => crumb.textContent)).toEqual(['src/', 'orders/', 'api/']);
    expect(crumbs.map((crumb) => crumb.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'location',
    ]);
  });

  it('goes back up to a level with one click', async () => {
    const page = await ordersPage();
    await clickBox(page, API);
    fireEvent.click(breadcrumbOf(page).getByRole('button', { name: 'src/' }));
    await settled(page);
    expect(Object.keys(boxLabelsOf(page))).toEqual([MONEY, NOTIFY, ORDERS, CARRIERS, RATE]);
    expect(
      breadcrumbOf(page)
        .getAllByRole('button')
        .map((crumb) => crumb.textContent),
    ).toEqual(['src/']);
  });
});

describe('the lines of a level', () => {
  it('draws one line from a caller box to a callee box, with the count of their calls from 2 calls', async () => {
    const page = await projectPage();
    expect(lineLabelsOf(page)).toEqual({
      [`${NOTIFY} -> ${ORDERS}`]: '',
      [`${ORDERS} -> ${MONEY}`]: '4',
      [`${ORDERS} -> ${NOTIFY}`]: '',
      [`${ORDERS} -> ${CARRIERS}`]: '',
      [`${RATE} -> ${MONEY}`]: '',
    });
  });

  it('draws 2 lines between 2 boxes that call each other', async () => {
    const page = await projectPage();
    const between = linesOf(page).filter(
      ({ from, to }) => [from, to].includes(ORDERS) && [from, to].includes(NOTIFY),
    );
    expect(between.map(({ from, to }) => `${from} -> ${to}`).sort()).toEqual([
      `${NOTIFY} -> ${ORDERS}`,
      `${ORDERS} -> ${NOTIFY}`,
    ]);
  });
});

const countsOf = (page: LoadedPage, id: string): readonly string[] =>
  [...(boxElementOf(page, id)?.querySelectorAll('.count') ?? [])].map(
    (count) =>
      `${count.querySelector('.chip')?.textContent ?? ''} ${count.getAttribute('data-mark') ?? ''} ${count.getAttribute('data-count') ?? ''}`,
  );

const iconOf = (page: LoadedPage, id: string): string | undefined =>
  boxElementOf(page, id)?.querySelector('.icon')?.getAttribute('data-icon') ?? undefined;

const hasClass = (page: LoadedPage, id: string, name: string): boolean =>
  boxElementOf(page, id)?.classList.contains(name) ?? false;

describe('the marks of a level', () => {
  it('gives the change mark and the counts to a box that holds a changed function', async () => {
    const page = await projectPage();
    expect(
      [ORDERS, MONEY, NOTIFY, CARRIERS].map((id) => [
        id,
        hasClass(page, id, 'changed'),
        countsOf(page, id),
      ]),
    ).toEqual([
      [ORDERS, true, ['Δ changed 2', '+ added 1']],
      [MONEY, true, ['− removed 1']],
      [NOTIFY, true, ['+ added 1', '? open-end 1']],
      [CARRIERS, true, ['Δ changed 1']],
    ]);
  });

  it('names the counts of a box in words, for a screen reader', async () => {
    const page = await projectPage();
    expect(boxElementOf(page, NOTIFY)?.getAttribute('aria-label')).toBe(
      'notify/, 1 added, 1 open end',
    );
  });

  it('shows a folder icon on a folder box and a file icon on a file box', async () => {
    const page = await projectPage();
    expect([iconOf(page, ORDERS), iconOf(page, RATE)]).toEqual(['folder', 'file']);
  });

  it('gives the added mark or the removed mark to a line that holds an added or a removed call', async () => {
    const page = await projectPage();
    const marksOf = (from: string, to: string): readonly string[] =>
      ['kept', 'added', 'removed'].filter((mark) =>
        linesOf(page).some(
          (line) => line.from === from && line.to === to && line.classes.includes(mark),
        ),
      );
    expect(marksOf(ORDERS, NOTIFY)).toEqual(['added']);
    expect(marksOf(ORDERS, MONEY)).toEqual(['kept', 'removed']);
    expect(marksOf(NOTIFY, ORDERS)).toEqual(['kept']);
  });

  it('lists the calls of a line with their marks after a click on it, changed calls first, then by line', async () => {
    const page = await projectPage();
    const body = bodyOf(page);
    const callsOf = (name: string): readonly string[] =>
      within(body.getByRole('dialog', { name }))
        .getAllByRole('button')
        .map((call) => call.textContent);
    const fourCalls = `4 calls from ${ORDERS} to ${MONEY}, 1 removed`;
    fireEvent.click(body.getByRole('button', { name: fourCalls }));
    expect(callsOf(fourCalls)).toEqual([
      '−cancelOrder → format',
      'Δbook → round:7',
      '·refund → round:3',
      '·placeOrder → format:4',
    ]);
    const oneCall = `1 call from ${ORDERS} to ${NOTIFY}, 1 added`;
    fireEvent.click(body.getByRole('button', { name: oneCall }));
    expect(callsOf(oneCall)).toEqual(['+book → confirm:8']);
    expect(body.queryByRole('dialog', { name: fourCalls })).toBeNull();
  });
});

const levelLayoutsOf = (page: LoadedPage): readonly string[] =>
  page.layouts.filter((name) => name.startsWith('callmap layout: Whole project'));

describe('the layout of a level', () => {
  it('lays out the top level in the page once', async () => {
    const page = await projectPage();
    expect(boxesOf(page).length).toBeGreaterThan(0);
    expect(levelLayoutsOf(page)).toEqual(['callmap layout: Whole project level:src']);
  });

  it('lays out another level once, and not again on a second visit', async () => {
    const page = await ordersPage();
    expect(levelLayoutsOf(page)).toHaveLength(2);
    await clickBox(page, API);
    const firstVisit = boxesOf(page);
    expect(levelLayoutsOf(page)).toHaveLength(3);
    fireEvent.click(breadcrumbOf(page).getByRole('button', { name: 'src/' }));
    await settled(page);
    await clickBox(page, ORDERS);
    await clickBox(page, API);
    expect(levelLayoutsOf(page)).toHaveLength(3);
    expect(boxesOf(page)).toEqual(firstVisit);
  });
});

describe('the search in the Whole project view', () => {
  const find = async (page: LoadedPage, name: string, file: string): Promise<void> => {
    const body = bodyOf(page);
    fireEvent.input(body.getByRole('searchbox', { name: 'Find a function' }), {
      target: { value: name },
    });
    fireEvent.click(
      within(body.getByRole('region', { name: 'Search' })).getByRole('button', {
        name: `${name} ${file}`,
      }),
    );
    await settled(page);
  };

  const selectedOf = (page: LoadedPage): readonly string[] =>
    boxesOf(page)
      .filter(({ classes }) => classes.includes('selected'))
      .map(({ id }) => id);

  const crumbsOf = (page: LoadedPage): readonly string[] =>
    breadcrumbOf(page)
      .getAllByRole('button')
      .map((crumb) => crumb.textContent);

  it('opens the level of the file of the function that it finds, and selects its box', async () => {
    const page = await projectPage();
    await find(page, 'refund', `${SERVICE}/refund.ts`);
    expect(boxLabelsOf(page)[`${SERVICE}/refund.ts#refund`]).toBe('refund');
    expect(selectedOf(page)).toEqual([`${SERVICE}/refund.ts#refund`]);
    expect(crumbsOf(page)).toEqual(['src/', 'orders/', 'service/', 'refund.ts']);
    expect(breadcrumbOf(page).getByRole('button', { current: 'location' }).textContent).toBe(
      'refund.ts',
    );
  });
});

const CHANNEL = `${NOTIFY}/channel.ts`;

const channelPage = async (): Promise<LoadedPage> => {
  const page = await projectPage();
  await clickBox(page, NOTIFY);
  await clickBox(page, CHANNEL);
  return page;
};

describe('the file level', () => {
  it('ends the calls from and to the code outside the file at the outside boxes', async () => {
    const page = await ordersPage();
    await clickBox(page, SERVICE);
    await clickBox(page, `${SERVICE}/book.ts`);
    expect(lineLabelsOf(page)).toEqual({
      [`${API} -> ${SERVICE}/book.ts#book`]: '',
      [`${NOTIFY} -> ${SERVICE}/book.ts#book`]: '',
      [`${SERVICE}/book.ts#book -> ${MONEY}`]: '',
      [`${SERVICE}/book.ts#book -> ${NOTIFY}`]: '',
      [`${SERVICE}/book.ts#book -> ${CARRIERS}`]: '',
    });
    expect(
      boxesOf(page)
        .filter(({ classes }) => classes.includes('outside'))
        .map(({ id }) => id),
    ).toEqual([MONEY, NOTIFY, API, CARRIERS]);
  });

  it('shows the one-of groups of the file', async () => {
    const page = await channelPage();
    const oneOf = linesOf(page).filter(({ classes }) => classes.includes('one-of'));
    expect(oneOf.map(({ to, label }) => [to, label])).toEqual([
      [`${CHANNEL}#Letter.deliver`, 'one of 2'],
      [`${CHANNEL}#Push.deliver`, 'one of 2'],
    ]);
  });

  it('shows the open ends of the file', async () => {
    const page = await projectPage();
    await clickBox(page, NOTIFY);
    await clickBox(page, `${NOTIFY}/sms.ts`);
    const openEnds = boxesOf(page).filter(({ kind }) => kind === 'open-end');
    expect(openEnds.map(({ label }) => label)).toEqual(['JSON.parse(raw).notify :6']);
    expect(
      linesOf(page)
        .filter(({ classes }) => classes.includes('open-end'))
        .map(({ from, to }) => [from, to]),
    ).toEqual([[`${NOTIFY}/sms.ts#relay`, openEnds[0]?.id]]);
  });

  it('shows the code of a function box after a click on it, and highlights its calls', async () => {
    const page = await channelPage();
    const broadcast = `${CHANNEL}#broadcast`;
    await clickBox(page, broadcast);
    const code = within(bodyOf(page).getByRole('region', { name: 'Code' }));
    expect(code.getByRole('heading', { name: 'broadcast' })).toBeDefined();
    expect(code.getByRole('textbox').textContent).toBe(
      'export const broadcast = (channel: Channel, text: string): string => channel.deliver(text);',
    );
    expect(code.getByRole('link', { name: 'Open in VS Code' }).getAttribute('href')).toMatch(
      new RegExp(`/${CHANNEL}:19$`),
    );
    expect(
      boxesOf(page)
        .filter(({ classes }) => classes.includes('selected'))
        .map(({ id }) => id),
    ).toEqual([broadcast]);
    expect(
      linesOf(page)
        .filter(({ classes }) => classes.includes('connected'))
        .map(({ from, to }) => `${from} -> ${to}`)
        .sort(),
    ).toEqual([
      `${CHANNEL}#announce -> ${broadcast}`,
      `${broadcast} -> ${CHANNEL}#Letter.deliver`,
      `${broadcast} -> ${CHANNEL}#Push.deliver`,
      `${CHANNEL}#urgent -> ${broadcast}`,
    ]);
  });
});

const COURIER = `${CARRIERS}/courier.ts`;
const POST = `${CARRIERS}/post.ts`;

const courierPage = async (): Promise<LoadedPage> => {
  const page = await projectPage();
  await clickBox(page, CARRIERS);
  await clickBox(page, COURIER);
  return page;
};

describe('a bundled line on the file level', () => {
  it('lights the outside box at its end when the function at its other end is selected', async () => {
    const page = await courierPage();
    await clickBox(page, `${COURIER}#dispatch`);
    expect(
      boxesOf(page)
        .filter(({ classes }) => classes.includes('connected'))
        .map(({ id }) => id),
    ).toEqual([POST]);
  });

  it('keeps the label of a one-of group that ends at an outside box', async () => {
    const page = await courierPage();
    const oneOf = linesOf(page).filter(({ classes }) => classes.includes('one-of'));
    expect(oneOf.map(({ from, to, label }) => [from, to, label])).toEqual([
      [`${COURIER}#dispatch`, POST, 'one of 2'],
    ]);
  });
});

describe('a bundled line with an added call and a removed call', () => {
  it('shows the added mark and the removed mark', async () => {
    const page = await projectPage();
    await clickBox(page, CARRIERS);
    const line = linesOf(page).find(({ from, to }) => from === COURIER && to === POST);
    expect(line?.classes).toEqual(expect.arrayContaining(['added', 'removed']));
    expect(
      bodyOf(page).getByRole('button', {
        name: `5 calls from ${COURIER} to ${POST}, 1 added, 1 removed`,
      }),
    ).toBeDefined();
  });
});
