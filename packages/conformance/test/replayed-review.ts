import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { dataBlockOf, packedReviewInputOf } from '@callmap/review-input';
import type { UnpackedReviewInput } from '@callmap/review-input';

const REPLAYED_DISTRIBUTION = 'callmap-go';

const [replayedFile = '', ...reviewArgs] = process.argv.slice(2);
const outIndex = reviewArgs.indexOf('--out');
if (outIndex === -1) process.exit(1);
const out = reviewArgs[outIndex + 1] ?? '';
const replayed = JSON.parse(readFileSync(replayedFile, 'utf8')) as UnpackedReviewInput;
const reviewInput = await packedReviewInputOf(replayed);
writeFileSync(out, `<!doctype html>\n<body>${dataBlockOf(reviewInput)}</body>\n`);
if (reviewArgs.includes('--cache-also-with-no-cache') || !reviewArgs.includes('--no-cache')) {
  const xdgCacheHome = process.env['XDG_CACHE_HOME'] ?? '';
  const cacheHome = isAbsolute(xdgCacheHome) ? xdgCacheHome : join(homedir(), '.cache');
  mkdirSync(join(cacheHome, REPLAYED_DISTRIBUTION), { recursive: true });
  writeFileSync(join(cacheHome, REPLAYED_DISTRIBUTION, 'base.json'), JSON.stringify(replayed.base));
}
process.stdout.write(`${out}\n`);
