import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { callableOf, exposedOf, keyOf } from './named.ts';

const repo = process.env['PLAYGROUND_REPO'] ?? '';

const configs = new Map<string, ts.CompilerOptions>();
export const optionsFor = (folder: string): ts.CompilerOptions => {
  const known = configs.get(folder);
  if (known !== undefined) return known;
  const path = join(folder, 'tsconfig.json');
  const options = existsSync(path)
    ? ts.parseJsonConfigFileContent(ts.readConfigFile(path, (file) => ts.sys.readFile(file)).config, ts.sys, folder).options
    : folder === repo || dirname(folder) === folder ? {} : optionsFor(dirname(folder));
  configs.set(folder, options);
  return options;
};

export const isCommonJs = (path: string): boolean => optionsFor(dirname(path)).module === ts.ModuleKind.CommonJS;

const instrumenting = (ids: Record<string, string>, owners: ReadonlyMap<string, string>): ts.TransformerFactory<ts.SourceFile> => (context) => (file) => {
  const { factory: f } = context;
  const helper = (name: string, args: readonly ts.Expression[]): ts.Expression =>
    f.createCallExpression(
      f.createPropertyAccessExpression(f.createPropertyAccessExpression(f.createIdentifier('globalThis'), '__callmap'), name),
      undefined,
      args,
    );
  const visit = (node: ts.Node): ts.Node => {
    const named = callableOf(node);
    const key = named === undefined ? '' : keyOf(node, named.name, file);
    const id = ids[key];
    const owner = owners.get(key);
    const visited = ts.visitEachChild(node, visit, context);
    if (named === undefined || id === undefined || named.callable.asteriskToken !== undefined) return visited;
    const text = f.createStringLiteral(id);
    const ownerText = owner === undefined ? [] : [f.createStringLiteral(owner)];
    if (ts.isVariableDeclaration(visited) && visited.initializer)
      return f.updateVariableDeclaration(visited, visited.name, visited.exclamationToken, visited.type, helper('wrap', [text, visited.initializer]));
    if (ts.isPropertyAssignment(visited))
      return f.updatePropertyAssignment(visited, visited.name, helper('wrap', [text, visited.initializer]));
    if (ts.isPropertyDeclaration(visited) && visited.initializer)
      return f.updatePropertyDeclaration(visited, visited.modifiers, visited.name, visited.questionToken, visited.type, helper('wrap', [text, visited.initializer, ...ownerText]));
    if (!(ts.isFunctionDeclaration(visited) || ts.isMethodDeclaration(visited)) || !visited.body) return visited;
    const isAsync = visited.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ?? false;
    const inner = f.createArrowFunction(
      isAsync ? [f.createModifier(ts.SyntaxKind.AsyncKeyword)] : undefined, undefined, [], undefined,
      f.createToken(ts.SyntaxKind.EqualsGreaterThanToken), visited.body,
    );
    const body = f.createBlock([f.createReturnStatement(helper('call', [text, f.createIdentifier('arguments'), inner, ...(owner === undefined ? [] : [...ownerText, f.createThis()])]))], true);
    return ts.isFunctionDeclaration(visited)
      ? f.updateFunctionDeclaration(visited, visited.modifiers, visited.asteriskToken, visited.name, visited.typeParameters, visited.parameters, visited.type, body)
      : f.updateMethodDeclaration(visited, visited.modifiers, visited.asteriskToken, visited.name, visited.questionToken, visited.typeParameters, visited.parameters, visited.type, body);
  };
  return ts.visitEachChild(file, visit, context);
};

export const instrumentedSource = (path: string, text: string, ids: Record<string, string>, asCommonJs: boolean): string => {
  const found = exposedOf(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)).filter(({ key }) => ids[key] !== undefined);
  const owners = new Map(found.flatMap(({ key, owner }) => (owner?.name === undefined ? [] : [[key, owner.name.text] as const])));
  const exposes = found.map(({ key, access, owner }) => {
    const target = owner === undefined ? access : `(self, ...args) => self.${access.split('.').at(-1)}(...args)`;
    return `globalThis.__callmap.expose(${JSON.stringify(ids[key])}, () => ${target});`;
  });
  if (path.startsWith(repo)) exposes.push(`globalThis.__callmap.scope(${JSON.stringify(path)}, (__text) => eval(__text));`);
  const options = optionsFor(dirname(path));
  return ts.transpileModule(`${text}\n;${exposes.join('')}`, {
    fileName: path,
    compilerOptions: {
      ...options,
      esModuleInterop: options.esModuleInterop ?? (!asCommonJs || !path.startsWith(repo)),
      module: asCommonJs ? ts.ModuleKind.CommonJS : ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023,
      sourceMap: false, inlineSourceMap: true, declaration: false, declarationMap: false, composite: false, incremental: false,
    },
    transformers: { before: [instrumenting(ids, owners)] },
  }).outputText;
};
