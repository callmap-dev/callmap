import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewInputOfJson } from '@callmap/review-input';
import { describe, expect, it } from 'vitest';
import { featureBranchRepo } from '../../test/fixture-repo.ts';
import {
  commitLargeFile,
  isLargerThanAPipe,
  runWithASlowReader,
} from '../../test/piped-review-input.ts';
import { tempDir } from '../../test/temp-dir.ts';
import { fakeOpener } from './callmap-ts-run.ts';

const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

describe('callmap-ts review --print-input', () => {
  it('gives a program that reads slowly the whole review input, writes no page and opens nothing', async () => {
    const repo = featureBranchRepo();
    commitLargeFile(repo, 'src/large.ts', 'export const large = (): number => 1;\n');
    const opener = fakeOpener();
    const temp = tempDir('callmap-temp-');
    const { code, stdout, stderr } = await runWithASlowReader(
      process.execPath,
      [CLI, 'review', repo, '--print-input'],
      {
        ...process.env,
        TMPDIR: temp,
        XDG_CACHE_HOME: tempDir('callmap-cache-'),
        PATH: `${opener.bin}${delimiter}${process.env['PATH'] ?? ''}`,
      },
    );
    expect(stderr).toBe('');
    expect(code).toBe(0);
    expect(isLargerThanAPipe(stdout)).toBe(true);
    expect(stdout.indexOf('\n')).toBe(stdout.length - 1);
    const input = reviewInputOfJson(stdout);
    expect(input.editor.repoRoot).toBe(repo);
    expect(input.branch.flatMap(({ files }) => files)).toContain('src/large.ts');
    expect(existsSync(join(temp, 'callmap'))).toBe(false);
    expect(readdirSync(opener.bin)).not.toContain('opened');
  });
});
