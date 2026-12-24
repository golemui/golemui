import { isDeepStrictEqual } from 'node:util';
import type { AppPropShape } from '@golemui/apps';
import type { AddressFormat } from './address-props';
import {
  childPointer,
  describeLocation,
  isJsonObject,
  type JsonObject,
  resolveReference,
  type SchemaDocuments,
  type SchemaLocation,
} from './schema-documents';

/**
 * The keywords of a prop shape, in the order of the type `AppPropShape`, without `$ref`. A
 * generated shape writes its keys in this order. A shape with `$ref` has no other key.
 */
export const propShapeKeywords = [
  'type',
  'enum',
  'const',
  'anyOf',
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'items',
  'minItems',
  'maxItems',
  'properties',
  'required',
  'additionalProperties',
  'minProperties',
  'maxProperties',
] as const;

/**
 * Stops at the key `__proto__`. An object literal, also one in the text of the module, cannot hold
 * it as a normal key, because it sets the prototype of the object.
 *
 * @param key - A key that the generator copies into an object.
 * @param location - The place of the key, for the message.
 */
export function checkObjectLiteralKey(key: string, location: SchemaLocation): void {
  if (key === '__proto__') {
    throw new Error(
      `${describeLocation(location)}: an object literal cannot hold the key "__proto__" as a ` +
        'normal key, so the catalog cannot express it.',
    );
  }
}

/** The keywords that only describe a value. A prop shape leaves them out. */
export const annotationKeywords: ReadonlySet<string> = new Set([
  'description',
  'default',
  'title',
  'examples',
  '$comment',
]);

const jsonTypeNames: ReadonlySet<string> = new Set([
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
  'null',
]);

/** A JSON type for the check of `oneOf`. An integer counts as a number. */
type JsonTypeName = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null';

/** A type name that the keyword `type` of a prop shape allows. */
type TypeName = Extract<AppPropShape['type'], string>;

type MutableShape = { -readonly [Keyword in keyof AppPropShape]: AppPropShape[Keyword] };

/** The state of the conversion of the props and of the `defaultValue` of one widget type. */
export type ShapeContext = {
  readonly documents: SchemaDocuments;
  /** The targets that become named shapes, as `<$id>#<pointer>`. */
  readonly recursiveTargets: ReadonlySet<string>;
  /** The named shapes of the entry, in the order of their first use. */
  readonly namedShapes: Map<string, AppPropShape>;
  /** The name of the named shape of each target, by `<$id>#<pointer>`. */
  readonly namedShapeTargets: Map<string, string>;
  /** The `$defs` name of the source of each generated shape, for the names of module constants. */
  readonly sourceNames: WeakMap<AppPropShape, string>;
};

function targetKey(location: SchemaLocation): string {
  return `${location.document.id}#${location.pointer}`;
}

/**
 * The name of a `$defs` entry of the source. It is `undefined` for another place, and for a name
 * with a character other than A-Z, a-z, 0-9, `_`, `.` and `-`, because the catalog writes the name
 * into `#/$defs/<name>` with no escape.
 */
function definitionName(location: SchemaLocation): string | undefined {
  return /^\/\$defs\/([A-Za-z0-9_.-]+)$/.exec(location.pointer)?.[1];
}

/**
 * The definition `oneTemplate` of the common file, without its annotations, as the generator
 * expects it. The generator leaves this branch out of a shape, so the catalog has no copy of the
 * rule.
 */
const expectedOneTemplate: JsonObject = {
  type: 'string',
  pattern: '^\\{\\{(?:[^}]|\\}[^}])*\\}\\}$',
};

function withoutAnnotations(node: unknown): unknown {
  if (!isJsonObject(node)) {
    return node;
  }
  return Object.fromEntries(keywordsOf(node).map((keyword) => [keyword, node[keyword]]));
}

/**
 * Compares two schemas without the annotations at their top level.
 *
 * @param first - A schema.
 * @param second - Another schema.
 * @returns True when both have the same keywords with the same values.
 */
