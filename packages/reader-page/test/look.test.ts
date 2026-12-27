import { beforeAll, describe, expect, it } from 'vitest';
import type { GraphDocument } from '@callmap/graph-document';
import {
  boxElementOf,
  boxesOf,
  clickBox,
  hoverBox,
  linesOf,
  loadReaderPage,
  openTab,
  pickFolder,
} from './reader-page.ts';
import type { LoadedPage } from './reader-page.ts';
import { readerPageOfFile } from './review-input-file.ts';
import { contrastOf, looksOf, tokensOf } from './theme-colours.ts';

const CART = 'src/cart.ts';
const RECEIPT = `${CART}#receipt`;
const ALERTS = 'src/alerts.ts';
const NOTIFY = 'src/notify.ts';

const MARKS = ['changed', 'added', 'removed', 'neighbour'] as const;

const MANY = 'src/many';
const SIDE = 32;

const numbers = Array.from({ length: SIDE }, (_, index) => index);

/** A base commit that the branch merged, with 32 callers that each call the same 32 callees. */
const withManyCalls = (document: GraphDocument): GraphDocument => ({
  ...document,
  files: [...document.files, `${MANY}/callees.ts`, `${MANY}/callers.ts`].sort(),
  functions: [
    ...document.functions,
    ...numbers.map((index) => ({
      id: `${MANY}/callees.ts#callee${String(index)}`,
      name: `callee${String(index)}`,
      file: `${MANY}/callees.ts`,
      firstLine: index + 1,
      lastLine: index + 1,
      sourceHash: `callee${String(index)}`,
    })),
    ...numbers.map((index) => ({
      id: `${MANY}/callers.ts#caller${String(index)}`,
      name: `caller${String(index)}`,
      file: `${MANY}/callers.ts`,
      firstLine: index + 2,
      lastLine: index + 2,
      sourceHash: `caller${String(index)}`,
    })),
  ],
  calls: [
    ...document.calls,
    ...numbers.flatMap((caller) =>
      numbers.map((callee) => ({
        caller: `${MANY}/callers.ts#caller${String(caller)}`,
        callee: `${MANY}/callees.ts#callee${String(callee)}`,
        line: caller + 2,
      })),
    ),
  ],
});

let html = '';
let manyHtml = '';
let folderHtml = '';

beforeAll(async () => {
  html = await readerPageOfFile('typescript/review');
  manyHtml = await readerPageOfFile('typescript/review', (input) => ({
    ...input,
    base: input.base.map(withManyCalls),
    branch: input.branch.map(withManyCalls),
  }));
  folderHtml = await readerPageOfFile('typescript/unchanged-files');
});

const styleOf = (page: string): string => /<style>([\s\S]*?)<\/style>/.exec(page)?.[1] ?? '';

const withoutTokens = (style: string): string => style.replace(/^:root[^{]*\{[^}]*\}/gm, '');

