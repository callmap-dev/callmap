import ts from 'typescript';

export type Callable = ts.FunctionLikeDeclaration;

export interface Exposed {
  readonly key: string;
  readonly access: string;
  readonly callable: Callable;
  readonly owner?: ts.ClassDeclaration;
}

const boundFunction = (init: ts.Expression | undefined): Callable | undefined =>
  init !== undefined && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? init : undefined;

const nameText = (name: ts.PropertyName | ts.BindingName | undefined): string | undefined =>
  name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;

export const callableOf = (node: ts.Node): { name: string; callable: Callable } | undefined => {
  if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.body !== undefined)
    return { name: nameText(node.name) ?? 'default', callable: node };
  if (ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node) || ts.isPropertyAssignment(node)) {
    const callable = boundFunction(node.initializer);
    const name = nameText(node.name);
    if (callable !== undefined && name !== undefined) return { name, callable };
  }
  return undefined;
};

export const spanKey = (firstLine: number, lastLine: number, name: string): string =>
  `${firstLine}:${lastLine}:${name}`;

export const keyOf = (node: ts.Node, name: string, file: ts.SourceFile): string => {
  const line = (at: number): number => file.getLineAndCharacterOfPosition(at).line + 1;
  return spanKey(line(node.getStart(file)), line(node.getEnd()), name);
};

const unwrapped = (node: ts.Expression): ts.Expression =>
  ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)
    ? unwrapped(node.expression)
    : node;

const isStatic = (member: ts.ClassElement): boolean =>
  ts.canHaveModifiers(member) && (ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) ?? false);

export const exposedOf = (file: ts.SourceFile): readonly Exposed[] => {
  const found: Exposed[] = [];
  const add = (node: ts.Node, prefix: string, owner?: ts.ClassDeclaration): void => {
    const named = callableOf(node);
    if (named === undefined || !/^[\w$]+$/.test(named.name) || named.name === 'default') return;
    found.push({ key: keyOf(node, named.name, file), access: prefix + named.name, callable: named.callable, ...(owner && { owner }) });
  };
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement)) add(statement, '');
    if (ts.isVariableStatement(statement))
      for (const declaration of statement.declarationList.declarations) {
        add(declaration, '');
        const init = declaration.initializer && unwrapped(declaration.initializer);
        const owner = nameText(declaration.name);
        if (init && ts.isObjectLiteralExpression(init) && owner !== undefined)
          for (const member of init.properties) add(member, `${owner}.`);
      }
    if (ts.isClassDeclaration(statement) && statement.name !== undefined)
      for (const member of statement.members)
        add(member, `${statement.name.text}.`, isStatic(member) ? undefined : statement);
  }
  return found;
};
