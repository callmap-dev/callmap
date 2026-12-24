import { writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { dropped, startTrace } from './tracer.ts';
import type { Change, Step } from './tracer.ts';

interface TestTrace {
  readonly file: string;
  readonly name: string;
  readonly roots: Step[];
  dropped: number;
}

const changes = JSON.parse(process.env['PLAYGROUND_CHANGES'] ?? '[]') as Change[];
const traces: TestTrace[] = [];
const state = (): { currentTestName?: string; testPath?: string } => (expect as unknown as { getState: () => object }).getState();
declare const expect: unknown;
declare const beforeEach: (run: () => void) => void;
declare const afterEach: (run: () => void) => void;
declare const afterAll: (run: () => void) => void;

beforeEach(() => {
  const { currentTestName = '', testPath = '' } = state();
  const trace: TestTrace = { file: relative(process.env['PLAYGROUND_REPO'] ?? '', testPath), name: currentTestName, roots: [], dropped: 0 };
  traces.push(trace);
  startTrace(changes, testPath, trace.roots);
});
afterEach(() => {
  const last = traces.at(-1);
  if (last !== undefined) last.dropped = dropped.count;
  startTrace([], '');
});
afterAll(() => {
  const name = `${process.pid}-${Math.random().toString(36).slice(2)}.json`;
  writeFileSync(join(process.env['PLAYGROUND_TESTS'] ?? '', name), JSON.stringify(traces.filter(({ roots }) => roots.length > 0)));
});
