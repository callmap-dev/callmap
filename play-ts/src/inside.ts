import { isAbsolute, relative } from 'node:path';

export const isInside = (folder: string, path: string): boolean => {
  const inner = relative(folder, path);
  return inner === '' || (!inner.startsWith('..') && !isAbsolute(inner));
};
