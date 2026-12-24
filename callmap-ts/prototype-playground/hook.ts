import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { instrumentedSource, isCommonJs, optionsFor } from './instrument.ts';
import { recorded } from './tracer.ts';

const repo = process.env['PLAYGROUND_REPO'] ?? '';
const idsByFile = JSON.parse(readFileSync(process.env['PLAYGROUND_IDS'] ?? '', 'utf8')) as Record<string, Record<string, string>>;
const recordFolder = process.env['PLAYGROUND_RECORD'];

Object.assign(globalThis, { use: (path: string): unknown => createRequire(join(repo, 'package.json'))(join(repo, path)) });

if (recordFolder !== undefined)
  process.on('exit', () => {
    const all = Object.fromEntries([...recorded].map(([id, set]) => [id, [...set].map((text) => JSON.parse(text) as string[])]));
    writeFileSync(join(recordFolder, `${process.pid}.json`), JSON.stringify(all));
  });

const idsOf = (url: string): { path: string; ids: Record<string, string> } | undefined => {
  if (!url.startsWith('file:')) return undefined;
  const path = fileURLToPath(url);
  const inRepo = relative(repo, path);
  if (inRepo.startsWith('..') || inRepo.includes('node_modules/')) return undefined;
  const ids = idsByFile[inRepo];
  return ids === undefined && !/\.[cm]?tsx?$/.test(path) ? undefined : { path, ids: ids ?? {} };
};

registerHooks({
  resolve: (specifier, context, next) => {
    try {
      return next(specifier, context);
    } catch (error) {
      const parent = context.parentURL;
      if (parent === undefined || !parent.startsWith('file:') || parent.includes('/node_modules/')) throw error;
      const from = fileURLToPath(parent);
      const options = { moduleResolution: ts.ModuleResolutionKind.Bundler, ...optionsFor(dirname(from)), allowJs: true };
      const found = ts.resolveModuleName(specifier, from, options, ts.sys).resolvedModule;
      if (found === undefined || found.resolvedFileName.endsWith('.d.ts')) throw error;
      return { url: pathToFileURL(found.resolvedFileName).href, shortCircuit: true };
    }
  },
  load: (url, context, next) => {
    const own = idsOf(url);
    if (own === undefined) return next(url, context);
    const text = readFileSync(own.path, 'utf8');
    const parsed = ts.createSourceFile(own.path, text, ts.ScriptTarget.Latest, true);
    const asCommonJs = isCommonJs(own.path);
    if (asCommonJs && !(context.conditions as readonly string[]).includes('require')) {
      const names = parsed.statements.flatMap((statement) => {
        if (!ts.canHaveModifiers(statement) || !ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return [];
        if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.map((d) => d.name.getText());
        return (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name ? [statement.name.text] : [];
      });
      const source = `import { createRequire } from 'node:module';\nconst all = createRequire(import.meta.url)(${JSON.stringify(own.path)});\nexport const { ${names.join(', ')} } = all;`;
      return { format: 'module', source, shortCircuit: true };
    }
    return { format: asCommonJs ? 'commonjs' : 'module', source: instrumentedSource(own.path, text, own.ids, asCommonJs), shortCircuit: true };
  },
});
