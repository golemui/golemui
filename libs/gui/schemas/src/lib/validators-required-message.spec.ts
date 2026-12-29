import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { registerGolemSchemas } from './schema.spec.utils';

// A required input with no value shows `messages.required` for each validator type, so the schema
// has this key for each type. The `custom` type is not here, because the app writes its rules.
//
// Run: npx vitest run --config libs/gui/schemas/vite.config.ts src/lib/validators-required-message.spec.ts

const VALIDATORS_SCHEMA_ID = 'https://golemui.com/schemas/gui/validators.schema.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
registerGolemSchemas(ajv);
const validate = ajv.compile({ $ref: `${VALIDATORS_SCHEMA_ID}#/$defs/validator` });

type ValidatorDefinition = {
  properties?: { type?: { const?: string; enum?: string[] } };
};

const schema = ajv.getSchema(VALIDATORS_SCHEMA_ID)?.schema as {
  $defs: Record<string, ValidatorDefinition>;
};
// The number validator has two types, every other validator has one.
const types = Object.values(schema.$defs)
  .flatMap(({ properties }) => properties?.type?.enum ?? properties?.type?.const ?? [])
  .filter((type) => type !== 'custom');

describe('messages.required in the validators schema', () => {
  it('reads the types of the schema', () => {
    expect(types).toHaveLength(8);
  });

  it.each(types)('is a key of the validator type %s', (type) => {
    const withMessages = (messages: unknown) => validate({ type, required: true, messages });

    expect(withMessages({ required: 'Enter a value' })).toBe(true);
    expect(withMessages({ required: { key: 'errors.required', default: 'Enter it' } })).toBe(true);
    expect(withMessages({ required: 1 })).toBe(false);
    expect(withMessages({ requird: 'Enter a value' })).toBe(false);
  });
});