export function haveTheSameRules(first: unknown, second: unknown): boolean {
  return isDeepStrictEqual(withoutAnnotations(first), withoutAnnotations(second));
}

/** Stops when the target of the expression branch is not the definition that the generator expects. */
function checkOneTemplateDefinition(target: SchemaLocation & { readonly node: unknown }): void {
  if (!haveTheSameRules(target.node, expectedOneTemplate)) {
    throw new Error(
      `${describeLocation(target)}: the definition of a {{ }} text is not the one that the ` +
        'generator expects. The catalog has no copy of this rule, so a person must change the ' +
        'definition together with `isOneTemplate` of the core package and `expectedOneTemplate` ' +
        'of the generator.',
    );
  }
}

/** True for the target of the expression branch: one `{{ }}` text, in the common definitions. */
function isOneTemplate(location: SchemaLocation): boolean {
  return (
    location.document.id.endsWith('/core/common.schema.json') &&
    location.pointer === '/$defs/oneTemplate'
  );
}

/** True for the schema of any widget: the list of all widget types. */
function isAnyWidgetSchema(location: SchemaLocation): boolean {
  return (
    location.document.id.endsWith('/widgets.schema.json') &&
    location.pointer === '/$defs/formWidget'
  );
}

/**
 * True for the two schemas that list widget types. A `$ref` to one of them says that a prop holds a
 * widget. A component file is no such list, so a `$ref` to a component file stops the generator.
 */
function isWidgetSchema(location: SchemaLocation): boolean {
  const { id } = location.document;
  return (
    (id.endsWith('/layout-widget.schema.json') && location.pointer === '') ||
    isAnyWidgetSchema(location)
  );
}

/**
 * Stops at a keyword beside the `$ref` of a node. Such a keyword is a rule of its own, and the
 * generator reads only the target in place of the node.
 *
 * @param node - A node with a `$ref`.
 * @param location - The place of the node, for the message.
 */
export function checkReferenceIsAlone(node: JsonObject, location: SchemaLocation): void {
  const otherKeyword = keywordsOf(node).find((keyword) => keyword !== '$ref');
  if (otherKeyword !== undefined) {
    throw new Error(
      `${describeLocation(location)}: the keyword "${otherKeyword}" is beside "$ref", so the ` +
        'generator cannot replace the "$ref" by its target.',
    );
  }
}

/**
 * The target of the `$ref` of a node, or `undefined` for a node with no `$ref` text. Stops at a
 * keyword beside the `$ref`.
 */
function referenceTargetOf(
  node: unknown,
  location: SchemaLocation,
  documents: SchemaDocuments,
): (SchemaLocation & { readonly node: unknown }) | undefined {
  if (!isJsonObject(node) || typeof node['$ref'] !== 'string') {
    return undefined;
  }
  checkReferenceIsAlone(node, location);
  return resolveReference(node['$ref'], location, documents);
}

/**
 * Tells whether a node is a `$ref` to the schema of any widget. Stops at a keyword beside the
 * `$ref`.
 *
 * @param node - A node of a schema file.
 * @param location - The place of the node, for the `$ref` and for messages.
 * @param documents - The schema files of the run.
 * @returns True when the node accepts each widget and has no other rule.
 */
export function isReferenceToAnyWidget(
  node: unknown,
  location: SchemaLocation,
  documents: SchemaDocuments,
): boolean {
  const target = referenceTargetOf(node, location, documents);
  return target !== undefined && isAnyWidgetSchema(target);
}

/** The keywords of a node that are no annotation. */
function keywordsOf(node: JsonObject): string[] {
  return Object.keys(node).filter((key) => !annotationKeywords.has(key));
}

