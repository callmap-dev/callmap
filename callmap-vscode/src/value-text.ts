import type { Shown } from '@callmap/play';

const LONGEST_VALUE = 60;
const MOST_ITEMS = 8;
const DEEPEST = 3;
const LEFT_OUT = '…';

type Fields = Readonly<Record<string, Shown>>;

const cutTo = (text: string, length: number): string =>
  text.length > length ? `${text.slice(0, length)}${LEFT_OUT}` : text;

const isList = (value: Shown): value is readonly Shown[] => Array.isArray(value);

const listed = (texts: readonly string[], count: number): string =>
  [...texts, ...(count > MOST_ITEMS ? [LEFT_OUT] : [])].join(', ');

/** `$type` names what JSON cannot hold, so the text of such a value is not JSON, such as `Date("2026-12-28")`. */
const textOfFields = ({ $type: type, ...fields }: Fields, depth: number): string => {
  const names = Object.keys(fields);
  const typeText = typeof type === 'string' ? type : '';
  if (typeText !== '' && names.length === 0) return typeText;
  if (typeText !== '' && names.length === 1 && fields['value'] !== undefined)
    return `${typeText}(${textOf(fields['value'], depth)})`;
  const texts = names
    .slice(0, MOST_ITEMS)
    .map((name) => `${JSON.stringify(name)}: ${textOf(fields[name] ?? null, depth + 1)}`);
  return `${typeText === '' ? '' : `${typeText} `}{${listed(texts, names.length)}}`;
};

/** A row shows only the start of a value, and a value can hold a whole table, so this reads only the start of it. */
const textOf = (value: Shown, depth: number): string => {
  if (typeof value === 'string') return JSON.stringify(cutTo(value, LONGEST_VALUE));
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  if (depth === DEEPEST) return LEFT_OUT;
  if (!isList(value)) return textOfFields(value, depth);
  const texts = value.slice(0, MOST_ITEMS).map((item) => textOf(item, depth + 1));
  return `[${listed(texts, value.length)}]`;
};

export const shortText = (value: Shown | undefined): string =>
  value === undefined ? 'nothing' : cutTo(textOf(value, 0), LONGEST_VALUE);

export const firstLineOf = (text: string): string => text.split('\n')[0] ?? text;
