import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addressOf } from '../recorder/addresses.ts';
import { EngineProblem } from './engine-problem.ts';

export interface Address {
  readonly host: string;
  readonly port: number;
}

/** The guard has a network with nothing in it. Each door is a socket file that leads to one allowed address. */
export interface Doors {
  /** The folder is short, because the path of a socket has at most 107 characters. */
  readonly folder: string;
  /** The name of the socket for each address. */
  readonly names: ReadonlyMap<string, string>;
  readonly remove: () => void;
}

const ADDRESS_OF_THIS_MACHINE = /(localhost|127\.0\.0\.1|\[::1\]):(\d+)/g;

const withoutBrackets = (host: string): string => host.replace(/^\[(.*)\]$/, '$1');

export const addressesOfThisMachineIn = (
  environment: Readonly<Record<string, string>>,
): readonly Address[] =>
  Object.values(environment).flatMap((value) =>
    [...value.matchAll(ADDRESS_OF_THIS_MACHINE)].map(([, host = '', port]) => ({
      host: withoutBrackets(host),
      port: Number(port),
    })),
  );

export const readAddress = (text: string): Address => {
  const [, host, port] = /^(.+):(\d+)$/.exec(text) ?? [];
  if (host === undefined || port === undefined)
    throw new EngineProblem(
      `The allowed address "${text}" is not a host and a port, such as 127.0.0.1:6379.`,
    );
  return { host: withoutBrackets(host), port: Number(port) };
};

const openDoor = async (path: string, address: Address, onError: (error: Error) => void) => {
  const server = createServer((inside) => {
    const outside = connect({ ...address, noDelay: true });
    inside.pipe(outside).pipe(inside);
    inside.on('error', () => {
      outside.destroy();
    });
    outside.on('error', (error) => {
      onError(error);
      inside.destroy();
    });
  });
  server.listen(path);
  await once(server, 'listening');
};

/** `note` gets each allowed address that gives no answer, one time. */
export const openDoors = async (
  addresses: readonly Address[],
  note: (text: string) => void,
): Promise<Doors> => {
  const folder = mkdtempSync(join(tmpdir(), 'callmap-'));
  const byName = new Map(
    addresses.map((address) => [addressOf(address.host, address.port), address]),
  );
  const silent = new Set<string>();
  const doors = [...byName].map(([name, address], index) => ({ name, address, file: `${index}` }));
  await Promise.all(
    doors.map(({ name, address, file }) =>
      openDoor(join(folder, file), address, ({ message }) => {
        if (silent.has(name)) return;
        silent.add(name);
        note(`A test cannot reach the allowed address ${name}. ${message}`);
      }),
    ),
  );
  return {
    folder,
    names: new Map(doors.map(({ name, file }) => [name, file])),
    remove: () => {
      rmSync(folder, { recursive: true, force: true });
    },
  };
};
