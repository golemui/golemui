import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { registerGolemSchemas } from './schema.spec.utils';

// The form gives a rule of a validator object that is exactly one `{{ }}` the result of its
// expression, with its type. So the schema accepts such a text as the value of every rule, next
// to the own type of the rule. The form gives a text for any other text with `{{ }}`, so a rule
// that is no free text rejects that text. The `type` chooses the rules, so it takes no `{{ }}`.
//
// Run: npx vitest run --config libs/gui/schemas/vite.config.ts src/lib/validators-one-template.spec.ts

type ValidatorDefinition = {
  properties?: Record<string, unknown> & { type?: { const?: string; enum?: string[] } };
};

type ValidatorsSchema = { $defs: Record<string, ValidatorDefinition> };

type Rule = { type: string; rule: string };

const ONE_TEMPLATE_TEXTS = [
  '{{ $form.value }}',
  '{{$form.value}}',
  '{{}}',
  '{{ { a: 1 } }}',
  '{{\n  $form.value\n}}',
];

const OTHER_TEXTS = [
  ' {{ $form.value }}',
  '{{ $form.value }} ',
  '{{ $form.value }}\n',
  'At least {{ $form.value }}',
  '{{ $form.a }}{{ $form.b }}',
  // The first `}}` ends the expression, so a `}` follows the template.
  '{{ {a: 1}}}',
  '{{ $form.value }',
];

const VALIDATORS_SCHEMA_ID = 'https://golemui.com/schemas/gui/validators.schema.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
registerGolemSchemas(ajv);
const validate = ajv.compile({ $ref: `${VALIDATORS_SCHEMA_ID}#/$defs/validator` });

// The schema as Ajv has it, so the spec reads the rules of the schema that it checks.
const DEFINITIONS = (ajv.getSchema(VALIDATORS_SCHEMA_ID)?.schema as ValidatorsSchema).$defs;

/** Each rule of each validator type, without the `type` that chooses the rules. */
const RULES: Rule[] = Object.values(DEFINITIONS).flatMap((definition) => {
  const typeSchema = definition.properties?.type;
  // The number validator has two types, every other validator has one.
  const types = typeSchema?.enum ?? (typeSchema?.const === undefined ? [] : [typeSchema.const]);
  const rules = Object.keys(definition.properties ?? {}).filter((rule) => rule !== 'type');
  return types.flatMap((type) => rules.map((rule) => ({ type, rule })));
});

const TYPES = [...new Set(RULES.map(({ type }) => type))];

describe('a rule of a validator object that is exactly one {{ }} in the validators schema', () => {
  it('reads the rules of every validator type', () => {
    expect(TYPES).toEqual([
      'string',
      'number',
      'integer',
      'boolean',
      'array',
      'file',
      'files',
      'range',
      'custom',
    ]);
    expect(RULES).toHaveLength(46);
  });

  it.each(TYPES)('accepts a validator of the type %s with no other rule', (type) => {
    expect(validate({ type })).toBe(true);
  });

  it.each(RULES)('accepts it as $rule of the validator type $type', ({ type, rule }) => {
    for (const text of ONE_TEMPLATE_TEXTS) {
      expect(validate({ type, [rule]: text }), text).toBe(true);
    }
  });

  it.each(RULES)(
    'rejects any other text with {{ }} as $rule of the validator type $type, when the rule is no free text',
    ({ type, rule }) => {
      const isFreeText = validate({ type, [rule]: 'a plain text' });
      if (isFreeText) {
        return;
      }
      for (const text of OTHER_TEXTS) {
        expect(validate({ type, [rule]: text }), text).toBe(false);
      }
    },
  );

  it('takes every text only in the rules that are a text or any value', () => {
    const freeTextRules = RULES.filter(({ type, rule }) =>
      validate({ type, [rule]: 'a plain text' }),
    ).map(({ type, rule }) => `${type}.${rule}`);

    expect(freeTextRules).toEqual([
      'string.pattern',
      'string.const',
      'number.const',
      'integer.const',
      'boolean.const',
    ]);
  });

  it.each(TYPES)('rejects it in the place of the type %s', (type) => {
    expect(validate({ type: '{{ $meta.type }}' })).toBe(false);
    expect(validate({ type: `{{ '${type}' }}` })).toBe(false);
  });

  it('still accepts the own value of each rule, and rejects a value of another type', () => {
    expect(validate({ type: 'number', minimum: 5, required: true })).toBe(true);
    expect(validate({ type: 'number', minimum: '5' })).toBe(false);
    expect(validate({ type: 'number', required: 'yes' })).toBe(false);
    expect(validate({ type: 'string', format: 'email' })).toBe(true);
    expect(validate({ type: 'string', format: 'phone' })).toBe(false);
    expect(validate({ type: 'string', enum: ['a', 'b'] })).toBe(true);
    expect(validate({ type: 'string', enum: 'a' })).toBe(false);
  });

  it('accepts it as the messages, and keeps a text of one message as a text', () => {
    expect(validate({ type: 'number', messages: '{{ $meta.messages }}' })).toBe(true);
    expect(validate({ type: 'number', messages: 'a plain text' })).toBe(false);
    expect(validate({ type: 'number', messages: { minimum: 'At least {{ $form.lowest }}' } })).toBe(
      true,
    );
    expect(validate({ type: 'number', messages: { notAMessage: 'a text' } })).toBe(false);
  });

  it('still rejects a rule that the validator type does not have', () => {
    expect(validate({ type: 'number', minLength: '{{ $meta.length }}' })).toBe(false);
    expect(validate({ type: 'string', minimun: '{{ $form.lowest }}' })).toBe(false);
  });

  it('accepts every value in a rule of a custom validator, as before', () => {
    expect(validate({ type: 'custom', iban: '{{ $meta.country }}' })).toBe(true);
    expect(validate({ type: 'custom', iban: 'Country: {{ $meta.country }}' })).toBe(true);
    expect(validate({ type: 'custom', required: 'Country: {{ $meta.country }}' })).toBe(false);
  });
});
