import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AppCatalog, AppCatalogEntry, AppIssue, AppPropShape } from '@golemui/apps';
import { validatePageBody } from '@golemui/apps/validator';
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020';
import { beforeAll, describe, expect, it } from 'vitest';
import { actionWidgets, displayWidgets, inputWidgets, layoutWidgets } from '../widgets';
import { guiCatalog } from './gui-catalog.generated';

type JsonObject = { [key: string]: unknown };
type NamedShapes = { readonly [name: string]: AppPropShape };

type WidgetSchema = {
  $id: string;
  properties: {
    defaultValue?: unknown;
    props: { properties: JsonObject; dependentRequired?: { [prop: string]: string[] } };
  };
};

/** The result of the comparison of one prop. */
type PropComparison = {
  readonly name: string;
  readonly shapeIsEmpty: boolean;
  readonly sampleCount: number;
  readonly acceptedByBoth: number;
  readonly rejectedByBoth: number;
  readonly differences: readonly string[];
  /** The keys of the prop, its state key included, whose schema rejects a `{{ }}` text. */
  readonly keysThatRejectOneTemplate: readonly string[];
};

/** The result of the comparison of one part of a widget type, such as its props object. */
type WidgetPartComparison = {
  readonly widgetType: string;
  readonly acceptedByBoth: number;
  readonly rejectedByBoth: number;
  readonly differences: readonly string[];
};

/** The samples of one prop, and Ajv on the shape of the prop in the catalog. */
type PropSamples = {
  readonly widgetType: string;
  readonly propName: string;
  readonly shapeIsEmpty: boolean;
  readonly samples: readonly unknown[];
  readonly catalog: ValidateFunction;
};

/** The result of the comparison of `validatePageBody` with Ajv for one key of a prop. */
type ValidatorComparison = {
  /** The widget type and the key, such as `image.src` or `image.src.compact`. */
  readonly name: string;
  readonly inAState: boolean;
  readonly shapeIsEmpty: boolean;
  readonly sampleCount: number;
  readonly acceptedByBoth: number;
  readonly rejectedByBoth: number;
  readonly differences: readonly string[];
  /**
   * The issues of the same calls that are not at the key or below it, each one time. A missing
   * prop that the entry needs is not in the list.
   */
  readonly otherIssues: readonly string[];
  /** The issues at the key or below it for a text that is exactly one `{{ }}`. */
  readonly oneTemplateIssues: readonly string[];
};

/** The samples of the first value of one input, and Ajv on its schema in the schema file. */
type FirstValueSamples = {
  readonly widgetType: string;
  readonly samples: readonly unknown[];
  readonly source: ValidateFunction;
};

/** The result of the comparison of `validatePageBody` with a schema file for one widget type. */
type ValidatorPartComparison = WidgetPartComparison & {
  /** The issues of the same calls that another rule reports. */
  readonly otherIssues: readonly string[];
};

// The schema files of the widgets are in another package, so this spec reads them by path.
const schemasFolder = join(__dirname, '../../../../schemas/src/lib');
const componentSchemasFolder = join(schemasFolder, 'components');

const widgetTypes: string[] = [
  ...inputWidgets,
  ...layoutWidgets,
  ...displayWidgets,
  ...actionWidgets,
];

/** A named shape that contains itself gives samples down to this depth. */
const deepestNamedShape = 2;

/**
 * A text that is exactly one `{{ }}`. The catalog has no branch for it, so the results differ for
 * each prop that does not accept every text. No sample is such a text.
 */
const oneTemplatePattern = /^\{\{(?:[^}]|\}[^}])*\}\}$/;

/**
 * Texts that are exactly one `{{ }}`: a short one and a long one too, because a limit for the
 * length of a text can reject only some of them. Each one holds an expression that a form
 * accepts, so the long one is below the 400 characters of one expression.
 */
const oneTemplateTexts = ['{{1}}', '{{ $form.value }}', `{{ '${'x'.repeat(390)}' }}`];

/**
 * A row template of a repeater that the schema files accept. The path of its input is below
 * the rows of the repeater of a sample, which has the path `value`.
 */
const sampleWidget = {
  kind: 'layout',
  type: 'grid',
  children: [{ kind: 'input', type: 'textinput', path: 'value.items.name' }],
};

/** The props that hold a widget. The catalog only says that the value is an object. */
const propsThatHoldAWidget = ['repeater.template'];

/** The state of the page body for a key with a state suffix, such as `src.compact`. */
const suffixState = 'compact';
const pageStates = { [suffixState]: 'true' };

/** Values that each prop gets, beside the samples of its shape. */
const generalValues: unknown[] = [
  null,
  true,
  false,
  0,
  1,
  -1,
  2.5,
  '',
  'text',
  'two words',
  'x {{ $form.value }}',
  [],
  ['text'],
  [1, 2],
  {},
  { key: 'value' },
  { label: 'text', value: 'text' },
];

/** Values of each JSON type, with both booleans, an integer and a number with a fraction. */
const valuesOfEachJsonType: unknown[] = ['text', 2.5, 2, true, false, null, [], {}];

/** The codes of the issues of a value that does not fit its shape. */
const shapeIssueCodes = ['INVALID_TYPE', 'INVALID_VALUE', 'MISSING_KEY', 'UNKNOWN_KEY'];

/** The numbers of children that the comparison of a layout tries. */
const childrenCounts = [0, 1, 2, 3, 4, 5];

/**
 * Texts for each `pattern`: times and dates in the right form and in a wrong form, and a code that
 * has only digits.
 */
const patternTexts = [
  '09:30',
  '9:30',
  '23:59',
  '24:00',
  '09:30:15',
  '09:30:60',
  '2026-12-24',
  '24/12/2026',
  '2026-1-24',
  '2026-12-24T09:30',
  '123456',
];

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function schemaFilesBelow(folder: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(folder).sort()) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      found.push(...schemaFilesBelow(path));
    } else if (name.endsWith('.schema.json')) {
      found.push(path);
    }
  }
  return found;
}

