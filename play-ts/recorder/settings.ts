/** What the engine tells the code that runs inside Jest or Vitest. It travels as JSON in one variable. */
export interface RecorderSettings {
  readonly repo: string;
  /** The folder of this one run. The recorder writes its files there. */
  readonly runFolder: string;
  readonly testFile: string;
  /** The JSON list of the files whose functions become steps, from the root of the repo. */
  readonly reviewedFiles: string;
  /** The module that the runner of Callmap builds on: the test runner of Jest, or the one of Vitest. */
  readonly testRunner: string;
  readonly onlyScenario?: string;
}

export interface GuardSettings {
  /** The socket that leads to each allowed address. */
  readonly doors: Readonly<Record<string, string>>;
  /** With no guard, the allowed addresses need no door. */
  readonly isClosed: boolean;
  readonly allowedAddresses: readonly string[];
  readonly refusedAddresses?: string;
}

export const RECORDER_VARIABLE = 'CALLMAP_RECORDER';
export const GUARD_VARIABLE = 'CALLMAP_GUARD';

export const SCENARIOS_FILE = 'scenarios.jsonl';
export const FINISHED_FILE = 'finished';
export const REFUSED_ADDRESSES_FILE = 'refused-addresses.txt';

export const recordingFileOf = (scenario: string): string => `${scenario}.json.gz`;

const settingsIn = (variable: string): unknown => {
  const text = process.env[variable];
  if (text === undefined) throw new Error(`The variable ${variable} is not set.`);
  return JSON.parse(text);
};

export const recorderSettings = (): RecorderSettings =>
  settingsIn(RECORDER_VARIABLE) as RecorderSettings;

export const guardSettings = (): GuardSettings => settingsIn(GUARD_VARIABLE) as GuardSettings;
