import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { shownOf } from './expression.ts';
import { isCommonJs } from './instrument.ts';
import { dropped, evaluatedIn, exposedFunction, startTrace, traced } from './tracer.ts';
import type { Change, Step } from './tracer.ts';

const send = (message: unknown): Promise<void> => new Promise((done) => process.send?.(message, () => done()));

process.once('message', async ({ file, id, args, hasRest, changes = [] }: { file: string; id: string; args: string[]; hasRest: boolean; changes?: Change[] }) => {
  const root: Step[] = [];
  const finish = async (outcome: string, value: string): Promise<void> => {
    await send({ outcome, value, root: root[0]?.steps[0] ?? null, dropped: dropped.count });
    process.exit(0);
  };
  try {
    const require = createRequire(file);
    try {
      require('reflect-metadata');
    } catch {}
    if (isCommonJs(file)) require(file);
    else await import(pathToFileURL(file).href);
  } catch (error) {
    return finish('failed-to-load', shownOf(error));
  }
  let values: unknown[];
  try {
    values = args.map((text) => evaluatedIn(file, `(${text.trim() === '' ? 'undefined' : text}\n)`));
    if (hasRest) values.push(...((values.pop() as unknown[] | undefined) ?? []));
  } catch (error) {
    return finish('bad-input', error instanceof Error ? (error.stack ?? String(error)) : String(error));
  }
  const run = exposedFunction(id);
  if (typeof run !== 'function') return finish('failed-to-load', `The module did not expose ${id}.`);
  startTrace(changes, file);
  try {
    const value = await traced('run', [], () => (run as (...a: unknown[]) => unknown)(...values), root);
    return finish('returned', shownOf(value));
  } catch (error) {
    return finish('threw', error instanceof Error ? (error.stack ?? String(error)) : shownOf(error));
  }
});
void send('ready');
