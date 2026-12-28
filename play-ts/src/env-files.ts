import { existsSync, readdirSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { basename, join } from 'node:path';

export const isEnvFile = (path: string): boolean =>
  /^\.env(\.|$)/.test(basename(path)) && !/\.(example|sample|template)$/.test(path);

const FOLDERS_WITHOUT_ENV_FILES = ['node_modules', '.git'];

const entriesIn = (folder: string): readonly Dirent[] => {
  try {
    return readdirSync(folder, { withFileTypes: true });
  } catch (error) {
    // The data folder of a container belongs to another user, and then a test cannot read it either.
    if ((error as NodeJS.ErrnoException).code === 'EACCES') return [];
    throw error;
  }
};

export const envFilesIn = (folder: string): readonly string[] =>
  entriesIn(folder).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory())
      return FOLDERS_WITHOUT_ENV_FILES.includes(entry.name) ? [] : envFilesIn(path);
    return isEnvFile(entry.name) && existsSync(path) ? [path] : [];
  });