/** The schemas directly inside a node that the conversion walks, each with its place. */
function subschemasOf(node: JsonObject, location: SchemaLocation): [unknown, SchemaLocation][] {
  const found: [unknown, SchemaLocation][] = [];
  const at = (...keys: (string | number)[]): SchemaLocation => ({
    document: location.document,
    pointer: childPointer(location.pointer, ...keys),
  });
  for (const keyword of ['anyOf', 'oneOf']) {
    const members = node[keyword];
    if (Array.isArray(members)) {
      members.forEach((member, index) => found.push([member, at(keyword, index)]));
    }
  }
  for (const keyword of ['items', 'additionalProperties']) {
    found.push([node[keyword], at(keyword)]);
  }
  const properties = node['properties'];
  if (isJsonObject(properties)) {
    for (const [name, schema] of Object.entries(properties)) {
      found.push([schema, at('properties', name)]);
    }
  }
  return found;
}

/** What a visit of the nodes of a schema calls. */
type SchemaVisitor = {
  /** Gets each object of the schema, with its place. */
  readonly visitNode?: (node: JsonObject, location: SchemaLocation) => void;
  /** Gets each target of a `$ref` that is inside the same target. The visit does not go into it. */
  readonly visitRecursiveTarget?: (target: SchemaLocation) => void;
};

/**
 * Visits the nodes of a schema at every depth, also the target of each `$ref`. It does not go into
 * the branch for a `{{ }}` text and into the schema of a widget.
 */
function visitSchema(
  node: unknown,
  location: SchemaLocation,
  documents: SchemaDocuments,
  visitor: SchemaVisitor,
  openTargets: readonly string[] = [],
): void {
  if (!isJsonObject(node)) {
    return;
  }
  visitor.visitNode?.(node, location);
  if (typeof node['$ref'] !== 'string') {
    for (const [child, childLocation] of subschemasOf(node, location)) {
      visitSchema(child, childLocation, documents, visitor, openTargets);
    }
    return;
  }
  const target = resolveReference(node['$ref'], location, documents);
  const key = targetKey(target);
  if (openTargets.includes(key)) {
    visitor.visitRecursiveTarget?.(target);
  } else if (!isOneTemplate(target) && !isWidgetSchema(target)) {
    visitSchema(target.node, target, documents, visitor, [...openTargets, key]);
  }
}

/**
 * Finds the targets of `$ref` that cannot be replaced by their content, because they contain
 * themselves, directly or through other targets. Each one becomes a named shape of the entry. Of
 * two targets that contain each other, a schema gives only the one that it reaches first.
 *
 * @param schemas - The schema of each prop and of the `defaultValue` of a widget type, with its
 * place.
 * @param documents - The schema files of the run.
 * @returns The targets as `<$id>#<pointer>`.
 */
export function findRecursiveTargets(
  schemas: readonly (readonly [unknown, SchemaLocation])[],
  documents: SchemaDocuments,
): Set<string> {
  const recursive = new Set<string>();
  const visitor: SchemaVisitor = {
    visitRecursiveTarget: (target) => recursive.add(targetKey(target)),
  };
  for (const [schema, location] of schemas) {
    visitSchema(schema, location, documents, visitor);
  }
  return recursive;
}

/** A word of a name that says that the value is an address, also in the plural. */
const addressWord = /^(?:src|url|uri|href|image|photo|picture|avatar|logo|poster)s?$/;

/**
 * Finds the first word of a name that says that the value is an address.
 *
 * @param name - The name of a prop or of a key, such as `profileURL` or `cover-photo`.
 * @returns The word in lower case, or `undefined` when the name has no such word.
 */
export function findAddressWord(name: string): string | undefined {
  // The first part keeps capitals together, so `profileURLs` has the words `profile` and `URLs`.
  const words = name.match(/[A-Z]+s?(?![a-z])|[A-Z]?[a-z]+/g) ?? [];
  return words.map((word) => word.toLowerCase()).find((word) => addressWord.test(word));
}

/** A place in a schema with a word that says that a value is an address. */
export type AddressWordPlace = {
  readonly location: SchemaLocation;
  /** What has the word, for a message: a description, or a key with its name. */
  readonly holder: string;
  readonly word: string;
};

/**
 * Finds the first place in a schema with a word that says that a value is an address, at every
 * depth and also behind a `$ref`. It reads each description, for the words `URL` and `URI`, and
 * the name of each key of an object. A description comes before the name of a key.
 *
 * @param schema - The schema of a prop or of a `defaultValue`.
 * @param location - The place of the schema, for `$ref`.
 * @param documents - The schema files of the run.
 * @returns The place, or `undefined` when the schema has no such word.
 */
