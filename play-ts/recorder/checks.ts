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

const watched = (matchers: object, value: unknown, place: CheckPlace): object =>
  new Proxy(matchers, {
    get: (target, name): unknown => {
      const held = Reflect.get(target, name) as unknown;
      if (typeof held === 'object' && held !== null) return watched(held, value, place);
      if (typeof held !== 'function') return held;
      return (...expected: readonly unknown[]): unknown => {
        try {
          const result = Reflect.apply(held, target, expected) as unknown;
          if (!isPromise(result)) {
            record(place, value);
            return result;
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
      };
    },
  });

/** The changed code of a test calls it in the place of `expect`. */
export const expecting =
  (expect: Expect, place: CheckPlace): Expect =>
  (value) =>
    watched(expect(value), value, place);
