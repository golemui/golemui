import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AppCatalogEntry, AppPropShape } from '@golemui/apps';
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020';
import { beforeAll, describe, expect, it } from 'vitest';
import { actionWidgets, displayWidgets, inputWidgets, layoutWidgets } from '../widgets';
import { guiCatalog } from './gui-catalog.generated';

type JsonObject = { [key: string]: unknown };
type NamedShapes = { readonly [name: string]: AppPropShape };

type WidgetSchema = {
  $id: string;
  properties: {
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
  readonly acceptsOneTemplate: boolean;
};

/** The result of the comparison of the props object of one widget type. */
type PropsObjectComparison = {
  readonly widgetType: string;
  readonly acceptedByBoth: number;
  readonly rejectedByBoth: number;
  readonly differences: readonly string[];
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
 * A text that is exactly one `{{ }}`. The schema files accept it at the top level of a prop, and
 * the catalog does not, so no sample is such a text.
 */
const oneTemplatePattern = /^\{\{(?:[^}]|\}[^}])*\}\}$/;

/** A row template of a repeater that the schema files accept. */
const sampleWidget = {
  kind: 'layout',
  type: 'grid',
  children: [{ kind: 'input', type: 'textinput', path: 'name' }],
};

/** The props that hold a widget. The catalog only says that the value is an object. */
const propsThatHoldAWidget = ['repeater.template'];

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

/** One value of each JSON type, with an integer and a number with a fraction. */
const valuesOfEachJsonType: unknown[] = ['text', 2.5, 2, true, null, [], {}];

/** Texts for each `pattern`: times and dates in the right form and in a wrong form. */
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

/** A value of the same JSON type that a list of allowed values does not have. */
function otherValueThan(values: readonly unknown[]): unknown {
  if (values.every((value) => typeof value === 'number')) {
    return Math.max(...(values as number[])) + 1;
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

function entryOf(widgetType: string): AppCatalogEntry {
  const entry = (guiCatalog as { [widgetType: string]: AppCatalogEntry })[widgetType];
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

/**
 * The keys of `dependentRequired` of a schema file with their lists. A key with an empty list
 * needs no prop, so the catalog leaves it out and this list does too.
 */
function neededPropsOfSchema(widgetType: string): [string, string[]][] {
  const rule = widgetSchemaOf(widgetType).properties.props.dependentRequired ?? {};
  return Object.entries(rule).filter(([, neededProps]) => neededProps.length > 0);
}

/**
 * Samples of a props object for the rule of `dependentRequired`. For each key and its list: the
 * key alone, the key with every prop of the list, every prop of the list without the key, and the
 * key with every prop of the list except one. Each sample also has the required props that the
 * rule does not name. The rules come from the schema file and from the entry, so a rule that
 * only one of them has still gets samples.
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

describe('the catalog of the gui widgets against the schema files', () => {
  const propComparisons: PropComparison[] = [];
  const propsObjectComparisons: PropsObjectComparison[] = [];
  const patterns = new Set<string>();

  beforeAll(() => {
    // Ajv compiles the whole file that a reference names. The rule of the children of sidebar
    // breaks the strict rules for tuples and for types, so these two rules are off here.
    const sourceAjv = new Ajv2020({
      strict: true,
      strictTuples: false,
      strictTypes: false,
      allowUnionTypes: true,
    });
    const catalogAjv = new Ajv2020({ strict: true, allowUnionTypes: true });
    for (const path of schemaFilesBelow(schemasFolder)) {
      sourceAjv.addSchema(readJson(path) as JsonObject);
    }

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
        const catalog = catalogAjv.compile({ ...shape, $defs: namedShapes });
        const holdsAWidget = propsThatHoldAWidget.includes(name);
        const allSamples = distinctSamples([
          ...generalValues,
          ...samplesOf(shape, namedShapes, 0),
          ...(holdsAWidget ? [sampleWidget] : []),
        ]);
        // The catalog accepts any object for a widget, and the validator checks the widget.
        const samples = holdsAWidget
          ? allSamples.filter((sample) => !isJsonObject(sample) || sample === sampleWidget)
          : allSamples;
        propComparisons.push({
          name,
          shapeIsEmpty: Object.keys(shape).length === 0,
          sampleCount: samples.length,
          ...countResults(samples, source, catalog, name),
          acceptsOneTemplate: source('{{ $form.value }}') === true,
        });
      }

      const requiredProps = entry.required ?? [];
      const validProps: JsonObject = {};
      for (const propName of requiredProps) {
        validProps[propName] = validPropValue(widgetType, entry, propName);
      }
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
    it('accepts a text that is exactly one {{ }} in each prop, except in the row template of a repeater', () => {
      const propsThatReject = propComparisons
        .filter((comparison) => !comparison.acceptsOneTemplate)
        .map((comparison) => comparison.name);

      expect(propsThatReject).toEqual(['repeater.template']);
    });
  });
});
