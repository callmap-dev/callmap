import type { Page } from 'playwright-core';

const BOXES_SHOWN = 40;

/** What the reader sees on the page now, one fact on each line. */
export const pageStateOf = (page: Page): Promise<string> =>
  page.evaluate((boxesShown) => {
    // checkVisibility answers true for an SVG group with display: none.
    const isShown = (element: Element): boolean =>
      element.getClientRects().length > 0 && element.checkVisibility({ visibilityProperty: true });
    const all = (selector: string, within: ParentNode = document): readonly Element[] =>
      [...within.querySelectorAll(selector)].filter(isShown);
    const wordsIn = (text: string | null | undefined): string =>
      (text ?? '').replace(/\s+/g, ' ').trim();
    const textOf = (element: Element | null | undefined): string => wordsIn(element?.textContent);
    const textsOf = (selector: string, within?: ParentNode): readonly string[] =>
      all(selector, within).map(textOf);
    const idOf = (box: Element): string => box.getAttribute('data-box') ?? '';
    const classesOf = (element: Element, classes: readonly string[]): readonly string[] =>
      classes.filter((name) => element.classList.contains(name));
    const listOf = (items: readonly string[]): string =>
      items.length === 0 ? 'none' : items.join(', ');

    const tab = document.querySelector('[role="tab"][aria-selected="true"]');
    const tabTitle = tab?.getAttribute('title') ?? '';
    const tabName = textOf(tab).replace(/\d+$/, '');
    const crumbs = textsOf('nav[aria-label="Level"] button');
    const current = all('.folder-tree [aria-current], .entry-points [aria-current]').map(
      (button) => button.getAttribute('aria-label') ?? textOf(button),
    );
    const boxes = all('#graph .box[data-box]');
    const described = boxes.map((box) => {
      const counts = all('.count[data-mark]', box).map(
        (count) =>
          `${count.getAttribute('data-count') ?? ''} ${count.getAttribute('data-mark') ?? ''}`,
      );
      const marks = classesOf(box, [
        ...(box.matches('.level') ? [] : ['changed', 'added', 'removed', 'neighbour']),
        'outside',
      ]).concat(counts);
      return marks.length === 0 ? idOf(box) : `${idOf(box)} (${marks.join(', ')})`;
    });
    const lines = all('#graph [data-line]');
    const lineKinds = ['added', 'removed', 'kept', 'open-end', 'one-of', 'bundled'];
    const more = described.length - boxesShown;
    const panel = document.querySelector('aside[aria-label="Code panel"]');
    const code = panel === null ? undefined : all('section[aria-label="Code"]', panel)[0];
    const signOf = (line: Element): string => {
      if (line.matches('.cm-deletedLine, .cm-deletedChunk *')) return '-';
      return line.matches('.cm-changedLine') ? '+' : ' ';
    };
    const codeLines =
      code === undefined
        ? []
        : all('.cm-line, .cm-deletedLine', code).map(
            (line) => `  ${signOf(line)} ${line.textContent ?? ''}`,
          );
    const dialog = all('[role="dialog"]')[0];
    const [search] = all('input[type="search"]');
    const focus = document.activeElement;
    const focusName =
      focus?.getAttribute('aria-label') ??
      (focus === document.body ? 'none' : textOf(focus).slice(0, 80));

    const width = focus?.getAttribute('aria-valuenow') ?? null;

    return [
      `page: ${location.href}`,
      `checkout: ${textOf(document.querySelector('.checkout-names'))}, ${textOf(document.querySelector('.checkout-range'))}`,
      `view: ${tabName}${tabTitle === '' ? '' : ` (${tabTitle})`}`,
      ...(crumbs.length === 0
        ? []
        : [`level: ${crumbs.join(' > ')} (${listOf(textsOf('.level-counts'))})`]),
      ...(current.length === 0 ? [] : [`picked: ${current.join(', ')}`]),
      `zoom: ${listOf(textsOf('.zoom-label'))}`,
      `boxes: ${String(boxes.length)}: ${listOf(described.slice(0, boxesShown))}${more > 0 ? ` and ${String(more)} more` : ''}`,
      `lines: ${String(lines.length)}: ${listOf(
        lineKinds.flatMap((kind) => {
          const count = lines.filter((line) => line.classList.contains(kind)).length;
          return count === 0 ? [] : [`${String(count)} ${kind}`];
        }),
      )}`,
      `selected: ${listOf(all('#graph .box.selected').map(idOf))}`,
      `edge hints: ${listOf(all('.edge-hint').map((hint) => hint.getAttribute('aria-label') ?? ''))}`,
      `marks: ${listOf(
        all('.marks button').map(
          (button) =>
            `${textOf(button.querySelector('.label'))} ${textOf(button.querySelector('.count'))}${button.getAttribute('aria-pressed') === 'true' ? ' (hidden)' : ''}`,
        ),
      )}`,
      `calls: ${listOf(textsOf('.marks div.legend-row'))}`,
      ...all('.language-rate').map(
        (rate) =>
          `resolution: ${listOf([...textsOf('.rate', rate), ...textsOf('.rate-calls', rate)])}`,
      ),
      `open ends: ${listOf(textsOf('.open-ends button'))}`,
      ...(search instanceof HTMLInputElement
        ? [`search: '${search.value}', results: ${listOf(textsOf('.results button'))}`]
        : ['left panel: collapsed']),
      `messages: ${listOf(
        all('[role="status"], [role="alert"], [role="note"], .diff-limit-note').map((message) =>
          wordsIn(message instanceof HTMLElement ? message.innerText : message.textContent),
        ),
      )}`,
      ...(dialog === undefined
        ? []
        : [
            `calls list: ${dialog.getAttribute('aria-label') ?? ''}: ${listOf(textsOf('button', dialog))}`,
          ]),
      ...(code === undefined
        ? ['code panel: collapsed']
        : [
            `code panel: ${listOf(textsOf('h2, .code-place, .code-hint', code))}`,
            ...all('a.editor-link', code).map(
              (link) => `editor link: ${link.getAttribute('href') ?? ''}`,
            ),
            ...codeLines,
            ...all('.call-list', code).map(
              (list) => `${textOf(list.querySelector('p'))}: ${listOf(textsOf('.call-row', list))}`,
            ),
          ]),
      `focus: ${focusName}${width === null ? '' : `, ${width} px`}`,
    ].join('\n');
  }, BOXES_SHOWN);
