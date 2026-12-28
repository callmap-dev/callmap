import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface FileText {
  readonly text: Buffer;
  /** The mode that git keeps: a file, a program or a symbolic link. */
  readonly mode: string;
}

/** The files of a version that are not as they are on the disk. A file with no text is not in the version. */
export type Texts = ReadonlyMap<string, FileText | undefined>;

export const AS_ON_THE_DISK: Texts = new Map();

/** The files of one version of the repo, by the path from its root. */
export interface RepoView {
  readonly has: (path: string) => boolean;
  readonly textOf: (path: string) => string | undefined;
}

export const viewOf = (repo: string, texts: Texts): RepoView => ({
  has: (path) =>
    texts.has(path)
      ? texts.get(path) !== undefined
      : statSync(join(repo, path), { throwIfNoEntry: false })?.isFile() === true,
  textOf: (path) => {
    if (texts.has(path)) return texts.get(path)?.text.toString('utf8');
    const file = join(repo, path);
    return statSync(file, { throwIfNoEntry: false })?.isFile() === true
      ? readFileSync(file, 'utf8')
      : undefined;
  },
});
