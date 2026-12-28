import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CircusTest, HandleTestEvent } from './circus.ts';
import { refusedAddressReader } from './refused-addresses.ts';
import { writeScenario } from './scenario-files.ts';
import { scenarioNamesIn } from './scenario-names.ts';
import type { ScenarioName } from './scenario-names.ts';
import { FINISHED_FILE, recorderSettings } from './settings.ts';
import { currentRecording, openRecording, useRecording } from './trace.ts';
import type { OpenRecording } from './trace.ts';

const { runFolder, testFile, onlyScenario } = recorderSettings();
const newRefusedAddresses = refusedAddressReader(runFolder);

const blocks: OpenRecording[] = [];
let names: ReadonlyMap<CircusTest, ScenarioName> = new Map();

const keepRefusedAddresses = (): void => {
  for (const address of newRefusedAddresses()) currentRecording()?.refusedAddresses.add(address);
};

const finish = (test: CircusTest): void => {
  const recording = currentRecording();
  const name = names.get(test);
  if (recording === undefined || name === undefined)
    throw new Error(`Callmap has no recording of the test "${test.name}".`);
  recording.isClosed = true;
  writeScenario(runFolder, name, recording, test.errors);
};

export const handleTestEvent: HandleTestEvent = (event, { rootDescribeBlock }) => {
  keepRefusedAddresses();
  switch (event.name) {
    case 'run_start':
      names = scenarioNamesIn(testFile, rootDescribeBlock);
      for (const [test, { id }] of names) {
        // Tests that run at the same time would share one recording, so each one waits for its turn.
        test.concurrent = false;
        if (onlyScenario !== undefined && id !== onlyScenario) test.mode = 'skip';
      }
      return;
    case 'run_finish':
      // Jest can still fail to save a snapshot after this, and each recording is complete.
      writeFileSync(join(runFolder, FINISHED_FILE), '');
      return;
    case 'run_describe_start':
      blocks.push(openRecording(blocks.at(-1)));
      useRecording(blocks.at(-1));
      return;
    case 'run_describe_finish':
      blocks.pop();
      useRecording(blocks.at(-1));
      return;
    case 'hook_start':
      if (event.hook.type === 'afterAll') useRecording(undefined);
      return;
    case 'test_start':
      useRecording(openRecording(blocks.at(-1)));
      return;
    case 'test_fn_success':
    case 'test_fn_failure': {
      const recording = currentRecording();
      if (recording !== undefined) recording.isClosed = true;
      return;
    }
    case 'test_skip':
    case 'test_todo':
      useRecording(blocks.at(-1));
      return;
    case 'test_done':
      finish(event.test);
      useRecording(blocks.at(-1));
      return;
  }
};
