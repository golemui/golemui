import type { AppCatalogEntry, AppPropShape, AppWidgetKind } from '@golemui/apps';
import {
  annotationKeywords,
  checkObjectLiteralKey,
  convertPropSchema,
  findRecursiveTargets,
  type ShapeContext,
} from './prop-shape';
import {
  childPointer,
  describeLocation,
  isJsonObject,
  type JsonObject,
  resolveReference,
  type SchemaDocument,
  type SchemaDocuments,
  type SchemaLocation,
} from './schema-documents';
import { checkTypesThatSendAnEvent, type EventTables, eventsOfWidgetType } from './widget-events';

/** The widget types of one kind, in the order of the catalog. */
export type WidgetList = {
  readonly kind: AppWidgetKind;
  readonly types: readonly string[];
};

/** A generated catalog, with the `$defs` name of the source of each shape that has one. */
export type BuiltCatalog = {
  readonly catalog: { readonly [widgetType: string]: AppCatalogEntry };
  readonly sourceNames: WeakMap<AppPropShape, string>;
};

/**
 * The keywords that the props object of a widget schema can have. `dependentRequired` is allowed
 * only here, because the catalog entry has it for the props alone.
 */
const propsObjectKeywords: ReadonlySet<string> = new Set([
  'type',
  'properties',
  'patternProperties',
  'required',
  'dependentRequired',
  'additionalProperties',
]);

/**
 * The keywords that the generator reads at the top level of a widget schema. Another keyword can
 * set a rule on the props that the catalog cannot express.
 */
const topLevelKeywords: ReadonlySet<string> = new Set([
  ...annotationKeywords,
  '$schema',
  '$id',
  '$defs',
  'type',
  'properties',
  'required',
  'allOf',
  'patternProperties',
  'unevaluatedProperties',
]);

/**
 * The keywords that the generator reads in a schema behind the `allOf` of a widget schema.
 * Another keyword can set a rule on the props that the catalog cannot express.
 */
const keywordsBehindAllOf: ReadonlySet<string> = new Set([
  ...annotationKeywords,
  '$defs',
  'type',
  'properties',
  'required',
  'allOf',
  '$ref',
]);

function objectAt(node: unknown, location: SchemaLocation, what: string): JsonObject {
  if (!isJsonObject(node)) {
    throw new Error(`${describeLocation(location)}: ${what} is not an object.`);
  }
  return node;
}

/**
 * Stops at a keyword of a node that is not in the list of the keywords that the generator reads
 * there, and at a `type` other than `object`.
 */
function checkKnownKeywords(
  node: JsonObject,
  location: SchemaLocation,
  knownKeywords: ReadonlySet<string>,
  nameOfThePlace: string,
): void {
  for (const keyword of Object.keys(node)) {
    if (!knownKeywords.has(keyword)) {
      throw new Error(
        `${describeLocation(childLocation(location, keyword))}: the keyword "${keyword}" can set ` +
          `a rule on the props that the catalog cannot express. ${nameOfThePlace} can only have ` +
          `the keywords ${[...knownKeywords].join(', ')}.`,
      );
    }
  }
  if (node['type'] !== undefined && node['type'] !== 'object') {
    throw new Error(
      `${describeLocation(childLocation(location, 'type'))}: "type" is not "object", which the ` +
        'catalog cannot express.',
    );
  }
}

/** True when a key of `patternProperties` can match the key `props`, or is no regular expression. */
function canMatchTheKeyProps(pattern: string): boolean {
  try {
    return new RegExp(pattern, 'u').test('props');
  } catch {
    return true;
  }
}

/**
 * Checks the keywords at the top level of a widget schema. `patternProperties` can only have
 * keys that do not match `props`, such as the state keys of the keys beside `props`.
 * `unevaluatedProperties` can only be `false`.
 */