describe('the colours of the page', () => {
  it('takes every colour from the tokens on :root', () => {
    const style = styleOf(html);
    expect(withoutTokens(style)).not.toMatch(
      /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|light-dark\(|var\(--vscode-/i,
    );
    expect(style).not.toContain('prefers-color-scheme');
  });

  it('takes every token from the theme of VS Code, except the syntax colours, which VS Code does not give', () => {
    const own = [...tokensOf(styleOf(html))]
      .filter(([, value]) => /#[0-9a-f]{3,8}\b|rgba?\(|light-dark\(/i.test(value))
      .map(([token]) => token);
    expect(own.length).toBeGreaterThan(0);
    expect(own.filter((token) => !token.startsWith('--syn-'))).toEqual([]);
  });

  it('gives each colour token a colour in every theme, also in a high contrast theme, which leaves some out', () => {
    const style = styleOf(html);
    const notColours = /^--(font-|radius|shadow$|fade$)/;
    const tokens = [...tokensOf(style).keys()].filter((token) => !notColours.test(token));
    expect(tokens).toEqual(expect.arrayContaining(['--focus', '--selected', '--edge', '--canvas']));
    for (const look of looksOf(style))
      for (const token of tokens)
        expect(look.colour(token), `${token} in ${look.name}`).toBeDefined();
  });

  it('keeps --selected for the selection fill, and not for hover or focus', () => {
    const rules = [...withoutTokens(styleOf(html)).matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const hoverRules = rules.filter(([, selectors = '']) => /:hover|:focus/.test(selectors));
    expect(hoverRules.length).toBeGreaterThan(0);
    for (const [, selectors = '', body = ''] of hoverRules) {
      expect(body, selectors.trim()).not.toContain('var(--selected)');
    }
  });

  it('fades the boxes and the lines off the selected path with the opacity token', () => {
    const style = styleOf(html);
    expect(style).toMatch(/--fade:\s*0?\.28/);
    expect(style).toMatch(/\.box\.faded,\s*\.line\.faded\s*\{\s*opacity:\s*var\(--fade\);/);
  });
});

describe('the contrast in each theme', () => {
  it('gives the warning for the missing packages a contrast of at least 4.5 on its fill', () => {
    const style = styleOf(html);
    const rule = /\.missing-packages\s*\{([^}]*)\}/.exec(style)?.[1] ?? '';
    const tokenOf = (property: string): string => {
      const token = new RegExp(`(?:^|;)\\s*${property}:\\s*var\\((--[\\w-]+)\\)`).exec(rule)?.[1];
      if (token === undefined) throw new Error(`no colour token for ${property}`);
      return token;
    };
    for (const { name, colour } of looksOf(style))
      expect(
        contrastOf(colour(tokenOf('color')), colour(tokenOf('background'))),
        name,
      ).toBeGreaterThanOrEqual(4.5);
  });

  it('gives the glyph of each mark a contrast of at least 3 on its chip', () => {
    for (const { name, colour } of looksOf(styleOf(html)))
      for (const mark of ['added', 'removed', 'changed'])
        expect(
          contrastOf(colour(`--${mark}-ink`), colour(`--${mark}-soft`)),
          `${mark} in ${name}`,
        ).toBeGreaterThanOrEqual(3);
  });
});

describe('the marks of the function boxes', () => {
  it('shows each mark as a chip with its glyph on the box, and no chip on a box with no mark', async () => {
    const page = await loadReaderPage(html);
    const glyphs = boxesOf(page)
      .filter(({ kind }) => kind === 'function')
      .map(({ id, classes }) => {
        const chip = boxElementOf(page, id)?.querySelector('.chip');
        return [
          MARKS.find((mark) => classes.includes(mark)) ?? 'none',
          chip?.getAttribute('data-mark') ?? 'none',
          chip?.textContent ?? '',
        ];
      });
    expect(new Map(glyphs.map(([mark, chip, glyph]) => [mark, [chip, glyph]]))).toEqual(
      new Map([
        ['changed', ['changed', 'Δ']],
        ['added', ['added', '+']],
        ['removed', ['removed', '−']],
        ['neighbour', ['neighbour', '·']],
      ]),
    );
    expect(glyphs.every(([mark, chip]) => mark === chip)).toBe(true);
  });

  it('keeps the name of a box as its first text, after the chip joins the box', async () => {
    const page = await loadReaderPage(html);
    expect(boxesOf(page).find(({ id }) => id === `${CART}#legacyTotal`)?.label).toBe('legacyTotal');
  });
});

const declared = ({ window }: LoadedPage, element: Element, property: string): string => {
  let value = '';
  for (const sheet of window.document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof window.CSSStyleRule) || !element.matches(rule.selectorText)) continue;
      value = rule.style.getPropertyValue(property) || value;
    }
  }
  return value;
};

const shapeOf = (page: LoadedPage, id: string): Element => {
  const shape = boxElementOf(page, id)?.querySelector(':scope > rect');
  if (shape === null || shape === undefined) throw new Error(`the drawing holds no box ${id}`);
  return shape;
};

const filledBoxesOf = (page: LoadedPage): readonly string[] =>
  boxesOf(page)
    .filter(({ id }) => declared(page, shapeOf(page, id), 'fill') === 'var(--selected)')
    .map(({ id }) => id);

describe('the states of the boxes', () => {
  it('draws a removed box with a dashed border, and no other function box', async () => {
    const page = await loadReaderPage(html);
    const dashed = boxesOf(page)
      .filter(({ kind }) => kind === 'function')
      .filter(({ id }) => declared(page, shapeOf(page, id), 'stroke-dasharray') !== '')
      .map(({ id }) => id);
    expect(dashed).toEqual([`${CART}#legacyTotal`]);
  });

  it('fills the selected box as the only filled box, with a border in the focus colour', async () => {
    const page = await loadReaderPage(html);
    expect(filledBoxesOf(page)).toEqual([]);
    await clickBox(page, RECEIPT);
    expect(filledBoxesOf(page)).toEqual([RECEIPT]);
    expect(declared(page, shapeOf(page, RECEIPT), 'stroke')).toBe('var(--focus)');
  });

  it('gives a hovered box a border in the focus colour and no fill', async () => {
    const page = await loadReaderPage(html);
    hoverBox(page, RECEIPT);
    expect(boxElementOf(page, RECEIPT)?.classList.contains('hovered')).toBe(true);
    expect(filledBoxesOf(page)).toEqual([]);
    expect(declared(page, shapeOf(page, RECEIPT), 'stroke')).toBe('var(--focus)');
  });
});

const lineElementsOf = ({ window }: LoadedPage): readonly Element[] => [
  ...window.document.querySelectorAll('#graph [data-line]'),
];

const lineElementOf = (page: LoadedPage, from: string, to: string): Element => {
  const line = lineElementsOf(page).find(
    (element) =>
      element.getAttribute('data-from') === from && element.getAttribute('data-to') === to,
  );
  if (line === undefined) throw new Error(`the drawing holds no line ${from} -> ${to}`);
  return line;
};

const edgeOf = (line: Element): Element => {
  const edge = line.querySelector('path');
  if (edge === null) throw new Error('the line holds no path');
  return edge;
};

describe('the lines', () => {
  it('keeps the width of every line at every zoom', async () => {
    const page = await loadReaderPage(html);
    const lines = lineElementsOf(page);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(edgeOf(line).getAttribute('vector-effect')).toBe('non-scaling-stroke');
    }
  });

  it('ends an open end in a ring with a question mark, with no arrowhead', async () => {
    const page = await loadReaderPage(html);
    const [openEnd, ...others] = lineElementsOf(page).filter((line) =>
      line.classList.contains('open-end'),
    );
    expect(others).toEqual([]);
    expect(openEnd?.getAttribute('data-from')).toBe(`${ALERTS}#relay`);
    expect(openEnd === undefined ? 'none' : edgeOf(openEnd).getAttribute('marker-end')).toBeNull();
    expect(openEnd?.querySelector('.open-ring > circle')).not.toBeNull();
    expect(openEnd?.querySelector('.open-ring > text')?.textContent).toBe('?');
  });

  it('draws a junction dot on each call of a one-of group', async () => {
    const page = await loadReaderPage(html);
    const oneOf = lineElementsOf(page).filter((line) => line.classList.contains('one-of'));
    expect(oneOf.map((line) => line.getAttribute('data-to')).sort()).toEqual([
      `${NOTIFY}#Mail.send`,
      `${NOTIFY}#Sms.send`,
    ]);
    for (const line of oneOf) expect(line.querySelector('circle.junction')).not.toBeNull();
  });

  it('names the marks of the boxes at both ends of each line', async () => {
    const page = await loadReaderPage(html);
    const marks = new Map(
      boxesOf(page).map(({ id, classes }) => [
        id,
        MARKS.find((mark) => classes.includes(mark)) ?? 'none',
      ]),
    );
    const ends = lineElementsOf(page)
      .filter((line) => line.classList.contains('call'))
      .map((line) => [
        line.getAttribute('data-from-mark'),
        line.getAttribute('data-to-mark'),
        marks.get(line.getAttribute('data-from') ?? ''),
        marks.get(line.getAttribute('data-to') ?? ''),
      ]);
    expect(ends.length).toBeGreaterThan(0);
    for (const [fromMark, toMark, from, to] of ends) expect([fromMark, toMark]).toEqual([from, to]);
    expect(
      lineElementOf(
        page,
        `${ALERTS}#relay`,
        linesOf(page).find(({ classes }) => classes.includes('open-end'))?.to ?? '',
      ).getAttribute('data-to-mark'),
    ).toBe('open-end');
  });

  it('draws the lines of the selected path in the focus colour, and keeps the colour of an added call', async () => {
    const page = await loadReaderPage(html);
    await clickBox(page, RECEIPT);
    const lit = lineElementsOf(page).filter((line) => line.classList.contains('connected'));
    const kept = lit.find((line) => line.classList.contains('kept'));
    const added = lit.find((line) => line.classList.contains('added'));
    if (kept === undefined || added === undefined) throw new Error('the path lost a call');
    expect(declared(page, edgeOf(kept), 'stroke')).toBe('var(--focus)');
    expect(declared(page, edgeOf(added), 'stroke')).toBe('var(--added)');
    expect(declared(page, edgeOf(kept), 'stroke-width')).toBe('2');
  });
});

