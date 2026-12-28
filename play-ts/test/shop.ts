import { playRepo, TOOL_FILES } from './play-repo.ts';
import type { PlayRepo, ToolName } from './play-repo.ts';

const PRICE = `export const priceOf = (count: number): number => count * 10;
`;

const NEW_PRICE = `export const priceOf = (count: number): number => count * 10 - discountOf(count);

export const discountOf = (count: number): number => (count > 2 ? 5 : 0);
`;

export const ORDER = `import { randomUUID } from 'node:crypto';
import { priceOf } from './price';

export interface Line {
  readonly name: string;
  readonly count: number;
}

const totalOf = (lines: readonly Line[]): number =>
  lines.reduce((total, { count }) => total + priceOf(count), 0);

export class OrderDesk {
  readonly opened = new Date();

  constructor(private readonly shop: string) {}

  get name(): string {
    return this.shop;
  }

  async place(lines: readonly Line[]): Promise<object> {
    await this.check({ lines, isUrgent: false });
    return { id: newId(), at: new Date(), total: totalOf(lines) };
  }

  private async check({ lines, isUrgent }: { lines: readonly Line[]; isUrgent: boolean }) {
    await new Promise((resolve) => setTimeout(resolve, 1));
    if (lines.length === 0) throw new Error(\`an order of \${this.name} has no lines\`);
    return isUrgent;
  }
}

export function newId() {
  return randomUUID();
}

export function lengthOf(text) {
  var text = text || 'none';
  return text.length;
}
`;

export const ORDER_TEST = `import { OrderDesk, lengthOf } from '../src/order';
import { priceOf } from '../src/price';

describe('an order', () => {
  let desk: OrderDesk;
  let opening: number;

  beforeAll(() => {
    desk = new OrderDesk('corner shop');
    opening = priceOf(1);
  });

  it('has the total of its lines', async () => {
    const order = await desk.place([
      { name: 'tea', count: 1 },
      { name: 'cups', count: 4 },
    ]);
    expect(order).toMatchObject({ total: expect.any(Number) });
    expect(opening).not.toBe(3);
  });

  it('needs a line', async () => {
    await expect(desk.place([])).rejects.toThrow('has no lines');
  });

  it('costs 40 for 4 cups', () => {
    expect(priceOf(4)).toBe(40);
  });

  it('stops before its check', () => {
    throw new Error('the test is not ready');
  });

  it('takes a new inline snapshot', () => {
    expect(priceOf(1)).toMatchInlineSnapshot();
  });

  it('keeps a variable with the name of a parameter', () => {
    expect(lengthOf('tea')).toBe(3);
  });

  it.each([1, 2])('has a price for %i', (count) => {
    expect(priceOf(count)).toBe(count * 10);
  });
});
`;

const PRICE_TEST = `import { priceOf } from '../src/price';

it('has a price', () => {
  expect(priceOf(1)).toBe(10);
});
`;

const NEW_PRICE_TEST = `import { discountOf, priceOf } from '../src/price';

it('has a price and a discount', () => {
  expect(priceOf(3) + discountOf(3)).toBe(30);
});
`;

const NEW_ONLY_TEST = `import { greeting } from '../src/greeting';

it('greets', () => {
  expect(greeting('Ana')).toBe('Hello Ana');
});
`;

const TOGETHER_TEST = `import { shopName } from '../src/about';
import { priceOf } from '../src/price';

const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

it.concurrent('asks for the name', async () => {
  shopName();
  await pause();
  expect(shopName()).toBe('corner shop');
});

it.concurrent('asks for a price', async () => {
  priceOf(1);
  await pause();
  expect(priceOf(1)).toBe(10);
});
`;

/** It is not the environment of the config, because a comment in a test file chooses it. */
const OWN_ENVIRONMENTS: Readonly<
  Record<ToolName, { readonly file: string; readonly text: string }>
> = {
  Jest: {
    file: 'test/own-environment.cjs',
    text: `const { TestEnvironment } = require('jest-environment-node');

module.exports = class extends TestEnvironment {};
`,
  },
  Vitest: {
    file: 'src/own-environment.ts',
    text: `const setup = () => ({ teardown: () => undefined });

export default { name: 'own', transformMode: 'ssr', viteEnvironment: 'ssr', setup };
`,
  },
};

/** Its name comes first in the order of the letters, and it does not reach the change. */
const aboutTest = (
  tool: ToolName,
): string => `/** @${tool.toLowerCase()}-environment ./${OWN_ENVIRONMENTS[tool].file} */
import { hostname } from 'node:os';
import { shopName } from './about';

it('has a name', () => {
  expect(shopName()).toBe('corner shop');
  expect(hostname()).toBe('a-mock');
});
`;

export const shopRepo = (tool: ToolName = 'Jest', hasPackages = true): PlayRepo =>
  playRepo({
    hasPackages,
    base: {
      ...TOOL_FILES[tool],
      'src/about.ts': `export const shopName = () => 'corner shop';\n`,
      'src/about.test.ts': aboutTest(tool),
      'src/order.ts': ORDER,
      'src/price.ts': PRICE,
      'src/removed.ts': `export const removed = () => 1;\n`,
      'test/order.test.ts': ORDER_TEST.replace('costs 40', 'costs forty'),
      [OWN_ENVIRONMENTS[tool].file]: OWN_ENVIRONMENTS[tool].text,
      'test/price.test.ts': PRICE_TEST,
      'test/together.test.ts': TOGETHER_TEST,
    },
    branch: {
      'src/greeting.ts': `export const greeting = (name: string) => \`Hello \${name}\`;\n`,
      'src/price.ts': NEW_PRICE,
      'test/greeting.test.ts': NEW_ONLY_TEST,
      'test/order.test.ts': ORDER_TEST,
      'test/price.test.ts': NEW_PRICE_TEST,
    },
    gone: ['src/removed.ts'],
  });