export function findAddressWordPlace(
  schema: unknown,
  location: SchemaLocation,
  documents: SchemaDocuments,
): AddressWordPlace | undefined {
  const descriptions: AddressWordPlace[] = [];
  const keys: AddressWordPlace[] = [];
  visitSchema(schema, location, documents, {
    visitNode: (node, { document, pointer }) => {
      const description = node['description'];
      const word =
        typeof description === 'string' ? /\b(ur[li])s?\b/i.exec(description)?.[1] : undefined;
      if (word !== undefined) {
        descriptions.push({
          location: { document, pointer: childPointer(pointer, 'description') },
          holder: 'this description of',
          word: word.toUpperCase(),
        });
      }
      const properties = isJsonObject(node['properties']) ? node['properties'] : {};
      for (const key of Object.keys(properties)) {
        const wordOfTheKey = findAddressWord(key);
        if (wordOfTheKey !== undefined) {
          keys.push({
            location: { document, pointer: childPointer(pointer, 'properties', key) },
            holder: `the key "${key}" inside`,
            word: wordOfTheKey,
          });
        }
      }
    },
  });
  return descriptions[0] ?? keys[0];
}

function jsonTypeOfValue(value: unknown): JsonTypeName {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  return typeof value as JsonTypeName;
}

/** The JSON types that a schema node can accept, and the node at the end of its `$ref` chain. */
type NodeTypes = {
  readonly types: ReadonlySet<JsonTypeName>;
  readonly content: JsonObject;
};

/**
 * The JSON types that a schema node can accept, with the node at the end of its `$ref` chain, or
 * `undefined` when the node does not limit them. The types can be more than the node accepts,
 * which is safe for a check that two nodes accept no common value.
 */
function possibleJsonTypes(
  node: unknown,
  location: SchemaLocation,
  documents: SchemaDocuments,
  openTargets: readonly string[],
): NodeTypes | undefined {
  if (!isJsonObject(node)) {
    return undefined;
  }
  if (typeof node['$ref'] === 'string') {
    const target = resolveReference(node['$ref'], location, documents);
    const key = targetKey(target);
    if (openTargets.includes(key)) {
      return undefined;
    }
    return possibleJsonTypes(target.node, target, documents, [...openTargets, key]);
  }
  const type = node['type'];
  if (type !== undefined) {
    const names = Array.isArray(type) ? type : [type];
    const types = names.map((name) => (name === 'integer' ? 'number' : name) as JsonTypeName);
    return { types: new Set(types), content: node };
  }
  if (Object.hasOwn(node, 'const')) {
    return { types: new Set([jsonTypeOfValue(node['const'])]), content: node };
  }
  if (Array.isArray(node['enum'])) {
    return { types: new Set(node['enum'].map(jsonTypeOfValue)), content: node };
  }
  for (const keyword of ['anyOf', 'oneOf']) {
    const members = node[keyword];
    if (Array.isArray(members)) {
      const union = new Set<JsonTypeName>();
      for (const [index, member] of members.entries()) {
        const memberLocation = {
          document: location.document,
          pointer: childPointer(location.pointer, keyword, index),
        };
        const memberTypes = possibleJsonTypes(member, memberLocation, documents, openTargets);
        if (memberTypes === undefined) {
          return undefined;
        }
        memberTypes.types.forEach((name) => union.add(name));
      }
      return { types: union, content: node };
    }
  }
  return undefined;
}

/**
 * True when no object fits both nodes: one node allows no key outside its `properties`, and the
 * other node requires a key that is not in them.
 */
