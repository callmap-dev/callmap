import type { CheckPlace } from './instrument.ts';
import { currentRecording, messageOf, readValue } from './trace.ts';
import { isPromise } from './value.ts';

type Expect = (value: unknown) => object;

/** The name of the matcher comes first in a message of Jest, and the text of the check tells it already. */
const withoutMatcherName = (message: string): string =>
  message.replace(/^expect\(.*\n+/, '').trim();

const record = (place: CheckPlace, value: unknown, failure?: { readonly error: unknown }): void => {
  const recording = currentRecording();
  if (recording === undefined || recording.isClosed) return;
  recording.checks.push({
    ...place,
    value: readValue(value),
    ...(failure === undefined ? {} : { failure: withoutMatcherName(messageOf(failure.error)) }),
  });
};

const settled = async (value: unknown): Promise<unknown> => {
  try {
    return await value;
  } catch (error) {
    return error;
  }
};

type Held = object | ((...args: readonly unknown[]) => unknown);

const isHeld = (value: unknown): value is Held =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

/** `owner` is the object that `held` is a method of. In Vitest a method can have checks of its own, such as `include.keys`. */
const watched = (held: Held, owner: unknown, value: unknown, place: CheckPlace): object =>
  new Proxy(held, {
    get: (target, name): unknown => {
      const inner = Reflect.get(target, name) as unknown;
      return isHeld(inner) ? watched(inner, target, value, place) : inner;
    },
    apply: (target, _self, expected: readonly unknown[]): unknown => {
      try {
        const result = Reflect.apply(
          target as (...args: readonly unknown[]) => unknown,
          owner,
          expected,
        );
        if (!isPromise(result)) {
          record(place, value);
          return isHeld(result) ? watched(result, target, value, place) : result;
        }
        return result.then(
          async (answer) => {
            record(place, await settled(value));
            return answer;
          },
          async (error: unknown) => {
            record(place, await settled(value), { error });
            throw error;
          },
        );
      } catch (error) {
        record(place, value, { error });
        throw error;
      }
    },
  });

/** The changed code of a test calls it in the place of `expect`. */
export const expecting =
  (expect: Expect, place: CheckPlace): Expect =>
  (value) =>
    watched(expect(value), undefined, value, place);
