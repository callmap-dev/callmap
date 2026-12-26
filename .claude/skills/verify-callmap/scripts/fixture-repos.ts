import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fixtureRepoAt } from '../../../../packages/conformance/src/fixture-repo.ts';
import { CHECKOUT, requireFolderName } from './run-folder.ts';
import type { RunFolder } from './run-folder.ts';

const CONFORMANCE_FIXTURES = join(CHECKOUT, 'packages', 'conformance', 'fixture-repos');
const ROOT_FIXTURES = join(CHECKOUT, 'test', 'fixture-repos');

const fixtureFolders = (): ReadonlyMap<string, string> =>
  new Map([
    ...readdirSync(CONFORMANCE_FIXTURES).flatMap((language) =>
      readdirSync(join(CONFORMANCE_FIXTURES, language)).map(
        (name) => [`${language}/${name}`, join(CONFORMANCE_FIXTURES, language, name)] as const,
      ),
    ),
    ...readdirSync(ROOT_FIXTURES).map((name) => [name, join(ROOT_FIXTURES, name)] as const),
  ]);

export const makeRepo = (run: RunFolder, fixture: string, name: string): string => {
  requireFolderName('repo', name);
  const folders = fixtureFolders();
  const folder = folders.get(fixture);
  if (folder === undefined)
    throw new Error(`no fixture '${fixture}'. The fixtures are ${[...folders.keys()].join(', ')}.`);
  const repo = join(run.repos, name);
  if (existsSync(repo)) throw new Error(`${repo} exists. Choose another name.`);
  fixtureRepoAt(repo, folder);
  return repo;
};
