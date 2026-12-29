import { FormContext, type FormSubmitEvent, type I18nTranslator } from '@golemui/core';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { type CustomValidatorSchemas, initValidators, type Validator } from './validators';

type TypeWithTheRule = Exclude<Validator['type'], 'custom'>;

const DEFAULT_TEXT = 'This field is required';

/**
 * What an empty list gives for each type, with no message of the app. `list` is a type whose value
 * is a list, and the text belongs to a type that refuses a list. Each type needs a line here,
 * because the table below reads its types from this object.
 */
const emptyListOfType: Record<TypeWithTheRule, 'list' | { text: string }> = {
  string: { text: 'Invalid input: expected string, received array' },
  number: { text: 'Invalid input: expected number, received array' },
  integer: { text: 'Invalid input: expected number, received array' },
  boolean: { text: 'Invalid input: expected boolean, received array' },
  array: 'list',
  file: { text: 'Invalid file' },
  files: 'list',
  range: { text: 'Invalid range' },
};
const types = Object.keys(emptyListOfType) as TypeWithTheRule[];

const messagesOfApp: [string, Record<string, string> | undefined][] = [
  ['no message', undefined],
  ['only messages.required', { required: 'Enter a value' }],
  ['only messages.invalid', { invalid: 'Not correct' }],
  ['both messages', { required: 'Enter a value', invalid: 'Not correct' }],
];

const emptyValues: [string, unknown][] = [
  ['undefined', undefined],
  ['null', null],
  ['an empty text', ''],
];

/** The validators as a JSON definition or a `{{ }}` writes them, without the TypeScript types. */
function resultOf(
  validator: Record<string, unknown>,
  value: unknown,
  { customValidators, translator }: OptionsOfResult = {},
) {
  const schema = initValidators(customValidators)(validator as unknown as Validator, translator);
  return schema['~standard'].validate(value) as StandardSchemaV1.Result<unknown>;
}

type OptionsOfResult = { customValidators?: CustomValidatorSchemas; translator?: I18nTranslator };

/** The messages of a value. An empty list is a valid value. */
function messagesOf(
  validator: Record<string, unknown>,
  value: unknown,
  options?: OptionsOfResult,
): string[] {
  return (resultOf(validator, value, options).issues ?? []).map(({ message }) => message);
}

