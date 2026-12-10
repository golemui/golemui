import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nParams, type I18nTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type ExpressionFunctions } from '../shared';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * A validator object whose first level has a value that is exactly one `{{ }}`, checked through
 * the reducer. The validators get a new object with the result of each such value.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.validator-rules.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

type Rules = { required?: boolean; minimum?: number; pattern?: string };

/**
 * @returns A validators function that supports `required`, `minimum` and `pattern`, and the list
 *   of the validator objects that it got. A `pattern` that is no pattern throws, as `new RegExp`
 *   does.
 */
const makeValidators = () => {
  const seen: unknown[] = [];
  const validators: ValidatorFn<Rules> = (validator): StandardSchemaV1 => {
    seen.push(validator);
    const pattern =
      typeof validator?.pattern === 'string' ? new RegExp(validator.pattern) : undefined;
    return {
      '~standard': {
        version: 1,
        vendor: 'reducer-spec',
        validate: (value: unknown) => {
          const isEmpty = value === undefined || value === null || value === '';
          if (validator?.required === true && isEmpty) {
            return { issues: [{ message: 'required' }] };
          }
          const minimum = validator?.minimum;
          if (typeof minimum === 'number' && typeof value === 'number' && value < minimum) {
            return { issues: [{ message: `minimum ${minimum}` }] };
          }
          if (pattern !== undefined && !pattern.test(String(value))) {
            return { issues: [{ message: 'pattern' }] };
          }
          return { value };
        },
      },
    };
  };
  return { validators, seen };
};

/** Gives `t(<key>)` for every key. */
const translator: I18nTranslator = {
  get lang() {
    return 'en-US';
  },
  translate: (key: TranslationKey, _params?: I18nParams): string => `t(${key})`,
  subscribe: () => () => undefined,
};

type Scenario = {
  /** The widgets of the form. */
  form: Record<string, unknown>[];
  states?: Record<string, string>;
  data?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  functions?: ExpressionFunctions;
  validators?: ValidatorFn<Rules>;
};

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setMeta = (meta: Record<string, unknown>): Action => ({
  type: 'SET_META',
  payload: { meta },
});

const replaceWith = (formDef: Record<string, unknown>): Action => ({
  type: 'REPLACE_DEFINITION',
  payload: { formDef },
});

const blur = (path: string, uid: string): Action => ({
  type: 'ATTEMPT_VALIDATION',
  payload: { reason: 'blur', path, uid },
});

const validateAllAction: Action = { type: 'VALIDATE_ALL' };

/** The two actions of a change of an input by the user. */
const keyPress = (path: string, value: unknown): Action[] => [
  { type: 'SET_WIDGET_DATA', payload: { path, data: value } },
  { type: 'ATTEMPT_VALIDATION', payload: { reason: 'change', path, uid: path } },
];

/**
 * Sends `INITIALIZE`, `SET_META` when the scenario has a meta, and `SET_DATA` to a new reducer.
 *
 * @returns The state after these actions, and the reducer for a test that sends more actions.
 */
const start = ({
  form,
  states,
  data = {},
  meta,
  functions = {},
  validators = makeValidators().validators,
}: Scenario) => {
  const reduce = reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: translator,
    functions,
  });
  const actions: Action[] = [
    {
      type: 'INITIALIZE',
      payload: { formName: 'test-form', formDef: states ? { states, form } : { form } },
    },
    ...(meta === undefined ? [] : [setMeta(meta)]),
    setData(data),
  ];
  return { state: actions.reduce(reduce, createInitialState('en-US')), reduce };
};

