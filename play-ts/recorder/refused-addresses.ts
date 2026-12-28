import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REFUSED_ADDRESSES_FILE } from './settings.ts';

/**
 * Gives the addresses that the guard refused since the last call. They come through a file, because
 * a process that the test starts has a guard of its own.
 */
export const refusedAddressReader = (folder: string): (() => readonly string[]) => {
  const file = join(folder, REFUSED_ADDRESSES_FILE);
  let count = 0;
  return () => {
    if (!existsSync(file)) return [];
    const lines = readFileSync(file, 'utf8').split('\n').slice(0, -1);
    const added = lines.slice(count);
    count = lines.length;
    return added;
  };
};
