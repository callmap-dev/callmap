const THIS_MACHINE = '127.0.0.1';

export const isThisMachine = (host: string): boolean =>
  ['localhost', '::1', '::', '0.0.0.0'].includes(host) ||
  /^(::ffff:)?127\.\d+\.\d+\.\d+$/.test(host);

/** Each name of this machine gives the same address, so a door opens for all of them. */
export const addressOf = (host: string, port: number): string =>
  `${isThisMachine(host) ? THIS_MACHINE : host}:${port}`;
