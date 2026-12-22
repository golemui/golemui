import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { expect } from 'vitest';
import { key } from 'skillunit/vitest';
import { type ComponentProps } from 'react';
import {
  FormContext,
  errorCodes,
  formEventNames,
  formHealth,
  identityTranslator,
  type FormHealth,
  type InputWidget,
  type State,
  type ValidateOn,
} from '@golemui/core';
import { type FormComponent as AngularFormComponent } from '@golemui/gui-angular';
import { type GuiForm } from '@golemui/gui-react';
import { type GuiFormEmits } from '@golemui/gui-vue';
import { validateFormDefinition } from '@golemui/gui-mcp';
import { validatorsSchema } from '@golemui/gui-schemas';
import { initValidators } from '@golemui/gui-validators';

export const REPO_ROOT = resolve(__dirname, '../..');

export function readJson<T = Record<string, unknown>>(relativePath: string): T {
  return JSON.parse(readFileSync(join(REPO_ROOT, relativePath), 'utf8')) as T;
}

/**
 * Extracts declared method/property names from a TypeScript interface or class declaration
 * in `relativePath`, so all four framework form handles are checked against their real source.
 */
export function readTypeMemberNames(relativePath: string, typeName: string): string[] {
  const fullPath = join(REPO_ROOT, relativePath);
  const source = ts.createSourceFile(
    fullPath,
    readFileSync(fullPath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const members: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node)) &&
      node.name?.text === typeName
    ) {
      for (const member of node.members) {
        if (ts.isPropertySignature(member) || ts.isMethodSignature(member)) {
          if (ts.isIdentifier(member.name)) members.push(member.name.text);
        } else if (ts.isMethodDeclaration(member)) {
          const isPublic = !member.modifiers?.some(
            (m) =>
              m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword,
          );
          if (isPublic && ts.isIdentifier(member.name)) {
            members.push(member.name.text);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return members;
}

/**
 * Reads the scalar and array-element string literals from a union type alias in `relativePath`.
 */
export function readValidateOnLiterals(relativePath: string): {
  scalars: string[];
  arrayElements: string[];
} {
  const fullPath = join(REPO_ROOT, relativePath);
  const source = ts.createSourceFile(
    fullPath,
    readFileSync(fullPath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const scalars: string[] = [];
  const arrayElements: string[] = [];

  const extractStringLiterals = (typeNode: ts.TypeNode, into: string[]) => {
    if (ts.isParenthesizedTypeNode(typeNode)) {
      extractStringLiterals(typeNode.type, into);
    } else if (ts.isUnionTypeNode(typeNode)) {
      for (const item of typeNode.types) extractStringLiterals(item, into);
    } else if (ts.isLiteralTypeNode(typeNode) && ts.isStringLiteral(typeNode.literal)) {
      into.push(typeNode.literal.text);
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === 'ValidateOn') {
      if (ts.isUnionTypeNode(node.type)) {
        for (const member of node.type.types) {
          if (ts.isArrayTypeNode(member)) {
            extractStringLiterals(member.elementType, arrayElements);
          } else {
            extractStringLiterals(member, scalars);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { scalars, arrayElements };
}

/** The parts of `validators.schema.json` the validator units read. */
interface ValidatorDef {
  properties?: {
    type?: { const?: string; enum?: string[] };
    messages?: { anyOf?: Array<{ properties?: Record<string, unknown> }> };
  };
}
interface ValidatorsSchema {
  $defs: Record<string, ValidatorDef> & { validator: { oneOf: Array<{ $ref?: string }> } };
}
export const validatorsJson = validatorsSchema as unknown as ValidatorsSchema;

/** Extracts validator `type` discriminants in declaration order from `validators.schema.json`. */
export function readValidatorTypesFromSchema(): string[] {
  const types: string[] = [];
  for (const branch of validatorsJson.$defs.validator.oneOf) {
    if (!branch.$ref?.startsWith('#/$defs/')) continue;
    const def = validatorsJson.$defs[branch.$ref.slice('#/$defs/'.length)];
    const typeProp = def.properties?.type;
    if (typeProp?.const) types.push(typeProp.const);
    if (typeProp?.enum) types.push(...typeProp.enum);
  }
  return types;
}

/** Reads whether a validator def in `validators.schema.json` allows `messages.required`. */
export function validatorSchemaHasRequiredMessage(type: string): boolean {
  for (const branch of validatorsJson.$defs.validator.oneOf) {
    if (!branch.$ref?.startsWith('#/$defs/')) continue;
    const def = validatorsJson.$defs[branch.$ref.slice('#/$defs/'.length)];
    const typeProp = def.properties?.type;
    const matches = typeProp?.const === type || typeProp?.enum?.includes(type);
    if (!matches) continue;
    const msgProps = def.properties?.messages?.anyOf?.[0]?.properties;
    return Boolean(msgProps && 'required' in msgProps);
  }
  return false;
}

/** Parses a TypeScript file of the repository. */
function parseSource(relativePath: string): ts.SourceFile {
  const fullPath = join(REPO_ROOT, relativePath);
  return ts.createSourceFile(
    fullPath,
    readFileSync(fullPath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
}

/** Calls `visit` on every node of `source`. */
function walk(source: ts.Node, visit: (node: ts.Node) => void): void {
  const step = (node: ts.Node) => {
    visit(node);
    ts.forEachChild(node, step);
  };
  step(source);
}

/** The properties of class `className` that an Angular `output()` call initializes. */
export function readClassOutputNames(relativePath: string, className: string): string[] {
  const names: string[] = [];
  walk(parseSource(relativePath), (node) => {
    if (!ts.isClassDeclaration(node) || node.name?.text !== className) return;
    for (const member of node.members) {
      if (
        ts.isPropertyDeclaration(member) &&
        ts.isIdentifier(member.name) &&
        member.initializer &&
        ts.isCallExpression(member.initializer) &&
        ts.isIdentifier(member.initializer.expression) &&
        member.initializer.expression.text === 'output'
      ) {
        names.push(member.name.text);
      }
    }
  });
  return names;
}

/** The text of the initializer of the static property `propertyName` of class `className`. */
export function readStaticPropertyInitializer(
  relativePath: string,
  className: string,
  propertyName: string,
): string | undefined {
  let text: string | undefined;
  walk(parseSource(relativePath), (node) => {
    if (!ts.isClassDeclaration(node) || node.name?.text !== className) return;
    for (const member of node.members) {
      const isStatic =
        ts.canHaveModifiers(member) &&
        ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword);
      if (
        ts.isPropertyDeclaration(member) &&
        isStatic &&
        ts.isIdentifier(member.name) &&
        member.name.text === propertyName
      ) {
        text = member.initializer?.getText();
      }
    }
  });
  return text;
}

/** The keys of the object type literal of the type alias `typeName`, quoted keys included. */
export function readTypeAliasKeys(relativePath: string, typeName: string): string[] {
  const keys: string[] = [];
  walk(parseSource(relativePath), (node) => {
    if (
      ts.isTypeAliasDeclaration(node) &&
      node.name.text === typeName &&
      ts.isTypeLiteralNode(node.type)
    ) {
      for (const member of node.type.members) {
        if (member.name && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) {
          keys.push(member.name.text);
        }
      }
    }
  });
  return keys;
}

/**
 * The keys of the object type literal of the type alias `typeName`, with a `?` after each optional
 * key, as the type writes them: `['upload', 'remove?']`.
 */
export function readTypeAliasMembers(relativePath: string, typeName: string): string[] {
  const members: string[] = [];
  walk(parseSource(relativePath), (node) => {
    if (
      ts.isTypeAliasDeclaration(node) &&
      node.name.text === typeName &&
      ts.isTypeLiteralNode(node.type)
    ) {
      for (const member of node.type.members) {
        if (member.name && ts.isIdentifier(member.name)) {
          members.push(`${member.name.text}${member.questionToken ? '?' : ''}`);
        }
      }
    }
  });
  return members;
}

/** A textinput with each top-level key of a widget, and an option of its own under `props`. */
export const textinputWithEveryKey = {
  kind: 'input',
  type: 'textinput',
  path: 'email',
  label: 'Email',
  validator: { type: 'string', required: true },
  include: { in: ['contact'] },
  on: { change: 'emailChanged' },
  props: { placeholder: 'you@example.com' },
};

/** The keys that a widget takes at its top level, next to `props`, typed against the core. */
const widgetKey = key<InputWidget<string>>;
const topLevelKeys = {
  label: widgetKey('label'),
  validator: widgetKey('validator'),
  include: widgetKey('include'),
  exclude: widgetKey('exclude'),
  on: widgetKey('on'),
};

/**
 * Checks that each key of {@link topLevelKeys} is valid at the top level of a widget and refused
 * under `props`.
 *
 * @returns The keys.
 */
export function verifyTopLevelKeys(): typeof topLevelKeys {
  const isValid = (widget: Record<string, unknown>) =>
    validateFormDefinition({ formDefinition: { form: [widget] } }).valid;
  // `include` and `exclude` are tried on two widgets, each with the other keys.
  const withInclude: Record<string, unknown> = textinputWithEveryKey;
  const withExclude = Object.fromEntries([
    ...Object.entries(withInclude).filter(([name]) => name !== topLevelKeys.include),
    [topLevelKeys.exclude, { from: ['guest'] }],
  ]);

  for (const widget of [withInclude, withExclude]) {
    expect(isValid(widget)).toBe(true);
    for (const name of Object.values(topLevelKeys).filter((name) => name in widget)) {
      const { [name]: value, props, ...rest } = widget;
      expect(isValid({ ...rest, props: { ...(props as object), [name]: value } })).toBe(false);
    }
  }
  return topLevelKeys;
}

/** Writes a flat object as one line of JSON, as the skill shows it: `{ "a": "b", "c": true }`. */
export function inlineJson(value: object): string {
  const entries = Object.entries(value).map(([name, item]) => `"${name}": ${JSON.stringify(item)}`);
  return `{ ${entries.join(', ')} }`;
}

/** The name of the submit event of each framework, read from its form component. */
export function readSubmitEvents(): { react: string; angular: string; vue: string; lit: string } {
  // React: a prop of <GuiForm>.
  const react = key<ComponentProps<typeof GuiForm>>('formSubmit');
  // Angular: an `output()` of the FormComponent of @golemui/gui-angular.
  const angular = key<AngularFormComponent>('formSubmit');
  expect(
    readClassOutputNames(
      'libs/gui/angular/src/lib/components/form/form.component.ts',
      'FormComponent',
    ),
  ).toContain(angular);
  // Vue: an event that <GuiForm> emits.
  const vue = key<GuiFormEmits>('form-submit');
  expect(
    readTypeAliasKeys('libs/gui/vue/src/lib/components/Form.types.ts', 'GuiFormEmits'),
  ).toContain(vue);
  // Lit and vanilla: the DOM event that <gui-form> dispatches.
  expect(
    readStaticPropertyInitializer(
      'libs/lit/src/lib/components/form/form.element.ts',
      'FormElement',
      'FORM_SUBMIT_EVENT',
    ),
  ).toBe('formEventNames.submit');
  const lit = formEventNames.submit;
  return { react, angular, vue, lit };
}

/** The names that a TypeScript entry file exports, read from its `export` statements. */
export function readExportedNames(relativePath: string): string[] {
  const names: string[] = [];
  walk(parseSource(relativePath), (node) => {
    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      names.push(...node.exportClause.elements.map((element) => element.name.text));
    }
  });
  return names;
}

/** The `selector` of the Angular component class `className`. */
export function readComponentSelector(relativePath: string, className: string): string | undefined {
  let selector: string | undefined;
  walk(parseSource(relativePath), (node) => {
    if (!ts.isClassDeclaration(node) || node.name?.text !== className) return;
    for (const decorator of ts.getDecorators(node) ?? []) {
      const call = decorator.expression;
      const [options] = ts.isCallExpression(call) ? call.arguments : [];
      if (!options || !ts.isObjectLiteralExpression(options)) continue;
      for (const property of options.properties) {
        if (
          ts.isPropertyAssignment(property) &&
          ts.isIdentifier(property.name) &&
          property.name.text === 'selector' &&
          ts.isStringLiteral(property.initializer)
        ) {
          selector = property.initializer.text;
        }
      }
    }
  });
  return selector;
}

/** The tags that `safeDefine(tag, element)` calls register in a file. */
export function readSafeDefineTags(relativePath: string): string[] {
  const tags: string[] = [];
  walk(parseSource(relativePath), (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'safeDefine' &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      tags.push(node.arguments[0].text);
    }
  });
  return tags;
}

/** Writes a Markdown table with padded columns, as Prettier writes it. */
export function markdownTable(header: string[], rows: string[][]): string {
  const widths = header.map((cell, column) =>
    Math.max(cell.length, 3, ...rows.map((row) => row[column].length)),
  );
  const line = (cells: string[]) =>
    `| ${cells.map((cell, column) => cell.padEnd(widths[column])).join(' | ')} |`;
  return [line(header), line(widths.map((width) => '-'.repeat(width))), ...rows.map(line)].join(
    '\n',
  );
}

/**
 * The stylesheets that the files below `relativeFolder` load, tests left out: each import of a
 * `.css` or `.scss` file that has rules, Angular `styleUrl(s)` and `styles`, and each `<style>`
 * block of a Vue component. An import of an empty stylesheet loads nothing, so it is left out.
 */
export function readStylesheetImports(relativeFolder: string): string[] {
  const folder = join(REPO_ROOT, relativeFolder);
  const found: string[] = [];
  for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(ts|tsx|vue)$/.test(file) || /\.(spec|test)\./.test(file)) continue;
    const text = readFileSync(join(folder, file), 'utf8');
    for (const [, specifier] of text.matchAll(/(?:from|import)\s+['"]([^'"]+\.s?css)['"]/g)) {
      const local = specifier.startsWith('.') ? join(folder, dirname(file), specifier) : undefined;
      if (local === undefined || readFileSync(local, 'utf8').trim() !== '') {
        found.push(`${relativeFolder}/${file}: ${specifier}`);
      }
    }
    if (/styleUrls?\s*:|\bstyles\s*:\s*[[`'"]|<style[\s>]/.test(text)) {
      found.push(`${relativeFolder}/${file}`);
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Host services: which widgets read each key of `dependencies`
// ---------------------------------------------------------------------------
const COMPONENTS_FOLDER = 'libs/gui/components/src/lib/components';

/** The file name of the component of a widget type: `markdownText` is `markdown-text`. */
const componentFileOf = (type: string) => type.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/**
 * The keys of `dependencies` that a component file declares, with the ones of the component class
 * it extends. A file that does not exist declares none.
 */
function componentDependencyKeys(file: string): string[] {
  const path = join(REPO_ROOT, COMPONENTS_FOLDER, `${file}.ts`);
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8');
  const own = [...text.matchAll(/dependencies\??:\s*\{([^}]*)\}/g)].flatMap(([, body]) =>
    [...body.matchAll(/(\w+)\?:/g)].map(([, name]) => name),
  );
  const parent = /class \w+ extends (\w+)/.exec(text)?.[1];
  const parentFile =
    parent &&
    new RegExp(`import \\{[^}]*\\b${parent}\\b[^}]*\\} from '\\./([\\w-]+)(?:\\.js)?'`).exec(
      text,
    )?.[1];
  return [...new Set([...own, ...(parentFile ? componentDependencyKeys(parentFile) : [])])];
}

/** For each key of `dependencies`, the widget types of `types` whose component reads it. */
export function readDependencyReaders(types: readonly string[]): Record<string, string[]> {
  const readers: Record<string, string[]> = {};
  for (const type of types) {
    for (const dependency of componentDependencyKeys(componentFileOf(type))) {
      (readers[dependency] ??= []).push(type);
    }
  }
  return readers;
}

// ---------------------------------------------------------------------------
// Events: the names a widget can put under `on`, from the JSON Schemas
// ---------------------------------------------------------------------------

/** Calls `visit` on every object of every JSON Schema of `@golemui/gui-schemas`. */
function walkGuiSchemas(visit: (value: Record<string, unknown>) => void): void {
  const folder = join(REPO_ROOT, 'libs/gui/schemas/src/lib');
  const step = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return;
    visit(value as Record<string, unknown>);
    for (const child of Object.values(value)) step(child);
  };
  for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
    if (file.endsWith('.json')) step(JSON.parse(readFileSync(join(folder, file), 'utf8')));
  }
}

/** Every key of an `on` object of the JSON Schemas of `@golemui/gui-schemas`. */
export function readSchemaEventNames(): string[] {
  const names = new Set<string>();
  walkGuiSchemas((value) => {
    const on = (value['on'] ?? undefined) as { properties?: Record<string, unknown> } | undefined;
    if (on && typeof on === 'object' && on.properties) {
      for (const name of Object.keys(on.properties)) names.add(name);
    }
  });
  return [...names];
}

/** Every `kind` a widget of the JSON Schemas of `@golemui/gui-schemas` can have. */
export function readSchemaWidgetKinds(): string[] {
  const kinds = new Set<string>();
  walkGuiSchemas((value) => {
    const properties = value['properties'] as Record<string, unknown> | undefined;
    const kind = properties?.['kind'] as { const?: string; enum?: string[] } | undefined;
    if (kind?.const) kinds.add(kind.const);
    for (const name of kind?.enum ?? []) kinds.add(name);
  });
  return [...kinds];
}

// ---------------------------------------------------------------------------
// A form without a framework: the widget instances of its store
// ---------------------------------------------------------------------------

/** The parts of a widget instance of the store that the units read. */
interface InstanceNode {
  uid: string;
  source: unknown;
  calculated?: { current?: { props?: Record<string, unknown> } };
  children: readonly InstanceNode[];
  rows: readonly InstanceNode[];
}

/** The widget instance of a uid, the rows of the repeaters included. */
export function instanceOf(state: State, uid: string): InstanceNode | undefined {
  const find = (node: InstanceNode | undefined): InstanceNode | undefined => {
    if (node === undefined) return undefined;
    if (node.uid === uid) return node;
    for (const next of [...node.children, ...node.rows]) {
      const found = find(next);
      if (found) return found;
    }
    return undefined;
  };
  return find(state.instances.root as unknown as InstanceNode | undefined);
}

// ---------------------------------------------------------------------------
// setHealth, and the codes of the core
// ---------------------------------------------------------------------------
export const CORE_CODES_BELOW = 1000;

/**
 * Checks what a health set from outside does: the codes of the core are below
 * {@link CORE_CODES_BELOW}; an errored health is sent and freezes the form (no state changes with
 * the data); `ok` clears it.
 */
export function checkSetHealthFreezes(): void {
  expect(Object.values(errorCodes).every((code) => code < CORE_CODES_BELOW)).toBe(true);

  const context = new FormContext<unknown>();
  context.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  context.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'health',
      formDef: {
        states: { family: "$form.plan === 'family'" },
        form: [{ kind: 'input', type: 'textinput', path: 'plan' }],
      },
    },
  });
  const sent: FormHealth[] = [];
  const subscription = formHealth(context.store.state$).subscribe((health) => sent.push(health));

  // An errored health is sent, and the form computes no change of the data while it lasts.
  const errored: FormHealth = {
    status: 'errored',
    code: CORE_CODES_BELOW + 1,
    message: 'The server cannot be reached',
  };
  context.store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth: errored } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data: { plan: 'family' } } });
  expect(sent.at(-1)).toEqual(errored);
  expect(context.store.getState().currentStates).toEqual([]);

  // `ok` clears it, and the form computes the data again.
  context.store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth: { status: 'ok' } } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data: { plan: 'family' } } });
  expect(sent.at(-1)).toEqual({ status: 'ok' });
  expect(context.store.getState().currentStates).toEqual(['family']);
  subscription.unsubscribe();
}

// ---------------------------------------------------------------------------
// A command line tool of the repository, run from its TypeScript source
// ---------------------------------------------------------------------------

/** The loader of tsx, by its path, so that a run from a folder outside the repository finds it. */
const TSX_LOADER = (() => {
  const tsxPackage = createRequire(join(REPO_ROOT, 'package.json')).resolve('tsx/package.json');
  const { exports } = JSON.parse(readFileSync(tsxPackage, 'utf8')) as { exports: { '.': string } };
  return pathToFileURL(join(dirname(tsxPackage), exports['.'])).href;
})();

/** tsx resolves the @golemui/* imports of the source through the paths of the workspace. */
export const SOURCE_ENV = {
  ...process.env,
  TSX_TSCONFIG_PATH: join(REPO_ROOT, 'tsconfig.base.json'),
} as Record<string, string>;

/** The node arguments that run a TypeScript file of the repository, by its path from the root. */
export function sourceNodeArgs(script: string): string[] {
  return ['--import', TSX_LOADER, join(REPO_ROOT, script)];
}

/**
 * Runs a command line tool of the repository from its source, as `npx` runs its build, and
 * returns its exit code and what it printed.
 */
export function runSource(
  script: string,
  argv: string[],
  cwd = REPO_ROOT,
): { code: number | null; out: string; err: string } {
  const result = spawnSync(process.execPath, [...sourceNodeArgs(script), ...argv], {
    cwd,
    encoding: 'utf8',
    env: SOURCE_ENV,
  });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

/** Path to the Vite-built CLI of `@golemui/gui-mcp` (bundles `?raw` shared Markdown guides). */
export const BUILT_GUI_MCP_CLI = join(REPO_ROOT, 'dist/libs/gui/mcp/cli.js');

/** Runs the built CLI of `@golemui/gui-mcp` and returns its exit code and stdout/stderr. */
export function runBuiltGuiMcp(
  argv: string[],
  cwd = REPO_ROOT,
): { code: number | null; out: string; err: string } {
  const result = spawnSync(process.execPath, [BUILT_GUI_MCP_CLI, ...argv], {
    cwd,
    encoding: 'utf8',
  });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

/** Starts a form in the core, as the form component of each framework does. */
export function startForm(
  formDef: unknown,
  validateOn: ValidateOn = 'eager',
): FormContext<unknown> {
  const context = new FormContext<unknown>();
  context.initialize({}, [], initValidators(), validateOn, {}, identityTranslator('en-US'), {});
  context.store.dispatch({
    type: 'INITIALIZE',
    payload: { formName: 'skill', formDef: formDef as Record<string, unknown> },
  });
  return context;
}

// ---------------------------------------------------------------------------
// The two stylesheets of a form
// ---------------------------------------------------------------------------

/**
 * The two stylesheets that a host imports, in their order: the components, then the forms. Checks
 * that the packages export them and that no form package of a framework imports a stylesheet, so
 * nothing injects them.
 */
export function readFormStylesheets(): { components: string; shared: string } {
  interface StylePackage {
    name: string;
    exports: Record<string, unknown>;
  }
  const components = readJson<StylePackage>('libs/gui/components/package.json');
  const shared = readJson<StylePackage>('libs/gui/shared/package.json');
  const componentsCss = 'index.css';
  const sharedCss = 'forms.css';
  expect(Object.keys(components.exports)).toContain(`./${componentsCss}`);
  expect(Object.keys(shared.exports)).toContain(`./${sharedCss}`);
  for (const folder of ['libs/gui/react', 'libs/gui/angular', 'libs/gui/vue', 'libs/gui/lit']) {
    expect(readStylesheetImports(`${folder}/src`)).toEqual([]);
  }
  return {
    components: `${components.name}/${componentsCss}`,
    shared: `${shared.name}/${sharedCss}`,
  };
}

// ---------------------------------------------------------------------------
// The examples of the skill: files that the type-check of the tests compiles
// ---------------------------------------------------------------------------

/**
 * The code of an example of `test/skillunit/examples`: the lines between `// #region example` and
 * `// #endregion`. What the example needs and an agent does not write stays outside them.
 */
export function readExample(file: string): string {
  const text = readFileSync(join(REPO_ROOT, 'test/skillunit/examples', file), 'utf8');
  const region = /^\/\/ #region example\n([\s\S]*?)^\/\/ #endregion$/m.exec(text);
  expect(region, `${file} has no example region`).not.toBeNull();
  return (region as RegExpExecArray)[1].trimEnd();
}

/** The @golemui packages that the imports of a piece of code name, without their subpaths. */
export function importedGolemuiPackages(code: string): string[] {
  const names = [...code.matchAll(/^import\s[^'"]*['"](@golemui\/[^/'"]+)/gm)].map(
    ([, name]) => name,
  );
  return [...new Set(names)];
}
