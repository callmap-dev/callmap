import * as ts from 'typescript';

type ExportKind = 'value' | 'type';

interface ReExport {
  readonly name: string;
  readonly module: string;
}

export interface ModuleExports {
  readonly own: ReadonlyMap<string, ExportKind>;
  readonly passedOn: ReadonlyMap<string, ReExport>;
  /** Each module of an `export * from`. */
  readonly wholeModules: readonly string[];
  /** The code fills `exports` as it runs, so nobody can tell the names from the text. */
  readonly isOpen: boolean;
}

export interface ModuleImport {
  readonly module: string;
  readonly names: readonly string[];
  readonly isWhole: boolean;
}

export interface ModuleText {
  readonly exports: ModuleExports;
  readonly imports: readonly ModuleImport[];
}

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((one) => one.kind === kind);

const namesIn = (name: ts.BindingName): readonly string[] =>
  ts.isIdentifier(name)
    ? [name.text]
    : name.elements.flatMap((element) =>
        ts.isOmittedExpression(element) ? [] : namesIn(element.name),
      );

const moduleOf = (specifier: ts.Expression | undefined): string | undefined =>
  specifier !== undefined && ts.isStringLiteral(specifier) ? specifier.text : undefined;

const isTypeDeclaration = (
  node: ts.Node,
): node is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
  ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node);

const declaredNames = (statement: ts.Statement): readonly string[] => {
  if (hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) return ['default'];
  if (ts.isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap(({ name }) => namesIn(name));
  const { name } = statement as ts.DeclarationStatement;
  return name === undefined ? [] : [name.text];
};

const exportsIn = (file: ts.SourceFile): ModuleExports => {
  const own = new Map<string, ExportKind>();
  const passedOn = new Map<string, ReExport>();
  const wholeModules: string[] = [];
  let isOpen = /\b(module\.)?exports\b/.test(file.text);
  const types = new Set(file.statements.filter(isTypeDeclaration).map(({ name }) => name.text));

  const readExportDeclaration = (statement: ts.ExportDeclaration): void => {
    const { exportClause: clause, isTypeOnly } = statement;
    const module = moduleOf(statement.moduleSpecifier);
    if (clause === undefined) {
      if (module !== undefined) wholeModules.push(module);
      return;
    }
    if (ts.isNamespaceExport(clause)) {
      own.set(clause.name.text, 'value');
      return;
    }
    for (const element of clause.elements) {
      const inner = (element.propertyName ?? element.name).text;
      const isType = isTypeOnly || element.isTypeOnly;
      if (module !== undefined && !isType) passedOn.set(element.name.text, { name: inner, module });
      else own.set(element.name.text, isType || types.has(inner) ? 'type' : 'value');
    }
  };

  for (const statement of file.statements) {
    if (ts.isExportAssignment(statement)) {
      own.set('default', 'value');
      if (statement.isExportEquals === true) isOpen = true;
    } else if (ts.isExportDeclaration(statement)) readExportDeclaration(statement);
    else if (hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
      const isType =
        isTypeDeclaration(statement) || hasModifier(statement, ts.SyntaxKind.DeclareKeyword);
      for (const name of declaredNames(statement)) own.set(name, isType ? 'type' : 'value');
    }
  }
  return { own, passedOn, wholeModules, isOpen };
};

/** An import that the code only uses as a type is not in the JavaScript, so it cannot be missing. */
const namesUsedAsValues = (file: ts.SourceFile): ReadonlySet<string> => {
  const found = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isHeritageClause(node) && node.token === ts.SyntaxKind.ImplementsKeyword) return;
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isIdentifier(node)) found.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
};

const importOf = (
  { importClause: clause, moduleSpecifier }: ts.ImportDeclaration,
  used: ReadonlySet<string>,
): readonly ModuleImport[] => {
  const module = moduleOf(moduleSpecifier);
  if (module === undefined) return [];
  if (clause === undefined) return [{ module, names: [], isWhole: true }];
  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return [];
  const { namedBindings: bindings, name } = clause;
  const named =
    bindings !== undefined && ts.isNamedImports(bindings)
      ? bindings.elements
          .filter((element) => !element.isTypeOnly && used.has(element.name.text))
          .map((element) => (element.propertyName ?? element.name).text)
      : [];
  return [
    {
      module,
      names: [...(name !== undefined && used.has(name.text) ? ['default'] : []), ...named],
      isWhole:
        bindings !== undefined && ts.isNamespaceImport(bindings) && used.has(bindings.name.text),
    },
  ];
};

const reExportOf = (statement: ts.ExportDeclaration): readonly ModuleImport[] => {
  const module = moduleOf(statement.moduleSpecifier);
  const { exportClause: clause } = statement;
  if (module === undefined || statement.isTypeOnly) return [];
  const names =
    clause !== undefined && ts.isNamedExports(clause)
      ? clause.elements
          .filter(({ isTypeOnly }) => !isTypeOnly)
          .map(({ name, propertyName }) => (propertyName ?? name).text)
      : [];
  return [{ module, names, isWhole: clause === undefined }];
};

export const readModule = (path: string, text: string): ModuleText => {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const used = namesUsedAsValues(file);
  return {
    exports: exportsIn(file),
    imports: file.statements.flatMap((statement) => {
      if (ts.isExportDeclaration(statement)) return reExportOf(statement);
      return ts.isImportDeclaration(statement) ? importOf(statement, used) : [];
    }),
  };
};

/** Each module that the text loads, also with `require` or `import()`. It is much faster than a full read. */
export const modulesNamedIn = (text: string): readonly string[] =>
  ts.preProcessFile(text, true, true).importedFiles.map(({ fileName }) => fileName);
