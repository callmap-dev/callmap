const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { relative } = require('node:path');
const { instrumentedSource } = require('./instrument.ts');

const repo = process.env.PLAYGROUND_REPO;
const idsByFile = JSON.parse(readFileSync(process.env.PLAYGROUND_IDS, 'utf8'));

module.exports = {
  createTransformer: ({ original, options, from }) => {
    const loaded = createRequire(from)(original);
    const maker = loaded.default ?? loaded;
    const inner = maker.createTransformer ? maker.createTransformer(options) : maker;
    const idsOf = (path) => (path.startsWith(__dirname) ? {} : idsByFile[relative(repo, path)]);
    return {
      getCacheKey: (text, path, info) => {
        const ids = idsOf(path);
        return ids === undefined && inner.getCacheKey
          ? inner.getCacheKey(text, path, info)
          : createHash('sha1').update('callmap-5').update(path).update(text).update(JSON.stringify(ids ?? null)).digest('hex');
      },
      process: (text, path, info) => {
        const ids = idsOf(path);
        return ids === undefined ? inner.process(text, path, info) : { code: instrumentedSource(path, text, ids, true) };
      },
    };
  },
};
