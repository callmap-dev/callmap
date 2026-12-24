import { inspect } from 'node:util';

const NODE_BUDGET = 3000;

type Members = Readonly<Record<string, unknown>>;
type StubCall = (id: string, args: readonly unknown[], run: () => unknown) => unknown;

const stubs = new WeakMap<object, { readonly name: string; readonly members: Members }>();
let onStubCall: StubCall = (_id, _args, run) => run();
export const setOnStubCall = (next: StubCall): void => { onStubCall = next; };

const isPlain = (value: unknown): value is Members =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
const holdsFunction = (value: unknown): boolean =>
  typeof value === 'function' || (isPlain(value) && !stubs.has(value) && Object.values(value).some(holdsFunction));

export const stub = (name: string, members: Members = {}): object => {
  const proxy = new Proxy(members, {
    get: (target, key) => {
      if (typeof key === 'symbol' || key === 'then' || key === 'toJSON' || key === 'constructor') return Reflect.get(target, key);
      if (!Object.hasOwn(target, key)) throw new Error(`The stub "${name}" has no "${key}". Add it to the input.`);
      const value = target[key];
      if (typeof value === 'function')
        return (...args: unknown[]): unknown => onStubCall(`stub#${name}.${key}`, args, () => Reflect.apply(value, target, args));
      return isPlain(value) && !stubs.has(value) && holdsFunction(value) ? stub(`${name}.${key}`, value) : value;
    },
  });
  stubs.set(proxy, { name, members });
  return proxy;
};

export const instance = (type: { readonly prototype: object }, fields: Members): object =>
  Object.assign(Object.create(type.prototype) as object, fields);

const keyText = (key: string): string => (/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key));
const objectText = (value: object, write: (field: unknown) => string): string => {
  const fields = Object.entries(value).map(([key, field]) => `${keyText(key)}: ${write(field)}`);
  return fields.length === 0 ? '{}' : `{ ${fields.join(', ')} }`;
};

export const instanceExpressionOf = (self: unknown, owner: string): string => {
  if (typeof self !== 'object' || self === null) throw new Error('the method ran without an instance');
  if (/this\.#/.test(Function.prototype.toString.call(self.constructor))) throw new Error('the class holds # private fields');
  const fields = Object.entries(self).map(([key, value]) => {
    try {
      return `${keyText(key)}: ${expressionOf(value)}`;
    } catch {
      return `${keyText(key)}: stub(${JSON.stringify(key)})`;
    }
  });
  return `instance(${owner}, { ${fields.join(', ')} })`;
};

export const expressionOf = (root: unknown): string => {
  let budget = NODE_BUDGET;
  const path = new Set<object>();
  const write = (value: unknown): string => {
    budget -= 1;
    if (budget < 0) throw new Error('the value is too large');
    if (value === null || value === undefined || typeof value === 'boolean') return String(value);
    if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
    if (typeof value === 'bigint') return `${value}n`;
    if (typeof value === 'string') return JSON.stringify(value);
    if (typeof value === 'function') throw new Error('a function has no text form');
    if (typeof value !== 'object') throw new Error(`a ${typeof value} has no text form`);
    if (path.has(value)) throw new Error('the value holds itself');
    path.add(value);
    try {
      const known = stubs.get(value);
      if (known !== undefined) {
        const member = (field: unknown): string =>
          typeof field === 'function' ? String(field) : isPlain(field) && !stubs.has(field) ? objectText(field, member) : write(field);
        return `stub(${JSON.stringify(known.name)}, ${objectText(known.members, member)})`;
      }
      if (value instanceof Date) return `new Date(${JSON.stringify(value)})`;
      if (value instanceof RegExp) return String(value);
      if (value instanceof URL) return `new URL(${JSON.stringify(value.href)})`;
      if (value instanceof Map) return `new Map(${write([...value])})`;
      if (value instanceof Set) return `new Set(${write([...value])})`;
      if (Array.isArray(value)) return `[${value.map(write).join(', ')}]`;
      const proto: unknown = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null)
        throw new Error(`an instance of ${value.constructor?.name ?? 'a class'} has no text form`);
      return objectText(value, write);
    } finally {
      path.delete(value);
    }
  };
  return write(root);
};

export const shownOf = (value: unknown, depth = 4, limit = 12000): string => {
  try {
    return inspect(value, { depth, maxArrayLength: 30, maxStringLength: 1200, breakLength: 80 }).slice(0, limit);
  } catch (error) {
    return `<cannot be shown: ${String(error)}>`;
  }
};
