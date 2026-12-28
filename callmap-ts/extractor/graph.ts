import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import * as ts from 'typescript';
import type {
  Call,
  FunctionId,
  GraphDocument,
  GraphFunction,
  OpenEnd,
} from '@callmap/graph-document';
import { compilerOptionsOfFiles } from './config.ts';
import type { ExtractOptions } from './config.ts';
import { compilerHostOf } from './host.ts';
import { implementationsOf } from './implementations.ts';
import { missingPackagesOf, unresolvedImports } from './missing-packages.ts';
import type { Member } from './implementations.ts';
import { namedFunctionsIn } from './named-functions.ts';
import { resolverOf } from './resolution.ts';
import type { CallSite } from './nodes.ts';
import { sourceFilesInScope, TYPESCRIPT } from './walk.ts';

const memberOfContainer = (node: ts.Node, id: FunctionId): Member | undefined => {
  const isMember =
    ts.isMethodDeclaration(node) || ts.isPropertyDeclaration(node) || ts.isPropertyAssignment(node);
  if (!isMember || ts.isComputedPropertyName(node.name)) return undefined;
  const container = node.parent;
  return ts.isClassLike(container) || ts.isObjectLiteralExpression(container)
    ? { container, name: node.name.text, id }
    : undefined;
};

const lineOf = (file: ts.SourceFile, position: number): number =>
  file.getLineAndCharacterOfPosition(position).line + 1;

const isCallSite = (node: ts.Node): node is CallSite =>
  ts.isCallExpression(node) || ts.isNewExpression(node);

const calleeStartOf = (file: ts.SourceFile, site: CallSite): ts.LineAndCharacter =>
  file.getLineAndCharacterOfPosition(
    (ts.isPropertyAccessExpression(site.expression) ? site.expression.name : site).getStart(file),
  );

const sourceHashOf = (text: string): string => createHash('sha256').update(text).digest('hex');

export const extractGraphDocument = (options: ExtractOptions): GraphDocument => {
  const repo = resolve(options.repo);
  const scope = options.scope ?? [];
  const files = sourceFilesInScope(repo, scope);
  const rootNames = files.map((path) => `${repo}/${path}`);
  const compilerOptions = compilerOptionsOfFiles(repo, options.tsconfig, rootNames);
  const unresolved = unresolvedImports();
  const program = ts.createProgram({
    rootNames,
    options: { ...compilerOptions.program, noEmit: true },
    host: compilerHostOf(repo, compilerOptions, unresolved),
  });
  const typeChecker = program.getTypeChecker();

  const functions: GraphFunction[] = [];
  const idOfCallable = new Map<ts.Node, FunctionId>();
  const members: Member[] = [];
  const sites: {
    readonly caller: FunctionId;
    readonly site: CallSite;
    readonly line: number;
    readonly group: string;
  }[] = [];

  for (const path of files) {
    const file = program.getSourceFile(`${repo}/${path}`);
    if (file === undefined) continue;
    const namedAt = new Map(namedFunctionsIn(path, file).map((named) => [named.node, named]));

    const visit = (node: ts.Node, holder?: FunctionId): void => {
      if (holder !== undefined && isCallSite(node)) {
        const start = calleeStartOf(file, node);
        sites.push({
          caller: holder,
          site: node,
          line: start.line + 1,
          group: `${path}:${start.line + 1}:${start.character + 1}`,
        });
      }
      const named = namedAt.get(node);
      if (named !== undefined) {
        const { id, name, callable } = named;
        idOfCallable.set(callable, id);
        const member = memberOfContainer(node, id);
        if (member !== undefined) members.push(member);
        functions.push({
          id,
          name,
          file: path,
          firstLine: lineOf(file, node.getStart(file)),
          lastLine: lineOf(file, node.getEnd()),
          sourceHash: sourceHashOf(node.getText(file)),
        });
      }
      ts.forEachChild(node, (child) => {
        visit(child, named?.id ?? holder);
      });
    };

    visit(file);
  }

  const resolutionOf = resolverOf({
    repo,
    claimed: new Set(files),
    checker: typeChecker,
    idOfCallable,
    implementations: implementationsOf(typeChecker, members),
  });
  const calls: Call[] = [];
  const openEnds: OpenEnd[] = [];
  for (const { caller, site, line, group } of sites) {
    const resolution = resolutionOf(site);
    if (resolution.kind === 'call') calls.push({ caller, callee: resolution.callee, line });
    if (resolution.kind === 'open-end') {
      openEnds.push({
        caller,
        line,
        expression: site.expression.getText(),
        reason: resolution.reason,
      });
    }
    if (resolution.kind === 'one-of') {
      for (const callee of resolution.callees) calls.push({ caller, callee, line, group });
    }
  }

  return {
    language: TYPESCRIPT,
    checker: { name: 'TypeScript', version: ts.version },
    scope,
    files,
    functions,
    calls,
    openEnds,
    missingPackages: missingPackagesOf(rootNames, unresolved, compilerOptions.of, typeChecker),
  };
};