function widgetSchemaOf(widgetType: string): WidgetSchema {
  return readJson(
    join(componentSchemasFolder, `${widgetType.toLowerCase()}.schema.json`),
  ) as WidgetSchema;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOfLength(length: number): string {
  return 'abcdefghij'.repeat(Math.ceil(length / 10)).slice(0, length);
}

function aroundLimit(limit: number | undefined): number[] {
  return limit === undefined ? [] : [limit - 1, limit, limit + 1];
}

function namedShapeOf(reference: string, namedShapes: NamedShapes): AppPropShape {
  const shape = namedShapes[reference.replace('#/$defs/', '')];
  if (shape === undefined) {
    throw new Error(`The entry has no named shape for ${reference}.`);
  }
  return shape;
}

/** The JSON type of the values of a shape with no `type`, from its keywords. */
function typeFromKeywords(shape: AppPropShape): string | undefined {
  if (shape.properties !== undefined || shape.required !== undefined) {
    return 'object';
  }
  if (shape.items !== undefined || shape.minItems !== undefined) {
    return 'array';
  }
  if (shape.pattern !== undefined || shape.minLength !== undefined) {
    return 'string';
  }
  if (shape.minimum !== undefined || shape.exclusiveMinimum !== undefined) {
    return 'number';
  }
  return undefined;
}

function validText(shape: AppPropShape): string | undefined {
  if (shape.pattern !== undefined) {
    const pattern = new RegExp(shape.pattern, 'u');
    return patternTexts.find((text) => pattern.test(text));
  }
  return textOfLength(Math.min(shape.minLength ?? 4, shape.maxLength ?? Infinity));
}

function validNumber(shape: AppPropShape): number {
  const fromExclusiveMinimum =
    shape.exclusiveMinimum === undefined ? undefined : shape.exclusiveMinimum + 1;
  const fromExclusiveMaximum =
    shape.exclusiveMaximum === undefined ? undefined : shape.exclusiveMaximum - 1;
  const value = shape.minimum ?? fromExclusiveMinimum ?? shape.maximum ?? fromExclusiveMaximum ?? 1;
  return shape.maximum !== undefined && value > shape.maximum ? shape.maximum : value;
}

function validList(shape: AppPropShape, namedShapes: NamedShapes, depth: number): unknown {
  const item = shape.items === undefined ? 'text' : validValueOf(shape.items, namedShapes, depth);
  if (item === undefined) {
    return (shape.minItems ?? 0) === 0 ? [] : undefined;
  }
  const count = Math.min(Math.max(shape.minItems ?? 1, 1), shape.maxItems ?? Infinity);
  return Array.from({ length: count }, () => item);
}

/** A value for a key that `properties` does not name, or `undefined` when no such key fits. */
function otherKeyValue(shape: AppPropShape, namedShapes: NamedShapes, depth: number): unknown {
  if (shape.additionalProperties === false) {
    return undefined;
  }
  if (typeof shape.additionalProperties === 'object') {
    return validValueOf(shape.additionalProperties, namedShapes, depth);
  }
  return 'text';
}

function validObject(shape: AppPropShape, namedShapes: NamedShapes, depth: number): unknown {
  const value: JsonObject = {};
  for (const [key, child] of Object.entries(shape.properties ?? {})) {
    const childValue = validValueOf(child, namedShapes, depth);
    if (childValue !== undefined) {
      value[key] = childValue;
    } else if (shape.required?.includes(key)) {
      return undefined;
    }
  }
  const extraValue = otherKeyValue(shape, namedShapes, depth);
  for (const key of shape.required ?? []) {
    if (!(key in value) && extraValue !== undefined) {
      value[key] = extraValue;
    }
  }
  for (let number = 1; Object.keys(value).length < (shape.minProperties ?? 0); number++) {
    if (extraValue === undefined) {
      return undefined;
    }
    value[`extraKey${number}`] = extraValue;
  }
  return value;
}

/** A value that the shape should accept, or `undefined` when the sample builder finds none. */
function validValueOf(shape: AppPropShape, namedShapes: NamedShapes, depth: number): unknown {
  if (shape.$ref !== undefined) {
    if (depth >= deepestNamedShape) {
      return undefined;
    }
    return validValueOf(namedShapeOf(shape.$ref, namedShapes), namedShapes, depth + 1);
  }
  if (shape.const !== undefined) {
    return shape.const;
  }
  if (shape.enum !== undefined) {
    return shape.enum[0];
  }
  if (shape.anyOf !== undefined) {
    for (const member of shape.anyOf) {
      const value = validValueOf(member, namedShapes, depth);
      if (value !== undefined) {
        return value;
      }
    }
    return undefined;
  }
  const type = (Array.isArray(shape.type) ? shape.type[0] : shape.type) ?? typeFromKeywords(shape);
  switch (type) {
    case 'string':
      return validText(shape);
    case 'number':
    case 'integer':
      return validNumber(shape);
    case 'boolean':
      return true;
    case 'null':
      return null;
    case 'array':
      return validList(shape, namedShapes, depth);
    case 'object':
      return validObject(shape, namedShapes, depth);
    default:
      return 'text';
  }
}

/**
 * A value that a list of allowed values does not have: a number for numbers, the other boolean for
 * one boolean, and a text for other lists.
 */
function otherValueThan(values: readonly unknown[]): unknown {
  if (values.every((value) => typeof value === 'number')) {
    return Math.max(...(values as number[])) + 1;
  }
  if (values.length === 1 && typeof values[0] === 'boolean') {
    return !values[0];
  }
  return 'another value';
}

function textSamples(shape: AppPropShape): unknown[] {
  const lengths = [...aroundLimit(shape.minLength), ...aroundLimit(shape.maxLength)];
  const texts = lengths.filter((length) => length >= 0).map(textOfLength);
  return shape.pattern === undefined ? texts : [...texts, ...patternTexts];
}

function numberSamples(shape: AppPropShape): unknown[] {
  return [
    ...aroundLimit(shape.minimum),
    ...aroundLimit(shape.maximum),
    ...aroundLimit(shape.exclusiveMinimum),
    ...aroundLimit(shape.exclusiveMaximum),
  ];
}

function listSamples(shape: AppPropShape, namedShapes: NamedShapes, depth: number): unknown[] {
  const hasListKeywords =
    shape.items !== undefined || shape.minItems !== undefined || shape.maxItems !== undefined;
  if (!hasListKeywords) {
    return [];
  }
  const samples: unknown[] = [[]];
  const validItem =
    shape.items === undefined ? 'text' : validValueOf(shape.items, namedShapes, depth);
  if (shape.items !== undefined) {
    samples.push(...samplesOf(shape.items, namedShapes, depth).map((item) => [item]));
  }
  if (validItem !== undefined) {
    const counts = [...aroundLimit(shape.minItems), ...aroundLimit(shape.maxItems)];
    for (const count of counts.filter((value) => value >= 0)) {
      samples.push(Array.from({ length: count }, () => validItem));
    }
  }
  return samples;
}

function objectSamples(
  shape: AppPropShape,
  valid: unknown,
  namedShapes: NamedShapes,
  depth: number,
): unknown[] {
  const hasObjectKeywords =
    shape.properties !== undefined ||
    shape.required !== undefined ||
    shape.additionalProperties !== undefined ||
    shape.minProperties !== undefined ||
    shape.maxProperties !== undefined;
  if (!hasObjectKeywords) {
    return [];
  }
  const base = isJsonObject(valid) ? valid : {};
  const samples: unknown[] = [{}, { ...base, unknownKey: 'text' }];
  for (const key of shape.required ?? []) {
    const withoutKey = { ...base };
    delete withoutKey[key];
    samples.push(withoutKey);
  }
  for (const [key, child] of Object.entries(shape.properties ?? {})) {
    samples.push(
      ...samplesOf(child, namedShapes, depth).map((value) => ({ ...base, [key]: value })),
    );
  }
  if (typeof shape.additionalProperties === 'object') {
    const otherValues = samplesOf(shape.additionalProperties, namedShapes, depth);
    samples.push(...otherValues.map((value) => ({ ...base, otherKey: value })));
  }
  const extraValue = otherKeyValue(shape, namedShapes, depth) ?? 'text';
  const counts = [...aroundLimit(shape.minProperties), ...aroundLimit(shape.maxProperties)];
  for (const count of counts.filter((value) => value >= 0)) {
    const entries = Object.entries(base);
    for (let number = 1; entries.length < count; number++) {
      entries.push([`extraKey${number}`, extraValue]);
    }
    samples.push(Object.fromEntries(entries.slice(0, count)));
  }
  return samples;
}

/** Sample values for a shape: values that it should accept, and values that it should reject. */
function samplesOf(shape: AppPropShape, namedShapes: NamedShapes, depth: number): unknown[] {
  if (shape.$ref !== undefined) {
    if (depth >= deepestNamedShape) {
      return [];
    }
    return samplesOf(namedShapeOf(shape.$ref, namedShapes), namedShapes, depth + 1);
  }
  const valid = validValueOf(shape, namedShapes, depth);
  const samples: unknown[] = valid === undefined ? [] : [valid];
  if (shape.type !== undefined) {
    samples.push(...valuesOfEachJsonType);
  }
  if (shape.enum !== undefined) {
    samples.push(...shape.enum, otherValueThan(shape.enum));
  }
  if (shape.const !== undefined) {
    samples.push(shape.const, otherValueThan([shape.const]));
  }
  for (const member of shape.anyOf ?? []) {
    samples.push(...samplesOf(member, namedShapes, depth));
  }
  samples.push(
    ...textSamples(shape),
    ...numberSamples(shape),
    ...listSamples(shape, namedShapes, depth),
    ...objectSamples(shape, valid, namedShapes, depth),
  );
  return samples;
}

/**
 * The schema of a prop in the form that the sample builder reads: the target in place of each
 * `$ref`, and `anyOf` in place of `oneOf`. Samples from it show a rule that the catalog lost. A
 * `$ref` that leads back to itself stays after its last use, where the samples end.
 */
function schemaWithoutReferences(
  schema: unknown,
  schemaId: string,
  targetOf: (reference: string) => unknown,
  openReferences: readonly string[],
): AppPropShape {
  if (!isJsonObject(schema)) {
    return {};
  }
  if (typeof schema['$ref'] === 'string') {
    const reference = new URL(schema['$ref'], schemaId).href;
    const uses = openReferences.filter((open) => open === reference).length;
    if (uses >= deepestNamedShape) {
      return { $ref: '#/$defs/lastUse' };
    }
    const targetId = reference.slice(0, reference.indexOf('#'));
    const nowOpen = [...openReferences, reference];
    return schemaWithoutReferences(targetOf(reference), targetId, targetOf, nowOpen);
  }
  const inside = (child: unknown) =>
    schemaWithoutReferences(child, schemaId, targetOf, openReferences);
  const {
    oneOf,
    anyOf = oneOf,
    items,
    properties,
    additionalProperties,
    ...otherKeywords
  } = schema;
  const withoutReferences: JsonObject = { ...otherKeywords };
  if (Array.isArray(anyOf)) {
    withoutReferences['anyOf'] = anyOf.map(inside);
  }
  if (items !== undefined) {
    withoutReferences['items'] = inside(items);
  }
  if (isJsonObject(properties)) {
    const entries = Object.entries(properties).map(([key, child]) => [key, inside(child)]);
    withoutReferences['properties'] = Object.fromEntries(entries);
  }
  if (additionalProperties !== undefined) {
    withoutReferences['additionalProperties'] =
      additionalProperties === false ? false : inside(additionalProperties);
  }
  return withoutReferences as AppPropShape;
}

/** The samples without a repeated value and without a text that is exactly one `{{ }}`. */
function distinctSamples(samples: readonly unknown[]): unknown[] {
  const byText = new Map<string, unknown>();
  for (const sample of samples) {
    const isOneTemplate = typeof sample === 'string' && oneTemplatePattern.test(sample);
    if (!isOneTemplate) {
      byText.set(JSON.stringify(sample), sample);
    }
  }
  return [...byText.values()];
}

/** Every pattern of a shape, at every depth. */
function patternsOf(shape: AppPropShape, namedShapes: NamedShapes, seen: Set<string>): string[] {
  if (shape.$ref !== undefined) {
    if (seen.has(shape.$ref)) {
      return [];
    }
    seen.add(shape.$ref);
    return patternsOf(namedShapeOf(shape.$ref, namedShapes), namedShapes, seen);
  }
  const inside = [
    ...(shape.anyOf ?? []),
    ...Object.values(shape.properties ?? {}),
    ...(shape.items === undefined ? [] : [shape.items]),
    ...(typeof shape.additionalProperties === 'object' ? [shape.additionalProperties] : []),
  ];
  return [
    ...(shape.pattern === undefined ? [] : [shape.pattern]),
    ...inside.flatMap((child) => patternsOf(child, namedShapes, seen)),
  ];
}

function propPointer(propName: string): string {
  const escaped = propName.replaceAll('~', '~0').replaceAll('/', '~1');
  return `#/properties/props/properties/${encodeURIComponent(escaped)}`;
}

/** The place of the schema of a prop in a state, such as `label.compact`. */
function statePointer(propName: string): string {
  const escaped = propName.replaceAll('~', '~0').replaceAll('/', '~1');
  return `#/properties/props/patternProperties/${encodeURIComponent(`^${escaped}\\.[^.]+$`)}`;
}

function entryOf(widgetType: string, catalog: AppCatalog = guiCatalog): AppCatalogEntry {
  const entry = catalog[widgetType];
  if (entry === undefined) {
    throw new Error(`The catalog has no entry for the widget type "${widgetType}".`);
  }
  return entry;
}

/** A value that the shape of a prop accepts. A prop that holds a widget gets a sample widget. */
function validPropValue(widgetType: string, entry: AppCatalogEntry, propName: string): unknown {
  if (propsThatHoldAWidget.includes(`${widgetType}.${propName}`)) {
    return sampleWidget;
  }
  return validValueOf(entry.props?.[propName] ?? {}, entry.$defs ?? {}, 0);
}

/** The props that a widget of the type must have, each with a value that its shape accepts. */
function validRequiredProps(widgetType: string, entry: AppCatalogEntry): JsonObject {
  const requiredProps = entry.required ?? [];
  return Object.fromEntries(
    requiredProps.map((propName) => [propName, validPropValue(widgetType, entry, propName)]),
  );
}

/**
 * The keys of `dependentRequired` of a schema file with their lists. A key with an empty list
 * needs no prop, so the catalog leaves it out and this list does too.
 */
function neededPropsOfSchema(widgetType: string): [string, string[]][] {
  const rule = widgetSchemaOf(widgetType).properties.props.dependentRequired ?? {};
  return Object.entries(rule).filter(([, neededProps]) => neededProps.length > 0);
}

/**
 * Samples of a props object that follow and that break the rule of `dependentRequired`. The rules
 * come from the schema file and from the entry, so a rule that only one of them has gets samples.
 */
function dependentRequiredSamples(
  widgetType: string,
  entry: AppCatalogEntry,
  validProps: JsonObject,
): JsonObject[] {
  const rules = [
    ...neededPropsOfSchema(widgetType),
    ...Object.entries(entry.dependentRequired ?? {}),
  ];
  const samples: JsonObject[] = [];
  for (const [propName, neededProps] of rules) {
    const namedByTheRule = [propName, ...neededProps];
    const base = Object.fromEntries(
      Object.entries(validProps).filter(([name]) => !namedByTheRule.includes(name)),
    );
    const withProps = (names: readonly string[]): JsonObject => {
      const values = names.map((name) => [name, validPropValue(widgetType, entry, name)]);
      return { ...base, ...Object.fromEntries(values) };
    };
    samples.push(withProps([propName]), withProps(namedByTheRule), withProps(neededProps));
    for (const missingProp of neededProps) {
      samples.push(withProps(namedByTheRule.filter((name) => name !== missingProp)));
    }
  }
  return samples;
}

function countResults(
  samples: readonly unknown[],
  source: ValidateFunction,
  catalog: ValidateFunction,
  name: string,
) {
  let acceptedByBoth = 0;
  let rejectedByBoth = 0;
  const differences: string[] = [];
  for (const sample of samples) {
    const bySource = source(sample);
    const byCatalog = catalog(sample);
    if (bySource !== byCatalog) {
      differences.push(
        `${name}: the schema file gives ${bySource} and the catalog gives ${byCatalog} for ` +
          JSON.stringify(sample),
      );
    } else if (bySource) {
      acceptedByBoth += 1;
    } else {
      rejectedByBoth += 1;
    }
  }
  return { acceptedByBoth, rejectedByBoth, differences };
}

/** A key as one token of a JSON Pointer, with `~` and `/` escaped as RFC 6901 does. */
function pointerToken(key: string): string {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

/**
 * Checks a page body with one widget of the type, whose props have the key with the value. It
 * splits the issues into the issues at the key or below it, and the other issues.
 */
function validatorIssuesOf(
  widgetType: string,
  entry: AppCatalogEntry,
  key: string,
  value: unknown,
  inAState: boolean,
): { ofKey: AppIssue[]; others: AppIssue[] } {
  const widget = {
    kind: entry.kind,
    type: widgetType,
    // An input needs a path, and a layout needs children. A repeater needs a row template.
    ...(entry.kind === 'input' ? { path: 'value' } : {}),
    ...(entry.kind === 'layout' ? { children: [] } : {}),
    props: { ...(widgetType === 'repeater' ? { template: sampleWidget } : {}), [key]: value },
  };
  const pageBody = inAState ? { states: pageStates, body: [widget] } : { body: [widget] };
  const { issues } = validatePageBody(pageBody, { catalog: guiCatalog });
  const keyPointer = `/body/0/props/${pointerToken(key)}`;
  const isOfKey = (issue: AppIssue) =>
    issue.path === keyPointer || issue.path.startsWith(`${keyPointer}/`);
  return {
    ofKey: issues.filter(isOfKey),
    others: issues.filter((issue) => !isOfKey(issue)),
  };
}

function describeIssues(issues: readonly AppIssue[]): string {
  return issues.map((issue) => `${issue.code} at ${issue.path}: ${issue.message}`).join(' | ');
}

/**
 * Compares the result of `validatePageBody` for the key of a prop with the result of Ajv on the
 * shape of the prop, for each sample. A sample passes the validator when it gets no issue at the
 * key or below it.
 */
function compareWithValidator(propSamples: PropSamples, inAState: boolean): ValidatorComparison {
  const { widgetType, propName, shapeIsEmpty, samples, catalog } = propSamples;
  const entry = entryOf(widgetType);
  const key = inAState ? `${propName}.${suffixState}` : propName;
  const name = `${widgetType}.${key}`;
  let acceptedByBoth = 0;
  let rejectedByBoth = 0;
  const differences: string[] = [];
  // The call has only the one prop, so it can miss a prop that the entry needs.
  const neededProps = [
    ...(entry.required ?? []),
    ...Object.values(entry.dependentRequired ?? {}).flat(),
  ];
  const isMissingNeededProp = (issue: AppIssue) =>
    issue.code === 'MISSING_KEY' &&
    neededProps.some((neededProp) => issue.path === `/body/0/props/${pointerToken(neededProp)}`);
  const otherIssues = new Set<string>();
  for (const sample of samples) {
    const byCatalog = catalog(sample);
    const { ofKey, others } = validatorIssuesOf(widgetType, entry, key, sample, inAState);
    for (const issue of others.filter((other) => !isMissingNeededProp(other))) {
      otherIssues.add(`${name}: ${describeIssues([issue])}`);
    }
    const byValidator = ofKey.length === 0;
    if (byValidator !== byCatalog) {
      const issueWords = byValidator ? '' : ` with the issues ${describeIssues(ofKey)}`;
      differences.push(
        `${name}: Ajv on the catalog gives ${byCatalog} and the validator gives ${byValidator}` +
          `${issueWords} for ${JSON.stringify(sample)}`,
      );
    } else if (byCatalog) {
      acceptedByBoth += 1;
    } else {
      rejectedByBoth += 1;
    }
  }
  const oneTemplateIssues = oneTemplateTexts.flatMap((text) => {
    const { ofKey } = validatorIssuesOf(widgetType, entry, key, text, inAState);
    return ofKey.length === 0 ? [] : [`${name}: ${describeIssues(ofKey)}`];
  });
  return {
    name,
    inAState,
    shapeIsEmpty,
    sampleCount: samples.length,
    acceptedByBoth,
    rejectedByBoth,
    differences,
    otherIssues: [...otherIssues],
    oneTemplateIssues,
  };
}

/** True for a value with a `{{` in a text, at any depth. JSON has no `{{` outside a text. */
function hasTemplateStart(value: unknown): boolean {
  return JSON.stringify(value).includes('{{');
}

/**
 * Checks a page body with one widget of the type, which has its required props and these keys. The
 * issues are the ones at the place or below it, and the other ones.
 */
function issuesOfWidget(
  widgetType: string,
  keys: JsonObject,
  place: string,
  catalog: AppCatalog,
): { ofPlace: AppIssue[]; others: AppIssue[] } {
  const entry = entryOf(widgetType, catalog);
  const props = validRequiredProps(widgetType, entry);
  const widget = { kind: entry.kind, type: widgetType, props, ...keys };
  const { issues } = validatePageBody({ body: [widget] }, { catalog });
  const isOfPlace = ({ path }: AppIssue) => path === place || path.startsWith(`${place}/`);
  return {
    ofPlace: issues.filter(isOfPlace),
    others: issues.filter((issue) => !isOfPlace(issue)),
  };
}

/**
 * Compares the result of `validatePageBody` for the `defaultValue` of an input with the result of
 * Ajv on the schema file, for each sample. A value that does not fit gives one or more issues. The
 * validator reports each `{{` in a `defaultValue` with a rule of its own, so a sample with a `{{`
 * is not in the comparison.
 */
function compareFirstValue(
  { widgetType, samples, source }: FirstValueSamples,
  catalog: AppCatalog,
): ValidatorPartComparison {
  let acceptedByBoth = 0;
  let rejectedByBoth = 0;
  const differences: string[] = [];
  const otherIssues = new Set<string>();
  for (const sample of samples.filter((value) => !hasTemplateStart(value))) {
    const keys = { path: 'value', defaultValue: sample };
    const { ofPlace, others } = issuesOfWidget(widgetType, keys, '/body/0/defaultValue', catalog);
    const issuesOfOtherRules = [
      ...others,
      ...ofPlace.filter((issue) => !shapeIssueCodes.includes(issue.code)),
    ];
    issuesOfOtherRules.forEach((issue) => otherIssues.add(describeIssues([issue])));
    const bySource = source(sample);
    const byValidator = ofPlace.length === 0;
    if (byValidator !== bySource) {
      differences.push(
        `${widgetType}: the schema file gives ${bySource} and the validator gives ${byValidator} ` +
          `for ${JSON.stringify(sample)}. ${describeIssues(ofPlace)}`,
      );
    } else if (bySource) {
      acceptedByBoth += 1;
    } else {
      rejectedByBoth += 1;
    }
  }
  return {
    widgetType,
    acceptedByBoth,
    rejectedByBoth,
    differences,
    otherIssues: [...otherIssues],
  };
}

/** A list of inputs, each with a path of its own. Every layout accepts an input as a child. */
function childrenOfCount(count: number): JsonObject[] {
  return Array.from({ length: count }, (_item, index) => ({
    kind: 'input',
    type: 'textinput',
    path: `child${index}`,
  }));
}

/**
 * Compares the result of `validatePageBody` for the number of children of a layout with the result
 * of Ajv on the schema file, for each number of `childrenCounts` except 0.
 */
function compareChildrenCounts(
  widgetType: string,
  source: ValidateFunction,
  catalog: AppCatalog,
): ValidatorPartComparison {
  let acceptedByBoth = 0;
  let rejectedByBoth = 0;
  const differences: string[] = [];
  const otherIssues: string[] = [];
  for (const count of childrenCounts.filter((value) => value > 0)) {
    const children = childrenOfCount(count);
    const { ofPlace, others } = issuesOfWidget(
      widgetType,
      { children },
      '/body/0/children',
      catalog,
    );
    const isCountIssue = ({ code, path }: AppIssue) =>
      code === 'INVALID_VALUE' && path === '/body/0/children';
    const issuesOfOtherRules = [...others, ...ofPlace.filter((issue) => !isCountIssue(issue))];
    otherIssues.push(...issuesOfOtherRules.map((issue) => describeIssues([issue])));
    const bySource = source(children);
    const byValidator = !ofPlace.some(isCountIssue);
    if (byValidator !== bySource) {
      differences.push(
        `${widgetType}: the schema file gives ${bySource} and the validator gives ${byValidator} ` +
          `for ${count} children.`,
      );
    } else if (bySource) {
      acceptedByBoth += 1;
    } else {
      rejectedByBoth += 1;
    }
  }
  return { widgetType, acceptedByBoth, rejectedByBoth, differences, otherIssues };
}

/** The gui catalog with some changed keys of one entry. The value `undefined` removes a key. */
function catalogWithEntry(widgetType: string, changes: Partial<AppCatalogEntry>): AppCatalog {
  const changed = { ...entryOf(widgetType), ...changes };
  const keys = Object.entries(changed).filter(([, value]) => value !== undefined);
  return { ...guiCatalog, [widgetType]: Object.fromEntries(keys) as AppCatalogEntry };
}

/** The props of a catalog whose text gets an issue when its origin is not in `imageOrigins`. */
function propsWithACheckedOrigin(catalog: AppCatalog): string[] {
  return Object.entries(catalog).flatMap(([widgetType, entry]) =>
    Object.keys(entry.props ?? {})
      .filter((propName) => {
        const widget = {
          kind: entry.kind,
          type: widgetType,
          ...(entry.kind === 'input' ? { path: 'value' } : {}),
          ...(entry.kind === 'layout' ? { children: [] } : {}),
          props: {
            ...validRequiredProps(widgetType, entry),
            [propName]: 'https://other.example.com/x.png',
          },
        };
        const { issues } = validatePageBody(
          { body: [widget] },
          { catalog, imageOrigins: ['https://cdn.example.com'] },
        );
        return issues.some((issue) => issue.code === 'ORIGIN_NOT_ALLOWED');
      })
      .map((propName) => `${widgetType}.${propName}`),
  );
}

describe('the catalog of the gui widgets against the schema files', () => {
  const propComparisons: PropComparison[] = [];
  const propsObjectComparisons: WidgetPartComparison[] = [];
  const patterns = new Set<string>();
  const samplesOfEachProp: PropSamples[] = [];
  const firstValueComparisons: WidgetPartComparison[] = [];
  const samplesOfEachFirstValue: FirstValueSamples[] = [];
  const childrenSources = new Map<string, ValidateFunction>();

  beforeAll(() => {
    // Ajv compiles the whole file that a reference names. The rule of the children of sidebar
    // breaks the strict rules for tuples and for types, so these two rules are off here.
    const sourceAjv = new Ajv2020({
      strict: true,
      strictTuples: false,
      strictTypes: false,
      allowUnionTypes: true,
    });
    // Both formats accept every text. No schema file has them, so only this Ajv knows them.
    const catalogAjv = new Ajv2020({
      strict: true,
      allowUnionTypes: true,
      formats: { 'image-url': true, 'link-url': true },
    });
    for (const path of schemaFilesBelow(schemasFolder)) {
      sourceAjv.addSchema(readJson(path) as JsonObject);
    }
    const targetOf = (reference: string) => sourceAjv.getSchema(reference)?.schema;

    for (const widgetType of widgetTypes) {
      const schema = widgetSchemaOf(widgetType);
      const entry = entryOf(widgetType);
      const namedShapes = entry.$defs ?? {};
      for (const propName of Object.keys(schema.properties.props.properties)) {
        const name = `${widgetType}.${propName}`;
        const shape = entry.props?.[propName];
        if (shape === undefined) {
          throw new Error(`The catalog has no shape for the prop ${name}.`);
        }
        patternsOf(shape, namedShapes, new Set()).forEach((pattern) => patterns.add(pattern));
        const source = sourceAjv.compile({ $ref: `${schema.$id}${propPointer(propName)}` });
        const inAState = sourceAjv.compile({ $ref: `${schema.$id}${statePointer(propName)}` });
        const rejectsOneTemplate = (validate: ValidateFunction) =>
          oneTemplateTexts.some((text) => !validate(text));
        const catalog = catalogAjv.compile({ ...shape, $defs: namedShapes });
        const holdsAWidget = propsThatHoldAWidget.includes(name);
        const propSchema = schema.properties.props.properties[propName];
        const schemaOfValue = holdsAWidget
          ? {}
          : schemaWithoutReferences(propSchema, schema.$id, targetOf, []);
        const allSamples = distinctSamples([
          ...generalValues,
          ...samplesOf(shape, namedShapes, 0),
          ...samplesOf(schemaOfValue, {}, deepestNamedShape),
          ...(holdsAWidget ? [sampleWidget] : []),
        ]);
        // The catalog accepts any object for a widget, so only one object is a sample.
        const samples = holdsAWidget
          ? allSamples.filter((sample) => !isJsonObject(sample) || sample === sampleWidget)
          : allSamples;
        samplesOfEachProp.push({
          widgetType,
          propName,
          shapeIsEmpty: Object.keys(shape).length === 0,
          samples,
          catalog,
        });
        propComparisons.push({
          name,
          shapeIsEmpty: Object.keys(shape).length === 0,
          sampleCount: samples.length,
          ...countResults(samples, source, catalog, name),
          keysThatRejectOneTemplate: [
            ...(rejectsOneTemplate(source) ? [name] : []),
            ...(rejectsOneTemplate(inAState) ? [`${name}.<state>`] : []),
          ],
        });
      }

      if (entry.kind === 'input') {
        const shape = entry.defaultValue;
        if (shape === undefined) {
          throw new Error(`The catalog has no shape for the defaultValue of ${widgetType}.`);
        }
        patternsOf(shape, namedShapes, new Set()).forEach((pattern) => patterns.add(pattern));
        const source = sourceAjv.compile({ $ref: `${schema.$id}#/properties/defaultValue` });
        const catalog = catalogAjv.compile({ ...shape, $defs: namedShapes });
        const schemaOfValue = schemaWithoutReferences(
          schema.properties.defaultValue,
          schema.$id,
          targetOf,
          [],
        );
        const samples = [
          ...distinctSamples([
            ...generalValues,
            ...samplesOf(shape, namedShapes, 0),
            ...samplesOf(schemaOfValue, {}, deepestNamedShape),
          ]),
          // A first value has no branch for a `{{ }}` text, so both give the same result for one.
          ...oneTemplateTexts,
        ];
        samplesOfEachFirstValue.push({ widgetType, samples, source });
        firstValueComparisons.push({
          widgetType,
          ...countResults(samples, source, catalog, `${widgetType} defaultValue`),
        });
      }
      if (entry.kind === 'layout') {
        const source = sourceAjv.compile({ $ref: `${schema.$id}#/properties/children` });
        childrenSources.set(widgetType, source);
      }

      const requiredProps = entry.required ?? [];
      const validProps = validRequiredProps(widgetType, entry);
      const samples: unknown[] = [validProps, { ...validProps, unknownProp: 'text' }, {}];
      for (const propName of requiredProps) {
        const withoutProp = { ...validProps };
        delete withoutProp[propName];
        samples.push(withoutProp);
      }
      samples.push(...dependentRequiredSamples(widgetType, entry, validProps));
      const source = sourceAjv.compile({ $ref: `${schema.$id}#/properties/props` });
      // Ajv applies `dependentRequired` to the exact keys, as the schema file does.
      const catalog = catalogAjv.compile({
        type: 'object',
        properties: entry.props ?? {},
        required: requiredProps,
        ...(entry.dependentRequired === undefined
          ? {}
          : { dependentRequired: entry.dependentRequired }),
        additionalProperties: false,
        $defs: namedShapes,
      });
      propsObjectComparisons.push({
        widgetType,
        ...countResults(distinctSamples(samples), source, catalog, `${widgetType} props`),
      });
    }
  }, 120_000);

  it('compares every prop of every widget type of the schema files', () => {
    const propCount = widgetTypes.reduce(
      (count, widgetType) =>
        count + Object.keys(widgetSchemaOf(widgetType).properties.props.properties).length,
      0,
    );

    expect(propCount).toBeGreaterThan(0);
    expect(propComparisons.length).toBe(propCount);
  });

  it('gives each prop the result of its schema for every sample', () => {
    const differences = propComparisons.flatMap((comparison) => comparison.differences);

    expect(differences).toEqual([]);
  });

  it('has for each prop a sample that both accept', () => {
    const propsWithoutAcceptedSample = propComparisons
      .filter((comparison) => comparison.acceptedByBoth === 0)
      .map((comparison) => comparison.name);

    expect(propsWithoutAcceptedSample).toEqual([]);
  });

  it('has for each prop with a shape that is not empty a sample that both reject', () => {
    const propsWithoutRejectedSample = propComparisons
      .filter((comparison) => !comparison.shapeIsEmpty && comparison.rejectedByBoth === 0)
      .map((comparison) => comparison.name);

    expect(propsWithoutRejectedSample).toEqual([]);
  });

  it('has for each pattern a sample text that matches it and one that does not', () => {
    const patternsWithoutBothResults = [...patterns].filter((pattern) => {
      const expression = new RegExp(pattern, 'u');
      const matches = patternTexts.filter((text) => expression.test(text));
      return matches.length === 0 || matches.length === patternTexts.length;
    });

    expect(patterns.size).toBeGreaterThan(0);
    expect(patternsWithoutBothResults).toEqual([]);
  });

  it('gives each props object the result of its schema, without a key with a state suffix', () => {
    const differences = propsObjectComparisons.flatMap((comparison) => comparison.differences);
    const typesWithoutBothResults = propsObjectComparisons
      .filter((comparison) => comparison.acceptedByBoth === 0 || comparison.rejectedByBoth === 0)
      .map((comparison) => comparison.widgetType);

    expect(propsObjectComparisons.map((comparison) => comparison.widgetType)).toEqual(widgetTypes);
    expect(differences).toEqual([]);
    expect(typesWithoutBothResults).toEqual([]);
  });

  it('gives the defaultValue of each input the result of its schema for every sample', () => {
    const differences = firstValueComparisons.flatMap((comparison) => comparison.differences);
    const typesWithoutBothResults = firstValueComparisons
      .filter((comparison) => comparison.acceptedByBoth === 0 || comparison.rejectedByBoth === 0)
      .map((comparison) => comparison.widgetType);

    expect(firstValueComparisons.map((comparison) => comparison.widgetType)).toEqual([
      ...inputWidgets,
    ]);
    expect(differences).toEqual([]);
    expect(typesWithoutBothResults).toEqual([]);
  });

  it('gives each entry the dependentRequired of the props object of its schema file', () => {
    const differences: string[] = [];
    for (const widgetType of widgetTypes) {
      const ofSchema = neededPropsOfSchema(widgetType);
      const ofEntry = Object.entries(entryOf(widgetType).dependentRequired ?? {});
      if (JSON.stringify(ofSchema) !== JSON.stringify(ofEntry)) {
        differences.push(
          `${widgetType}: the schema file has ${JSON.stringify(ofSchema)} and the catalog has ` +
            JSON.stringify(ofEntry),
        );
      }
    }

    expect(differences).toEqual([]);
  });

  describe('a schema file', () => {
    it('accepts a text that is exactly one {{ }} in each prop, also in a state, except in the row template of a repeater', () => {
      const keysThatReject = propComparisons.flatMap(
        (comparison) => comparison.keysThatRejectOneTemplate,
      );

      expect(keysThatReject).toEqual(['repeater.template', 'repeater.template.<state>']);
    });
  });

  describe('validatePageBody of @golemui/apps/validator', () => {
    const validatorComparisons: ValidatorComparison[] = [];

    beforeAll(() => {
      const comparedProps = samplesOfEachProp.filter(
        ({ widgetType, propName }) => !propsThatHoldAWidget.includes(`${widgetType}.${propName}`),
      );
      for (const propSamples of comparedProps) {
        validatorComparisons.push(
          compareWithValidator(propSamples, false),
          compareWithValidator(propSamples, true),
        );
      }
    }, 120_000);

    it('compares every prop of every entry of the catalog, except a prop that holds a widget', () => {
      const catalogProps = Object.entries(guiCatalog).flatMap(([widgetType, entry]) =>
        Object.keys(entry.props ?? {}).map((propName) => `${widgetType}.${propName}`),
      );
      const comparedProps = validatorComparisons
        .filter((comparison) => !comparison.inAState)
        .map((comparison) => comparison.name);

      expect(catalogProps.length).toBeGreaterThan(0);
      expect(comparedProps.sort()).toEqual(
        catalogProps.filter((name) => !propsThatHoldAWidget.includes(name)).sort(),
      );
    });

    // An issue of the form of the page body stops every rule of the catalog, so the comparison
    // needs calls with no such issue.
    it('gives no other issue in a call than a missing prop that the entry needs', () => {
      const otherIssues = validatorComparisons.flatMap((comparison) => comparison.otherIssues);

      expect(otherIssues).toEqual([]);
    });

    it('reports an issue at a prop exactly for each sample that Ajv rejects on the shape of the catalog', () => {
      const differences = validatorComparisons
        .filter((comparison) => !comparison.inAState)
        .flatMap((comparison) => comparison.differences);

      expect(differences).toEqual([]);
    });

    it('gives the key of a prop with a state suffix the same result for every sample', () => {
      const differences = validatorComparisons
        .filter((comparison) => comparison.inAState)
        .flatMap((comparison) => comparison.differences);

      expect(differences).toEqual([]);
    });

    it('has for each key a sample that both accept', () => {
      const keysWithoutAcceptedSample = validatorComparisons
        .filter((comparison) => comparison.acceptedByBoth === 0)
        .map((comparison) => comparison.name);

      expect(keysWithoutAcceptedSample).toEqual([]);
    });

    it('has for each key of a shape that is not empty a sample that both reject', () => {
      const keysWithoutRejectedSample = validatorComparisons
        .filter((comparison) => !comparison.shapeIsEmpty && comparison.rejectedByBoth === 0)
        .map((comparison) => comparison.name);

      expect(keysWithoutRejectedSample).toEqual([]);
    });

    it('reports no issue at a key for a text that is exactly one {{ }}', () => {
      const oneTemplateIssues = validatorComparisons.flatMap(
        (comparison) => comparison.oneTemplateIssues,
      );

      expect(oneTemplateIssues).toEqual([]);
    });

    describe('the defaultValue of an input', () => {
      it('gets an issue at its place or below it exactly for each sample that the schema file rejects', () => {
        const comparisons = samplesOfEachFirstValue.map((samples) =>
          compareFirstValue(samples, guiCatalog),
        );
        const typesWithoutBothResults = comparisons
          .filter(
            (comparison) => comparison.acceptedByBoth === 0 || comparison.rejectedByBoth === 0,
          )
          .map((comparison) => comparison.widgetType);

        expect(comparisons.map((comparison) => comparison.widgetType)).toEqual([...inputWidgets]);
        expect(comparisons.flatMap((comparison) => comparison.differences)).toEqual([]);
        expect(comparisons.flatMap((comparison) => comparison.otherIssues)).toEqual([]);
        expect(typesWithoutBothResults).toEqual([]);
      }, 60_000);

      it('gets another result than the schema file for each input when the entry has no defaultValue', () => {
        const typesWithoutADifference = samplesOfEachFirstValue
          .filter((samples) => {
            const catalog = catalogWithEntry(samples.widgetType, { defaultValue: undefined });
            return compareFirstValue(samples, catalog).differences.length === 0;
          })
          .map((samples) => samples.widgetType);

        expect(samplesOfEachFirstValue).toHaveLength(inputWidgets.length);
        expect(typesWithoutADifference).toEqual([]);
      }, 60_000);

      it.each<[string, AppPropShape]>([
        ['rating', { type: 'integer' }],
        ['rating', { type: 'number', minimum: 1 }],
        ['otp', { type: 'string' }],
        ['select', { type: 'string' }],
        ['fileUpload', { type: 'null' }],
        ['tags', { type: 'array' }],
      ])(
        'gets another result than the schema file of %s when the catalog has the shape %j',
        (widgetType, defaultValue) => {
          const samples = samplesOfEachFirstValue.filter((item) => item.widgetType === widgetType);
          const catalog = catalogWithEntry(widgetType, { defaultValue });
          const comparisons = samples.map((item) => compareFirstValue(item, catalog));

          expect(comparisons).toHaveLength(1);
          expect(comparisons[0]?.differences).not.toEqual([]);
        },
      );
    });

    describe('the number of children of a layout', () => {
      const compareWith = (widgetType: string, catalog: AppCatalog): ValidatorPartComparison => {
        const source = childrenSources.get(widgetType);
        if (source === undefined) {
          throw new Error(`The spec has no schema for the children of ${widgetType}.`);
        }
        return compareChildrenCounts(widgetType, source, catalog);
      };

      it.each([...layoutWidgets])('of %s has the result of the schema file from 1 to 5', (type) => {
        const comparison = compareWith(type, guiCatalog);

        expect(comparison.differences).toEqual([]);
        expect(comparison.otherIssues).toEqual([]);
        expect(comparison.acceptedByBoth + comparison.rejectedByBoth).toBe(5);
      });

      it.each([...layoutWidgets])(
        'of %s can be 0 in the validator, and the schema file rejects it',
        (widgetType) => {
          const keys = { children: [] };
          const issues = issuesOfWidget(widgetType, keys, '/body/0/children', guiCatalog);

          expect(issues).toEqual({ ofPlace: [], others: [] });
          expect(childrenSources.get(widgetType)?.([])).toBe(false);
        },
      );

      it.each<[string, Partial<AppCatalogEntry>, number[]]>([
        ['card', { maxChildren: undefined }, [4, 5]],
        ['card', { maxChildren: 4 }, [4]],
        ['sidebar', { maxChildren: undefined }, [3, 4, 5]],
        ['sidebar', { minChildren: undefined }, [1]],
        ['grid', { maxChildren: 4 }, [5]],
      ])(
        'has another result than the schema file of %s when the entry has %j',
        (widgetType, changes, counts) => {
          const { differences } = compareWith(widgetType, catalogWithEntry(widgetType, changes));

          expect(differences).toHaveLength(counts.length);
          for (const [index, count] of counts.entries()) {
            expect(differences[index]).toContain(`for ${count} children`);
          }
        },
      );
    });

    describe('the address of an image with imageOrigins', () => {
      const imageOrigins = ['https://cdn.example.com'];
      const address = 'https://other.example.com/x.png';

      it('gets ORIGIN_NOT_ALLOWED in the prop src of an image from another origin', () => {
        const image = { kind: 'display', type: 'image', props: { src: address, alt: 'A photo.' } };
        const { issues } = validatePageBody(
          { body: [image] },
          { catalog: guiCatalog, imageOrigins },
        );

        expect(issues.map(({ code, path }) => ({ code, path }))).toEqual([
          { code: 'ORIGIN_NOT_ALLOWED', path: '/body/0/props/src' },
        ]);
      });

      it('gets no issue in the prop href of a link, which loads no image', () => {
        const link = { kind: 'action', type: 'link', props: { href: address } };
        const { issues } = validatePageBody(
          { body: [link] },
          { catalog: guiCatalog, imageOrigins },
        );

        expect(issues).toEqual([]);
      });

      it('is checked in no other prop of the catalog, and in no prop without the format', () => {
        const src: AppPropShape = { type: 'string', minLength: 1 };
        const withoutTheFormat = catalogWithEntry('image', {
          props: { ...entryOf('image').props, src },
        });

        expect(propsWithACheckedOrigin(guiCatalog)).toEqual(['image.src']);
        expect(propsWithACheckedOrigin(withoutTheFormat)).toEqual([]);
      });
    });
  });
});
