import type { CircusTest, HandleTestEvent } from './circus.ts';
import { circusTestsIn } from './circus-tests.ts';
import {
  closeRecording,
  finishScenario,
  finishTestFile,
  keepRefusedAddresses,
} from './scenario-end.ts';
import { scenarioNamesOf } from './scenario-names.ts';
import type { ScenarioName } from './scenario-names.ts';
import { recorderSettings } from './settings.ts';
import { openRecording, useRecording } from './trace.ts';
import type { OpenRecording } from './trace.ts';

const { testFile, onlyScenario } = recorderSettings();

const blocks: OpenRecording[] = [];
let names: ReadonlyMap<CircusTest, ScenarioName> = new Map();

export const handleTestEvent: HandleTestEvent = (event, { rootDescribeBlock }) => {
  keepRefusedAddresses();
  switch (event.name) {
    case 'run_start':
      names = scenarioNamesOf(testFile, circusTestsIn(testFile, rootDescribeBlock));
      for (const [test, { id }] of names) {
        // Tests that run at the same time would share one recording, so each one waits for its turn.
        test.concurrent = false;
        if (onlyScenario !== undefined && id !== onlyScenario) test.mode = 'skip';
      }
      return;
    case 'run_finish':
      // Jest can still fail to save a snapshot after this, and each recording is complete.
      finishTestFile();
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
    case 'test_fn_failure':
      closeRecording();
      return;
    case 'test_skip':
    case 'test_todo':
      useRecording(blocks.at(-1));
      return;
    case 'test_done':
      finishScenario(event.test, names.get(event.test), event.test.errors);
      useRecording(blocks.at(-1));
      return;
  }
};