function checkTopLevel(content: JsonObject, root: SchemaLocation): void {
  checkKnownKeywords(content, root, topLevelKeywords, 'The top level of a widget schema');
  const patternPropertiesLocation = childLocation(root, 'patternProperties');
  const patternProperties = objectAt(
    content['patternProperties'] ?? {},
    patternPropertiesLocation,
    '"patternProperties"',
  );
  for (const key of Object.keys(patternProperties)) {
    if (canMatchTheKeyProps(key)) {
      throw new Error(
        `${describeLocation(childLocation(patternPropertiesLocation, key))}: this key of ` +
          '"patternProperties" can match the key "props", or is no regular expression, so it ' +
          'can set a rule on the props that the catalog cannot express.',
      );
    }
  }
  const unevaluatedProperties = content['unevaluatedProperties'];
  if (unevaluatedProperties !== undefined && unevaluatedProperties !== false) {
    throw new Error(
      `${describeLocation(childLocation(root, 'unevaluatedProperties'))}: ` +
        '"unevaluatedProperties" is not false, which the catalog cannot express.',
    );
  }
}

/**
 * Stops when the top-level `required` names `props` and no prop is required, or the other way
 * round. A required prop in the catalog means that the props object must be there.
 */
function checkRequiredPropsObject(
  content: JsonObject,
  root: SchemaLocation,
  propsObject: PropsObject,
): void {
  const topLevelRequired = content['required'];
  const requiresPropsObject = Array.isArray(topLevelRequired) && topLevelRequired.includes('props');
  const hasRequiredProp = propsObject.required.length > 0;
  if (requiresPropsObject && !hasRequiredProp) {
    throw new Error(
      `${describeLocation(childLocation(root, 'required'))}: "required" names "props", but no ` +
        'prop is required. The catalog cannot express a props object that must be there with no ' +
        'required prop.',
    );
  }
  if (hasRequiredProp && !requiresPropsObject) {
    throw new Error(
      `${describeLocation(childLocation(propsObject.location, 'required'))}: a prop is required, ` +
        'but the top-level "required" does not name "props". The catalog cannot express a ' +
        'required prop in a props object that can be missing.',
    );
  }
}

/**
 * Checks the `allOf` of a node: each member is a `$ref` alone, and each schema that it leads to
 * has no rule that the catalog cannot express. A schema that was checked before is not checked
 * again, so a cycle of `$ref` ends.
 */
function checkAllOf(
  node: JsonObject,
  location: SchemaLocation,
  documents: SchemaDocuments,
  checkedTargets: Set<string>,
): void {
  const allOf = node['allOf'];
  if (allOf === undefined) {
    return;
  }
  const allOfLocation = childLocation(location, 'allOf');
  if (!Array.isArray(allOf)) {
    throw new Error(`${describeLocation(allOfLocation)}: "allOf" is not a list.`);
  }
  for (const [index, member] of allOf.entries()) {
    const memberLocation = childLocation(allOfLocation, String(index));
    const memberObject = objectAt(member, memberLocation, 'a member of "allOf"');
    const otherKeyword = Object.keys(memberObject).find(
      (key) => key !== '$ref' && !annotationKeywords.has(key),
    );
    if (otherKeyword !== undefined) {
      throw new Error(
        `${describeLocation(memberLocation)}: the catalog cannot express the keyword ` +
          `"${otherKeyword}" in a member of "allOf". A member can only be a "$ref".`,
      );
    }
    const reference = memberObject['$ref'];
    if (typeof reference !== 'string') {
      throw new Error(
        `${describeLocation(memberLocation)}: a member of "allOf" needs a "$ref" text.`,
      );
    }
    checkTargetBehindAllOf(reference, memberLocation, documents, checkedTargets);
  }
}

/**
 * Checks the target of a `$ref` in a member of `allOf`, or in a schema behind one: it has no
 * rule across keys and no rule on `props`.
 */