function objectsExclude(first: JsonObject, second: JsonObject): boolean {
  const requiresAKeyThatTheOtherForbids = (closed: JsonObject, other: JsonObject): boolean => {
    const isClosed =
      closed['additionalProperties'] === false && !Object.hasOwn(closed, 'patternProperties');
    const allowedKeys = isJsonObject(closed['properties']) ? closed['properties'] : {};
    const requiredKeys = Array.isArray(other['required']) ? other['required'] : [];
    return isClosed && requiredKeys.some((key) => !Object.hasOwn(allowedKeys, String(key)));
  };
  return (
    requiresAKeyThatTheOtherForbids(first, second) || requiresAKeyThatTheOtherForbids(second, first)
  );
}

/** True when no value fits both branches of a `oneOf`. */
function branchesExclude(first: NodeTypes | undefined, second: NodeTypes | undefined): boolean {
  if (first === undefined || second === undefined) {
    return false;
  }
  const commonTypes = [...first.types].filter((name) => second.types.has(name));
  if (commonTypes.length === 0) {
    return true;
  }
  const onlyObjectsInCommon = commonTypes.length === 1 && commonTypes[0] === 'object';
  return onlyObjectsInCommon && objectsExclude(first.content, second.content);
}

/**
 * Stops when two branches of a `oneOf` can accept the same value, so `anyOf` would differ. Two
 * branches exclude each other when they have no JSON type in common, or when they have only the
 * type `object` in common and one of them requires a key that the other forbids.
 */
function checkBranchesExclude(
  members: readonly unknown[],
  location: SchemaLocation,
  documents: SchemaDocuments,
): void {
  const branches = members.map((member, index) => {
    const memberLocation = {
      document: location.document,
      pointer: childPointer(location.pointer, 'oneOf', index),
    };
    return possibleJsonTypes(member, memberLocation, documents, []);
  });
  for (const [first, firstBranch] of branches.entries()) {
    for (const [second, secondBranch] of branches.entries()) {
      if (first < second && !branchesExclude(firstBranch, secondBranch)) {
        throw new Error(
          `${describeLocation(location)}: the branches ${first} and ${second} of "oneOf" can ` +
            'accept the same JSON type, so the generator cannot show that "anyOf" gives the same result.',
        );
      }
    }
  }
}

/** True for a number that JSON can write. `JSON.parse` reads `1e400` as `Infinity`. */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isConstant(value: unknown): value is string | number | boolean | null {
  return (
    value === null ||
    typeof value === 'string' ||
    isFiniteNumber(value) ||
    typeof value === 'boolean'
  );
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * Checks the value of a keyword that is a count, such as `minItems`.
 *
 * @param keyword - The keyword, for the message.
 * @param value - The value of the keyword.
 * @param location - The place of the node with the keyword, for the message.
 * @returns The value, which is a whole number of 0 or more.
 */
export function checkedCount(keyword: string, value: unknown, location: SchemaLocation): number {
  if (!isCount(value)) {
    stopForValue(location, keyword, value, 'a whole number that is 0 or more');
  }
  return value;
}

function isTypeName(value: unknown): value is TypeName {
  return typeof value === 'string' && jsonTypeNames.has(value);
}

function stopForValue(
  location: SchemaLocation,
  keyword: string,
  value: unknown,
  expected: string,
): never {
  // `JSON.stringify` alone writes `null` for a number that is too large.
  const written = JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'number' && !isFiniteNumber(item) ? String(item) : item,
  );
  throw new Error(
    `${describeLocation(location)}: the value of "${keyword}" is not ${expected}: ${written}.`,
  );
}

function isRegularExpression(value: string): boolean {
  try {
    new RegExp(value, 'u');
  } catch {
    return false;
  }
  return true;
}

/**
 * Copies a keyword whose value is no schema, after a check of its value. Stops at a keyword that
 * a prop shape does not have.
 */
