import * as ts from 'typescript';
import { namedFunctionsIn } from 'callmap-ts/extractor/named-functions.ts';
import type { Callable, NamedFunction } from 'callmap-ts/extractor/named-functions.ts';

/** The place of a check in the source, as the changed code gives it to the recorder. */
export interface CheckPlace {
  readonly text: string;
  readonly file: string;
  readonly line: number;
}

interface Insertion {
  readonly at: number;
  readonly text: string;
}

// The Babel plugin of Jest refuses a name that it does not know in a `jest.mock` factory, and it knows `globalThis`.
const RECORDER = 'globalThis.__callmap';

// Jest, Express and JSON.stringify call these at any moment, also while the recorder reads a value.
const READS_A_VALUE = /(^|\.)(toString|toJSON|valueOf|inspect)$/;

const withInsertions = (text: string, insertions: readonly Insertion[]): string => {
  const sorted = [...insertions].sort((one, other) => one.at - other.at);
  const parts = sorted.map(
    ({ at, text: inserted }, index) => text.slice(sorted[index - 1]?.at ?? 0, at) + inserted,
  );
  return parts.join('') + text.slice(sorted.at(-1)?.at ?? 0);
};

const boundNames = (name: ts.BindingName): readonly string[] =>
  ts.isIdentifier(name)
    ? [name.text]
    : name.elements.flatMap((element) =>
        ts.isOmittedExpression(element) ? [] : boundNames(element.name),
      );

/** The recorder moves the body into an inner function, where `var a` would hide the parameter `a`. */
const declaresAParameterAgain = ({ parameters, body }: Callable): boolean => {
  const names = new Set(parameters.flatMap(({ name }) => boundNames(name)));
  const visit = (node: ts.Node): boolean => {
    if (ts.isFunctionDeclaration(node)) return names.has(node.name?.text ?? '');
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false;
    const isVar =
      ts.isVariableDeclarationList(node) && (node.flags & ts.NodeFlags.BlockScoped) === 0;
    if (
      isVar &&
      node.declarations.some(({ name }) => boundNames(name).some((one) => names.has(one)))
    )
      return true;
    return ts.forEachChild(node, visit) ?? false;
  };
  return ts.forEachChild(body, visit) ?? false;
};

const isTraced = ({ name, callable }: NamedFunction): boolean =>
  !ts.isConstructorDeclaration(callable) &&
  !ts.isAccessor(callable) &&
  callable.asteriskToken === undefined &&
  !READS_A_VALUE.test(name) &&
  !declaresAParameterAgain(callable);

const inputsOf = (
  { parameters }: Callable,
  file: ts.SourceFile,
): { readonly names: readonly string[]; readonly values: readonly string[] } => {
  const own = parameters.filter(({ name }) => name.getText(file) !== 'this');
  const patterns = own.filter(({ name }) => !ts.isIdentifier(name));
  return {
    names: own.map((parameter) => {
      if (ts.isIdentifier(parameter.name)) return parameter.name.text;
      return patterns.length === 1 ? 'input' : `input ${patterns.indexOf(parameter) + 1}`;
    }),
    values: own.map(({ name }) =>
      ts.isIdentifier(name) ? name.text : `{ ${boundNames(name).join(', ')} }`,
    ),
  };
};

const tracedCall = ({ id, callable }: NamedFunction, file: ts.SourceFile): readonly Insertion[] => {
  const { names, values } = inputsOf(callable, file);
  const isAsync = callable.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.AsyncKeyword);
  const head = `${RECORDER}.call(${JSON.stringify(id)}, ${JSON.stringify(names)}, [${values.join(', ')}], ${isAsync === true ? 'async ' : ''}() => `;
  const { body } = callable;
  if (ts.isBlock(body))
    return [
      { at: body.getStart(file) + 1, text: ` return ${head}{` },
      { at: body.getEnd() - 1, text: '});' },
    ];
  return [
    { at: body.getStart(file), text: `${head}(` },
    { at: body.getEnd(), text: '))' },
  ];
};

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

const OF_A_PROMISE = new Set(['then', 'catch', 'finally']);

/** The call that ends `expect(total).not.toBe(3)`, when `node` is its `expect(total)`. */
const nextCallOf = (node: ts.Expression): ts.CallExpression | undefined => {
  let at = node;
  while (
    ts.isPropertyAccessExpression(at.parent) &&
    at.parent.expression === at &&
    !OF_A_PROMISE.has(at.parent.name.text)
  )
    at = at.parent;
  return at !== node && ts.isCallExpression(at.parent) && at.parent.expression === at
    ? at.parent
    : undefined;
};

/** A check of Vitest can go on after a call, such as `expect(cups).to.be.an('array').that.includes(2)`. */
const wholeCheckOf = (node: ts.CallExpression): ts.CallExpression | undefined => {
  const next = nextCallOf(node);
  return next === undefined ? undefined : (wholeCheckOf(next) ?? next);
};

const isExpect = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) &&
  ts.isIdentifier(node.expression) &&
  node.expression.text === 'expect' &&
  node.arguments.length === 1;

const recordedChecks = (path: string, file: ts.SourceFile): readonly Insertion[] => {
  const insertions: Insertion[] = [];
  const visit = (node: ts.Node): void => {
    const check = isExpect(node) ? wholeCheckOf(node) : undefined;
    if (check !== undefined) {
      const { expression } = node as ts.CallExpression;
      const place: CheckPlace = {
        text: oneLine(check.getText(file)),
        file: path,
        line: file.getLineAndCharacterOfPosition(check.getStart(file)).line + 1,
      };
      insertions.push(
        { at: expression.getStart(file), text: `${RECORDER}.expecting(` },
        { at: expression.getEnd(), text: `, ${JSON.stringify(place)})` },
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return insertions;
};

/** The same code with a call to the recorder around each function and each check. Each line keeps its number. */
export const instrumented = (path: string, text: string, isReviewed: boolean): string => {
  const hasChecks = text.includes('expect(');
  if (!isReviewed && !hasChecks) return text;
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const traced = isReviewed ? namedFunctionsIn(path, file).filter(isTraced) : [];
  return withInsertions(text, [
    // A function whose body starts with a check opens before the check, so the functions come first.
    ...traced.flatMap((named) => tracedCall(named, file)),
    ...(hasChecks ? recordedChecks(path, file) : []),
  ]);
};