describe('an input with no value', () => {
  // The error for an unknown type names each type of the package. A new type needs a line above.
  it('has each type of the package in the table', () => {
    const readUnknownType = () => messagesOf({ type: 'unknown' }, undefined);

    expect(readUnknownType).toThrow(
      `must be one of: ${[...types, 'custom'].map((type) => `"${type}"`).join(', ')}.`,
    );
  });

  describe.each(types)('type %s', (type) => {
    describe.each(messagesOfApp)('with %s', (_name, messages) => {
      const textOfRefusedList = (listOfType: { text: string }) =>
        messages?.['invalid'] ?? listOfType.text;

      it('is valid when the input is optional', () => {
        const listOfType = emptyListOfType[type];

        expect(messagesOf({ type, messages }, undefined)).toEqual([]);
        expect(messagesOf({ type, messages }, null)).toEqual([]);
        expect(messagesOf({ type, messages }, '')).toEqual([]);
        expect(messagesOf({ type, messages }, [])).toEqual(
          listOfType === 'list' ? [] : [textOfRefusedList(listOfType)],
        );
      });

      it('shows the first text that exists when the input is required', () => {
        const validator = { type, required: true, messages };
        const listOfType = emptyListOfType[type];
        const text = messages?.['required'] ?? messages?.['invalid'] ?? DEFAULT_TEXT;

        expect(messagesOf(validator, undefined)).toEqual([text]);
        expect(messagesOf(validator, null)).toEqual([text]);
        expect(messagesOf(validator, '')).toEqual([text]);
        // An empty list is a value of the correct type, so its text is never `messages.invalid`.
        expect(messagesOf(validator, [])).toEqual([
          listOfType === 'list'
            ? (messages?.['required'] ?? DEFAULT_TEXT)
            : textOfRefusedList(listOfType),
        ]);
      });
    });
  });

  describe.each(emptyValues)('%s', (_name, value) => {
    it.each([
      { type: 'string', minLength: 3 },
      { type: 'string', exactLength: 6 },
      { type: 'string', pattern: '^\\d+$' },
      { type: 'string', format: 'date' },
      { type: 'string', format: 'date', messages: { format: 'Enter a date' } },
      { type: 'string', enum: ['a', 'b'] },
      { type: 'string', const: 'a' },
      { type: 'number', minimum: 1 },
      { type: 'number', exclusiveMinimum: 0 },
      { type: 'number', multipleOf: 5 },
      { type: 'number', enum: [1, 2] },
      { type: 'number', const: 1 },
      { type: 'integer', maximum: -1 },
      { type: 'boolean', const: true },
      { type: 'array', minItems: 2 },
      { type: 'files', minItems: 1 },
    ])('runs no other rule of %o', (rules) => {
      expect(messagesOf(rules, value)).toEqual([]);
      expect(messagesOf({ ...rules, required: false }, value)).toEqual([]);
      expect(messagesOf({ ...rules, required: true }, value)).toHaveLength(1);
      expect(messagesOf({ ...rules, required: true, messages: { required: 'R' } }, value)).toEqual([
        'R',
      ]);
    });

    it('stays in the result as it is', () => {
      for (const type of types) {
        expect(resultOf({ type }, value)).toEqual({ value });
      }
    });
  });

  it('translates messages.required, and messages.invalid in its place', () => {
    const texts: Record<string, string> = { required: 'Obligatorio', invalid: 'Incorrecto' };
    const translator: I18nTranslator = {
      lang: 'es',
      translate: (key, _params, defaultText) => texts[key] ?? defaultText ?? key,
      subscribe: () => () => undefined,
    };
    const messages = { required: { key: 'required' }, invalid: { key: 'invalid' } };

    for (const type of types) {
      const required = { type, required: true };
      expect(messagesOf({ ...required, messages }, null, { translator })).toEqual(['Obligatorio']);
      expect(
        messagesOf({ ...required, messages: { invalid: messages.invalid } }, null, { translator }),
      ).toEqual(['Incorrecto']);
    }
  });

  describe('an empty text is no text', () => {
    // A key that the language does not have gives the default, and `later` has no translation yet.
    const translator: I18nTranslator = {
      lang: 'es',
      translate: (key, _params, defaultText) => (key === 'later' ? '' : (defaultText ?? key)),
      subscribe: () => () => undefined,
    };

    it.each([
      ['messages.required', { required: '' }, DEFAULT_TEXT],
      ['messages.required, with messages.invalid', { required: '', invalid: 'I' }, 'I'],
      ['messages.invalid', { invalid: '' }, DEFAULT_TEXT],
      ['both messages', { required: '', invalid: '' }, DEFAULT_TEXT],
      ['the translation', { required: { key: 'later' }, invalid: 'I' }, 'I'],
      ['the translation, with a default', { required: { key: 'later', default: 'D' } }, 'D'],
    ])('in %s', (_name, messages, expected) => {
      for (const type of types) {
        const required = { type, required: true, messages };
        expect(messagesOf(required, null, { translator })).toEqual([expected]);
        expect(messagesOf(required, '', { translator })).toEqual([expected]);
      }
    });

    it('in the text of an empty list and of a wrong value', () => {
      const messages = { required: '', invalid: '', uniqueItems: '' };
      const list = { type: 'array', required: true, uniqueItems: true, messages };

      expect(messagesOf(list, [])).toEqual([DEFAULT_TEXT]);
      expect(messagesOf(list, ['a', 'a'])).toEqual(['Items must be unique']);
      expect(messagesOf({ type: 'files', required: true, messages }, [])).toEqual([DEFAULT_TEXT]);
      expect(messagesOf({ type: 'range', messages }, 'a')).toEqual(['Invalid range']);
      expect(messagesOf({ type: 'file', messages }, 'a')).toEqual(['Invalid file']);
    });
  });

  it('shows messages.invalid when messages.required is null', () => {
    const messages = { required: null, invalid: 'Not correct' };

    expect(messagesOf({ type: 'number', required: true, messages }, null)).toEqual(['Not correct']);
  });
});

