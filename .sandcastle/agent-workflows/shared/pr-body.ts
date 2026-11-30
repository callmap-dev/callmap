import * as fs from 'node:fs';
import * as path from 'node:path';
import * as sandcastle from '@ai-hero/sandcastle';
import { noSandbox } from '@ai-hero/sandcastle/sandboxes/no-sandbox';
import { claudeAgent, outputDir, sh, writeText } from './common';
import { config } from '../../sandcastle.config';

interface PrBodyOptions {
  readonly name: string;
  readonly branch: string;
  readonly closingLines: readonly string[];
  readonly issues: string;
  readonly trailer?: string;
}

const CLOSING_LINE = /^[ \t]*(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|part of):?\s+#\d+.*$\n?/gim;

const assertRepoUnchanged = (before: string): void => {
  if (sh('git rev-parse HEAD').trim() !== before || sh('git status --porcelain').trim() !== '') {
    throw new Error('The PR body agent changed the repo. It may only write the summary file.');
  }
};

const writeSummary = async (options: PrBodyOptions, summaryFile: string): Promise<string> => {
  fs.rmSync(summaryFile, { force: true });
  const before = sh('git rev-parse HEAD').trim();
  try {
    await sandcastle.run({
      name: options.name,
      agent: claudeAgent(),
      sandbox: noSandbox(),
      logging: { type: 'stdout' },
      promptFile: path.join(import.meta.dirname, 'pr-body-prompt.md'),
      promptArgs: {
        BRANCH: options.branch,
        BASE: config.base,
        ISSUES: options.issues,
        SUMMARY_FILE: summaryFile,
      },
    });
  } catch (error) {
    console.warn(
      `The PR body agent failed, so the body holds only the closing lines. ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  assertRepoUnchanged(before);
  return fs.existsSync(summaryFile)
    ? fs.readFileSync(summaryFile, 'utf8').replace(CLOSING_LINE, '').trim()
    : '';
};

export const writePrBody = async (options: PrBodyOptions): Promise<void> => {
  const summary = await writeSummary(options, path.join(outputDir(), 'pr-summary.md'));
  const sections = [options.closingLines.join('\n'), summary, options.trailer ?? ''];
  writeText('pr-body.md', sections.filter((section) => section.trim()).join('\n\n') + '\n');
};
