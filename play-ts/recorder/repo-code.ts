import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { instrumented } from './instrument.ts';
import { recorderSettings } from './settings.ts';

export const load = createRequire(__filename);

const { repo, reviewedFiles } = recorderSettings();
const reviewed = new Set(JSON.parse(readFileSync(reviewedFiles, 'utf8')) as readonly string[]);

const pathInRepo = (path: string): string | undefined =>
  path.startsWith(`${repo}/`) && !path.includes('/node_modules/')
    ? path.slice(repo.length + 1)
    : undefined;

export const isReviewed = (path: string): boolean => reviewed.has(pathInRepo(path) ?? '');

export const withRecorder = (text: string, path: string): string => {
  const file = pathInRepo(path);
  if (file === undefined || path.endsWith('.json')) return text;
  // TypeScript takes a fifth of a second to load, and a run with a warm cache does not need it.
  const module = load('./instrument.cjs') as { readonly instrumented: typeof instrumented };
  return module.instrumented(file, text, reviewed.has(file));
};
