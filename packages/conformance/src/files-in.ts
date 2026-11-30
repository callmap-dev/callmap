import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/** The paths of the files in the folder and its subfolders, relative to the folder, in sorted order. */
export const filesIn = (folder: string): readonly string[] =>
  existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => !entry.isDirectory())
        .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
        .sort()
    : [];
