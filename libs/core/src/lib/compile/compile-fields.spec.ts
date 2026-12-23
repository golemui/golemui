import { describe, expect, it } from 'vitest';
import { formDefDecoder } from '../form';
import { ExpressionRejectedError } from '../utils/justin';
import { compileForm } from './compile-form';
import {
  type CompiledCandidate,
  type CompiledField,
  type CompiledForm,
  type CompiledValue,
  type CompiledWidget,
} from './compiled-form';

/**
 * The compiled fields of a widget: the fields of its kind, its props and its events, each with
 * the values that the definition gives it for each state.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/compile/compile-fields.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

type Definition = { states?: Record<string, string>; form: unknown[] };

/** Decodes a definition as `INITIALIZE` does, with the root layout around the widgets. */
const decode = ({ states, form }: Definition) =>
  formDefDecoder.parse({
    states,
    form: { uid: '', kind: 'layout', type: 'grid', children: form },
  });

const compile = (definition: Definition): CompiledForm => compileForm(decode(definition), 'warn');

const allWidgets = (widget: CompiledWidget | undefined): CompiledWidget[] => {
  if (widget === undefined) {
    return [];
  }
  return [
    widget,
    ...widget.children.flatMap(allWidgets),
    ...allWidgets(widget.repeater?.rowLayout),
  ];
};

const widgetOf = (compiled: CompiledForm, uid: string): CompiledWidget => {
  const widget = allWidgets(compiled.root).find((candidate) => candidate.source.uid === uid);
  if (widget === undefined) {
    throw new Error(`The compiled form has no widget with the uid ${uid}`);
  }
  return widget;
};

const fieldOf = <Field extends CompiledField>(fields: Field[], key: string): Field => {
  const field = fields.find((candidate) => candidate.key === key);
  if (field === undefined) {
    throw new Error(`No compiled field has the key ${key}`);
  }
  return field;
};

/** The value of a field for the key without a state suffix. */
const baseValueOf = (fields: CompiledField[], key: string): CompiledValue => {
  const candidates = fieldOf(fields, key).candidates;
  return candidates[candidates.length - 1].value;
};

const statesOf = (field: CompiledField): (string | undefined)[] =>
  field.candidates.map((candidate: CompiledCandidate) => candidate.state);

const keysOf = (fields: CompiledField[]): string[] => fields.map((field) => field.key);

/** The texts of a text with `{{ }}`, and each expression of it as written. */
const partsOf = (value: CompiledValue): (string | { source: string })[] =>
  value.kind === 'interpolation'
    ? value.parts.map((part) => (typeof part === 'string' ? part : { source: part.source }))
    : [];

const heading = (props: unknown, more: Record<string, unknown> = {}) => ({
  uid: 'title',
  kind: 'display',
  type: 'heading',
  props,
  ...more,
});

const textInput = (more: Record<string, unknown> = {}) => ({
  uid: 'name',
  kind: 'input',
  type: 'textinput',
  path: 'name',
  ...more,
});

