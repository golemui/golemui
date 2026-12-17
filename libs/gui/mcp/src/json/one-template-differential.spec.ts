import { beforeAll, describe, expect, it } from 'vitest';
import { getWidgetSpec, listWidgetTypes } from './get-widget-spec';
import { formValidatorFirstError } from './schemas/generated/testing/form-validator.js';
import { COMPONENT_SCHEMAS, VALIDATORS_SCHEMA } from './schemas/index';
import { validateFormDefinition } from './validate-form-definition';

// The published schemas accept a text that is exactly one `{{ }}` with one more alternative in
// each prop definition and in the validator definition. The generated validators of
// `validateFormDefinition` check the own shape of a field only, and its walk accepts such a text.
// This spec gives every prop of every widget, and the validator of every input, three texts, and
// compares the result of the walk with the result of the whole-form validator, which is generated
// from the published schemas for tests only.
const LINT_KEYWORDS = new Set([
  'reactiveExpression',
  'stringInterpolation',
  'duplicateUid',
  'invalidUid',
  'cardRegion',
  'chartKey',
]);

const ONE_TEMPLATE = '{{ $form.value }}';
const SPACE_BEFORE = ' {{ $form.value }}';
const TEXT_AROUND = 'Value: {{ $form.value }}';
const TEXTS = [ONE_TEMPLATE, SPACE_BEFORE, TEXT_AROUND];
// The first `}}` ends the expression, so a `}` follows the template.
const EARLY_END = '{{ {a: 1}}}';

type Verdict = {
  name: string;
  text: string;
  schemaAccepts: boolean;
  walkAccepts: boolean;
};

function verdictOf(name: string, text: string, widget: Record<string, unknown>): Verdict {
  const formDefinition = { states: { vip: '$form.plan === "vip"' }, form: [widget] };
  const schemaErrors = validateFormDefinition({ formDefinition }).errors.filter(
    (error) => !LINT_KEYWORDS.has(error.keyword),
  );
  return {
    name,
    text,
    schemaAccepts: formValidatorFirstError(formDefinition) === true,
    walkAccepts: schemaErrors.length === 0,
  };
}

function exampleOf(widgetType: string): Record<string, unknown> {
  return getWidgetSpec({ widgetType }).example as Record<string, unknown>;
}

function propNamesOf(widgetType: string): string[] {
  const properties = COMPONENT_SCHEMAS[widgetType]?.properties as
    | { props?: { properties?: Record<string, unknown> } }
    | undefined;
  return Object.keys(properties?.props?.properties ?? {});
}

function propVerdicts(): Verdict[] {
  const verdicts: Verdict[] = [];
  for (const widgetType of listWidgetTypes()) {
    const example = exampleOf(widgetType);
    const exampleProps = (example['props'] as Record<string, unknown> | undefined) ?? {};
    for (const propName of propNamesOf(widgetType)) {
      for (const key of [propName, `${propName}.vip`]) {
        for (const text of TEXTS) {
          const widget = { ...example, props: { ...exampleProps, [key]: text } };
          verdicts.push(verdictOf(`${widgetType}.${key}`, text, widget));
        }
      }
    }
  }
  return verdicts;
}

function validatorVerdicts(): Verdict[] {
  const verdicts: Verdict[] = [];
  for (const widgetType of listWidgetTypes()) {
    if (getWidgetSpec({ widgetType }).kind !== 'input') {
      continue;
    }
    for (const key of ['validator', 'validator.vip']) {
      for (const text of TEXTS) {
        const widget = { ...exampleOf(widgetType), [key]: text };
        verdicts.push(verdictOf(`${widgetType}.${key}`, text, widget));
      }
    }
  }
  return verdicts;
}

type RuleOfValidator = { type: string; rule: string };

/** Each key of each validator type of the published schema, the `type` too. */
function rulesOfValidators(): RuleOfValidator[] {
  const definitions = (VALIDATORS_SCHEMA as { $defs?: Record<string, unknown> }).$defs ?? {};
  return Object.values(definitions).flatMap((definition) => {
    const properties =
      (definition as { properties?: Record<string, { const?: string; enum?: string[] }> })
        .properties ?? {};
    const typeSchema = properties['type'];
    // The number validator has two types, every other validator has one.
    const types = typeSchema?.enum ?? (typeSchema?.const === undefined ? [] : [typeSchema.const]);
    return types.flatMap((type) => Object.keys(properties).map((rule) => ({ type, rule })));
  });
}