function copyValueKeyword(
  keyword: string,
  value: unknown,
  location: SchemaLocation,
  shape: MutableShape,
): void {
  switch (keyword) {
    case 'type':
      if (isTypeName(value)) {
        shape.type = value;
      } else if (Array.isArray(value) && value.length > 0 && value.every(isTypeName)) {
        shape.type = value.slice();
      } else {
        stopForValue(location, keyword, value, 'a JSON type name or a list of them');
      }
      return;
    case 'enum':
      if (!Array.isArray(value) || !value.every(isConstant)) {
        stopForValue(location, keyword, value, 'a list of texts, finite numbers, booleans or null');
      }
      shape.enum = value.slice();
      return;
    case 'const':
      if (!isConstant(value)) {
        stopForValue(location, keyword, value, 'a text, a finite number, a boolean or null');
      }
      shape.const = value;
      return;
    case 'pattern':
      if (typeof value !== 'string' || !isRegularExpression(value)) {
        stopForValue(location, keyword, value, 'a regular expression');
      }
      shape.pattern = value;
      return;
    case 'minimum':
    case 'maximum':
    case 'exclusiveMinimum':
    case 'exclusiveMaximum':
      if (!isFiniteNumber(value)) {
        stopForValue(location, keyword, value, 'a finite number');
      }
      shape[keyword] = value;
      return;
    case 'minLength':
    case 'maxLength':
    case 'minItems':
    case 'maxItems':
    case 'minProperties':
    case 'maxProperties':
      shape[keyword] = checkedCount(keyword, value, location);
      return;
    case 'required':
      if (!Array.isArray(value) || !value.every((name) => typeof name === 'string')) {
        stopForValue(location, keyword, value, 'a list of texts');
      }
      shape.required = value.slice();
      return;
    case 'format':
      throw new Error(
        `${describeLocation(location)}: the generator reads no "format" from a schema file. The ` +
          'formats of a prop shape are "image-url" and "link-url", and the tables of the addresses ' +
          'in tools/catalog/address-props.ts give them.',
      );
    default:
      throw new Error(
        `${describeLocation(location)}: the keyword "${keyword}" is not a keyword of a prop shape.`,
      );
  }
}

/** Gives the keys of a shape the order of the type `AppPropShape`. */
function inKeywordOrder(shape: MutableShape): AppPropShape {
  const ordered: Record<string, unknown> = {};
  for (const keyword of propShapeKeywords) {
    if (shape[keyword] !== undefined) {
      ordered[keyword] = shape[keyword];
    }
  }
  return ordered as AppPropShape;
}

/** The shape of a target that contains itself: a `$ref` to a named shape of the entry. */
function namedShapeReference(
  target: SchemaLocation & { node: unknown },
  context: ShapeContext,
): AppPropShape {
  const key = targetKey(target);
  let name = context.namedShapeTargets.get(key);
  if (name === undefined) {
    name = definitionName(target);
    if (name === undefined) {
      throw new Error(
        `${describeLocation(target)}: a shape that contains itself must be an entry of "$defs" ` +
          'whose name has only the characters A-Z, a-z, 0-9, "_", "." and "-", so that ' +
          '"#/$defs/<name>" is a valid reference with no escape.',
      );
    }
    checkObjectLiteralKey(name, target);
    if (context.namedShapes.has(name)) {
      throw new Error(
        `${describeLocation(target)}: the entry already has another named shape "${name}".`,
      );
    }
    context.namedShapeTargets.set(key, name);
    // A placeholder keeps the order of first use while the shape converts its own uses.
    context.namedShapes.set(name, {});
    context.namedShapes.set(name, convertNode(target.node, target, false, context));
  }
  return { $ref: `#/$defs/${name}` as const };
}

/** Converts the members of `anyOf` or `oneOf`, without the expression branch at the top level. */
function convertMembers(
  keyword: 'anyOf' | 'oneOf',
  members: unknown,
  location: SchemaLocation,
  isTopOfProp: boolean,
  context: ShapeContext,
): { shapes: AppPropShape[]; removedExpressionBranch: boolean } {
  if (!Array.isArray(members) || members.length === 0) {
    throw new Error(`${describeLocation(location)}: "${keyword}" is not a list of schemas.`);
  }
  if (keyword === 'oneOf') {
    checkBranchesExclude(members, location, context.documents);
  }
  const shapes: AppPropShape[] = [];
  let removedExpressionBranch = false;
  members.forEach((member, index) => {
    const memberLocation = {
      document: location.document,
      pointer: childPointer(location.pointer, keyword, index),
    };
    const target =
      keyword === 'anyOf' && isTopOfProp
        ? referenceTargetOf(member, memberLocation, context.documents)
        : undefined;
    if (target !== undefined && isOneTemplate(target)) {
      checkOneTemplateDefinition(target);
      removedExpressionBranch = true;
    } else {
      shapes.push(convertNode(member, memberLocation, false, context));
    }
  });
  if (shapes.length === 0) {
    throw new Error(
      `${describeLocation(location)}: "${keyword}" has no member other than the branch for a {{ }} text.`,
    );
  }
  return { shapes, removedExpressionBranch };
}

