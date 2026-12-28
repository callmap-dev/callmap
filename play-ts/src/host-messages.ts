import type {
  HostToEngineMessage,
  PlayMessage,
  ReadRecordingMessage,
  StartMessage,
} from '@callmap/play';
import { EngineProblem } from './engine-problem.ts';

type Fields = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const isStartMessage = (fields: Fields): boolean =>
  [fields['repo'], fields['base'], fields['work'], fields['packageFolder']].every(isString) &&
  (fields['testConfig'] === undefined || isString(fields['testConfig'])) &&
  isObject(fields['environment']) &&
  Object.values(fields['environment']).every(isString) &&
  Array.isArray(fields['allowedAddresses']) &&
  fields['allowedAddresses'].every(isString) &&
  typeof fields['runsAllTests'] === 'boolean' &&
  typeof fields['acceptsNoGuard'] === 'boolean';

const isRequest = (fields: Fields): boolean =>
  Number.isInteger(fields['request']) &&
  (fields['version'] === 'old' || fields['version'] === 'new') &&
  isString(fields['scenario']);

const parsed = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

export const readHostMessage = (line: string): HostToEngineMessage => {
  const message = parsed(line);
  if (isObject(message)) {
    if (message['kind'] === 'start' && isStartMessage(message))
      return message as unknown as StartMessage;
    if ((message['kind'] === 'play' || message['kind'] === 'read-recording') && isRequest(message))
      return message as unknown as PlayMessage | ReadRecordingMessage;
  }
  // The line can hold a password of the environment, so the problem does not repeat it.
  throw new EngineProblem('The engine got a line that is not a message of the play engine.');
};