describe('a value that is not empty', () => {
  it('is false for a required boolean', () => {
    expect(messagesOf({ type: 'boolean', required: true }, false)).toEqual([]);
  });

  it('is 0 for a required number', () => {
    expect(messagesOf({ type: 'number', required: true }, 0)).toEqual([]);
    expect(messagesOf({ type: 'integer', required: true }, 0)).toEqual([]);
  });

  it('is a text of only spaces, so the other rules check it', () => {
    expect(messagesOf({ type: 'string', required: true }, '   ')).toEqual([]);
    expect(messagesOf({ type: 'string', format: 'email' }, '   ')).toHaveLength(1);
    expect(messagesOf({ type: 'number', messages: { invalid: 'I' } }, '   ')).toEqual(['I']);
  });

  it('is NaN, which is no number for an optional and a required input', () => {
    const messages = { required: 'R', invalid: 'I' };

    expect(messagesOf({ type: 'number', messages }, Number.NaN)).toEqual(['I']);
    expect(messagesOf({ type: 'number', required: true, messages }, Number.NaN)).toEqual(['I']);
  });

  it('is an empty list, so minItems and required both check it', () => {
    const messages = { required: 'R', minItems: 'M' };

    expect(messagesOf({ type: 'array', minItems: 1, messages }, [])).toEqual(['M']);
    expect(messagesOf({ type: 'array', required: true, minItems: 1, messages }, [])).toEqual([
      'R',
      'M',
    ]);
  });
});

describe('const and enum with an empty value', () => {
  it('accepts null and an empty text in an optional input, also when the list has neither', () => {
    for (const value of [null, '']) {
      expect(messagesOf({ type: 'string', enum: ['a', null, ''] }, value)).toEqual([]);
      expect(messagesOf({ type: 'string', enum: ['a'] }, value)).toEqual([]);
    }
  });

  it('refuses null and an empty text in a required input, also when the list has both', () => {
    for (const value of [null, '']) {
      expect(messagesOf({ type: 'string', required: true, enum: ['a', null, ''] }, value)).toEqual([
        DEFAULT_TEXT,
      ]);
      expect(messagesOf({ type: 'string', required: true, const: value }, value)).toEqual([
        DEFAULT_TEXT,
      ]);
    }
  });
});

describe('a rule of the host', () => {
  const valuesOfRule: unknown[] = [];
  const customValidators: CustomValidatorSchemas = {
    own: () => ({
      '~standard': {
        version: 1,
        vendor: 'host',
        validate: (value) => {
          valuesOfRule.push(value);
          return { value };
        },
      },
    }),
  };

  it.each([
    ['optional', {}, [null, '', []]],
    ['required', { required: true }, [undefined, null, '', []]],
  ])('gets the empty values of an input that is %s', (_name, required, expected) => {
    valuesOfRule.length = 0;
    for (const value of [undefined, null, '', []]) {
      resultOf({ type: 'custom', own: true, ...required }, value, { customValidators });
    }

    expect(valuesOfRule).toEqual(expected);
  });
});