/**
 * Stops at a keyword beside the `anyOf` that has the branch for a `{{ }}` text. Such a keyword is
 * also a rule for the `{{ }}` text, and no shape of the catalog can hold a rule for that text.
 */
function checkExpressionBranchHasNoOtherRule(node: JsonObject, location: SchemaLocation): void {
  const otherKeyword = keywordsOf(node).find((keyword) => keyword !== 'anyOf');
  if (otherKeyword !== undefined) {
    throw new Error(
      `${describeLocation(location)}: the keyword "${otherKeyword}" is beside an "anyOf" with the ` +
        'branch for a {{ }} text, so it is also a rule for that text, which the catalog cannot ' +
        'express. Write it into the other members of the "anyOf".',
    );
  }
}

function convertReference(
  reference: unknown,
  node: JsonObject,
  location: SchemaLocation,
  isTopOfProp: boolean,
  context: ShapeContext,
): AppPropShape {
  if (typeof reference !== 'string') {
    throw new Error(`${describeLocation(location)}: the value of "$ref" is not a text.`);
  }
  checkReferenceIsAlone(node, location);
  const target = resolveReference(reference, location, context.documents);
  if (isOneTemplate(target)) {
    throw new Error(
      `${describeLocation(location)}: the branch for a {{ }} text is only allowed as a member of ` +
        '"anyOf" at the top level of a prop.',
    );
  }
  if (isWidgetSchema(target)) {
    if (!isTopOfProp) {
      throw new Error(
        `${describeLocation(location)}: a reference to a widget schema is only allowed at the ` +
          'top level of a prop.',
      );
    }
    return { type: 'object' };
  }
  if (context.recursiveTargets.has(targetKey(target))) {
    return namedShapeReference(target, context);
  }
  const shape = convertNode(target.node, target, isTopOfProp, context);
  const name = definitionName(target);
  if (name !== undefined && !context.sourceNames.has(shape)) {
    context.sourceNames.set(shape, name);
  }
  return shape;
}

/**
 * Converts one schema node. `isTopOfProp` is true for the schema of a prop and for the targets
 * of its `$ref` chain, where the branch for a `{{ }}` text and a widget schema are allowed.
 */
function convertNode(
  node: unknown,
  location: SchemaLocation,
  isTopOfProp: boolean,
  context: ShapeContext,
): AppPropShape {
  if (node === true) {
    return {};
  }
  if (!isJsonObject(node)) {
    throw new Error(`${describeLocation(location)}: a prop shape cannot express this schema.`);
  }
  if (Object.hasOwn(node, '$ref')) {
    return convertReference(node['$ref'], node, location, isTopOfProp, context);
  }
  if (Object.hasOwn(node, 'anyOf') && Object.hasOwn(node, 'oneOf')) {
    throw new Error(`${describeLocation(location)}: a node has both "anyOf" and "oneOf".`);
  }
  const at = (...keys: string[]): SchemaLocation => ({
    document: location.document,
    pointer: childPointer(location.pointer, ...keys),
  });
  const shape: MutableShape = {};
  for (const keyword of keywordsOf(node)) {
    const value = node[keyword];
    if (keyword === 'anyOf' || keyword === 'oneOf') {
      const { shapes, removedExpressionBranch } = convertMembers(
        keyword,
        value,
        location,
        isTopOfProp,
        context,
      );
      const onlyMember = shapes.length === 1 ? shapes[0] : undefined;
      if (removedExpressionBranch) {
        checkExpressionBranchHasNoOtherRule(node, location);
      }
      if (removedExpressionBranch && onlyMember !== undefined) {
        return onlyMember;
      }
      shape.anyOf = shapes;
    } else if (keyword === 'additionalProperties' && typeof value === 'boolean') {
      shape.additionalProperties = value;
    } else if (keyword === 'items' || keyword === 'additionalProperties') {
      shape[keyword] = convertNode(value, at(keyword), false, context);
    } else if (keyword === 'properties') {
      if (!isJsonObject(value)) {
        throw new Error(`${describeLocation(at(keyword))}: "properties" is not an object.`);
      }
      const properties: Record<string, AppPropShape> = {};
      for (const [name, schema] of Object.entries(value)) {
        checkObjectLiteralKey(name, at('properties', name));
        properties[name] = convertNode(schema, at('properties', name), false, context);
      }
      shape.properties = properties;
    } else {
      copyValueKeyword(keyword, value, location, shape);
    }
  }
  return inKeywordOrder(shape);
}

