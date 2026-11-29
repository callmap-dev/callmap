import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { tempDir } from '../../../test/temp-dir.ts';
import { readerPageOfFile } from './review-input-file.ts';

const SCRIPT = fileURLToPath(new URL('../sample-page.ts', import.meta.url));

it('writes the reader page of the README screenshots, with no path of the machine in it', async () => {
  const out = join(tempDir('callmap-sample-page-'), 'site', 'index.html');

  execFileSync(process.execPath, [SCRIPT, out]);

  const page = readFileSync(out, 'utf8');
  expect(page).toBe(await readerPageOfFile('typescript/unchanged-files'));
  expect(page).not.toContain(process.cwd());
}, 60_000);
