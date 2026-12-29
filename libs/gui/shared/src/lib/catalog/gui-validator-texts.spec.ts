import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initValidators, type Validator } from '@golemui/gui-validators';
import { describe, expect, it } from 'vitest';
import { guiValidatorTexts } from './gui-validator-texts';

type ValidatorSchema = {
  properties: {
    type: { const?: string; enum?: string[] };
    format?: { anyOf: { enum?: string[] }[] };
    messages?: { anyOf: { properties?: { [key: string]: unknown } }[] };
    [rule: string]: unknown;
  };
};

// The schema of the validators is in another package, so this spec reads it by path.
const SCHEMA_FILE = join(__dirname, '../../../../schemas/src/lib/validators.schema.json');

const definitions: { [name: string]: Partial<ValidatorSchema> } = JSON.parse(
  readFileSync(SCHEMA_FILE, 'utf8'),
).$defs;

/** The schema of each validator type. Two types can have one schema. */
const schemas = new Map(
  Object.values(definitions).flatMap((definition) => {
    const type = definition.properties?.type;
    const names = type === undefined ? [] : (type.enum ?? [type.const ?? '']);
    return names.map((name): [string, ValidatorSchema] => [name, definition as ValidatorSchema]);
  }),
);

/** Names in the text of a type that are no rule and no message key: a value, or a key of one. */
const OTHER_NAMES: { [validatorType: string]: string[] } = {
  boolean: ['false'],
  integer: ['number'],
  range: ['start', 'end'],
};

function textOf(validatorType: string): string {
  return (guiValidatorTexts as { [validatorType: string]: string })[validatorType] ?? '';
}

function messageKeysOf(schema: ValidatorSchema): string[] {
  return (schema.properties.messages?.anyOf ?? []).flatMap(({ properties }) =>
    Object.keys(properties ?? {}),
  );
}

/** Every simple name in backticks, such as `minLength`, and the key of `"minLength":1`. */
function namesIn(text: string): string[] {
  return [...text.matchAll(/`(?:([A-Za-z]+)|"([A-Za-z]+)":\w+)`/g)].map(
    ([, name, key]) => name ?? key ?? '',
  );
}

/** A rule of a host that accepts no value. */
const refuseEachValue = () => ({
  '~standard': {
    version: 1 as const,
    vendor: 'spec',
    validate: () => ({ issues: [{ message: 'Wrong' }] }),
  },
});

const createValidator = initValidators({ vat: refuseEachValue });

/** The error texts that a form shows for a value. No text means that the value passes. */
function errorsOf(validator: object, value: unknown): string[] {
  const result = createValidator(validator as Validator)['~standard'].validate(value) as {
    issues?: { message: string }[];
  };
  return (result.issues ?? []).map(({ message }) => message);
}

describe('guiValidatorTexts', () => {
  it('has one text for each validator type of the schema', () => {
    expect(schemas.size).toBeGreaterThan(0);
    expect(Object.keys(guiValidatorTexts).sort()).toEqual([...schemas.keys()].sort());
  });

  it.each([...schemas.keys()])('names each rule of the type "%s" and no other one', (type) => {
    const schema = schemas.get(type) as ValidatorSchema;
    const rules = Object.keys(schema.properties).filter((key) => key !== 'type');
    const names = namesIn(textOf(type));
    // The part about `messages` names some rules again, so it does not count here.
    const [rulePart = ''] = textOf(type).split('`messages`');

    expect(namesIn(rulePart)).toEqual(
      expect.arrayContaining(rules.filter((rule) => rule !== 'messages')),
    );
    expect(textOf(type)).toContain('`messages`');
    // The text of `custom` names `messages` to say that this type has no such key.
    const known = [...rules, ...messageKeysOf(schema), ...(OTHER_NAMES[type] ?? []), 'messages'];
    expect(names.filter((name) => !known.includes(name))).toEqual([]);
  });

  it('names each message key that is no rule', () => {
    for (const [type, schema] of schemas) {
      const names = namesIn(textOf(type));
      expect(names, type).toEqual(expect.arrayContaining(messageKeysOf(schema)));
    }
  });

  it('says that each rule has a text in `messages` only when the schema has these keys', () => {
    const typesWithEach = [...schemas].filter(([type]) =>
      textOf(type).includes('`messages` has a text for each rule'),
    );

    expect(typesWithEach.length).toBeGreaterThan(0);
    for (const [type, schema] of typesWithEach) {
      const rules = Object.keys(schema.properties).filter(
        (key) => !['type', 'messages', 'blockPendingUploads'].includes(key),
      );
      expect(messageKeysOf(schema), type).toEqual(expect.arrayContaining([...rules, 'invalid']));
    }
  });

  it('names each format of a text', () => {
    const formats = schemas.get('string')?.properties.format?.anyOf[0]?.enum ?? [];
    const list = /`format` \(([^)]*)\)/.exec(guiValidatorTexts.string)?.[1] ?? '';

    expect(formats.length).toBeGreaterThan(0);
    expect(list.split(/, | or /)).toEqual(formats);
  });

  it('is one line of at most 600 characters for each type', () => {
    for (const [type, text] of Object.entries(guiValidatorTexts)) {
      expect(text, type).toMatch(/^[\x20-\x7e]{1,600}$/);
    }
  });
});