describe('an input with no value in a form', () => {
  /** Starts a form with the validators of this package. */
  function startForm(inputs: Record<string, unknown>[], data: Record<string, unknown>) {
    const context = new FormContext<unknown>();
    context.initialize({}, [], initValidators(), 'eager', {}, undefined, {});
    const form = inputs.map((input, index) => ({ uid: `input${index}`, kind: 'input', ...input }));
    context.store.dispatch({
      type: 'INITIALIZE',
      payload: { formName: 'form', formDef: { form } },
    });
    const setData = (next: Record<string, unknown>) =>
      context.store.dispatch({ type: 'SET_DATA', payload: { data: next } });
    setData(data);
    const sent: unknown[] = [];
    context.submit$.subscribe((event: FormSubmitEvent) => sent.push(event.data));
    return {
      sent,
      setData,
      submit: () => context.emitSubmitEvent(),
      messages: () => context.store.getState().validations,
    };
  }

  it('sends the null of a saved record and of an emptied date', () => {
    const contractEnd = {
      type: 'dateInput',
      path: 'contractEnd',
      validator: { type: 'string', format: 'date' },
    };
    const form = startForm([contractEnd], { contractEnd: null });

    form.submit();
    form.setData({ contractEnd: '2026-03-31' });
    form.setData({ contractEnd: null });
    form.submit();

    expect(form.sent).toEqual([{ contractEnd: null }, { contractEnd: null }]);
  });

  it('follows the same rule in the rows of a repeater', () => {
    const text = (path: string, validator: Record<string, unknown>) => ({
      uid: path,
      kind: 'input',
      type: 'textinput',
      path,
      validator,
    });
    const contacts = {
      type: 'repeater',
      path: 'contacts',
      validator: { type: 'array' },
      props: {
        template: {
          uid: 'row',
          kind: 'layout',
          type: 'grid',
          children: [
            text('contacts.items.name', {
              type: 'string',
              required: true,
              messages: { required: 'Enter the name' },
            }),
            text('contacts.items.phone', { type: 'string', minLength: 9 }),
          ],
        },
      },
    };
    const form = startForm([contacts], {
      contacts: [{ name: null, phone: null }, { name: 'Ann' }],
    });

    form.submit();
    expect(form.sent).toEqual([]);
    expect(form.messages()).toMatchObject({
      'contacts.0.name': ['Enter the name'],
      'contacts.0.phone': null,
      'contacts.1.name': null,
      'contacts.1.phone': null,
    });

    form.setData({ contacts: null });
    form.submit();
    expect(form.sent).toEqual([{ contacts: null }]);
  });

  it.each([
    ['true', true, ['Enter the tax id']],
    ['a text', 'yes', ['Enter the tax id']],
    ['false', false, null],
    ['no value', null, null],
  ])('reads required as one {{ }} that gives %s', (_name, isCompany, expected) => {
    const taxId = {
      type: 'textinput',
      path: 'taxId',
      validator: {
        type: 'string',
        required: '{{ $form.isCompany }}',
        minLength: 9,
        messages: { required: 'Enter the tax id' },
      },
    };
    const form = startForm([taxId], { isCompany, taxId: null });

    form.submit();

    expect(form.messages()).toEqual({ taxId: expected });
  });
});

describe('required with a value that is not a boolean', () => {
  // A rule that is one `{{ }}` can give such a value, and the widgets then show the required mark.
  it('makes an input of each type required', () => {
    for (const type of types) {
      expect(messagesOf({ type, required: 'Acme' }, null)).toEqual([DEFAULT_TEXT]);
      expect(messagesOf({ type, required: 1 }, null)).toEqual([DEFAULT_TEXT]);
      expect(messagesOf({ type, required: 0 }, null)).toEqual([]);
      expect(messagesOf({ type, required: '' }, null)).toEqual([]);
    }
  });

  it('refuses an empty list of a required list', () => {
    expect(messagesOf({ type: 'array', required: 'Acme' }, [])).toEqual([DEFAULT_TEXT]);
    expect(messagesOf({ type: 'files', required: 'Acme' }, [])).toEqual([DEFAULT_TEXT]);
  });
});
