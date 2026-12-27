import { readFileSync } from 'node:fs';

export type Scheme = 'light' | 'dark';
export type Colour = readonly [red: number, green: number, blue: number, alpha: number];
type Variables = ReadonlyMap<string, string>;

/** The variables that VS Code 1.151 gives to a webview, for each theme, without the ones that callmap does not read. */
export const VSCODE_THEMES = JSON.parse(
  readFileSync(new URL('./vscode-themes.json', import.meta.url), 'utf8'),
) as Readonly<Record<string, Readonly<Record<string, string>>>>;

const blockAfter = (style: string, selector: string): string => {
  const start = style.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`the style has no rule ${selector}`);
  return style.slice(style.indexOf('{', start) + 1, style.indexOf('}', start));
};

const variablesIn = (block: string): Variables =>
  new Map(
    [...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name = '', value = '']) => [
      name,
      value.trim(),
    ]),
  );

export const tokensOf = (style: string): Variables => variablesIn(blockAfter(style, ':root'));

export const defaultThemeOf = (style: string): Variables =>
  variablesIn(blockAfter(style, ':root:not(:has(> body[data-vscode-theme-kind]))'));

const argumentsOf = (list: string): readonly string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  Array.from(list).forEach((character, index) => {
    if (character === '(') depth += 1;
    if (character === ')') depth -= 1;
    if (character !== ',' || depth > 0) return;
    parts.push(list.slice(start, index));
    start = index + 1;
  });
  return [...parts, list.slice(start)].map((part) => part.trim());
};

const mixOf = (one: Colour, share: number, other: Colour): Colour => {
  const alpha = one[3] * share + other[3] * (1 - share);
  const channel = (index: 0 | 1 | 2): number =>
    alpha === 0 ? 0 : (one[index] * one[3] * share + other[index] * other[3] * (1 - share)) / alpha;
  return [channel(0), channel(1), channel(2), alpha];
};

/** The colour that a browser gives to a value, or undefined when a variable in it has no value. */
export const colourOf = (
  value: string,
  variables: Variables,
  scheme: Scheme,
): Colour | undefined => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex !== undefined) {
    const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) =>
      Number.parseInt(hex.slice(at, at + 2), 16),
    );
    return [red, green, blue, 1];
  }
  if (value === 'transparent') return [0, 0, 0, 0];
  const [, name = '', list = ''] = /^([\w-]+)\(([\s\S]*)\)$/.exec(value) ?? [];
  const parts = argumentsOf(list);
  const [first = '', second = '', third = ''] = parts;
  switch (name) {
    case 'rgb':
    case 'rgba': {
      const [red = 0, green = 0, blue = 0, alpha = 1] = (list.match(/[\d.]+/g) ?? []).map(Number);
      return [red, green, blue, alpha];
    }
    case 'light-dark':
      return colourOf(scheme === 'light' ? first : second, variables, scheme);
    case 'var': {
      const next = variables.get(first) ?? parts.slice(1).join(', ');
      return next === '' ? undefined : colourOf(next, variables, scheme);
    }
    case 'color-mix': {
      const [, mixed = '', share = ''] = /^(.*)\s+(\d+)%$/s.exec(second) ?? [];
      const one = colourOf(mixed, variables, scheme);
      const other = colourOf(third, variables, scheme);
      return one === undefined || other === undefined
        ? undefined
        : mixOf(one, Number(share) / 100, other);
    }
    default:
      throw new Error(`no colour in ${value}`);
  }
};

export const over = (top: Colour, bottom: Colour): Colour => {
  const channel = (index: 0 | 1 | 2): number => top[index] * top[3] + bottom[index] * (1 - top[3]);
  return [channel(0), channel(1), channel(2), 1];
};

export interface Look {
  readonly name: string;
  readonly colour: (token: string) => Colour;
}

const lookOf = (name: string, tokens: Variables, theme: Variables, scheme: Scheme): Look => {
  const variables = new Map([...tokens, ...theme]);
  return {
    name,
    colour: (token) => {
      const colour = colourOf(`var(${token})`, variables, scheme);
      if (colour === undefined) throw new Error(`${token} has no colour in ${name}`);
      return colour;
    },
  };
};

export const looksOf = (style: string): readonly Look[] => [
  ...(['light', 'dark'] as const).map((scheme) =>
    lookOf(`the page in ${scheme} mode`, tokensOf(style), defaultThemeOf(style), scheme),
  ),
  ...Object.entries(VSCODE_THEMES).map(([name, theme]) =>
    lookOf(
      `VS Code with ${name}`,
      tokensOf(style),
      new Map(Object.entries(theme)),
      name.startsWith('Light') ? 'light' : 'dark',
    ),
  ),
];

const linear = (channel: number): number => {
  const share = channel / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
};

const luminanceOf = ([red, green, blue]: Colour): number =>
  0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);

export const contrastOf = (one: Colour, other: Colour): number => {
  const [light = 0, dark = 0] = [luminanceOf(one), luminanceOf(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

const oklabOf = (colour: Colour): readonly number[] => {
  const [r = 0, g = 0, b = 0] = colour.slice(0, 3).map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

export const distanceOf = (one: Colour, other: Colour): number => {
  const to = oklabOf(other);
  return Math.hypot(...oklabOf(one).map((value, index) => value - (to[index] ?? 0)));
};
