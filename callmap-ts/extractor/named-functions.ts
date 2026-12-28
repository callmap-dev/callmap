import * as ts from 'typescript';
import type { FunctionId } from '@callmap/graph-document';

export type Callable = ts.FunctionLikeDeclaration & { readonly body: ts.ConciseBody };

export interface NamedFunction {
  readonly id: FunctionId;
  readonly name: string;
  /** The declaration that gives the name. For `const f = () => 1` it is the variable. */
  readonly node: ts.Node;
  readonly callable: Callable;
}

interface OwnName {
  readonly name: string;
  readonly callable: Callable;
}

const hasBody = (node: ts.FunctionLikeDeclaration): node is Callable => node.body !== undefined;

const propertyName = (name: ts.PropertyName, file: ts.SourceFile): string =>
  ts.isComputedPropertyName(name) ? name.getText(file) : name.text;

const boundFunction = (initializer: ts.Expression | undefined): Callable | undefined =>
  initializer !== undefined &&
  (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
    ? initializer
    : undefined;

const declaredNameOf = (node: ts.Node, file: ts.SourceFile): string | undefined => {
  if (ts.isFunctionDeclaration(node)) return node.name?.text ?? 'default';
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  if (ts.isMethodDeclaration(node)) return propertyName(node.name, file);
  if (ts.isGetAccessorDeclaration(node)) return `get ${propertyName(node.name, file)}`;
  if (ts.isSetAccessorDeclaration(node)) return `set ${propertyName(node.name, file)}`;
  return undefined;
};

const ownNameOf = (node: ts.Node, file: ts.SourceFile): OwnName | undefined => {
  const declared = declaredNameOf(node, file);
  if (declared !== undefined) {
    const callable = node as ts.FunctionLikeDeclaration;
    return hasBody(callable) ? { name: declared, callable } : undefined;
  }
  if (ts.isPropertyDeclaration(node) || ts.isPropertyAssignment(node)) {
    const callable = boundFunction(node.initializer);
    return callable && { name: propertyName(node.name, file), callable };
  }
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
    const callable = boundFunction(node.initializer);
    return callable && { name: node.name.text, callable };
  }
  return undefined;
};

const classNameOf = (node: ts.ClassLikeDeclaration): string => {
  if (node.name !== undefined) return node.name.text;
  const { parent } = node;
  return ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)
    ? parent.name.text
    : 'default';
};

const objectNameOf = (
  node: ts.ObjectLiteralExpression,
  file: ts.SourceFile,
): string | undefined => {
  const { parent } = node;
  if (ts.isVariableDeclaration(parent)) {
    return ts.isIdentifier(parent.name) ? parent.name.text : undefined;
  }
  return ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)
    ? propertyName(parent.name, file)
    : undefined;
};

const qualifierOf = (node: ts.Node, file: ts.SourceFile): string | undefined => {
  if (ts.isClassLike(node)) return classNameOf(node);
  return ts.isObjectLiteralExpression(node) ? objectNameOf(node, file) : undefined;
};

/**
 * Each named function of a file, in source order, with the id that a graph document gives it. The
 * play engine names the steps of a recording with it, so a step and a function have the same id
 * (ADR-0045). The file needs its parent links.
 */
export const namedFunctionsIn = (path: string, file: ts.SourceFile): readonly NamedFunction[] => {
  const found: NamedFunction[] = [];
  const seen = new Map<string, number>();
  const visit = (node: ts.Node, qualifier: readonly string[]): void => {
    const own = ownNameOf(node, file);
    const part = own?.name ?? qualifierOf(node, file);
    const qualified = part === undefined ? qualifier : [...qualifier, part];
    if (own !== undefined) {
      const name = qualified.join('.');
      const count = (seen.get(name) ?? 0) + 1;
      seen.set(name, count);
      const id = count === 1 ? `${path}#${name}` : `${path}#${name}~${count}`;
      found.push({ id, name, node, callable: own.callable });
    }
    ts.forEachChild(node, (child) => {
      visit(child, qualified);
    });
  };
  visit(file, []);
  return found;
};