function checkTargetBehindAllOf(
  reference: string,
  location: SchemaLocation,
  documents: SchemaDocuments,
  checkedTargets: Set<string>,
): void {
  const target = resolveReference(reference, location, documents);
  if (checkedTargets.has(describeLocation(target))) {
    return;
  }
  checkedTargets.add(describeLocation(target));
  const targetNode = objectAt(target.node, target, 'the target of "$ref" behind "allOf"');
  checkKnownKeywords(targetNode, target, keywordsBehindAllOf, 'A schema behind "allOf"');
  const properties = targetNode['properties'];
  if (isJsonObject(properties) && Object.hasOwn(properties, 'props')) {
    throw new Error(
      `${describeLocation(childLocation(target, 'properties', 'props'))}: a schema behind ` +
        '"allOf" has a rule on "props", which the catalog does not read.',
    );
  }
  const required = targetNode['required'];
  if (Array.isArray(required) && required.includes('props')) {
    throw new Error(
      `${describeLocation(childLocation(target, 'required'))}: a schema behind "allOf" requires ` +
        '"props", which the catalog does not read.',
    );
  }
  const ownReference = targetNode['$ref'];
  if (typeof ownReference === 'string') {
    checkTargetBehindAllOf(ownReference, target, documents, checkedTargets);
  }
  checkAllOf(targetNode, target, documents, checkedTargets);
}

function childLocation(location: SchemaLocation, ...keys: string[]): SchemaLocation {
  return { document: location.document, pointer: childPointer(location.pointer, ...keys) };
}

function constantOf(properties: JsonObject, key: string): unknown {
  const schema = properties[key];
  return isJsonObject(schema) ? schema['const'] : undefined;
}

/** The pattern of the key of a prop in a state, such as `label.compact` for `label`. */
function stateKeyPattern(propName: string): string {
  const escaped = propName.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  return `^${escaped}\\.[^.]+$`;
}

/** The props that another prop needs, as the catalog entry has them. */
type DependentRequired = NonNullable<AppCatalogEntry['dependentRequired']>;

/** The parts of the props object of a widget schema that the generator reads. */
type PropsObject = {
  readonly location: SchemaLocation;
  readonly properties: JsonObject;
  readonly patternProperties: JsonObject;
  readonly required: readonly string[];
  /** The rule of `dependentRequired`, without a key whose list is empty. */
  readonly dependentRequired: DependentRequired;
};

/**
 * Reads `dependentRequired` of the props object: each key and each name of its lists is a prop of
 * `properties`. A key with an empty list needs no prop, so the result leaves it out.
 */
function readDependentRequired(
  props: JsonObject,
  properties: JsonObject,
  location: SchemaLocation,
): DependentRequired {
  if (!Object.hasOwn(props, 'dependentRequired')) {
    return {};
  }
  const ruleLocation = childLocation(location, 'dependentRequired');
  const rule = objectAt(
    props['dependentRequired'],
    ruleLocation,
    '"dependentRequired" of the props object',
  );
  const neededPropsByProp: [string, string[]][] = [];
  for (const [propName, neededProps] of Object.entries(rule)) {
    const keyLocation = childLocation(ruleLocation, propName);
    // An inherited name such as `toString` is no prop, so the check reads own keys only.
    if (!Object.hasOwn(properties, propName)) {
      throw new Error(
        `${describeLocation(keyLocation)}: the key "${propName}" of "dependentRequired" is not a ` +
          'prop of the props object.',
      );
    }
    if (!Array.isArray(neededProps)) {
      throw new Error(
        `${describeLocation(keyLocation)}: the value of the key "${propName}" of ` +
          '"dependentRequired" is not a list.',
      );
    }
    for (const [index, neededProp] of neededProps.entries()) {
      const itemLocation = childLocation(keyLocation, String(index));
      if (typeof neededProp !== 'string') {
        throw new Error(
          `${describeLocation(itemLocation)}: an item of the list of "${propName}" in ` +
            '"dependentRequired" is not a text.',
        );
      }
      if (!Object.hasOwn(properties, neededProp)) {
        throw new Error(
          `${describeLocation(itemLocation)}: "${neededProp}" in the list of "${propName}" in ` +
            '"dependentRequired" is not a prop of the props object.',
        );
      }
    }
    if (neededProps.length > 0) {
      neededPropsByProp.push([propName, neededProps.slice()]);
    }
  }
  return Object.fromEntries(neededPropsByProp);
}

