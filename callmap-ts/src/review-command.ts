import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import type { GraphDocument } from '@callmap/graph-document';
import { packedSourcesOf, REVIEW_INPUT_FORMAT_VERSION } from '@callmap/review-input';
import type { Checkout, ReviewInput } from '@callmap/review-input';
import { effectiveScope, inScope, isSkippedDirectory } from '@callmap/scope';
import type { ReviewInvocation } from './arguments.ts';
import { throughBaseCache } from './base-cache.ts';
import { openInBrowser } from './browser.ts';
import { cacheFolderOf } from './cache-folder.ts';
import type { Distribution } from './distribution.ts';
import type { Extractor } from './extractor.ts';
import {
  branchNameOf,
  commitOf,
  commonDirOf,
  defaultBranchOf,
  filesAtCommit,
  inWorktreeAt,
  mergeBaseOf,
  repoRootOf,
  shortCommitOf,
  uncommittedFilesOf,
  workingTreeFilesOf,
} from './git.ts';
import { LANGUAGE_FILES } from './languages.ts';
import { readerPageOf } from './reader-page.ts';
import { sourcesOf } from './sources.ts';

export class UnreadableGraphError extends Error {
  override readonly name = 'UnreadableGraphError';
}

const defaultOutOf = (root: string): string =>
  join(tmpdir(), 'callmap', `review-${basename(root)}.html`);

const readGraphDocumentOf = async (
  what: string,
  path: string,
  extractor: Extractor,
  scope: readonly string[],
): Promise<GraphDocument> => {
  try {
    return await extractor.extract(path, scope);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UnreadableGraphError(
      `${what} could not be read: ${reason.replaceAll(`${path}/`, '')}`,
    );
  }
};

const settled = <T>(result: PromiseSettledResult<T>): T => {
  if (result.status === 'rejected') throw result.reason;
  return result.value;
};

const inSkippedDirectory = (path: string): boolean =>
  path.split('/').slice(0, -1).some(isSkippedDirectory);

const isInReviewScope = (path: string, scope: readonly string[]): boolean =>
  !inSkippedDirectory(path) && inScope(path, scope);

const otherLanguageLinesOf = (
  { command, language }: Distribution,
  inScopeFiles: readonly string[],
  files: readonly string[],
): readonly string[] =>
  LANGUAGE_FILES.filter(
    (other) => other.name !== language.name && other.claimsAnyOf(inScopeFiles, files),
  ).map(
    (other) =>
      `${command} read only the ${language.name} files. Run ${other.distribution} review for the ${other.name} files.`,
  );

const NAMED_MISSING_PACKAGES = 5;

const missingPackagesLineOf = (language: string, names: readonly string[]): string => {
  const named = names.slice(0, NAMED_MISSING_PACKAGES).join(', ');
  const more = names.length - NAMED_MISSING_PACKAGES;
  const list = more > 0 ? `${named} and ${String(more)} more` : named;
  const packages =
    names.length === 1 ? '1 package that finds' : `${String(names.length)} packages that find`;
  const them = names.length === 1 ? 'it' : 'them';
  return `The ${language} imports of the branch name ${packages} no code: ${list}. Each call into ${them} is an open end, so install the dependencies and run the review again.`;
};

const missingPackagesLinesOf = (
  { language }: Distribution,
  branch: readonly GraphDocument[],
): readonly string[] =>
  branch
    .map(({ missingPackages }) => missingPackages ?? [])
    .filter((names) => names.length > 0)
    .map((names) => missingPackagesLineOf(language.name, names));

interface Base {
  readonly name: string;
  readonly commit: string;
}

const baseOf = (root: string, typed: string | undefined): Base => {
  if (typed !== undefined) return { name: typed, commit: commitOf(root, typed) };
  const name = defaultBranchOf(root);
  return { name, commit: mergeBaseOf(root, name) };
};

const checkoutOf = (root: string, base: Base, scope: readonly string[]): Checkout => ({
  branch: branchNameOf(root),
  baseName: base.name,
  baseCommit: shortCommitOf(root, base.commit),
  headCommit: shortCommitOf(root, 'HEAD'),
  uncommitted: uncommittedFilesOf(root).some((path) => isInReviewScope(path, scope)),
});

interface LanguageDocuments {
  readonly branch: GraphDocument;
  readonly base: GraphDocument;
}

export interface FinishedReview {
  /** The line on standard output: the path of the page, or the review input with `--print-input`. */
  readonly output: string;
  readonly notes: readonly string[];
}

const writtenPageOf = async (
  input: ReviewInput,
  { out: typed, open }: Pick<ReviewInvocation, 'out' | 'open'>,
): Promise<string> => {
  const html = await readerPageOf(input);
  const out = resolve(typed ?? defaultOutOf(input.editor.repoRoot));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  if (open) openInBrowser(out);
  return out;
};

export const runReview = async (
  invocation: ReviewInvocation,
  distribution: Distribution,
): Promise<FinishedReview> => {
  const root = repoRootOf(resolve(invocation.repo));
  const reviewBase = baseOf(root, invocation.base);
  const base = reviewBase.commit;
  const scope = effectiveScope(invocation.scope, invocation.tests);
  const documentsOf = async (extractor: Extractor): Promise<LanguageDocuments> => {
    const readBranch = (): Promise<GraphDocument> =>
      readGraphDocumentOf('the branch', root, extractor, scope);
    const readBase = (): Promise<GraphDocument> =>
      inWorktreeAt(
        root,
        base,
        (path) =>
          readGraphDocumentOf(`the base ${shortCommitOf(root, base)}`, path, extractor, scope),
        extractor.prepareBase,
      );
    const readCachedBase = (): Promise<GraphDocument> =>
      invocation.cache
        ? throughBaseCache(
            {
              cacheFolder: cacheFolderOf(distribution.command),
              repo: commonDirOf(root),
              checkout: root,
              commit: base,
              scope,
              extractor,
            },
            readBase,
          )
        : readBase();
    const [branchRead, baseRead] = await Promise.allSettled([readBranch(), readCachedBase()]);
    return { branch: settled(branchRead), base: settled(baseRead) };
  };

  const files = [...workingTreeFilesOf(root), ...filesAtCommit(root, base)];
  const inScopeFiles = files.filter((path) => isInReviewScope(path, scope));
  const picked = distribution
    .extractorsFor(root, invocation)
    .filter((extractor) => extractor.claimsAnyOf(inScopeFiles, files));
  const read: LanguageDocuments[] = [];
  for (const extractor of picked) read.push(await documentsOf(extractor));
  const documents = {
    base: read.map(({ base }) => base),
    branch: read.map(({ branch }) => branch),
  };
  const input: ReviewInput = {
    formatVersion: REVIEW_INPUT_FORMAT_VERSION,
    ...documents,
    packedSources: await packedSourcesOf(sourcesOf(root, base, documents)),
    checkout: checkoutOf(root, reviewBase, scope),
    editor: { name: invocation.editor, repoRoot: root },
  };
  return {
    output: invocation.printInput ? JSON.stringify(input) : await writtenPageOf(input, invocation),
    notes: [
      ...missingPackagesLinesOf(distribution, documents.branch),
      ...otherLanguageLinesOf(distribution, inScopeFiles, files),
    ],
  };
};
