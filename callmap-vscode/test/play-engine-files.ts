import type { PlayMessage, ReadRecordingMessage, Recording } from '@callmap/play';

export const PID = 'pid';
/** The process of a test that the engine started. */
export const TEST_PID = 'test-pid';
export const RECEIVED = 'received.jsonl';
export const SAID = 'said.jsonl';
export const ANSWERS = 'answers.json';

/** A recording, the problem of a refusal, or `silence` for a request that gets no answer. A request with no entry is refused. */
export type Answers = Readonly<Record<string, Recording | string>>;

export const answerKeyOf = ({
  kind,
  version,
  scenario,
}: Pick<PlayMessage | ReadRecordingMessage, 'kind' | 'version' | 'scenario'>): string =>
  `${kind} ${version} ${scenario}`;
