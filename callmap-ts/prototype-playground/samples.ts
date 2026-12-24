import { relative } from 'node:path';
import ts from 'typescript';
import type { Callable } from './named.ts';

export interface Param {
  readonly name: string;
  readonly type: string;
  readonly sample: string;
  readonly fillable: boolean;
}

interface Sample {
  readonly text: string;
  readonly fillable: boolean;
}

interface Use {
  called: boolean;
  type: ts.Type | undefined;
  readonly children: Map<string, Use>;
}

const LIB_VALUES: Record<string, string> = {
  Date: "new Date('2026-01-01')", RegExp: '/./', URL: "new URL('https://example.com')",
  Map: 'new Map()', ReadonlyMap: 'new Map()', Set: 'new Set()', ReadonlySet: 'new Set()',
  Uint8Array: 'new Uint8Array()', Buffer: "Buffer.from('')", Error: "new Error('sample')", AbortSignal: 'new AbortController().signal',
};
const F = ts.TypeFlags;
const ok = (text: string): Sample => ({ text, fillable: true });
const fieldText = (name: string, text: string): string => `${/^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name)}: ${text}`;
const objectText = (fields: readonly string[]): string => (fields.length === 0 ? '{}' : `{ ${fields.join(', ')} }`);
const isDataMember = (p: ts.Symbol): boolean => !(p.flags & (ts.SymbolFlags.Method | ts.SymbolFlags.Accessor));