/**
 * Reads the props object of a widget schema. Stops when the props object has a rule that the
 * catalog cannot express: an open object, a keyword other than the ones of an object of props, a
 * key of `patternProperties` that is not the state key of exactly one prop, a required prop that
 * `properties` does not have, or a `dependentRequired` with a name that is no prop.
 */
function readPropsObject(props: JsonObject, location: SchemaLocation): PropsObject {
  for (const keyword of Object.keys(props)) {
    if (!propsObjectKeywords.has(keyword) && !annotationKeywords.has(keyword)) {
      throw new Error(
        `${describeLocation(location)}: the props object has the keyword "${keyword}", which ` +
          'the catalog cannot express.',
      );
    }
  }
  if (props['type'] !== 'object') {
    throw new Error(`${describeLocation(location)}: the type of the props object is not "object".`);
  }
  if (props['additionalProperties'] !== false) {
    throw new Error(
      `${describeLocation(location)}: "additionalProperties" of the props object is not false.`,
    );
  }
  const properties = objectAt(
    props['properties'] ?? {},
    childLocation(location, 'properties'),
    '"properties"',
  );
  for (const name of Object.keys(properties)) {
    const propLocation = childLocation(location, 'properties', name);
    checkObjectLiteralKey(name, propLocation);
    if (name.includes('.')) {
      throw new Error(
        `${describeLocation(propLocation)}: a key with a dot is read as the state key of a prop ` +
          '(`<prop>.<state>`), so the catalog cannot express a prop with a dot in its name.',
      );
    }
  }
  const patternProperties = objectAt(
    props['patternProperties'] ?? {},
    childLocation(location, 'patternProperties'),
    '"patternProperties"',
  );
  const expectedKeys = Object.keys(properties).map(stateKeyPattern);
  for (const key of Object.keys(patternProperties)) {
    if (!expectedKeys.includes(key)) {
      throw new Error(
        `${describeLocation(location)}: the key ${key} of "patternProperties" is not the state ` +
          'key of a prop.',
      );
    }
  }
  for (const name of Object.keys(properties)) {
    if (patternProperties[stateKeyPattern(name)] === undefined) {
      throw new Error(
        `${describeLocation(location)}: "patternProperties" has no state key for the prop "${name}".`,
      );
    }
  }
  const propNames: readonly unknown[] = Object.keys(properties);
  const isPropName = (name: unknown): name is string => propNames.includes(name);
  const required = props['required'] ?? [];
  if (!Array.isArray(required) || !required.every(isPropName)) {
    throw new Error(
      `${describeLocation(location)}: "required" of the props object is not a list of its props.`,
    );
  }
  const dependentRequired = readDependentRequired(props, properties, location);
  return { location, properties, patternProperties, required, dependentRequired };
}

/** One prop of a widget schema: its name, its schema and the place of the schema. */
type PropSchema = readonly [name: string, schema: unknown, location: SchemaLocation];

/** The schema of each prop of the props object, or of the state key of each prop. */
function propSchemasOf(propsObject: PropsObject, forStateKeys: boolean): PropSchema[] {
  const keyword = forStateKeys ? 'patternProperties' : 'properties';
  return Object.keys(propsObject.properties).map((name): PropSchema => {
    const key = forStateKeys ? stateKeyPattern(name) : name;
    return [name, propsObject[keyword][key], childLocation(propsObject.location, keyword, key)];
  });
}