/** The computed widget of a uid. `undefined` while the widget is hidden or the form has an error. */
const calculatedOf = (state: State, uid: string) =>
  instancesByUid(state.instances).get(uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The computed `validator` of an input. */
const validatorOf = (state: State, uid = 'amount'): unknown =>
  (calculatedOf(state, uid).current as unknown as Record<string, unknown>)['validator'];

/** An input with the uid and the path `amount` and this validator. */
const amountWith = (validator: unknown, more: Record<string, unknown> = {}) => ({
  kind: 'input',
  uid: 'amount',
  type: 'textinput',
  path: 'amount',
  validator,
  ...more,
});

const textInput = (uid: string, more: Record<string, unknown> = {}) => ({
  kind: 'input',
  uid,
  type: 'textinput',
  path: uid,
  ...more,
});

/** A repeater whose row layout has the uid `<uid>-template`. */
const repeater = (uid: string, children: unknown[]) => ({
  kind: 'input',
  uid,
  type: 'repeater',
  path: uid,
  props: {
    template: { kind: 'layout', uid: `${uid}-template`, type: 'flex', children },
  },
});

/**
 * @returns A host function that returns its argument and counts its calls, and a function that
 *   gives the number of calls that a run makes.
 */
const makeCountedFunction = () => {
  let calls = 0;
  const functions = {
    same: (value: unknown) => {
      calls += 1;
      return value;
    },
  };
  const callsOf = (run: () => void): number => {
    const callsBefore = calls;
    run();
    return calls - callsBefore;
  };
  return { functions, callsOf };
};

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: a validator object with a rule that is exactly one template', () => {
  describe('the computed validator', () => {
    it.each([
      ['a number', 5],
      ['zero', 0],
      ['false', false],
      ['an empty text', ''],
      ['NaN', Number.NaN],
    ])('gives a rule the result of its expression with its type: %s', (_case, limit) => {
      const { state } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit },
      });

      expect(validatorOf(state)).toStrictEqual({ type: 'number', minimum: limit });
    });

    it('gives a rule a list or an object of the data as the same object', () => {
      const { state } = start({
        form: [
          amountWith({ type: 'string', enum: '{{ $form.allowed }}', own: '{{ $form.limits }}' }),
        ],
        data: { allowed: ['a', 'b'], limits: { low: 1 } },
      });

      const validator = validatorOf(state) as Record<string, unknown>;
      expect(validator['enum']).toBe(state.data['allowed']);
      expect(validator['own']).toBe(state.data['limits']);
    });

    it.each([
      ['null', '{{ $form.limit }}', { limit: null }],
      ['undefined', '{{ $form.limit }}', {}],
      ['undefined, from a template with no expression', '{{}}', {}],
    ])(
      'leaves out a rule whose result is %s, and keeps the order of the other keys',
      (_case, template, data) => {
        const { state } = start({
          form: [amountWith({ type: 'number', minimum: template, maximum: 10, required: true })],
          data,
        });

        const validator = validatorOf(state) as Record<string, unknown>;
        expect(Object.keys(validator)).toEqual(['type', 'maximum', 'required']);
        expect(validator).toStrictEqual({ type: 'number', maximum: 10, required: true });
      },
    );

    it('keeps a value of the definition that is null, because only a result leaves its key out', () => {
      const { state } = start({
        form: [amountWith({ type: 'number', minimum: null, maximum: '{{ $form.limit }}' })],
        data: { limit: 3 },
      });

      const validator = validatorOf(state) as Record<string, unknown>;
      expect(Object.keys(validator)).toEqual(['type', 'minimum', 'maximum']);
      expect(validator).toStrictEqual({ type: 'number', minimum: null, maximum: 3 });
    });

    it('evaluates no text of messages and no text with characters around the template', () => {
      const messages = { minimum: 'At least {{ $form.limit }}' };
      const { state } = start({
        form: [
          amountWith({
            type: 'number',
            minimum: '{{ $form.limit }}',
            pattern: '^{{ $form.limit }}',
            messages,
          }),
        ],
        data: { limit: 5 },
      });

      const validator = validatorOf(state) as Record<string, unknown>;
      expect(validator).toStrictEqual({
        type: 'number',
        minimum: 5,
        pattern: '^{{ $form.limit }}',
        messages: { minimum: 'At least {{ $form.limit }}' },
      });
      expect(validator['messages']).toBe(messages);
    });

    it('keeps an own key __proto__ of the definition as an own key', () => {
      // `JSON.parse` writes `__proto__` as an own key.
      const validator = JSON.parse(
        '{"type":"number","minimum":"{{ $form.limit }}","__proto__":{"polluted":true}}',
      );
      const { state } = start({ form: [amountWith(validator)], data: { limit: 5 } });

      const computed = validatorOf(state) as Record<string, unknown>;
      expect(Object.keys(computed)).toEqual(['type', 'minimum', '__proto__']);
      expect(computed['minimum']).toBe(5);
      expect(Object.getPrototypeOf(computed)).toBe(Object.prototype);
    });

    it('gives the rules of the active state', () => {
      const { state, reduce } = start({
        states: { vip: '$form.isVip === true' },
        form: [
          amountWith(
            { type: 'number', minimum: '{{ $form.limit }}' },
            { 'validator.vip': { type: 'number', minimum: '{{ $form.vipLimit }}' } },
          ),
        ],
        data: { limit: 5, vipLimit: 1 },
      });
      expect(validatorOf(state)).toStrictEqual({ type: 'number', minimum: 5 });

      const vip = reduce(state, setData({ limit: 5, vipLimit: 1, isVip: true }));

      expect(validatorOf(vip)).toStrictEqual({ type: 'number', minimum: 1 });
    });

    it('gives each row of a repeater the result for its own item', () => {
      const amount = {
        kind: 'input',
        uid: 'amount',
        type: 'textinput',
        path: 'rows.items.amount',
        validator: { type: 'number', minimum: '{{ $item.limit }}', maximum: '{{ $index }}' },
      };
      const { state } = start({
        form: [repeater('rows', [amount])],
        data: { rows: [{ limit: 1 }, { limit: 2 }] },
      });

      expect(validatorOf(state, 'amount[0]')).toStrictEqual({
        type: 'number',
        minimum: 1,
        maximum: 0,
      });
      expect(validatorOf(state, 'amount[1]')).toStrictEqual({
        type: 'number',
        minimum: 2,
        maximum: 1,
      });
    });
  });

  describe('the validation', () => {
    it('gives the validators the computed object', () => {
      const { validators, seen } = makeValidators();
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit: 5, amount: 3 },
        validators,
      });

      const validated = reduce(state, validateAllAction);

      expect(seen[seen.length - 1]).toBe(validatorOf(validated));
      expect(validated.validations['amount']).toEqual(['minimum 5']);
    });

    it('validates with the new limit after the data changes the limit', () => {
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit: 5, amount: 3 },
      });
      expect(reduce(state, validateAllAction).validations['amount']).toEqual(['minimum 5']);

      const lower = reduce(state, setData({ limit: 2, amount: 3 }));
      expect(validatorOf(lower)).toStrictEqual({ type: 'number', minimum: 2 });
      expect(reduce(lower, validateAllAction).validations['amount']).toBeNull();

      const noLimit = reduce(state, setData({ amount: 3 }));
      expect(validatorOf(noLimit)).toStrictEqual({ type: 'number' });
      expect(reduce(noLimit, validateAllAction).validations['amount']).toBeNull();
    });

    it('keeps the message of the input when the data changes the limit, until the next validation', () => {
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit: 5, amount: 3 },
      });
      const withMessage = reduce(state, validateAllAction);
      expect(withMessage.validations['amount']).toEqual(['minimum 5']);

      const lower = reduce(withMessage, setData({ limit: 2, amount: 3 }));

      expect(validatorOf(lower)).toStrictEqual({ type: 'number', minimum: 2 });
      expect(lower.validations['amount']).toEqual(['minimum 5']);
      expect(reduce(lower, validateAllAction).validations['amount']).toBeNull();
    });

    it('validates the input again when the user changes the input of the limit', () => {
      const { state, reduce } = start({
        form: [textInput('limit'), amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit: 2, amount: 3 },
      });
      expect(reduce(state, validateAllAction).validations['amount']).toBeNull();

      const higher = keyPress('limit', 5).reduce(reduce, state);

      expect(higher.validations['amount']).toEqual(['minimum 5']);
    });

    it('makes an input required only while the rule gives true', () => {
      const { state, reduce } = start({
        form: [amountWith({ type: 'string', required: '{{ $form.isCompany }}' })],
        data: { isCompany: true },
      });
      expect(reduce(state, validateAllAction).validations['amount']).toEqual(['required']);

      const person = reduce(state, setData({ isCompany: false }));

      expect(validatorOf(person)).toStrictEqual({ type: 'string', required: false });
      expect(reduce(person, validateAllAction).validations['amount']).toBeNull();
    });

    it('gives the input an error with code 60 for a result of a rule that the validators reject, as for a value of the definition', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const withPattern = (pattern: string) => amountWith({ type: 'string', pattern });
      const fromTemplate = start({
        form: [withPattern('{{ $form.regex }}')],
        data: { regex: '[', amount: 'abc' },
      });
      const fromDefinition = start({ form: [withPattern('[')], data: { amount: 'abc' } });

      const validated = fromTemplate.reduce(fromTemplate.state, validateAllAction);
      const validatedDefinition = fromDefinition.reduce(fromDefinition.state, validateAllAction);
      consoleError.mockRestore();

      expect(validated.formHealth).toEqual({ status: 'ok' });
      expect(validated.instances.errors).toMatchObject({
        amount: { code: 60, field: 'validator', hasGoodUpdate: true },
      });
      expect(validated.instances.errors).toEqual(validatedDefinition.instances.errors);
      expect(validated.validations).toEqual(validatedDefinition.validations);
    });

    it('validates with the next result of the rule after a result that the validators reject, and removes the error', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { state, reduce } = start({
        form: [textInput('regex'), amountWith({ type: 'string', pattern: '{{ $form.regex }}' })],
        data: { regex: '^a', amount: 'xyz' },
      });

      const rejected = keyPress('regex', '[').reduce(reduce, state);
      const corrected = keyPress('regex', '[x]').reduce(reduce, rejected);
      consoleError.mockRestore();

      expect(rejected.instances.errors).toMatchObject({
        amount: { code: 60, field: 'validator', hasGoodUpdate: true },
      });
      expect(rejected.validations['amount']).toEqual(['This field cannot be validated']);
      expect(corrected.instances.errors).toEqual({});
      expect(validatorOf(corrected)).toStrictEqual({ type: 'string', pattern: '[x]' });
      expect(corrected.validations['amount']).toBeNull();
    });
  });

  describe('between two computations', () => {
    it('keeps the validator object and the computed widget while no result of a rule changes', () => {
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit: 5 },
      });

      const next = reduce(state, setData({ limit: 5, other: 'a' }));

      expect(validatorOf(state)).toStrictEqual({ type: 'number', minimum: 5 });
      expect(validatorOf(next)).toBe(validatorOf(state));
      expect(calculatedOf(next, 'amount')).toBe(calculatedOf(state, 'amount'));
    });

    it('gives a new validator object when the result of a rule changes', () => {
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limit }}' })],
        data: { limit: 5 },
      });

      const next = reduce(state, setData({ limit: 6 }));

      expect(validatorOf(state)).toStrictEqual({ type: 'number', minimum: 5 });
      expect(validatorOf(next)).toStrictEqual({ type: 'number', minimum: 6 });
    });

    it('evaluates a rule again only when a value that it reads changes', () => {
      const { functions, callsOf } = makeCountedFunction();
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $fn.same($meta.limit) }}' })],
        meta: { limit: 5 },
        functions,
      });
      let after = state;

      const callsForOtherData = callsOf(() => {
        after = reduce(state, setData({ other: 'a' }));
      });
      const callsForNewMeta = callsOf(() => {
        after = reduce(after, setMeta({ limit: 6 }));
      });

      expect(callsForOtherData).toBe(0);
      expect(callsForNewMeta).toBe(1);
      expect(validatorOf(after)).toStrictEqual({ type: 'number', minimum: 6 });
    });

    it('evaluates a rule that reads $errors again only when a message changes', () => {
      const { functions, callsOf } = makeCountedFunction();
      const { state, reduce } = start({
        form: [
          textInput('name', { validator: { type: 'string', required: true } }),
          textInput('search'),
          amountWith({ type: 'number', own: '{{ $fn.same($errors) }}' }),
        ],
        functions,
      });
      const validated = reduce(state, validateAllAction);
      expect(validatorOf(validated)).toEqual({ type: 'number', own: { name: ['required'] } });
      let after = validated;

      const callsWithSameMessages = callsOf(() => {
        after = keyPress('search', 'a').reduce(reduce, validated);
      });
      const callsWithNewMessages = callsOf(() => {
        after = keyPress('name', 'Ada').reduce(reduce, after);
      });

      expect(callsWithSameMessages).toBe(0);
      expect(callsWithNewMessages).toBeGreaterThan(0);
      expect(validatorOf(after)).toEqual({ type: 'number', own: {} });
    });

    it('does not validate again after a new definition whose rule gives the same result', () => {
      const required = { type: 'string', required: '{{ $form.isCompany }}' };
      const { state, reduce } = start({
        form: [amountWith(required)],
        data: { isCompany: true },
      });
      const touched = reduce(state, blur('amount', 'amount'));
      expect(touched.validations['amount']).toEqual(['required']);

      const sameResult = reduce(
        touched,
        replaceWith({ form: [amountWith({ ...required }, { label: 'Amount' })] }),
      );
      const otherResult = reduce(
        touched,
        replaceWith({
          form: [amountWith({ type: 'string', required: '{{ !$form.isCompany }}' })],
        }),
      );

      expect(sameResult.validations).toBe(touched.validations);
      expect(otherResult.validations).not.toBe(touched.validations);
      expect(otherResult.validations['amount']).toBeNull();
    });
  });

  describe('a rule expression that fails', () => {
    it.each([
      ['an evaluation that throws', '{{ $form.a.b.c }}', '$form.a.b.c'],
      ['an expression that does not parse', '{{ $form..x }}', '$form..x'],
    ])('reports %s with code 40 and the expression', (_case, template, expression) => {
      const { state } = start({ form: [amountWith({ type: 'number', minimum: template })] });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        amount: {
          code: 40,
          message: expect.stringContaining(`[40] Failed to evaluate '{{${expression}}}': `),
          field: 'validator',
          hasGoodUpdate: false,
        },
      });
    });

    it('reports a rule expression that writes into the data with code 50', () => {
      const { state } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limits.push(1) }}' })],
        data: { limits: [] },
      });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        amount: expect.objectContaining({ code: 50, field: 'validator', hasGoodUpdate: false }),
      });
      expect(state.data['limits']).toEqual([]);
    });

    it('reports a value of the validator object whose read throws with code 12, and does not throw', () => {
      const { validators, seen } = makeValidators();
      const validator = {
        type: 'number',
        get minimum(): number {
          throw new Error('no minimum');
        },
      };

      const { state, reduce } = start({ form: [amountWith(validator)], validators });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        amount: {
          code: 12,
          message: '[12] no minimum',
          field: 'validator',
          hasGoodUpdate: false,
        },
      });
      const validated = reduce(state, validateAllAction);
      expect(validated.formHealth).toEqual({ status: 'ok' });
      expect(validated.instances.errors).toEqual(state.instances.errors);
      expect(seen).toEqual([]);
    });

    it('computes the form again when the data lets the rule expression run', () => {
      const { state, reduce } = start({
        form: [amountWith({ type: 'number', minimum: '{{ $form.limits.low }}' })],
      });
      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        amount: {
          code: 40,
          message:
            "[40] Failed to evaluate '{{$form.limits.low}}': Cannot read properties of undefined (reading 'low')",
          field: 'validator',
          hasGoodUpdate: false,
        },
      });

      const next = reduce(state, setData({ limits: { low: 1 } }));

      expect(next.formHealth).toEqual({ status: 'ok' });
      expect(next.instances.errors).toEqual({});
      expect(validatorOf(next)).toStrictEqual({ type: 'number', minimum: 1 });
    });
  });
});