describe('what guiValidatorTexts says about the rules', () => {
  const messages = { required: 'required', invalid: 'invalid' };

  // A date that the user deletes is `null`, and a deleted text is an empty text.
  it.each([
    { type: 'string', format: 'date', minLength: 3 },
    { type: 'number', minimum: 1 },
    { type: 'integer', minimum: 1 },
    { type: 'boolean', const: true },
    { type: 'array', minItems: 2 },
    { type: 'file' },
    { type: 'files', minItems: 2 },
    { type: 'range' },
  ])('$type: an empty input is valid with no `required`, and else it shows one text', (rules) => {
    for (const value of [undefined, null, '']) {
      const required = { ...rules, required: true };
      expect(errorsOf({ ...rules, messages }, value)).toEqual([]);
      expect(errorsOf({ ...required, messages }, value)).toEqual(['required']);
      expect(errorsOf({ ...required, messages: { invalid: 'invalid' } }, value)).toEqual([
        'invalid',
      ]);
    }
  });

  it('string: a value of another type is `invalid`', () => {
    expect(errorsOf({ type: 'string', required: true, messages }, 1)).toEqual(['invalid']);
  });

  it('string: `pattern` finds a part of the text when it has no ^ and $', () => {
    expect(errorsOf({ type: 'string', pattern: '[0-9]+' }, 'a1b')).toEqual([]);
    expect(errorsOf({ type: 'string', pattern: '^[0-9]+$' }, 'a1b')).toHaveLength(1);
    expect(errorsOf({ type: 'string', pattern: '/^[0-9]+$/' }, '1')).toHaveLength(1);
  });

  it.each(['number', 'integer'])(
    '%s: the limits pass, and an empty input passes only with no `required`',
    (type) => {
      expect(errorsOf({ type, minimum: 1, maximum: 3 }, 1)).toEqual([]);
      expect(errorsOf({ type, minimum: 1, maximum: 3 }, 3)).toEqual([]);
      expect(errorsOf({ type, minimum: 1 }, undefined)).toEqual([]);
      expect(errorsOf({ type, minimum: 1, required: true }, undefined)).toHaveLength(1);
    },
  );

  it('integer: a number with decimals does not pass', () => {
    expect(errorsOf({ type: 'integer' }, 1.5)).toHaveLength(1);
    expect(errorsOf({ type: 'number' }, 1.5)).toEqual([]);
  });

  it('integer: the text gives a validator that shows the text of the app for 1.5', () => {
    const [, example = ''] = /write `([^`]*)`/.exec(guiValidatorTexts.integer) ?? [];
    const wholeNumber = { ...JSON.parse(example), messages: { multipleOf: 'multipleOf' } };

    expect(errorsOf(wholeNumber, 1.5)).toEqual(['multipleOf']);
    expect(errorsOf(wholeNumber, 2)).toEqual([]);
  });

  it('boolean: `false` passes `required`, and only `true` passes the validator of the text', () => {
    const [, example = ''] = /write `([^`]*)`/.exec(guiValidatorTexts.boolean) ?? [];
    const mustBeChecked = { ...JSON.parse(example), messages: { const: 'const', ...messages } };

    expect(errorsOf({ type: 'boolean', required: true }, false)).toEqual([]);
    expect(errorsOf(mustBeChecked, true)).toEqual([]);
    expect(errorsOf(mustBeChecked, false)).toEqual(['const']);
    expect(errorsOf(mustBeChecked, undefined)).toEqual(['required']);
  });

  it('array: an empty list does not pass `required`, and no rule checks the items', () => {
    expect(errorsOf({ type: 'array', required: true, messages }, [])).toEqual(['required']);
    expect(errorsOf({ type: 'array', required: true }, [null])).toEqual([]);
  });

  it('file and files: a file that uploads or that failed passes only with the exception', () => {
    const file = { id: 'f1', name: 'cv.pdf', size: 1, type: 'application/pdf' };
    const pendingText = { messages: { pendingUploads: 'pendingUploads', ...messages } };
    const exception = { required: true, blockPendingUploads: false };
    for (const status of ['uploading', 'error']) {
      const pending = { ...file, status };
      expect(errorsOf({ type: 'file', ...pendingText }, pending)).toEqual(['pendingUploads']);
      expect(errorsOf({ type: 'files', ...pendingText }, [pending])).toEqual(['pendingUploads']);
      expect(errorsOf({ type: 'file', ...exception }, pending)).toEqual([]);
      expect(errorsOf({ type: 'files', ...exception }, [pending])).toEqual([]);
    }
    expect(errorsOf({ type: 'file' }, { ...file, status: 'uploaded' })).toEqual([]);
    for (const type of ['file', 'files']) {
      expect(textOf(type)).toContain('and shows the text of `pendingUploads`');
    }
    // The validator accepts a failed file here, but the input itself reports it as an error.
    expect(textOf('file')).toContain('while a file uploads, but not with a failed file');
  });

  it('array and files: an untouched input passes `minItems`, and the texts say it', () => {
    for (const type of ['array', 'files']) {
      expect(errorsOf({ type, minItems: 2 }, undefined)).toEqual([]);
      expect(errorsOf({ type, minItems: 2, required: true }, undefined)).toHaveLength(1);
      expect(textOf(type)).toContain('An input that the user did not fill passes `minItems`');
    }
  });

  it('range: a start after the end does not pass', () => {
    const wrongOrder = { start: '2027-03-05', end: '2027-03-01' };

    expect(errorsOf({ type: 'range', messages }, wrongOrder)).toEqual(['invalid']);
    expect(errorsOf({ type: 'range' }, { start: 1, end: 1 })).toEqual([]);
  });

  it('custom: `required` alone checks nothing, and `messages` is not possible', () => {
    expect(errorsOf({ type: 'custom', required: true }, undefined)).toEqual([]);
    expect(errorsOf({ type: 'custom', vat: true }, 'x')).toEqual(['Wrong']);
    expect(() => errorsOf({ type: 'custom', messages }, 'x')).toThrow(/messages/);
  });
});
