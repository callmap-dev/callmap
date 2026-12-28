import type { Shown } from '@callmap/play';

const MAX_DEPTH = 5;
const MAX_VALUES = 200;
const MAX_ITEMS = 12;
const MAX_FIELDS = 40;
const MAX_TEXT = 500;
const MAX_BYTES = 32;
const MAX_SERVICE_DEPTH = 3;

const tagOf = (value: unknown): string => Object.prototype.toString.call(value).slice(8, -1);

export const isPromise = (value: unknown): value is Promise<unknown> =>
  tagOf(value) === 'Promise' && typeof (value as Promise<unknown>).then === 'function';

const cutText = (text: string): string =>
  text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;

const classNameOf = (value: object): string => {
  const prototype = Object.getPrototypeOf(value) as { readonly constructor?: unknown } | null;
  return typeof prototype?.constructor === 'function' ? prototype.constructor.name : '';
};

const isPlainObject = (value: object): boolean => ['', 'Object'].includes(classNameOf(value));

/** It reads no getter, because a getter can run code of the repo. */
const fieldsOf = (value: object): readonly (readonly [string, unknown])[] =>
  Object.entries(Object.getOwnPropertyDescriptors(value)).flatMap(([name, field]) =>
    field.enumerable === true && field.value !== undefined ? [[name, field.value] as const] : [],
  );

/** A service holds a connection, a function or another service, so its fields tell nothing about the run. */
const isService = (value: unknown, depth = 0, seen = new Set<unknown>()): boolean => {
  if (typeof value === 'function') return true;
  if (typeof value !== 'object' || value === null) return false;
  if (depth > MAX_SERVICE_DEPTH || seen.has(value)) return false;
  seen.add(value);
  if (['Promise', 'WeakMap', 'Generator'].includes(tagOf(value))) return true;
  if (typeof (value as { readonly on?: unknown }).on === 'function') return true;
  if (Array.isArray(value) || ArrayBuffer.isView(value) || isPlainObject(value)) return false;
  if (['Date', 'Map', 'Set', 'Error'].includes(tagOf(value))) return false;
  return fieldsOf(value).some(([, field]) => isService(field, depth + 1, seen));
};

const bytesOf = (value: ArrayBufferView): Shown => {
  const held = Buffer.from(value.buffer, value.byteOffset, Math.min(value.byteLength, MAX_BYTES));
  return {
    $type: classNameOf(value),
    hex: held.toString('hex'),
    ...(value.byteLength > MAX_BYTES ? { $cut: `${value.byteLength - MAX_BYTES} more bytes` } : {}),
  };
};

const moreOf = (count: number, limit: number): readonly Shown[] =>
  count > limit ? [{ $cut: `${count - limit} more` }] : [];

/**
 * A value of the run as JSON. `$type` names what JSON cannot hold, and `$cut` tells what the value
 * leaves out, because a run can hold a value of any size.
 */
export const shownOf = (value: unknown): Shown => {
  let count = 0;

  const listOf = (items: readonly unknown[], depth: number): readonly Shown[] => [
    ...items.slice(0, MAX_ITEMS).map((item) => read(item, depth + 1)),
    ...moreOf(items.length, MAX_ITEMS),
  ];

  const objectOf = (value: object, depth: number): Shown => {
    const fields = fieldsOf(value);
    return {
      ...(isPlainObject(value) ? {} : { $type: classNameOf(value) }),
      ...Object.fromEntries(
        fields.slice(0, MAX_FIELDS).map(([name, field]) => [name, read(field, depth + 1)]),
      ),
      ...(fields.length > MAX_FIELDS ? { $cut: `${fields.length - MAX_FIELDS} more` } : {}),
    };
  };

  /** A class such as a decimal number or an object id gives its own short text. */
  const scalarOf = (value: object): Shown | undefined => {
    const { toJSON } = value as { readonly toJSON?: unknown };
    if (typeof toJSON !== 'function' || isPlainObject(value)) return undefined;
    const plain: unknown = toJSON.call(value);
    return typeof plain === 'object' || plain === undefined
      ? undefined
      : { $type: classNameOf(value), value: read(plain, MAX_DEPTH) };
  };

  const readObject = (value: object, depth: number): Shown => {
    const tag = tagOf(value);
    if (count > MAX_VALUES || depth > MAX_DEPTH)
      return { $type: classNameOf(value) || tag, $cut: 'too deep or too large' };
    if (tag === 'Date') {
      const time = (value as Date).getTime();
      return {
        $type: 'Date',
        value: Number.isNaN(time) ? 'Invalid Date' : new Date(time).toJSON(),
      };
    }
    if (tag === 'Error' || value instanceof Error)
      return { $type: classNameOf(value), message: read((value as Error).message, depth + 1) };
    if (tag === 'RegExp') return { $type: 'RegExp', value: (value as RegExp).toString() };
    if (ArrayBuffer.isView(value)) return bytesOf(value);
    if (Array.isArray(value)) return listOf(value, depth);
    if (tag === 'Set') return { $type: 'Set', values: listOf([...(value as Set<unknown>)], depth) };
    if (tag === 'Map')
      return {
        $type: 'Map',
        entries: [
          ...[...(value as Map<unknown, unknown>)]
            .slice(0, MAX_ITEMS)
            .map(([key, held]) => [read(key, depth + 1), read(held, depth + 1)]),
          ...moreOf((value as Map<unknown, unknown>).size, MAX_ITEMS),
        ],
      };
    if (!isPlainObject(value) && isService(value))
      return { $type: classNameOf(value) || tag, $cut: 'a service' };
    return scalarOf(value) ?? objectOf(value, depth);
  };

  const read = (value: unknown, depth: number): Shown => {
    count += 1;
    switch (typeof value) {
      case 'undefined':
        return { $type: 'undefined' };
      case 'boolean':
        return value;
      case 'string':
        return cutText(value);
      case 'number':
        return Number.isFinite(value) ? value : { $type: 'number', value: String(value) };
      case 'bigint':
      case 'symbol':
        return { $type: typeof value, value: String(value) };
      case 'function':
        return { $type: 'function', name: value.name };
      case 'object':
        return value === null ? null : readObject(value, depth);
    }
  };

  try {
    return read(value, 0);
  } catch (error) {
    // A proxy of the repo can throw on any read, and the run must go on.
    return { $cut: `Callmap cannot read it: ${String(error)}` };
  }
};