/** The compiled props of a heading with these props. */
const propFieldsOf = (props: unknown, states?: Record<string, string>) =>
  widgetOf(compile({ states, form: [heading(props)] }), 'title').propFields;

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('the compiled fields of a widget', () => {
  describe('the fields of each kind', () => {
    it.each([
      ['display', { uid: 'w', kind: 'display', type: 'heading' }, ['size', 'include', 'exclude']],
      [
        'action',
        { uid: 'w', kind: 'action', type: 'button' },
        ['size', 'include', 'exclude', 'label', 'disabled', 'actionType'],
      ],
      [
        'input',
        { uid: 'w', kind: 'input', type: 'textinput', path: 'w' },
        [
          'size',
          'include',
          'exclude',
          'label',
          'disabled',
          'readonly',
          'validator',
          'path',
          'defaultValue',
        ],
      ],
      [
        'layout',
        { uid: 'w', kind: 'layout', type: 'grid', children: [] },
        ['size', 'include', 'exclude'],
      ],
    ])('has every field of a %s widget, also the ones that are not set', (_kind, widget, keys) => {
      const compiled = widgetOf(compile({ form: [widget] }), 'w');

      expect(keysOf(compiled.coreFields)).toEqual(keys);
      expect(baseValueOf(compiled.coreFields, 'size')).toEqual({
        kind: 'constant',
        value: undefined,
      });
    });

    it('takes the path of an input from the row of the input, not from the definition', () => {
      const compiled = widgetOf(compile({ form: [textInput()] }), 'name');

      expect(fieldOf(compiled.coreFields, 'path').candidates).toEqual([
        { state: undefined, value: { kind: 'path' } },
      ]);
    });

    it('keeps a default value with braces as it is', () => {
      const compiled = widgetOf(
        compile({ form: [textInput({ defaultValue: '{{ $form.other }}' })] }),
        'name',
      );

      expect(baseValueOf(compiled.coreFields, 'defaultValue')).toEqual({
        kind: 'constant',
        value: '{{ $form.other }}',
      });
    });

    it('keeps a validator object as the object of the definition', () => {
      const validator = { required: true, key: 5 };
      const compiled = widgetOf(compile({ form: [textInput({ validator })] }), 'name');

      const value = baseValueOf(compiled.coreFields, 'validator');
      expect(value.kind).toBe('constant');
      expect(value.kind === 'constant' && value.value).toBe(validator);
    });

    it('reads a validator with a text key as a translation config', () => {
      const compiled = widgetOf(
        compile({ form: [textInput({ validator: { key: 'rules.name' } })] }),
        'name',
      );

      expect(baseValueOf(compiled.coreFields, 'validator').kind).toBe('translation');
    });

    it('compiles the condition of a disabled or readonly rule with when', () => {
      const compiled = widgetOf(
        compile({
          form: [
            textInput({ disabled: { when: '$form.locked' }, readonly: { when: '$form.sent' } }),
          ],
        }),
        'name',
      );

      expect(baseValueOf(compiled.coreFields, 'disabled')).toMatchObject({
        kind: 'flag',
        flag: 'disabled',
        condition: { source: '$form.locked' },
      });
      expect(baseValueOf(compiled.coreFields, 'readonly')).toMatchObject({
        kind: 'flag',
        flag: 'readonly',
        condition: { source: '$form.sent' },
      });
    });

    it('keeps a boolean disabled or readonly as a value', () => {
      const compiled = widgetOf(
        compile({ form: [textInput({ disabled: true, readonly: false })] }),
        'name',
      );

      expect(baseValueOf(compiled.coreFields, 'disabled')).toEqual({
        kind: 'constant',
        value: true,
      });
      expect(baseValueOf(compiled.coreFields, 'readonly')).toEqual({
        kind: 'constant',
        value: false,
      });
    });
  });

  describe('texts and translations', () => {
    it('keeps a text without braces as it is', () => {
      const compiled = widgetOf(compile({ form: [textInput({ label: 'Name' })] }), 'name');

      expect(baseValueOf(compiled.coreFields, 'label')).toEqual({
        kind: 'constant',
        value: 'Name',
      });
    });

    it('splits a text into its texts and its expressions, each expression without spaces around it', () => {
      const compiled = widgetOf(
        compile({ form: [textInput({ label: 'Hi {{ $form.first }}, {{$form.last}}!' })] }),
        'name',
      );

      const value = baseValueOf(compiled.coreFields, 'label');
      const parts = value.kind === 'interpolation' ? value.parts : [];
      expect(
        parts.map((part) => (typeof part === 'string' ? part : { source: part.source })),
      ).toEqual(['Hi ', { source: '$form.first' }, ', ', { source: '$form.last' }, '!']);
      const [, first] = parts;
      expect(typeof first !== 'string' && first.evaluate({ $form: { first: 'Ada' } })).toBe('Ada');
    });

    it.each(['a {{ b', '{{ $form.a', '{{ $form.a }', 'a }} b {{', '{ { $form.a } }', '{{'])(
      'keeps the text %s as it is, because it has no complete expression',
      (text) => {
        expect(baseValueOf(propFieldsOf({ text }), 'text')).toEqual({
          kind: 'constant',
          value: text,
        });
      },
    );

    it.each([
      ['Total: {{ ({ n: $form.n }).n }}', ['Total: ', { source: '({ n: $form.n }).n' }, '']],
      ['a{{}}b', ['a', { source: '' }, 'b']],
      ['a {{ b }} c {{ d', ['a ', { source: 'b' }, ' c {{ d']],
      ['{{ $form.a }}}', ['', { source: '$form.a' }, '}']],
      ['{{ {a: {b: 1}} }}', ['', { source: '{a: {b: 1' }, ' }}']],
      ['{{ $form.a }}{{ $form.b }}', ['', { source: '$form.a' }, '', { source: '$form.b' }, '']],
      [' {{ $form.a }}', [' ', { source: '$form.a' }, '']],
      ['{{ $form.a }} ', ['', { source: '$form.a' }, ' ']],
      ['{{ $form.a }}\n', ['', { source: '$form.a' }, '\n']],
    ])('ends each expression of the text %j at the first }} after its {{', (text, expected) => {
      expect(partsOf(baseValueOf(propFieldsOf({ text }), 'text'))).toEqual(expected);
    });

    it('gives the text of the result of an expression that has text around it', () => {
      const value = baseValueOf(propFieldsOf({ text: 'Next: {{ $form.n }}.' }), 'text');
      const expression = value.kind === 'interpolation' ? value.parts[1] : undefined;
      const textFor = (n: unknown) =>
        typeof expression === 'object' ? expression.evaluate({ $form: { n } }) : undefined;

      expect(textFor(5)).toBe('5');
      expect(textFor(false)).toBe('false');
      expect(textFor(null)).toBe('');
      expect(textFor(undefined)).toBe('');
      expect(textFor(['a', 'b'])).toBe('a,b');
    });

    it('keeps the error of a rejected expression in a text', () => {
      const value = baseValueOf(propFieldsOf({ text: 'Tags: {{ $form.tags.pop() }}' }), 'text');

      const expression = value.kind === 'interpolation' ? value.parts[1] : undefined;
      expect(typeof expression === 'object' && expression.failure).toBeInstanceOf(
        ExpressionRejectedError,
      );
    });

    it('compiles a translation config with its params', () => {
      const label = {
        key: 'greeting',
        default: 'Hello',
        params: { name: '$form.name', count: 3, style: '$5.00', other: '$formatted' },
      };
      const compiled = widgetOf(compile({ form: [textInput({ label })] }), 'name');

      const value = baseValueOf(compiled.coreFields, 'label');
      expect(value.kind).toBe('translation');
      const translation = value.kind === 'translation' ? value : undefined;
      expect(translation?.config).toEqual(label);
      expect(
        translation?.params?.map((param) =>
          'expression' in param ? { name: param.name, source: param.expression.source } : param,
        ),
      ).toEqual([
        { name: 'name', source: '$form.name' },
        { name: 'count', value: 3 },
        { name: 'style', value: '$5.00' },
        // A text that starts with a scope name is an expression.
        { name: 'other', source: '$formatted' },
      ]);
    });

    it('compiles a param that starts with a configured name as an expression', () => {
      const label = { key: 'greet', params: { name: '$sources.customer', other: '$route' } };
      const paramsOf = (metaScopeRoots: readonly string[] | undefined) => {
        const compiled = widgetOf(
          compileForm(decode({ form: [textInput({ label })] }), 'warn', undefined, metaScopeRoots),
          'name',
        );
        const value = baseValueOf(compiled.coreFields, 'label');
        return (value.kind === 'translation' ? value.params : undefined)?.map((param) =>
          'expression' in param ? { name: param.name, source: param.expression.source } : param,
        );
      };

      expect(paramsOf(['sources'])).toEqual([
        { name: 'name', source: '$sources.customer' },
        { name: 'other', value: '$route' },
      ]);
      expect(paramsOf(undefined)).toEqual([
        { name: 'name', value: '$sources.customer' },
        { name: 'other', value: '$route' },
      ]);
    });

    it('compiles no params for a translation config without params', () => {
      const compiled = widgetOf(
        compile({ form: [textInput({ label: { key: 'greeting' } })] }),
        'name',
      );

      const value = baseValueOf(compiled.coreFields, 'label');
      expect(value.kind === 'translation' && value.params).toBeUndefined();
    });
  });

  describe('a value that is exactly one template', () => {
    /** The expression as written, for a value whose result keeps its type. */
    const sourceOf = (value: CompiledValue): string | undefined =>
      value.kind === 'expression' ? value.expression.source : undefined;

    it.each([
      ['{{ $form.items }}', '$form.items'],
      ['{{$form.items}}', '$form.items'],
      ['{{\n  $form.items\n}}', '$form.items'],
      ['{{ $fn.f({ a: 1 }).a }}', '$fn.f({ a: 1 }).a'],
      ['{{ $form.fields ?? {} }}', '$form.fields ?? {}'],
      ["{{ { type: 'number', minimum: $form.min } }}", "{ type: 'number', minimum: $form.min }"],
      ['{{}}', ''],
      ['{{   }}', ''],
    ])(
      'compiles the prop value %j as one expression, without the spaces around it',
      (text, source) => {
        const value = baseValueOf(propFieldsOf({ rows: text }), 'rows');

        expect(value.kind).toBe('expression');
        expect(sourceOf(value)).toBe(source);
      },
    );

    it('gives the result of the expression as it is', () => {
      const items = [{ id: 'a' }];
      const value = baseValueOf(propFieldsOf({ rows: '{{ $form.items }}' }), 'rows');
      const expression = value.kind === 'expression' ? value.expression : undefined;

      expect(expression?.evaluate({ $form: { items } })).toBe(items);
      expect(expression?.evaluate({ $form: { items: 2 } })).toBe(2);
      expect(expression?.evaluate({ $form: { items: null } })).toBeNull();
      expect(expression?.evaluate({ $form: {} })).toBeUndefined();
    });

    it('compiles a validator that is one template as one expression', () => {
      const validator = "{{ { type: 'number', minimum: $form.min } }}";
      const compiled = widgetOf(compile({ form: [textInput({ validator })] }), 'name');

      expect(sourceOf(baseValueOf(compiled.coreFields, 'validator'))).toBe(
        "{ type: 'number', minimum: $form.min }",
      );
    });

    it('compiles the label of an input that is one template as a text, because that label is always a text', () => {
      const compiled = widgetOf(
        compile({ form: [textInput({ label: '{{ $form.count }}' })] }),
        'name',
      );

      const value = baseValueOf(compiled.coreFields, 'label');
      expect(partsOf(value)).toEqual(['', { source: '$form.count' }, '']);
      const expression = value.kind === 'interpolation' ? value.parts[1] : undefined;
      expect(typeof expression === 'object' && expression.evaluate({ $form: { count: 0 } })).toBe(
        '0',
      );
    });

    it('compiles a prop named label that is one template as one expression, as every other prop', () => {
      const value = baseValueOf(propFieldsOf({ label: '{{ $form.count }}' }), 'label');

      expect(value.kind).toBe('expression');
      expect(sourceOf(value)).toBe('$form.count');
      const expression = value.kind === 'expression' ? value.expression : undefined;
      expect(expression?.evaluate({ $form: { count: 0 } })).toBe(0);
    });

    it('compiles each value of a key with a state suffix on its own', () => {
      const fields = propFieldsOf(
        { rows: '{{ $form.all }}', 'rows.vip': '{{ $form.best }}', 'rows.empty': 'No rows' },
        { vip: 'true', empty: 'true' },
      );

      expect(
        fieldOf(fields, 'rows').candidates.map(({ state, value }) => [
          state,
          value.kind,
          sourceOf(value),
        ]),
      ).toEqual([
        ['empty', 'constant', undefined],
        ['vip', 'expression', '$form.best'],
        [undefined, 'expression', '$form.all'],
      ]);
    });

    it('keeps the error of a rejected expression', () => {
      const value = baseValueOf(propFieldsOf({ rows: '{{ $form.tags.pop() }}' }), 'rows');

      expect(value.kind === 'expression' && value.expression.failure).toBeInstanceOf(
        ExpressionRejectedError,
      );
    });

    it('keeps the error of an expression that does not parse', () => {
      const value = baseValueOf(propFieldsOf({ rows: '{{ $form..x }}' }), 'rows');

      expect(value.kind === 'expression' && value.expression.failure).toBeInstanceOf(SyntaxError);
    });

    it('keeps the warning of an issue that the expression policy allows', () => {
      const value = baseValueOf(propFieldsOf({ rows: "{{ $form.code.padEnd(4, '-') }}" }), 'rows');

      expect(value.kind === 'expression' && value.expression.warning).toContain(
        'The method "padEnd" is not in the list of allowed methods',
      );
    });

    it('keeps a param of a translation config that is one template as the text of the definition', () => {
      const label = { key: 'greeting', params: { name: '{{ $form.name }}' } };
      const compiled = widgetOf(compile({ form: [textInput({ label })] }), 'name');

      const value = baseValueOf(compiled.coreFields, 'label');
      expect(value.kind === 'translation' && value.params).toEqual([
        { name: 'name', value: '{{ $form.name }}' },
      ]);
    });
  });

  describe('a validator object with a value that is exactly one template', () => {
    /** The compiled `validator` of an input, for the key without a state suffix. */
    const validatorOf = (validator: unknown): CompiledValue =>
      baseValueOf(
        widgetOf(compile({ form: [textInput({ validator })] }), 'name').coreFields,
        'validator',
      );

    /** Each key of a compiled validator object, with its value or with its expression as written. */
    const rulesOf = (value: CompiledValue): [string, unknown][] =>
      value.kind === 'validatorObject'
        ? value.rules.map((rule) => [
            rule.key,
            'expression' in rule ? { source: rule.expression.source } : rule.value,
          ])
        : [];

    /** The compiled expression of the key at a position of a compiled validator object. */
    const expressionOf = (value: CompiledValue, position: number) => {
      const rule = value.kind === 'validatorObject' ? value.rules[position] : undefined;
      return rule !== undefined && 'expression' in rule ? rule.expression : undefined;
    };

    it('compiles each value of the first level that is one template as one expression', () => {
      const messages = { minimum: 'At least {{ $form.min }}' };
      const value = validatorOf({
        type: 'number',
        minimum: '{{ $form.min }}',
        maximum: 10,
        required: '{{$form.isCompany}}',
        messages,
      });

      expect(rulesOf(value)).toEqual([
        ['type', 'number'],
        ['minimum', { source: '$form.min' }],
        ['maximum', 10],
        ['required', { source: '$form.isCompany' }],
        ['messages', messages],
      ]);
      const lastRule = value.kind === 'validatorObject' ? value.rules[4] : undefined;
      expect(lastRule !== undefined && 'value' in lastRule && lastRule.value).toBe(messages);
    });

    it('gives the result of the expression of a rule as it is', () => {
      const expression = expressionOf(
        validatorOf({ type: 'number', minimum: '{{ $form.min }}' }),
        1,
      );

      expect(expression?.evaluate({ $form: { min: 5 } })).toBe(5);
      expect(expression?.evaluate({ $form: { min: null } })).toBeNull();
      expect(expression?.reads).toEqual(['$form']);
    });

    it.each([
      ['a space before the template', ' {{ $form.min }}'],
      ['a text after the template', '{{ $form.min }} items'],
      ['two templates', '{{ $form.a }}{{ $form.b }}'],
      ['no template', 'five'],
    ])('keeps a value with %s as the text of the definition', (_case, text) => {
      const value = validatorOf({ type: 'string', pattern: text, minLength: '{{ $form.n }}' });

      expect(rulesOf(value)).toEqual([
        ['type', 'string'],
        ['pattern', text],
        ['minLength', { source: '$form.n' }],
      ]);
    });

    it('keeps a validator object with a template only below its first level as the object of the definition', () => {
      const validator = {
        type: 'number',
        minimum: 5,
        messages: { minimum: '{{ $form.min }}' },
        limits: ['{{ $form.min }}'],
      };

      const value = validatorOf(validator);

      expect(value.kind).toBe('constant');
      expect(value.kind === 'constant' && value.value).toBe(validator);
    });

    it.each([
      ['a list', ['{{ $form.min }}']],
      [
        'an object of a class',
        new (class Rules {
          minimum = '{{ $form.min }}';
        })(),
      ],
    ])('does not search %s for a template', (_case, validator) => {
      const value = validatorOf(validator);

      expect(value.kind).toBe('constant');
      expect(value.kind === 'constant' && value.value).toBe(validator);
    });

    it('searches an object with no prototype', () => {
      const validator: Record<string, unknown> = Object.create(null);
      validator['type'] = 'number';
      validator['minimum'] = '{{ $form.min }}';

      expect(rulesOf(validatorOf(validator))).toEqual([
        ['type', 'number'],
        ['minimum', { source: '$form.min' }],
      ]);
    });

    it('reads each value of an object with no template one time, and keeps the object', () => {
      let reads = 0;
      const validator = {
        type: 'number',
        get minimum(): number {
          reads += 1;
          return 5;
        },
      };

      const value = validatorOf(validator);

      expect(value.kind === 'constant' && value.value).toBe(validator);
      expect(reads).toBe(1);
    });

    it('compiles a template that a getter gives', () => {
      const validator = {
        type: 'number',
        get minimum(): string {
          return '{{ $form.min }}';
        },
      };

      expect(rulesOf(validatorOf(validator))).toEqual([
        ['type', 'number'],
        ['minimum', { source: '$form.min' }],
      ]);
    });

    it.each([
      ['with no template', {}],
      ['with a template in another key', { required: '{{ $form.must }}' }],
    ])('keeps the error of a value whose read throws, in an object %s', (_case, rules) => {
      const validator = {
        type: 'number',
        ...rules,
        get minimum(): number {
          throw new Error('no minimum');
        },
      };

      expect(validatorOf(validator)).toEqual({ kind: 'failure', error: new Error('no minimum') });
    });

    it('compiles the validator of each state on its own', () => {
      const compiled = widgetOf(
        compile({
          states: { vip: 'true' },
          form: [
            textInput({
              validator: { type: 'number', minimum: 0 },
              'validator.vip': { type: 'number', minimum: '{{ $form.vipMinimum }}' },
            }),
          ],
        }),
        'name',
      );

      expect(
        fieldOf(compiled.coreFields, 'validator').candidates.map(({ state, value }) => [
          state,
          value.kind,
          rulesOf(value),
        ]),
      ).toEqual([
        [
          'vip',
          'validatorObject',
          [
            ['type', 'number'],
            ['minimum', { source: '$form.vipMinimum' }],
          ],
        ],
        [undefined, 'constant', []],
      ]);
    });

    it('keeps the error of a rule expression that does not parse', () => {
      const value = validatorOf({ type: 'number', minimum: '{{ $form..min }}' });

      expect(expressionOf(value, 1)?.failure).toBeInstanceOf(SyntaxError);
    });

    it('keeps the error of a rule expression that the check rejects', () => {
      const value = validatorOf({ type: 'number', minimum: '{{ $form.limits.pop() }}' });

      expect(expressionOf(value, 1)?.failure).toBeInstanceOf(ExpressionRejectedError);
    });

    it('reads a validator object with a text key as a translation config, also when a rule is one template', () => {
      const value = validatorOf({ key: 'rules.amount', minimum: '{{ $form.min }}' });

      expect(value.kind).toBe('translation');
    });

    it('marks the widget only when a rule reads $errors', () => {
      const withErrors = compile({
        form: [textInput({ validator: { type: 'string', required: '{{ $errors.other }}' } })],
      });
      const withData = compile({
        form: [textInput({ validator: { type: 'string', required: '{{ $form.other }}' } })],
      });

      expect(widgetOf(withErrors, 'name').readsErrorsBelow).toBe(true);
      expect(widgetOf(withData, 'name').readsErrorsBelow).toBe(false);
    });
  });

  describe('state suffixes', () => {
    const states = { 'on:deep': 'true', on: 'true', longer: 'true', b: 'true', a: 'true' };

    it('lists the value of each declared state, the most parts first and then the last declared first, and then the value without a suffix', () => {
      const compiled = widgetOf(
        compile({
          states,
          form: [
            textInput({
              label: 'base',
              'label.a': 'A',
              'label.on': 'ON',
              'label.on:deep': 'ON_DEEP',
              'label.b': 'B',
              'label.longer': 'LONGER',
            }),
          ],
        }),
        'name',
      );

      // `a` is declared last, so it comes first among the names with one part.
      expect(statesOf(fieldOf(compiled.coreFields, 'label'))).toEqual([
        'on:deep',
        'a',
        'b',
        'longer',
        'on',
        undefined,
      ]);
      expect(fieldOf(compiled.coreFields, 'label').candidates[0].value).toEqual({
        kind: 'constant',
        value: 'ON_DEEP',
      });
    });

    it('has no value for a suffix with a state that is not declared', () => {
      const fields = propFieldsOf({ text: 'base', 'text.unknown': 'never' }, states);

      expect(statesOf(fieldOf(fields, 'text'))).toEqual([undefined]);
    });

    it('has a value for a suffixed null, and none for a suffixed undefined', () => {
      const fields = propFieldsOf({ text: 'base', 'text.a': null, 'text.b': undefined }, states);

      expect(fieldOf(fields, 'text').candidates).toEqual([
        { state: 'a', value: { kind: 'constant', value: null } },
        { state: undefined, value: { kind: 'constant', value: 'base' } },
      ]);
    });

    it('has the value undefined without a suffix for a prop that only suffixed keys set', () => {
      const fields = propFieldsOf({ 'text.a': 'A' }, states);

      expect(fieldOf(fields, 'text').candidates).toEqual([
        { state: 'a', value: { kind: 'constant', value: 'A' } },
        { state: undefined, value: { kind: 'constant', value: undefined } },
      ]);
    });

    it('gives a key that starts with a dot an empty name', () => {
      const fields = propFieldsOf({ '.a': 'A' }, states);

      expect(fields.map((field) => [field.key, field.candidates])).toEqual([
        [
          '',
          [
            { state: 'a', value: { kind: 'constant', value: 'A' } },
            { state: undefined, value: { kind: 'constant', value: undefined } },
          ],
        ],
      ]);
    });

    it('compiles the condition of a suffixed when rule', () => {
      const compiled = widgetOf(
        compile({
          states,
          form: [textInput({ disabled: false, 'disabled.a': { when: '$form.x' } })],
        }),
        'name',
      );

      const disabled = fieldOf(compiled.coreFields, 'disabled');
      expect(disabled.candidates).toMatchObject([
        { state: 'a', value: { kind: 'flag', flag: 'disabled', condition: { source: '$form.x' } } },
        { state: undefined, value: { kind: 'constant', value: false } },
      ]);
      expect(compiled.conditions).toEqual({ disabled });
    });
  });

  describe('the props', () => {
    it('has one field for each prop name, in the order of the definition', () => {
      const fields = propFieldsOf(
        { text: 'a', 'text.on': 'b', level: 2, 'level.on': 3, 'hint.on': 'c' },
        { on: 'true' },
      );

      expect(keysOf(fields)).toEqual(['text', 'level', 'hint']);
    });

    it('has no prop field for a widget without props', () => {
      expect(propFieldsOf(undefined)).toEqual([]);
    });

    it('keeps an array or an object without a translation config as the object of the definition', () => {
      const options = [{ key: 'a', label: 'A' }, { value: 2 }];
      const fields = propFieldsOf({ options });

      const value = baseValueOf(fields, 'options');
      expect(value.kind).toBe('constant');
      expect(value.kind === 'constant' && value.value).toBe(options);
    });

    it('finds the translation configs inside the arrays and the objects of a prop', () => {
      const sections = [
        { id: 'one', title: { key: 'sections.one' } },
        { id: 'two', title: 'Two' },
        { id: 'three', items: [{ key: 'sections.three.item', params: { n: '$form.n' } }] },
      ];
      const fields = propFieldsOf({ sections });

      const value = baseValueOf(fields, 'sections');
      expect(value).toMatchObject({
        kind: 'nested',
        entries: [
          {
            key: 0,
            value: { kind: 'nested', entries: [{ key: 'title', value: { kind: 'translation' } }] },
          },
          {
            key: 2,
            value: {
              kind: 'nested',
              entries: [
                {
                  key: 'items',
                  value: { kind: 'nested', entries: [{ key: 0, value: { kind: 'translation' } }] },
                },
              ],
            },
          },
        ],
      });
      expect(value.kind === 'nested' && value.source).toBe(sections);
      expect(
        value.kind === 'nested' &&
          value.entries[0].value.kind === 'nested' &&
          value.entries[0].value.source,
      ).toBe(sections[0]);
    });

    it.each([
      ['a key that is no text', { key: 5 }],
      ['another key next to key, params and default', { key: 'a', label: 'A' }],
      ['a default that is no text', { key: 'a', default: 5 }],
      ['params that are no object', { key: 'a', params: ['x'] }],
    ])('does not read an object inside a prop with %s as a translation config', (_case, item) => {
      const items = [item];

      expect(baseValueOf(propFieldsOf({ items }), 'items')).toEqual({
        kind: 'constant',
        value: items,
      });
    });

    it('reads an object with a text key as a translation config at the first level of a prop', () => {
      const fields = propFieldsOf({ option: { key: 'es', label: 'Spanish' } });

      expect(baseValueOf(fields, 'option').kind).toBe('translation');
    });

    it('does not search the params of a translation config for more translation configs', () => {
      const fields = propFieldsOf({
        text: { key: 'greeting', params: { name: { key: 'names.ada' } } },
      });

      const value = baseValueOf(fields, 'text');
      expect(value.kind).toBe('translation');
      expect(value.kind === 'translation' && value.params).toEqual([
        { name: 'name', value: { key: 'names.ada' } },
      ]);
    });

    it('does not compile a text with braces inside an array of a prop', () => {
      const items = ['{{ $form.a }}'];

      expect(baseValueOf(propFieldsOf({ items }), 'items')).toEqual({
        kind: 'constant',
        value: items,
      });
    });

    it('keeps the error of an empty place of an array, after the entries before the place', () => {
      // eslint-disable-next-line no-sparse-arrays
      const fields = propFieldsOf({ items: [{ key: 'a' }, , { key: 'c' }] });

      const value = baseValueOf(fields, 'items');
      const entries = value.kind === 'nested' ? value.entries : [];
      expect(entries.map((entry) => [entry.key, entry.value.kind])).toEqual([
        [0, 'translation'],
        [1, 'failure'],
      ]);
      const [, emptyPlace] = entries;
      expect(emptyPlace.value.kind === 'failure' && emptyPlace.value.error).toBeInstanceOf(
        TypeError,
      );
    });

    it('keeps the error of a prop whose read throws, for the key without a suffix and for a suffixed key', () => {
      const props = {
        get text(): string {
          throw new Error('no text');
        },
        get 'text.a'(): string {
          throw new Error('no text for a');
        },
        hint: 'still compiled',
      };
      const widget = { uid: 'title', kind: 'display', type: 'heading', props };
      const decoded = decode({ states: { a: 'true' }, form: [] });
      // The decoder reads every prop one time, so the widget gets these props after the decode.
      decoded.form.children.push(widget as never);

      const fields = widgetOf(compileForm(decoded, 'warn'), 'title').propFields;

      expect(fieldOf(fields, 'text').candidates).toEqual([
        { state: 'a', value: { kind: 'failure', error: new Error('no text for a') } },
        { state: undefined, value: { kind: 'failure', error: new Error('no text') } },
      ]);
      expect(baseValueOf(fields, 'hint')).toEqual({ kind: 'constant', value: 'still compiled' });
    });

    it('reads only the keys that the props have, so props that refuse another key compile', () => {
      const props = new Proxy(
        { text: 'Hello' },
        {
          get(target: Record<string, unknown>, key: string): unknown {
            if (!(key in target)) {
              throw new Error(`unknown prop ${key}`);
            }
            return target[key];
          },
        },
      );
      const widget = { uid: 'title', kind: 'display', type: 'heading', props };
      const decoded = decode({ states: { a: 'true', b: 'true' }, form: [] });
      decoded.form.children.push(widget as never);

      const fields = widgetOf(compileForm(decoded, 'warn'), 'title').propFields;

      expect(fieldOf(fields, 'text').candidates).toEqual([
        { state: undefined, value: { kind: 'constant', value: 'Hello' } },
      ]);
    });

    it('compiles one time an array that two props use', () => {
      const options = [{ label: { key: 'options.first' } }];
      const compiled = compile({
        form: [
          { uid: 'first', kind: 'display', type: 'heading', props: { options } },
          { uid: 'second', kind: 'display', type: 'heading', props: { options } },
        ],
      });

      const first = baseValueOf(widgetOf(compiled, 'first').propFields, 'options');
      const second = baseValueOf(widgetOf(compiled, 'second').propFields, 'options');

      expect(first.kind).toBe('nested');
      expect(second).toBe(first);
    });

    it.each([
      ['with a translation config', { key: 'leaf' }, 'nested'],
      ['without a translation config', { value: 'leaf' }, 'constant'],
    ])(
      'compiles in a short time a value whose objects are used many times, %s',
      (_case, leaf, kind) => {
        // 40 levels. Each level uses the level below it two times, so a search that visits
        // each use of an object would visit the leaf 2 to the power of 40 times.
        let node: Record<string, unknown> = { leaf };
        for (let level = 0; level < 40; level++) {
          node = { yes: node, no: node };
        }

        const value = baseValueOf(propFieldsOf({ tree: node }), 'tree');

        expect(value.kind).toBe(kind);
      },
    );

    it.each(['__proto__', 'constructor', 'prototype'])(
      'keeps an error for a prop with the name %s',
      (name) => {
        const props = JSON.parse(`{ "${name}": "x", "text": "ok" }`) as unknown;

        const fields = propFieldsOf(props);

        expect(fieldOf(fields, name).nameError).toEqual(
          new Error(
            `Path "props.${name}" has the segment "${name}". A path cannot contain the segments __proto__, constructor or prototype.`,
          ),
        );
        expect(fieldOf(fields, 'text').nameError).toBeUndefined();
      },
    );

    it('has one field for each entry of props that are an array', () => {
      const fields = propFieldsOf(['a', 'b']);

      expect(keysOf(fields)).toEqual(['0', '1']);
      expect(baseValueOf(fields, '1')).toEqual({ kind: 'constant', value: 'b' });
    });

    it('does not search the row template of a repeater, and searches a prop template of another type', () => {
      const template = {
        uid: 'row',
        kind: 'layout',
        type: 'grid',
        children: [
          {
            uid: 'name',
            kind: 'input',
            type: 'textinput',
            path: 'users.items.name',
            label: { key: 'name' },
          },
        ],
      };
      const compiled = compile({
        form: [
          {
            uid: 'users',
            kind: 'input',
            type: 'repeater',
            path: 'users',
            props: { template, title: [{ key: 'users.title' }] },
          },
          heading({ template: [{ key: 'heading.template' }] }),
        ],
      });

      const users = widgetOf(compiled, 'users');
      const rowTemplate = fieldOf(users.propFields, 'template');
      expect(users.propFields.map((field) => [field.key, field.translatesNestedConfigs])).toEqual([
        ['template', false],
        ['title', true],
      ]);
      expect(rowTemplate.candidates[0].value.kind).toBe('constant');
      expect(baseValueOf(users.propFields, 'title').kind).toBe('nested');
      expect(baseValueOf(widgetOf(compiled, 'title').propFields, 'template').kind).toBe('nested');
    });
  });

  describe('the events', () => {
    it('has the five events of an action in the order of the decoder, with the suffixed names', () => {
      const compiled = widgetOf(
        compile({
          states: { edit: 'true' },
          form: [
            {
              uid: 'save',
              kind: 'action',
              type: 'button',
              on: { click: 'save{{ $form.mode }}', 'click.edit': 'update' },
            },
          ],
        }),
        'save',
      );

      expect(keysOf(compiled.onFields)).toEqual(['load', 'click', 'change', 'filter', 'blur']);
      // An event name is never a text with expressions.
      expect(fieldOf(compiled.onFields, 'click').candidates).toEqual([
        { state: 'edit', value: { kind: 'constant', value: 'update' } },
        { state: undefined, value: { kind: 'constant', value: 'save{{ $form.mode }}' } },
      ]);
      expect(baseValueOf(compiled.onFields, 'load')).toEqual({
        kind: 'constant',
        value: undefined,
      });
    });

    it('has no event field for an action without on', () => {
      const compiled = widgetOf(
        compile({ form: [{ uid: 'save', kind: 'action', type: 'button' }] }),
        'save',
      );

      expect(compiled.onFields).toEqual([]);
    });

    it.each(['display', 'layout'])('has no event field for a %s widget', (kind) => {
      const compiled = widgetOf(
        compile({ form: [{ uid: 'w', kind, type: 'x', children: [], on: { click: 'go' } }] }),
        'w',
      );

      expect(compiled.onFields).toEqual([]);
    });
  });
});
