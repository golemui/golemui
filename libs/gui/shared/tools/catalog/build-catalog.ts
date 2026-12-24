import { isDeepStrictEqual } from 'node:util';
import type { AppCatalogEntry, AppPropShape, AppWidgetKind } from '@golemui/apps';
import {
  addressMarkOf,
  type AddressTables,
  checkPropsWithAnAddress,
  checkTypesWithAnAddress,
} from './address-props';
import { checkDateTimeTypes, type DateTimeTable, dateTimeOf } from './date-time-inputs';
import {
  annotationKeywords,
  asAddress,
  checkedCount,
  checkObjectLiteralKey,
  checkReferenceIsAlone,
  convertDefaultValueSchema,
  convertPropSchema,
  findAddressWord,
  findAddressWordPlace,
  findRecursiveTargets,
  haveTheSameRules,
  isReferenceToAnyWidget,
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
import { checkSensitiveTypes, sensitiveOf } from './sensitive-inputs';
import {
  checkEventsAreInATable,
  checkTypesThatSendAnEvent,
  type EventTables,
  eventsOfWidgetType,
} from './widget-events';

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

/** The keywords that the object `on` of a widget schema can have. */
const onKeywords: ReadonlySet<string> = new Set([
  ...annotationKeywords,
  'type',
  'properties',
  'patternProperties',
  'additionalProperties',
]);

/** The schema of an event in `on`, without its annotations: the name of a handler. */
const expectedEventSchema: JsonObject = { type: 'string' };

/**
 * The keywords that `children` of a layout schema can have. `prefixItems` is not in the list,
 * because the catalog cannot express a rule for one child.
 */
const childrenKeywords: ReadonlySet<string> = new Set([
  ...annotationKeywords,
  'type',
  'items',
  'minItems',
  'maxItems',
]);

/**
 * The one `prefixItems` that the generator leaves out: the first child of a `sidebar` is no
 * `sidebar`. The catalog cannot express it, so a validator that reads only the catalog accepts such
 * a child. The content is here so that a change of the rule stops the generator.
 */
const knownPrefixItems = {
  widgetType: 'sidebar',
  rules: [{ not: { properties: { type: { const: 'sidebar' } }, required: ['type'] } }],
};

/**
 * The keys of a widget that a catalog entry describes: its props, its events, the first value of
 * an input and the children of a layout.
 */
const describedKeys = ['props', 'on', 'defaultValue', 'children'];

/**
 * The keywords that the generator reads at the top level of a widget schema. Another keyword can
 * set a rule on a key of `describedKeys` that the catalog cannot express.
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
 * Another keyword can set a rule on a key of `describedKeys` that the catalog cannot express.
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

/** Stops at a keyword of a node that is not in the list of keywords that the generator reads. */
function checkKeywords(
  node: JsonObject,
  location: SchemaLocation,
  knownKeywords: ReadonlySet<string>,
  nameOfThePlace: string,
): void {
  for (const keyword of Object.keys(node)) {
    if (!knownKeywords.has(keyword)) {
      throw new Error(
        `${describeLocation(childLocation(location, keyword))}: the keyword "${keyword}" can set ` +
          `a rule that the catalog cannot express. ${nameOfThePlace} can only have the keywords ` +
          `${[...knownKeywords].join(', ')}.`,
      );
    }
  }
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
  checkKeywords(node, location, knownKeywords, nameOfThePlace);
  if (node['type'] !== undefined && node['type'] !== 'object') {
    throw new Error(
      `${describeLocation(childLocation(location, 'type'))}: "type" is not "object", which the ` +
        'catalog cannot express.',
    );
  }
}

/**
 * True when a key of `patternProperties` can match a key that a catalog entry describes, or is no
 * regular expression.
 */
function canMatchADescribedKey(pattern: string): boolean {
  try {
    const expression = new RegExp(pattern, 'u');
    return describedKeys.some((key) => expression.test(key));
  } catch {
    return true;
  }
}

/**
 * Checks the keywords at the top level of a widget schema. `patternProperties` can only have
 * keys that match no key of `describedKeys`, such as the state keys of the keys beside `props`.
 * `unevaluatedProperties` must be `false`, because an open widget accepts an `on` that the
 * schema does not name. `required` cannot name `on` or `defaultValue`.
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
    if (canMatchADescribedKey(key)) {
      throw new Error(
        `${describeLocation(childLocation(patternPropertiesLocation, key))}: this key of ` +
          `"patternProperties" can match one of the keys "${describedKeys.join('", "')}", or is ` +
          'no regular expression, so it can set a rule that the catalog cannot express.',
      );
    }
  }
  if (content['unevaluatedProperties'] !== false) {
    throw new Error(
      `${describeLocation(childLocation(root, 'unevaluatedProperties'))}: ` +
        '"unevaluatedProperties" is not false, which the catalog cannot express.',
    );
  }
  const required = content['required'];
  if (Array.isArray(required) && required.includes('on')) {
    throw new Error(
      `${describeLocation(childLocation(root, 'required'))}: "required" names "on". The catalog ` +
        'cannot express an event that a widget must have.',
    );
  }
  if (Array.isArray(required) && required.includes('defaultValue')) {
    throw new Error(
      `${describeLocation(childLocation(root, 'required'))}: "required" names "defaultValue". The ` +
        'catalog cannot express a first value that an input must have.',
    );
  }
}

/**
 * Stops when the top-level `required` names `props` and no prop is required, and when a prop is
 * required and the top-level `required` does not name `props`. A required prop in the catalog
 * means that the props object must be there.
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
 * rule across keys, and no rule on a key of `describedKeys`.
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
  const required = targetNode['required'];
  for (const key of describedKeys) {
    if (isJsonObject(properties) && Object.hasOwn(properties, key)) {
      throw new Error(
        `${describeLocation(childLocation(target, 'properties', key))}: a schema behind ` +
          `"allOf" has a rule on "${key}", which the catalog does not read.`,
      );
    }
    if (Array.isArray(required) && required.includes(key)) {
      throw new Error(
        `${describeLocation(childLocation(target, 'required'))}: a schema behind "allOf" ` +
          `requires "${key}", which the catalog does not read.`,
      );
    }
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

function propSchemasOf(propsObject: PropsObject): PropSchema[] {
  return Object.entries(propsObject.properties).map(
    ([name, schema]): PropSchema => [
      name,
      schema,
      childLocation(propsObject.location, 'properties', name),
    ],
  );
}

/**
 * Stops when the schema of the state key of a prop is not the schema of the prop. The catalog has
 * one shape for both, and the shape does not show each difference, such as a missing branch for a
 * `{{ }}` text. The annotations at the top of the two schemas can differ.
 */
function checkStateSchemas(propsObject: PropsObject): void {
  for (const [name, schema] of Object.entries(propsObject.properties)) {
    const key = stateKeyPattern(name);
    if (!haveTheSameRules(propsObject.patternProperties[key], schema)) {
      throw new Error(
        `${describeLocation(childLocation(propsObject.location, 'patternProperties', key))}: the ` +
          `state key of the prop "${name}" has another schema than the prop.`,
      );
    }
  }
}

/**
 * Stops when `on` has a rule that the list of its event names does not show: another keyword, an
 * event that `properties` does not name, or an event whose value is not a text.
 */
function checkOnObject(
  onObject: JsonObject,
  location: SchemaLocation,
  eventSchemas: JsonObject,
): void {
  checkKnownKeywords(onObject, location, onKeywords, 'The object `on`');
  if (onObject['additionalProperties'] !== false) {
    throw new Error(
      `${describeLocation(location)}: "additionalProperties" of \`on\` is not false, so \`on\` ` +
        'accepts an event that "properties" does not name.',
    );
  }
  const stateSchemas = objectAt(
    onObject['patternProperties'] ?? {},
    childLocation(location, 'patternProperties'),
    'the "patternProperties" of `on`',
  );
  const stateKeys = Object.keys(eventSchemas).map(stateKeyPattern);
  for (const key of Object.keys(stateSchemas)) {
    if (!stateKeys.includes(key)) {
      throw new Error(
        `${describeLocation(childLocation(location, 'patternProperties', key))}: this key of ` +
          '"patternProperties" of `on` is not the state key of an event.',
      );
    }
  }
  const schemasByKeyword = { properties: eventSchemas, patternProperties: stateSchemas };
  for (const [keyword, schemas] of Object.entries(schemasByKeyword)) {
    for (const [key, schema] of Object.entries(schemas)) {
      if (!haveTheSameRules(schema, expectedEventSchema)) {
        throw new Error(
          `${describeLocation(childLocation(location, keyword, key))}: the schema of an event of ` +
            '`on` is not a text with no other rule, which the catalog cannot express.',
        );
      }
    }
  }
}

/** The events that the schema of a widget type accepts in `on`. */
type AcceptedEvents = {
  /** The event names of `properties` of `on`, in the order of the file. */
  readonly names: readonly string[];
  /** The keys of `patternProperties` of `on`. */
  readonly stateKeys: readonly string[];
  /** The place of the object `on`, after each `$ref`. */
  readonly location: SchemaLocation;
};

/** Reads the events that the schema of a widget type accepts in `on`. */
function readAcceptedEvents(
  properties: JsonObject,
  location: SchemaLocation,
  documents: SchemaDocuments,
): AcceptedEvents {
  let on: unknown = properties['on'];
  let onLocation = childLocation(location, 'on');
  if (on === undefined) {
    return { names: [], stateKeys: [], location: onLocation };
  }
  const followedTargets = new Set<string>();
  while (isJsonObject(on) && typeof on['$ref'] === 'string') {
    checkReferenceIsAlone(on, onLocation);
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
  checkOnObject(onObject, onLocation, eventSchemas);
  // `checkOnObject` stopped at a `patternProperties` that is no object.
  const stateSchemas = isJsonObject(onObject['patternProperties'])
    ? onObject['patternProperties']
    : {};
  return {
    names: Object.keys(eventSchemas),
    stateKeys: Object.keys(stateSchemas),
    location: onLocation,
  };
}

/**
 * Stops when `on` has no state key for an event of the entry. A catalog entry allows each of its
 * events also with a state suffix, such as `click.busy`, so the schema must accept that key too.
 * `checkOnObject` stops at an event or a state key that is not a text with no other rule, so a
 * state key that is there has the schema of its event.
 */
function checkStateKeysOfEvents(
  acceptedEvents: AcceptedEvents,
  events: readonly string[],
  widgetType: string,
): void {
  for (const eventName of events) {
    if (!acceptedEvents.stateKeys.includes(stateKeyPattern(eventName))) {
      throw new Error(
        `${describeLocation(acceptedEvents.location)}: "patternProperties" of \`on\` has no ` +
          `state key for the event "${eventName}" of the widget type "${widgetType}". The ` +
          'catalog cannot express an event with no state key, because each event of an entry ' +
          `is also valid with a state suffix ("${eventName}.<state>").`,
      );
    }
  }
}

/**
 * The schema of a key that each widget of one kind has and no other widget has: `defaultValue` of
 * an input and `children` of a layout. Stops when the schema file of that kind does not have the
 * key, and when the schema file of another kind has it.
 *
 * It is `undefined` for a widget of another kind.
 */
function schemaOfKeyOfOneKind(
  properties: JsonObject,
  location: SchemaLocation,
  key: 'defaultValue' | 'children',
  kindWithTheKey: AppWidgetKind,
  kind: AppWidgetKind,
): unknown {
  const schema = properties[key];
  const place = describeLocation(childLocation(location, key));
  if (kind === kindWithTheKey && schema === undefined) {
    throw new Error(
      `${place}: the schema file has no "${key}". Each widget of the kind "${kind}" has it, and ` +
        'the catalog entry reads it.',
    );
  }
  if (kind !== kindWithTheKey && schema !== undefined) {
    throw new Error(
      `${place}: a widget of the kind "${kind}" has "${key}". The catalog can only express it for ` +
        `the kind "${kindWithTheKey}".`,
    );
  }
  return schema;
}

/** The limits for the number of children, as the catalog entry has them. */
type ChildrenLimits = Pick<AppCatalogEntry, 'minChildren' | 'maxChildren'>;

/**
 * Stops at the `prefixItems` of the children of a layout, except at the one that
 * `knownPrefixItems` has.
 */
function checkPrefixItems(
  prefixItems: unknown,
  location: SchemaLocation,
  widgetType: string,
): void {
  const isKnown =
    widgetType === knownPrefixItems.widgetType &&
    isDeepStrictEqual(prefixItems, knownPrefixItems.rules);
  if (!isKnown) {
    throw new Error(
      `${describeLocation(location)}: "prefixItems" is a rule for single children, which the ` +
        'catalog cannot express. The generator leaves out only the rule that the first child of ' +
        `a "${knownPrefixItems.widgetType}" is no "sidebar".`,
    );
  }
}

/**
 * Reads the number of children that a layout accepts. Stops at another rule on the children, such
 * as a list of allowed widget types. The one exception is the rule of `knownPrefixItems`, which the
 * result leaves out with no message.
 */
function readChildrenLimits(
  schema: unknown,
  location: SchemaLocation,
  widgetType: string,
  documents: SchemaDocuments,
): ChildrenLimits {
  const { prefixItems, ...children } = objectAt(schema, location, '"children"');
  if (prefixItems !== undefined) {
    checkPrefixItems(prefixItems, childLocation(location, 'prefixItems'), widgetType);
  }
  checkKeywords(children, location, childrenKeywords, '`children` of a layout');
  if (children['type'] !== 'array') {
    throw new Error(
      `${describeLocation(childLocation(location, 'type'))}: the type of \`children\` is not ` +
        '"array".',
    );
  }
  const itemsLocation = childLocation(location, 'items');
  if (!isReferenceToAnyWidget(children['items'], itemsLocation, documents)) {
    throw new Error(
      `${describeLocation(itemsLocation)}: "items" of \`children\` is not the reference to any ` +
        'widget, so it can set a rule on a child that the catalog cannot express.',
    );
  }
  const limits: { -readonly [Key in keyof ChildrenLimits]: ChildrenLimits[Key] } = {};
  if (children['minItems'] !== undefined) {
    const minItems = checkedCount('minItems', children['minItems'], location);
    // A page body can have a layout with an empty list of children, so a 1 has no effect.
    if (minItems > 1) {
      limits.minChildren = minItems;
    }
  }
  if (children['maxItems'] !== undefined) {
    limits.maxChildren = checkedCount('maxItems', children['maxItems'], location);
  }
  return limits;
}

/**
 * Stops at a prop with a word of an address when no table of the addresses names the prop, because
 * the catalog would not mark the image address of a new widget. The search reads the name of the
 * prop and the names of the keys inside its schema, for the words of `findAddressWord`, and the
 * descriptions of its schema, for the words `URL` and `URI`. An address with none of these words
 * gets no message.
 */
function checkAddressIsInATable(
  widgetType: string,
  [propName, schema, location]: PropSchema,
  documents: SchemaDocuments,
  tables: AddressTables,
): void {
  if (addressMarkOf(tables, widgetType, propName) !== undefined) {
    return;
  }
  const placeInTheSchema = findAddressWordPlace(schema, location, documents);
  const wordOfTheName = findAddressWord(propName);
  const place =
    placeInTheSchema ??
    (wordOfTheName === undefined
      ? undefined
      : { location, holder: 'the name of', word: wordOfTheName });
  if (place !== undefined) {
    throw new Error(
      `${describeLocation(place.location)}: ${place.holder} the prop "${propName}" of the widget ` +
        `type "${widgetType}" has the word "${place.word}", but no table of the addresses names the ` +
        'prop. Add the prop to one of the tables in tools/catalog/address-props.ts: "images" for ' +
        'the address of an image, "links" for an address that a click opens, and "others".',
    );
  }
}

/**
 * Stops at a `defaultValue` whose schema has a word of an address, with the same search as for the
 * schema of a prop. No table can name a first value, so the catalog would not mark it.
 */
function checkFirstValueIsNoAddress(
  widgetType: string,
  schema: unknown,
  location: SchemaLocation,
  documents: SchemaDocuments,
): void {
  const place = findAddressWordPlace(schema, location, documents);
  if (place !== undefined) {
    throw new Error(
      `${describeLocation(place.location)}: ${place.holder} "defaultValue" of the widget type ` +
        `"${widgetType}" has the word "${place.word}". The tables of the addresses in ` +
        'tools/catalog/address-props.ts name props only, so a first value that is an address needs ' +
        'a change of the generator.',
    );
  }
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
  readonly addressTables: AddressTables;
  /** The inputs whose value is a date with a time. */
  readonly dateTimeTable: DateTimeTable;
  /** The inputs whose value is secret. */
  readonly sensitiveTypes: readonly string[];
  /** Receives the `$defs` name of the source of each generated shape. */
  readonly sourceNames: WeakMap<AppPropShape, string>;
};

/**
 * Builds the catalog entry of one widget type from its schema file.
 *
 * @param input - The widget type, its kind, its schema file, the tables of the events, of the
 * addresses and of the date-time inputs, and the list of the secret inputs.
 * @returns The entry, with the keys `kind`, `events`, `props`, `required`, `dependentRequired`,
 * `defaultValue`, `dateTime`, `sensitive`, `minChildren`, `maxChildren` and `$defs`, in this order.
 * An entry has a key after `props` only with content.
 */
export function buildCatalogEntry(input: CatalogEntryInput): AppCatalogEntry {
  const { widgetType, kind, document, documents, addressTables, dateTimeTable } = input;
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
  checkStateSchemas(propsObject);
  const propSchemas = propSchemasOf(propsObject);
  checkPropsWithAnAddress(
    widgetType,
    Object.keys(propsObject.properties),
    addressTables,
    childLocation(propsObject.location, 'properties'),
  );

  const defaultValueLocation = childLocation(propertiesLocation, 'defaultValue');
  const defaultValueSchema = schemaOfKeyOfOneKind(
    properties,
    propertiesLocation,
    'defaultValue',
    'input',
    kind,
  );
  const childrenSchema = schemaOfKeyOfOneKind(
    properties,
    propertiesLocation,
    'children',
    'layout',
    kind,
  );

  const context: ShapeContext = {
    documents,
    recursiveTargets: findRecursiveTargets(
      [
        ...propSchemas.map(([, schema, location]) => [schema, location] as const),
        [defaultValueSchema, defaultValueLocation],
      ],
      documents,
    ),
    namedShapes: new Map(),
    namedShapeTargets: new Map(),
    sourceNames: input.sourceNames,
  };
  const props: Record<string, AppPropShape> = {};
  for (const propSchema of propSchemas) {
    const [name, schema, location] = propSchema;
    const shape = convertPropSchema(schema, location, context);
    checkAddressIsInATable(widgetType, propSchema, documents, addressTables);
    const format = addressMarkOf(addressTables, widgetType, name)?.format;
    props[name] =
      format === undefined ? shape : asAddress(shape, format, location, context.sourceNames);
  }
  // The conversion can add a named shape, so it is before the read of `namedShapes`.
  const defaultValue =
    defaultValueSchema === undefined
      ? undefined
      : convertDefaultValueSchema(defaultValueSchema, defaultValueLocation, context);
  checkFirstValueIsNoAddress(widgetType, defaultValueSchema, defaultValueLocation, documents);
  const childrenLimits =
    childrenSchema === undefined
      ? {}
      : readChildrenLimits(
          childrenSchema,
          childLocation(propertiesLocation, 'children'),
          widgetType,
          documents,
        );

  const { required, dependentRequired } = propsObject;
  const acceptedEvents = readAcceptedEvents(properties, propertiesLocation, documents);
  const onPlace = describeLocation(childLocation(propertiesLocation, 'on'));
  checkEventsAreInATable(acceptedEvents.names, input.eventTables, onPlace);
  const events = eventsOfWidgetType(widgetType, kind, acceptedEvents.names, input.eventTables);
  checkStateKeysOfEvents(acceptedEvents, events, widgetType);
  return {
    kind,
    events,
    props,
    ...(required.length > 0 ? { required } : {}),
    ...(Object.keys(dependentRequired).length > 0 ? { dependentRequired } : {}),
    ...(defaultValue === undefined ? {} : { defaultValue }),
    ...dateTimeOf(widgetType, dateTimeTable),
    ...sensitiveOf(widgetType, input.sensitiveTypes),
    ...childrenLimits,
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
  readonly addressTables: AddressTables;
  /** The inputs whose value is a date with a time. */
  readonly dateTimeTable: DateTimeTable;
  /** The inputs whose value is secret. */
  readonly sensitiveTypes: readonly string[];
};

/**
 * Builds the catalog of a widget set from the schema files of its widgets. The schema file of a
 * type is `<type in lower case>.schema.json` in the folder of the component schemas.
 *
 * @param input - The widget lists, the schema files, and the tables of the events and of the
 * addresses.
 * @returns The catalog, and the `$defs` name of the source of each generated shape.
 * @example
 * const { catalog } = buildCatalog({
 *   widgetLists: [{ kind: 'input', types: ['dropdown', 'multiDropdown'] }],
 *   documents: readSchemaDocuments(repositoryRoot, 'libs/gui/schemas/src/lib'),
 *   componentSchemasFolder: 'libs/gui/schemas/src/lib/components',
 *   eventTables: guiEventTables,
 *   // A table names only widget types of the lists. These two types have no address.
 *   addressTables: { images: {}, links: {}, others: {} },
 *   dateTimeTable: {},
 *   sensitiveTypes: [],
 * });
 */
export function buildCatalog(input: CatalogInput): BuiltCatalog {
  const { widgetLists, documents, componentSchemasFolder, eventTables, addressTables } = input;
  const { dateTimeTable, sensitiveTypes } = input;
  const widgetTypes = widgetLists.flatMap((list) => list.types);
  checkTypesThatSendAnEvent(widgetTypes, eventTables);
  checkTypesWithAnAddress(widgetTypes, addressTables);
  checkDateTimeTypes(widgetLists, dateTimeTable);
  checkSensitiveTypes(widgetLists, sensitiveTypes);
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
        addressTables,
        dateTimeTable,
        sensitiveTypes,
        sourceNames,
      });
    }
  }
  return { catalog, sourceNames };
}