describe('the count badges of the bundled lines', () => {
  it('shows 999+ on a line of more than 999 calls', async () => {
    const page = await loadReaderPage(manyHtml);
    await openTab(page, 'Whole project');
    await clickBox(page, MANY);
    const line = linesOf(page).find(
      ({ from, to }) => from === `${MANY}/callers.ts` && to === `${MANY}/callees.ts`,
    );
    expect(line?.label).toBe('999+');
    expect(
      lineElementOf(page, `${MANY}/callers.ts`, `${MANY}/callees.ts`).getAttribute('aria-label'),
    ).toBe(`1024 calls from ${MANY}/callers.ts to ${MANY}/callees.ts`);
  });
});

describe('the frames and the outside boxes', () => {
  it('gives a folder frame a folder icon, and a file frame no icon', async () => {
    const page = await loadReaderPage(html);
    await openTab(page, 'Folder');
    await pickFolder(page, 'src/');
    const frames = [...page.window.document.querySelectorAll('#graph [data-frame]')];
    const icons = new Map(
      frames.map((frame) => [
        frame.classList.contains('folder') ? 'folder' : 'file',
        frame.querySelector('.icon')?.getAttribute('data-icon') ?? 'none',
      ]),
    );
    expect(icons).toEqual(
      new Map([
        ['folder', 'folder'],
        ['file', 'none'],
      ]),
    );
  });

  it('draws an outside function with no chip, so that it stays quieter than the boxes inside', async () => {
    const page = await loadReaderPage(folderHtml);
    await openTab(page, 'Folder');
    await pickFolder(page, 'src/tax/');
    const outside = boxesOf(page).filter(({ classes }) => classes.includes('outside'));
    expect(outside.length).toBeGreaterThan(0);
    expect(
      outside.filter(({ id }) => boxElementOf(page, id)?.querySelector('.chip') !== null),
    ).toEqual([]);
  });
});
