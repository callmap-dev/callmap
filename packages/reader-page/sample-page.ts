#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readerPageOfFile } from './test/review-input-file.ts';

const out = resolve(process.argv[2] ?? 'site/index.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, await readerPageOfFile('typescript/unchanged-files'));
console.log(out);