/**
 * Stops when the schema of the state key of a prop gives another shape than the schema of the
 * prop. A description can differ, and the catalog has one shape for both.
 */
function checkStateSchemas(
  stateSchemas: readonly PropSchema[],
  props: { readonly [name: string]: AppPropShape },
  propsLocation: SchemaLocation,
  context: ShapeContext,
): void {
  // A named shape that the props have already is a `$ref` here. A new one goes into this map.
  const stateContext: ShapeContext = { ...context, namedShapes: new Map() };
  for (const [name, schema, location] of stateSchemas) {
    const stateShape = convertPropSchema(schema, location, stateContext);
    if (JSON.stringify(stateShape) !== JSON.stringify(props[name])) {
      throw new Error(
        `${describeLocation(location)}: the state key of the prop "${name}" has another shape ` +
          'than the prop.',
      );
    }
  }
  for (const [name, shape] of stateContext.namedShapes) {
    if (JSON.stringify(shape) !== JSON.stringify(context.namedShapes.get(name))) {
      throw new Error(
        `${describeLocation(propsLocation)}: the state keys use another named shape "${name}" ` +
          'than the props.',
      );
    }
  }
}

/** The event names that the schema of a widget type accepts in `on`, in the order of the file. */
function acceptedEventNames(
  properties: JsonObject,
  location: SchemaLocation,
  documents: SchemaDocuments,
): string[] {
  let on: unknown = properties['on'];
  let onLocation = childLocation(location, 'on');
  if (on === undefined) {
    return [];
  }
  const followedTargets = new Set<string>();
  while (isJsonObject(on) && typeof on['$ref'] === 'string') {
    const target = resolveReference(on['$ref'], onLocation, documents);
    if (followedTargets.has(describeLocation(target))) {
      throw new Error(
        `${describeLocation(onLocation)}: the "$ref" of \`on\` leads back to itself.`,
      );
    }
    followedTargets.add(describeLocation(target));
    on = target.node;
    onLocation = target;
  }
  const onObject = objectAt(on, onLocation, '`on`');
  const eventSchemas = objectAt(
    onObject['properties'],
    childLocation(onLocation, 'properties'),
    'the "properties" of `on`',
  );
  return Object.keys(eventSchemas);
}

/** What the generator reads for one widget type. */
export type CatalogEntryInput = {
  readonly widgetType: string;
  /** The kind of the widget list that holds the type. */
  readonly kind: AppWidgetKind;
  /** The schema file of the type. */
  readonly document: SchemaDocument;
  /** The schema files of the run, for each `$ref`. */
  readonly documents: SchemaDocuments;
  readonly eventTables: EventTables;
  /** Receives the `$defs` name of the source of each generated shape. */
  readonly sourceNames: WeakMap<AppPropShape, string>;
};

/**
 * Builds the catalog entry of one widget type from its schema file.
 *
 * @param input - The widget type, its kind, its schema file and the tables of the events.
 * @returns The entry, with the keys `kind`, `events`, `props`, `required`, `dependentRequired`
 * and `$defs`, in this order. A key with no content is left out.
 */
