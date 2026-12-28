import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Recording, Scenario } from '@callmap/play';
import type { ScenarioName } from './scenario-names.ts';
import { recordingFileOf, SCENARIOS_FILE } from './settings.ts';
import { messageOf } from './trace.ts';
import type { OpenRecording } from './trace.ts';

/** Jest gives an error alone, or in a pair with the place of the test. */
const errorIn = (error: unknown): unknown =>
  Array.isArray(error) ? ((error[0] ?? error[1]) as unknown) : error;

export const writeScenario = (
  folder: string,
  name: ScenarioName,
  open: OpenRecording,
  errors: readonly unknown[],
): void => {
  // A check that fails in a test that passes belongs to a loop that waits for a value.
  const checks =
    errors.length === 0 ? open.checks.filter(({ failure }) => failure === undefined) : open.checks;
  const hasFailedCheck = checks.some(({ failure }) => failure !== undefined);
  const isBroken = errors.length > 0 && !hasFailedCheck;
  const scenario: Scenario = {
    ...name,
    outcome: isBroken ? 'broken' : hasFailedCheck ? 'failed' : 'passed',
    functions: [...open.functions].sort(),
  };
  const recording: Recording = {
    scenario: name.id,
    steps: open.steps,
    checks,
    leftOut: open.leftOut,
    refusedAddresses: [...open.refusedAddresses],
    playedAt: open.startedAt,
    ...(isBroken ? { problem: messageOf(errorIn(errors[0])) } : {}),
  };
  writeFileSync(
    join(folder, recordingFileOf(name.id)),
    gzipSync(JSON.stringify(recording), { level: 1 }),
  );
  appendFileSync(join(folder, SCENARIOS_FILE), `${JSON.stringify(scenario)}\n`);
};