function ruleVerdicts(): Verdict[] {
  const verdicts: Verdict[] = [];
  const example = exampleOf('textinput');
  for (const { type, rule } of rulesOfValidators()) {
    for (const key of ['validator', 'validator.vip']) {
      for (const text of [...TEXTS, EARLY_END]) {
        const widget = { ...example, [key]: { type, [rule]: text } };
        verdicts.push(verdictOf(`${type}.${rule} in ${key}`, text, widget));
      }
    }
  }
  return verdicts;
}

const differences = (verdicts: Verdict[]) =>
  verdicts
    .filter((verdict) => verdict.schemaAccepts !== verdict.walkAccepts)
    .map(
      (verdict) =>
        `${verdict.name} = ${JSON.stringify(verdict.text)}: the schema ${
          verdict.schemaAccepts ? 'accepts' : 'rejects'
        }, the walk ${verdict.walkAccepts ? 'accepts' : 'rejects'}`,
    );

const rejectedNames = (verdicts: Verdict[], text: string) =>
  verdicts
    .filter((verdict) => verdict.text === text && !verdict.schemaAccepts)
    .map((verdict) => verdict.name);

describe('a text with {{ }} in validateFormDefinition against the whole-form validator', () => {
  let ofProps: Verdict[] = [];
  let ofValidators: Verdict[] = [];
  let ofRules: Verdict[] = [];

  beforeAll(() => {
    ofProps = propVerdicts();
    ofValidators = validatorVerdicts();
    ofRules = ruleVerdicts();
  });

  it('gives every prop of every widget the same result as the published schemas', () => {
    expect(ofProps.length).toBeGreaterThan(4000);
    expect(differences(ofProps)).toEqual([]);
  });

  it('accepts a text that is exactly one {{ }} in every prop but the row template of a repeater', () => {
    expect(rejectedNames(ofProps, ONE_TEMPLATE)).toEqual([
      'repeater.template',
      'repeater.template.vip',
    ]);
  });

  it('rejects the same props for a space before the {{ as for a text around the {{ }}', () => {
    const rejectedForSpace = rejectedNames(ofProps, SPACE_BEFORE);

    // A prop that takes any text accepts both texts. Every other prop rejects both.
    expect(rejectedForSpace.length).toBeGreaterThan(400);
    expect(rejectedForSpace).toEqual(rejectedNames(ofProps, TEXT_AROUND));
  });

  it('gives the validator of every input the same result as the published schemas', () => {
    expect(ofValidators.length).toBeGreaterThan(200);
    expect(differences(ofValidators)).toEqual([]);
  });

  it('accepts only a text that is exactly one {{ }} as the validator of an input', () => {
    expect(rejectedNames(ofValidators, ONE_TEMPLATE)).toEqual([]);
    expect(rejectedNames(ofValidators, SPACE_BEFORE)).toHaveLength(ofValidators.length / 3);
    expect(rejectedNames(ofValidators, TEXT_AROUND)).toHaveLength(ofValidators.length / 3);
  });

  it('gives every rule of every validator type the same result as the published schemas', () => {
    expect(ofRules.length).toBeGreaterThan(400);
    expect(differences(ofRules)).toEqual([]);
  });

  it('accepts a text that is exactly one {{ }} in every rule of a validator object but the type', () => {
    const types = ['string', 'number', 'integer', 'boolean', 'array', 'file', 'files', 'range'];

    expect(rejectedNames(ofRules, ONE_TEMPLATE)).toEqual(
      [...types, 'custom'].flatMap((type) => [
        `${type}.type in validator`,
        `${type}.type in validator.vip`,
      ]),
    );
  });

  it('rejects the same rules for every other text with {{ }}', () => {
    const rejectedForSpace = rejectedNames(ofRules, SPACE_BEFORE);

    // A rule that takes any text or any value accepts the three texts. Every other rule rejects
    // the three.
    expect(rejectedForSpace.length).toBeGreaterThan(80);
    expect(rejectedForSpace).toEqual(rejectedNames(ofRules, TEXT_AROUND));
    expect(rejectedForSpace).toEqual(rejectedNames(ofRules, EARLY_END));
  });
});