export function buildCatalogEntry(input: CatalogEntryInput): AppCatalogEntry {
  const { widgetType, kind, document, documents } = input;
  const root: SchemaLocation = { document, pointer: '' };
  checkTopLevel(document.content, root);
  checkAllOf(document.content, root, documents, new Set());
  const propertiesLocation = childLocation(root, 'properties');
  const properties = objectAt(document.content['properties'], propertiesLocation, '"properties"');
  if (constantOf(properties, 'kind') !== kind) {
    throw new Error(
      `${describeLocation(root)}: "properties.kind.const" is ` +
        `${JSON.stringify(constantOf(properties, 'kind'))}, but "${widgetType}" is in the list of ` +
        `the kind "${kind}".`,
    );
  }
  if (constantOf(properties, 'type') !== widgetType) {
    throw new Error(
      `${describeLocation(root)}: "properties.type.const" is ` +
        `${JSON.stringify(constantOf(properties, 'type'))}, not "${widgetType}".`,
    );
  }

  const propsLocation = childLocation(propertiesLocation, 'props');
  const propsObject = readPropsObject(
    objectAt(properties['props'], propsLocation, 'the props object'),
    propsLocation,
  );
  checkRequiredPropsObject(document.content, root, propsObject);
  const propSchemas = propSchemasOf(propsObject, false);
  const stateSchemas = propSchemasOf(propsObject, true);

  const context: ShapeContext = {
    documents,
    recursiveTargets: findRecursiveTargets(
      [...propSchemas, ...stateSchemas].map(([, schema, location]) => [schema, location] as const),
      documents,
    ),
    namedShapes: new Map(),
    namedShapeTargets: new Map(),
    sourceNames: input.sourceNames,
  };
  const props: Record<string, AppPropShape> = {};
  for (const [name, schema, location] of propSchemas) {
    props[name] = convertPropSchema(schema, location, context);
  }
  checkStateSchemas(stateSchemas, props, propsLocation, context);

  const { required, dependentRequired } = propsObject;
  const acceptedNames = acceptedEventNames(properties, propertiesLocation, documents);
  const events = eventsOfWidgetType(widgetType, kind, acceptedNames, input.eventTables);
  return {
    kind,
    events,
    props,
    ...(required.length > 0 ? { required } : {}),
    ...(Object.keys(dependentRequired).length > 0 ? { dependentRequired } : {}),
    ...(context.namedShapes.size > 0 ? { $defs: Object.fromEntries(context.namedShapes) } : {}),
  };
}

/** What the generator reads for a catalog. */
export type CatalogInput = {
  /** The widget types of each kind. The catalog keeps their order. */
  readonly widgetLists: readonly WidgetList[];
  /** The schema files of the run. */
  readonly documents: SchemaDocuments;
  /** The folder of the component schemas, as the paths of `documents` write it. */
  readonly componentSchemasFolder: string;
  readonly eventTables: EventTables;
};

/**
 * Builds the catalog of a widget set from the schema files of its widgets. The schema file of a
 * type is `<type in lower case>.schema.json` in the folder of the component schemas.
 *
 * @param input - The widget lists, the schema files and the tables of the events.
 * @returns The catalog, and the `$defs` name of the source of each generated shape.
 * @example
 * const { catalog } = buildCatalog({
 *   widgetLists: [{ kind: 'display', types: ['badge'] }],
 *   documents: readSchemaDocuments(repositoryRoot, 'libs/gui/schemas/src/lib'),
 *   componentSchemasFolder: 'libs/gui/schemas/src/lib/components',
 *   eventTables: guiEventTables,
 * });
 */
export function buildCatalog(input: CatalogInput): BuiltCatalog {
  const { widgetLists, documents, componentSchemasFolder, eventTables } = input;
  checkTypesThatSendAnEvent(
    widgetLists.flatMap((list) => list.types),
    eventTables,
  );
  const sourceNames = new WeakMap<AppPropShape, string>();
  const catalog: Record<string, AppCatalogEntry> = {};
  for (const { kind, types } of widgetLists) {
    for (const widgetType of types) {
      if (Object.hasOwn(catalog, widgetType)) {
        throw new Error(`The widget type "${widgetType}" is in more than one widget list.`);
      }
      const file = `${componentSchemasFolder}/${widgetType.toLowerCase()}.schema.json`;
      const document = documents.byFile.get(file);
      if (document === undefined) {
        throw new Error(
          `The schema file ${file} of the widget type "${widgetType}" does not exist.`,
        );
      }
      catalog[widgetType] = buildCatalogEntry({
        widgetType,
        kind,
        document,
        documents,
        eventTables,
        sourceNames,
      });
    }
  }
  return { catalog, sourceNames };
}