/**
 * Turns the schema of one prop into the shape of the catalog. It replaces each `$ref` by its
 * target, removes the branch for a `{{ }}` text, turns `oneOf` into `anyOf` and leaves out the
 * annotations. It stops with a message for a schema that a prop shape cannot express.
 *
 * @param schema - The schema of the prop, from `properties.props.properties` of a widget schema.
 * @param location - The place of the schema, for `$ref` and for messages.
 * @param context - The state of the conversion of the props of the widget type.
 * @returns The shape of the prop.
 */
export function convertPropSchema(
  schema: unknown,
  location: SchemaLocation,
  context: ShapeContext,
): AppPropShape {
  return convertNode(schema, location, true, context);
}

/**
 * Turns the schema of the `defaultValue` of an input into the shape of the catalog, as
 * `convertPropSchema` does for a prop. It also stops at a branch for a `{{ }}` text, because a form
 * evaluates no `{{ }}` in a `defaultValue`, and at the schema of a widget.
 *
 * @param schema - The schema of the first value, from `properties.defaultValue` of a widget schema.
 * @param location - The place of the schema, for `$ref` and for messages.
 * @param context - The state of the conversion, the same one as for the props of the widget type.
 * @returns The shape of the first value.
 */
export function convertDefaultValueSchema(
  schema: unknown,
  location: SchemaLocation,
  context: ShapeContext,
): AppPropShape {
  return convertNode(schema, location, false, context);
}

/**
 * Marks the shape of a prop as the address of an image or of a link. Stops at a shape that is not a
 * plain text, because the mark is read only on the text itself. The branch for a `{{ }}` text is no
 * part of the shape, so a prop can have it.
 *
 * @param shape - The shape of the prop.
 * @param format - The mark.
 * @param location - The place of the schema of the prop, for the message.
 * @param sourceNames - The `$defs` name of the source of each generated shape. It receives the
 * name of the marked shape.
 * @returns The shape with the `format`.
 */
export function asAddress(
  shape: AppPropShape,
  format: AddressFormat,
  location: SchemaLocation,
  sourceNames: WeakMap<AppPropShape, string>,
): AppPropShape {
  const types = [shape.type].flat();
  const isPlainText =
    shape.anyOf === undefined &&
    types.includes('string') &&
    !types.includes('array') &&
    !types.includes('object');
  if (!isPlainText) {
    throw new Error(
      `${describeLocation(location)}: a table of the addresses names this prop, but its ` +
        'shape is not a plain text, so the catalog cannot mark it. Give the prop the type ' +
        '"string", or a list of types with "string" and with no "array" and no "object", and no ' +
        'union such as a translation. The mark of an address inside a union, a list or an object ' +
        'needs a change of the generator.',
    );
  }
  const markedShape = inKeywordOrder({ ...shape, format });
  const sourceName = sourceNames.get(shape);
  if (sourceName !== undefined) {
    sourceNames.set(markedShape, sourceName);
  }
  return markedShape;
}
