import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { refusedAddressReader } from './refused-addresses.ts';
import { writeScenario } from './scenario-files.ts';
import type { ScenarioName } from './scenario-names.ts';
import { FINISHED_FILE, recorderSettings } from './settings.ts';
import { currentRecording } from './trace.ts';

const { runFolder } = recorderSettings();
const newRefusedAddresses = refusedAddressReader(runFolder);

export const keepRefusedAddresses = (): void => {
  for (const address of newRefusedAddresses()) currentRecording()?.refusedAddresses.add(address);
};

export const closeRecording = (): void => {
  const recording = currentRecording();
  if (recording !== undefined) recording.isClosed = true;
};

export const finishScenario = (
  test: { readonly name: string },
  name: ScenarioName | undefined,
  errors: readonly unknown[],
): void => {
  const recording = currentRecording();
  if (recording === undefined || name === undefined)
    throw new Error(`Callmap has no recording of the test "${test.name}".`);
  recording.isClosed = true;
  writeScenario(runFolder, name, recording, errors);
};

export const finishTestFile = (): void => {
  writeFileSync(join(runFolder, FINISHED_FILE), '');
};
