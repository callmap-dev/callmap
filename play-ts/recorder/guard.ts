import dgram from 'node:dgram';
import { errorMonitor } from 'node:events';
import { appendFileSync } from 'node:fs';
import net from 'node:net';
import { addressOf, isThisMachine } from './addresses.ts';
import { guardSettings } from './settings.ts';

type Callback = (error?: Error) => void;
type Arguments = unknown[];
type Method<Socket> = (this: Socket, ...args: Arguments) => unknown;

interface ConnectOptions {
  readonly host?: string;
  readonly port?: number | string;
  readonly path?: string;
}

const { doors, isClosed, allowedAddresses, refusedAddresses } = guardSettings();
const allowed = new Set(allowedAddresses);

const note = (protocol: string, address: string): void => {
  if (refusedAddresses !== undefined) appendFileSync(refusedAddresses, `${protocol} ${address}\n`);
};

const refusal = (protocol: string, address: string): Error => {
  note(protocol, address);
  return Object.assign(new Error(`Callmap refused a connection to ${address}`), {
    code: 'ECONNREFUSED',
    syscall: 'connect',
    address,
  });
};

const optionsOf = ([first, second]: readonly unknown[]): ConnectOptions => {
  if (typeof first === 'object' && first !== null) return first;
  if (typeof first === 'string' && Number.isNaN(Number(first))) return { path: first };
  return { port: Number(first), ...(typeof second === 'string' ? { host: second } : {}) };
};

const callbackOf = (args: readonly unknown[]): Callback | undefined =>
  args.findLast((argument) => typeof argument === 'function') as Callback | undefined;

const socket = net.Socket.prototype as unknown as { connect: Method<net.Socket> };
const connect = socket.connect;

socket.connect = function (this: net.Socket, ...args) {
  // Node passes its own list of arguments as the first argument when `net.connect` makes the socket.
  const list = Array.isArray(args[0]) ? (args[0] as readonly unknown[]) : args;
  const options = optionsOf(list);
  if (options.path !== undefined) return connect.apply(this, args);
  const host = options.host ?? 'localhost';
  const address = addressOf(host, Number(options.port));
  const door = doors[address];
  if (door !== undefined) {
    const { host: _host, port: _port, ...others } = options;
    const onConnect = callbackOf(list);
    return connect.call(
      this,
      { ...others, path: door },
      ...(onConnect === undefined ? [] : [onConnect]),
    );
  }
  if (isThisMachine(host)) {
    // A server of the test itself can listen here, so only a refusal shows that the guard is in the way.
    if (isClosed)
      this.once(errorMonitor, (error: NodeJS.ErrnoException) => {
        if (error.code === 'ECONNREFUSED') note('tcp', address);
      });
    return connect.apply(this, args);
  }
  if (allowed.has(address)) return connect.apply(this, args);
  const error = refusal('tcp', address);
  process.nextTick(() => {
    this.destroy(error);
  });
  return this;
};

const datagram = dgram.Socket.prototype as unknown as Record<
  'send' | 'connect',
  Method<dgram.Socket>
>;

const guardDatagrams = (
  method: 'send' | 'connect',
  hostOf: (args: readonly unknown[]) => unknown,
): void => {
  const original = datagram[method];
  datagram[method] = function (this: dgram.Socket, ...args) {
    const host = hostOf(args);
    if (typeof host !== 'string' || isThisMachine(host)) return original.apply(this, args);
    const error = refusal('udp', host);
    const callback = callbackOf(args);
    process.nextTick(() => {
      if (callback === undefined) this.emit('error', error);
      else callback(error);
    });
    return this;
  };
};

guardDatagrams('connect', ([, host]) => host);
guardDatagrams('send', ([, ...others]) => others.findLast((one) => typeof one === 'string'));
