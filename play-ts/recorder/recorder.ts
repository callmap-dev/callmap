import { expecting } from './checks.ts';
import { handleTestEvent } from './test-events.ts';
import { call } from './trace.ts';

/**
 * Jest loads this file first in the world of the test, so each function that the setup of the repo
 * calls finds it. It is not a test environment, because a comment in a test file can choose
 * another one.
 */
const recorder = { call, expecting, handleTestEvent };

export type Recorder = typeof recorder;

Object.defineProperty(globalThis, '__callmap', { value: recorder });