export const samplerOf = (checker: ts.TypeChecker, repo: string) => {
  const isOpen = (type: ts.Type): boolean => (type.flags & (F.Any | F.Unknown)) !== 0;
  const isService = (type: ts.Type): boolean => {
    const plain = checker.getNonNullableType(type);
    if (!(plain.flags & (F.Object | F.Intersection)) || checker.isArrayLikeType(plain) || plain.getCallSignatures().length > 0) return false;
    if (LIB_VALUES[plain.symbol?.name ?? ''] !== undefined || plain.symbol?.name === 'Promise') return false;
    return plain.getProperties().some((p) => (p.flags & ts.SymbolFlags.Method) !== 0 || checker.getTypeOfSymbol(p).getCallSignatures().length > 0);
  };

  const sampleOf = (type: ts.Type, name: string, depth: number, path: readonly ts.Type[] = []): Sample => {
    const missing = (): Sample => ({ text: `undefined /* ${checker.typeToString(type).slice(0, 60).replaceAll('*/', '')} */`, fillable: false });
    const inner = (part: ts.Type, partName = name): Sample => sampleOf(part, partName, depth + 1, [...path, type]);
    if (isOpen(type)) return ok('undefined');
    if (type.isStringLiteral()) return ok(JSON.stringify(type.value));
    if (type.isNumberLiteral()) return ok(String(type.value));
    if (type.flags & F.StringLike) return ok(JSON.stringify(/path|file|folder|dir/i.test(name) ? 'src/index.ts' : name || 'text'));
    if (type.flags & F.NumberLike) return ok('1');
    if (type.flags & F.BigIntLike) return ok('1n');
    if (type.flags & F.BooleanLike) return ok('true');
    if (type.flags & F.Null) return ok('null');
    if (type.flags & (F.Undefined | F.Void)) return ok('undefined');
    if (type.flags & F.TypeParameter) {
      const limit = checker.getBaseConstraintOfType(type);
      return limit === undefined || limit.flags & F.Unknown ? ok(JSON.stringify(name)) : inner(limit);
    }
    if (depth > 5 || path.includes(type)) return missing();
    if (type.isUnion()) {
      const parts = type.types.filter((part) => !(part.flags & (F.Undefined | F.Null))).map((part) => inner(part));
      return parts.find(({ fillable }) => fillable) ?? parts[0] ?? ok('undefined');
    }
    if (type.isIntersection()) {
      const primitive = type.types.find((part) => part.flags & (F.StringLike | F.NumberLike));
      if (primitive !== undefined) return inner(primitive);
    }
    if (checker.isTupleType(type)) {
      const parts = checker.getTypeArguments(type as ts.TypeReference).map((part) => inner(part));
      return { text: `[${parts.map(({ text }) => text).join(', ')}]`, fillable: parts.every(({ fillable }) => fillable) };
    }
    if (checker.isArrayType(type)) {
      const [element] = checker.getTypeArguments(type as ts.TypeReference);
      const one = element === undefined ? ok('') : inner(element, name.replace(/s$/, ''));
      return one.fillable ? ok(`[${one.text}]`) : ok('[]');
    }
    const known = LIB_VALUES[type.symbol?.name ?? ''];
    if (known !== undefined) return ok(known);
    if (type.symbol?.name === 'Promise') return ok(`Promise.resolve(${inner(checker.getAwaitedType(type) ?? type).text})`);
    const [signature] = type.getCallSignatures();
    if (signature !== undefined) return ok(`() => (${inner(signature.getReturnType()).text})`);
    const declarations = type.symbol?.declarations ?? [];
    if (declarations.some((d) => ts.isClassDeclaration(d)) && !type.getProperties().every(isDataMember)) return missing();
    const required = type.getProperties().filter((p) => !(p.flags & ts.SymbolFlags.Optional));
    const isLibrary = declarations.length > 0 && declarations.every((d) => d.getSourceFile().fileName.includes('/node_modules/'));
    if (isLibrary && (required.length > 12 || !required.every(isDataMember))) return missing();
    let fillable = true;
    const fields = required.map((property) => {
      const field = inner(checker.getTypeOfSymbol(property), property.name);
      fillable &&= field.fillable;
      return fieldText(property.name, field.text);
    });
    return { text: objectText(fields), fillable };
  };

  const usesOf = (places: readonly ts.Node[], isRoot: (node: ts.Expression) => boolean, root: Use = { called: false, type: undefined, children: new Map() }, followed = new Set<ts.Node>()): Use => {
    const nameIn = (node: ts.Node): string | undefined =>
      ts.isPropertyAccessExpression(node) ? node.name.text : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined;
    const isWrapper = (node: ts.Node): node is ts.ParenthesizedExpression | ts.AsExpression | ts.NonNullExpression =>
      ts.isNonNullExpression(node) || ts.isParenthesizedExpression(node) || ts.isAsExpression(node);
    const bare = (node: ts.Expression): ts.Expression => (isWrapper(node) ? bare(node.expression) : node);
    const follow = (start: ts.Node): void => {
      let use = root;
      let at: ts.Node = start;
      for (;;) {
        const name = nameIn(at);
        if (name !== undefined) {
          const child = use.children.get(name) ?? { called: false, type: undefined, children: new Map<string, Use>() };
          use.children.set(name, child);
          use = child;
        }
        if (ts.isCallExpression(at)) use.called = true;
        const type = checker.getTypeAtLocation(at);
        use.type = type;
        let up = at.parent;
        while (isWrapper(up)) { at = up; up = up.parent; }
        const isCalled = ts.isCallExpression(up) && up.expression === at;
        const isRead = nameIn(up) !== undefined && (up as ts.PropertyAccessExpression).expression === at && (isService(type) || isOpen(type));
        if (!isCalled && !isRead) return;
        at = up;
      }
    };
    const visit = (node: ts.Node): void => {
      if (nameIn(node) !== undefined && isRoot(bare((node as ts.PropertyAccessExpression).expression))) follow(node);
      if (ts.isCallExpression(node))
        node.arguments.forEach((argument, at) => {
          if (!isRoot(bare(argument))) return;
          const callee = checker.getResolvedSignature(node)?.declaration;
          const parameter = callee?.parameters[at];
          if (callee === undefined || !('body' in callee) || callee.body === undefined || parameter === undefined || !ts.isParameter(parameter) || followed.has(parameter)) return;
          followed.add(parameter);
          usesOf([callee.body as ts.Node], isSymbol(checker.getSymbolAtLocation(parameter.name)), root, followed);
        });
      ts.forEachChild(node, visit);
    };
    places.forEach(visit);
    return root;
  };
  const membersText = (use: Use): string => objectText([...use.children].map(([name, child]) => fieldText(name, memberText(name, child))));
  const memberText = (name: string, use: Use): string => {
    if (use.children.size > 0) return use.called ? `() => (${membersText(use)})` : membersText(use);
    if (use.type === undefined) return 'undefined';
    const awaited = checker.getAwaitedType(use.type) ?? use.type;
    const { text } = sampleOf(awaited, name, 1);
    if (name === 'get' && use.called && text === '"get"') return '(_key, fallback) => fallback';
    if (!use.called) return text;
    return `${awaited === use.type ? '' : 'async '}() => (${text})`;
  };

  const valueOf = (type: ts.Type, name: string, places: readonly ts.Node[], isRoot: (node: ts.Expression) => boolean): Sample => {
    const sample = sampleOf(type, name, 0);
    if (sample.fillable && !isService(type)) return sample;
    if (!isService(type)) return sample;
    return ok(`stub(${JSON.stringify(name)}, ${membersText(usesOf(places, isRoot))})`);
  };
  const isSymbol = (symbol: ts.Symbol | undefined) => (node: ts.Expression): boolean =>
    ts.isIdentifier(node) && symbol !== undefined && checker.getSymbolAtLocation(node) === symbol;
  const nameOf = (parameter: ts.ParameterDeclaration): string => (ts.isIdentifier(parameter.name) ? parameter.name.text : 'input');

  const paramsOf = (callable: Callable): readonly Param[] =>
    callable.parameters
      .filter((parameter) => parameter.name.getText() !== 'this')
      .map((parameter) => {
        const type = checker.getTypeAtLocation(parameter);
        const optional = parameter.questionToken !== undefined || parameter.initializer !== undefined;
        const body = callable.body ? [callable.body] : [];
        const { text, fillable } =
          ts.isObjectBindingPattern(parameter.name) && isService(type)
            ? ok(objectText(parameter.name.elements.filter((e) => ts.isIdentifier(e.name) && e.dotDotDotToken === undefined).map((e) => {
                const field = (e.propertyName ?? e.name).getText();
                return fieldText(field, valueOf(checker.getTypeAtLocation(e), field, body, isSymbol(checker.getSymbolAtLocation(e.name))).text);
              })))
            : valueOf(type, nameOf(parameter), body, isSymbol(checker.getSymbolAtLocation(parameter.name)));
        return {
          name: `${parameter.dotDotDotToken ? '...' : ''}${parameter.name.getText().replace(/\s+/g, ' ')}${optional ? '?' : ''}`,
          type: checker.typeToString(type).slice(0, 160),
          sample: parameter.dotDotDotToken ? '[]' : optional ? 'undefined' : text,
          fillable: parameter.dotDotDotToken !== undefined || optional || fillable,
        };
      });

  const lineageOf = (owner: ts.ClassLikeDeclaration): readonly ts.ClassLikeDeclaration[] => {
    const base = owner.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
    const declaration = base && checker.getTypeAtLocation(base).symbol?.valueDeclaration;
    return declaration !== undefined && ts.isClassLike(declaration) && declaration !== owner ? [owner, ...lineageOf(declaration)] : [owner];
  };
  const reachedFrom = (methods: readonly ts.Node[], members: readonly ts.ClassElement[]): readonly ts.Node[] => {
    const reached = new Set<ts.Node>([...methods, ...members.filter((m) => ts.isConstructorDeclaration(m) || ts.isPropertyDeclaration(m))]);
    for (const place of reached) {
      const visit = (node: ts.Node): void => {
        if (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword)
          for (const member of members) if (member.name?.getText() === node.name.text) reached.add(member);
        ts.forEachChild(node, visit);
      };
      visit(place);
    }
    return [...reached];
  };

  const buildable = (type: ts.Type): ts.ClassDeclaration | undefined => {
    const declaration = checker.getNonNullableType(type).symbol?.valueDeclaration;
    if (declaration === undefined || !ts.isClassDeclaration(declaration) || declaration.name === undefined) return undefined;
    const { fileName, isDeclarationFile } = declaration.getSourceFile();
    const modifiers = ts.getModifiers(declaration)?.map(({ kind }) => kind) ?? [];
    const isOwn = fileName.startsWith(`${repo}/`) && !fileName.includes('/node_modules/') && !isDeclarationFile;
    return isOwn && modifiers.includes(ts.SyntaxKind.ExportKeyword) && !modifiers.includes(ts.SyntaxKind.AbstractKeyword) ? declaration : undefined;
  };

  const instanceOf = (owner: ts.ClassDeclaration, methods: readonly ts.Node[], path?: readonly ts.ClassDeclaration[]): Param => {
    const name = owner.name?.text ?? 'default';
    const lineage = lineageOf(owner);
    const members = lineage.flatMap((one) => [...one.members]);
    const constructor = members.find((m): m is ts.ConstructorDeclaration => ts.isConstructorDeclaration(m) && m.body !== undefined);
    const places = reachedFrom(methods, members);
    let fillable = true;
    const args = (constructor?.parameters ?? []).map((parameter) => {
      const symbol = checker.getSymbolAtLocation(parameter.name);
      const fields = new Set((ts.getModifiers(parameter)?.length ?? 0) > 0 ? [nameOf(parameter)] : []);
      constructor?.body?.forEachChild((statement) => {
        if (!ts.isExpressionStatement(statement) || !ts.isBinaryExpression(statement.expression)) return;
        const { left, right } = statement.expression;
        if (ts.isPropertyAccessExpression(left) && left.expression.kind === ts.SyntaxKind.ThisKeyword && isSymbol(symbol)(right)) fields.add(left.name.text);
      });
      const isRoot = (node: ts.Expression): boolean =>
        isSymbol(symbol)(node) || (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword && fields.has(node.name.text));
      if (parameter.initializer !== undefined || parameter.questionToken !== undefined) return 'undefined';
      const type = checker.getTypeAtLocation(parameter);
      const own = path !== undefined && isService(type) ? buildable(type) : undefined;
      if (own !== undefined && path !== undefined && path.length < 6 && !path.includes(own) && own !== owner) {
        const used = usesOf(places, isRoot).children;
        const next = lineageOf(own).flatMap((one) => [...one.members]).filter((member) => used.has(member.name?.getText() ?? ''));
        return instanceOf(own, next, [...path, owner]).sample;
      }
      const value = valueOf(type, nameOf(parameter), places, isRoot);
      fillable &&= value.fillable;
      return value.text;
    });
    return { name: 'this', type: name, sample: `new ${path === undefined || path.length === 0 ? name : `(use(${JSON.stringify(relative(repo, owner.getSourceFile().fileName))}).${name})`}(${args.join(', ')})`, fillable };
  };

  return { paramsOf, instanceOf };
};
