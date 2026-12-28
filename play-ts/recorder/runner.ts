import { createRequire } from 'node:module';
import type { CircusEvent, CircusState, HandleTestEvent } from './circus.ts';
import type { Recorder } from './recorder.ts';
import { recorderSettings } from './settings.ts';

interface TestEnvironment {
  readonly global: { readonly __callmap: Recorder };
  handleTestEvent?: HandleTestEvent;
}

type Runner = (
  globalConfig: unknown,
  config: unknown,
  environment: TestEnvironment,
  ...others: readonly unknown[]
) => Promise<unknown>;

const { testRunner } = recorderSettings();
const loaded = createRequire(testRunner)(testRunner) as Runner | { readonly default: Runner };
const run = typeof loaded === 'function' ? loaded : loaded.default;

const runner: Runner = (globalConfig, config, environment, ...others) => {
  const own = environment.handleTestEvent?.bind(environment);
  environment.handleTestEvent = async (event: CircusEvent, state: CircusState): Promise<void> => {
    await own?.(event, state);
    await environment.global.__callmap.handleTestEvent(event, state);
  };
  return run(globalConfig, config, environment, ...others);
};

export default runner;
