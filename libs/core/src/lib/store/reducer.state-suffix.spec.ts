import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nTranslator, identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type ExpressionFunctions } from '../shared';
import { enableDevMode } from '../utils/dev-mode';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * The keys with a state suffix, `label.<state>`, `validator.<state>` and `disabled.<state>`, when
 * one or more states are active. Each test sends actions to the reducer and reads the state.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.state-suffix.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

type Rules = {
  required?: boolean;
  /** A text that the value must have. */
  has?: string;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  minLength?: number;
  /** Replaces the message of every rule. */
  message?: string;
  /** The function of the validators throws this text. */
  throws?: string;
};

/** A validator that is no plain object, as the schema of a validation library. */
class RuleOfLibrary {
  constructor(readonly has: string) {}
}

/** The messages of the rules that the value breaks, in the order of the type `Rules`. */
const brokenRules = (rules: Rules, value: unknown, localization?: I18nTranslator): string[] => {
  const isEmpty = value === undefined || value === null || value === '';
  if (isEmpty) {
    return rules.required === true ? [rules.message ?? 'required'] : [];
  }
  const messages: string[] = [];
  if (rules.has !== undefined && !String(value).includes(rules.has)) {
    messages.push(rules.message ?? `has ${rules.has}`);
  }
  if (rules.minimum !== undefined && Number(value) < rules.minimum) {
    messages.push(rules.message ?? `minimum ${rules.minimum}`);
  }
  return messages.map((message) => localization?.translate(message) ?? message);
};

const validators: ValidatorFn<Rules> = (rules, localization): StandardSchemaV1 => {
  if (rules.throws !== undefined) {
    throw new Error(rules.throws);
  }
  return {
    '~standard': {
      version: 1,
      vendor: 'reducer-spec',
      validate: (value: unknown) => {
        const messages = brokenRules(rules, value, localization);
        return messages.length > 0
          ? { issues: messages.map((message) => ({ message })) }
          : { value };
      },
    },
  };
};

type Scenario = {
  /** The widgets of the form. */
  form: Record<string, unknown>[];
  /** The states, in the order of the declaration. */
  states: Record<string, string>;
  data?: Record<string, unknown>;
  functions?: ExpressionFunctions;
  localization?: I18nTranslator;
};

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setWidgetData = (path: string, data: unknown): Action => ({
  type: 'SET_WIDGET_DATA',
  payload: { path, data },
});

const replaceWith = (formDef: Record<string, unknown>): Action => ({
  type: 'REPLACE_DEFINITION',
  payload: { formDef },
});

const validateAllAction: Action = { type: 'VALIDATE_ALL' };

/** Sends `INITIALIZE` and `SET_DATA`, and gives the state and the reducer for more actions. */
const start = ({
  form,
  states,
  data = {},
  functions = {},
  localization = identityTranslator('en-US'),
}: Scenario) => {
  const reduce = reducer({ validators, validateOn: 'eager', localization, functions });
  const actions: Action[] = [
    { type: 'INITIALIZE', payload: { formName: 'test-form', formDef: { states, form } } },
    setData(data),
  ];
  const state = actions.reduce(reduce, createInitialState('en-US'));
  /** Sends more actions and gives the state after them. */
  const send = (from: State, ...more: Action[]): State => more.reduce(reduce, from);
  return { state, send };
};

const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The computed widget of a uid, for a read of any of its fields. */
const currentOf = (state: State, uid: string) =>
  calculatedOf(state, uid).current as unknown as Record<string, any>;

const textInput = (uid: string, more: Record<string, unknown> = {}) => ({
  kind: 'input',
  uid,
  type: 'textinput',
  path: uid,
  ...more,
});

/** The messages of the input `code` after a submit attempt. */
const messagesOfCode = (
  validatorKeys: Record<string, unknown>,
  states: Record<string, string>,
  code: unknown,
): unknown => {
  const { state, send } = start({
    states,
    form: [textInput('code', validatorKeys)],
    data: { code },
  });
  const validated = send(state, validateAllAction);
  expect(validated.formHealth).toEqual({ status: 'ok' });
  return validated.validations['code'];
};

afterEach(() => {
  vi.restoreAllMocks();
});

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: the keys with a state suffix', () => {
  describe('the order of the active states', () => {
    /** The label of a button with the label of each state, while every state is active. */
    const labelWith = (...declared: string[]): unknown => {
      const states = Object.fromEntries(declared.map((name) => [name, 'true']));
      const labels = Object.fromEntries(declared.map((name) => [`label.${name}`, name]));
      const { state } = start({
        states,
        form: [{ kind: 'action', uid: 'save', type: 'button', label: 'base', ...labels }],
      });
      return currentOf(state, 'save')['label'];
    };

    it('uses the state that is declared later, for names of any length', () => {
      expect(labelWith('termsAccepted', 'busy')).toBe('busy');
      expect(labelWith('busy', 'termsAccepted')).toBe('termsAccepted');
      expect(labelWith('aa', 'bb')).toBe('bb');
      expect(labelWith('bb', 'aa')).toBe('aa');
    });

    it('uses the state with more parts before the state that is declared later', () => {
      expect(labelWith('register:adult', 'register')).toBe('register:adult');
      expect(labelWith('a:b', 'aVeryLongName')).toBe('a:b');
      expect(labelWith('a:b:c', 'a:bbbbbbbb', 'z')).toBe('a:b:c');
    });

    it('uses the state that is declared later among states with the same number of parts', () => {
      expect(labelWith('register', 'register:adult', 'register:company')).toBe('register:company');
      expect(labelWith('register', 'register:company', 'register:adult')).toBe('register:adult');
    });

    it('counts a state whose name is a whole number as declared before the other names', () => {
      expect(labelWith('a', '100')).toBe('a');
      expect(labelWith('100', 'a')).toBe('a');
    });

    it('uses the same order for a prop and for the computed event name', () => {
      const { state } = start({
        states: { termsAccepted: 'true', busy: 'true' },
        form: [
          {
            kind: 'action',
            uid: 'save',
            type: 'button',
            props: { 'icon.busy': 'spinner', 'icon.termsAccepted': 'check' },
            on: { 'click.busy': 'wait', 'click.termsAccepted': 'send' },
          },
        ],
      });

      expect(currentOf(state, 'save')['props']).toEqual({ icon: 'spinner' });
      expect(currentOf(state, 'save')['on']).toEqual({ click: 'wait' });
    });
  });

  describe('the validators of two active states', () => {
    const both = { company: 'true', export: 'true' };

    it('checks the value with both, and the messages of the state that is declared later come first', () => {
      const keys = { 'validator.company': { has: 'ES' }, 'validator.export': { has: '-' } };

      expect(messagesOfCode(keys, both, 'x')).toEqual(['has -', 'has ES']);
      expect(messagesOfCode(keys, both, 'ES')).toEqual(['has -']);
      expect(messagesOfCode(keys, both, 'x-')).toEqual(['has ES']);
      expect(messagesOfCode(keys, both, 'ES-')).toBeNull();
    });

    it('shows a message that both give one time', () => {
      const keys = {
        'validator.company': { required: true },
        'validator.export': { required: true },
      };

      expect(messagesOfCode(keys, both, '')).toEqual(['required']);
    });

    it('requires a value when one of the two requires it', () => {
      const keys = {
        'validator.company': { required: true },
        'validator.export': { required: false, has: '-' },
      };

      expect(messagesOfCode(keys, both, '')).toEqual(['required']);
    });

    it('checks the value with the validator of the one active state', () => {
      const keys = { 'validator.company': { has: 'ES' }, 'validator.export': { has: '-' } };

      expect(messagesOfCode(keys, { company: 'false', export: 'true' }, 'x')).toEqual(['has -']);
      expect(messagesOfCode(keys, { company: 'true', export: 'false' }, 'x')).toEqual(['has ES']);
    });

    it('checks the value with every validator when three states are active', () => {
      const keys = {
        'validator.a': { has: '1' },
        'validator.b': { has: '2' },
        'validator.c': { has: '3' },
      };

      expect(messagesOfCode(keys, { a: 'true', b: 'true', c: 'true' }, 'x')).toEqual([
        'has 3',
        'has 2',
        'has 1',
      ]);
    });

    it('gives each validator the results of its own templates', () => {
      const { state, send } = start({
        states: both,
        form: [
          textInput('amount', {
            'validator.company': { minimum: '{{ $form.low }}' },
            'validator.export': { minimum: '{{ $form.high }}' },
          }),
        ],
        data: { amount: 1, low: 5, high: 10 },
      });

      const validated = send(state, validateAllAction);
      expect(validated.validations['amount']).toEqual(['minimum 10', 'minimum 5']);

      const withNewLimit = send(validated, setWidgetData('low', 0), validateAllAction);
      expect(withNewLimit.validations['amount']).toEqual(['minimum 10']);
    });

    it('works with validators that are no plain objects', () => {
      const company = new RuleOfLibrary('ES');
      const exportRule = new RuleOfLibrary('-');
      const { state, send } = start({
        states: both,
        form: [textInput('code', { 'validator.company': company, 'validator.export': exportRule })],
        data: { code: 'x' },
      });

      expect(send(state, validateAllAction).validations['code']).toEqual(['has -', 'has ES']);
      expect(currentOf(state, 'code')['validator']).toBe(exportRule);
    });

    it('checks each row of a repeater with both', () => {
      const { state, send } = start({
        states: both,
        form: [
          {
            kind: 'input',
            uid: 'codes',
            type: 'repeater',
            path: 'codes',
            props: {
              template: {
                kind: 'layout',
                uid: 'row',
                type: 'grid',
                children: [
                  {
                    kind: 'input',
                    uid: 'code',
                    type: 'textinput',
                    path: 'codes.items.value',
                    'validator.company': { has: 'ES' },
                    'validator.export': { has: '-' },
                  },
                ],
              },
            },
          },
        ],
        data: { codes: [{ value: 'ES' }, { value: 'x' }, { value: '-' }] },
      });
      const validated = send(state, validateAllAction);

      expect(validated.validations).toMatchObject({
        'codes.0.value': ['has -'],
        'codes.1.value': ['has -', 'has ES'],
        'codes.2.value': ['has ES'],
      });

      // The rows after the removed row move, and they keep both validators.
      const withoutFirstRow = send(
        validated,
        {
          type: 'SET_WIDGET_DATA',
          payload: {
            path: 'codes',
            data: [{ value: 'x' }, { value: '-' }],
            rowChange: { type: 'removed', index: 0 },
          },
        },
        validateAllAction,
      );
      expect(withoutFirstRow.validations).toMatchObject({
        'codes.0.value': ['has -', 'has ES'],
        'codes.1.value': ['has ES'],
      });
    });

    it('translates the messages of both after a language change', () => {
      let lang = 'en-US';
      const localization: I18nTranslator = {
        get lang() {
          return lang;
        },
        translate: (key) => `${lang}: ${key}`,
        subscribe: () => () => undefined,
      };
      const { state, send } = start({
        states: both,
        form: [
          textInput('code', {
            'validator.company': { has: 'ES' },
            'validator.export': { has: '-' },
          }),
        ],
        data: { code: 'x' },
        localization,
      });
      const validated = send(state, validateAllAction);
      expect(validated.validations['code']).toEqual(['en-US: has -', 'en-US: has ES']);

      lang = 'es-ES';
      const translated = send(validated, { type: 'SET_LANGUAGE', payload: { lang } });
      expect(translated.validations['code']).toEqual(['es-ES: has -', 'es-ES: has ES']);
    });

    it.each(['company', 'export'])(
      'gives the input the fixed message and an error when the validator of %s throws',
      (failing) => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { state, send } = start({
          states: both,
          form: [
            textInput('code', {
              'validator.company': { has: 'ES' },
              'validator.export': { has: '-' },
              [`validator.${failing}`]: { throws: 'no such rule' },
            }),
          ],
          data: { code: 'x' },
        });
        const validated = send(state, validateAllAction);

        expect(validated.validations['code']).toEqual(['This field cannot be validated']);
        expect(validated.instances.errors['code' as never]).toMatchObject({
          code: 60,
          message: expect.stringContaining('no such rule'),
        });
      },
    );
  });

  describe('what the validator of a state replaces', () => {
    it('replaces the validator without a suffix', () => {
      const keys = { validator: { has: 'base' }, 'validator.company': { has: 'ES' } };

      expect(messagesOfCode(keys, { company: 'true' }, 'x')).toEqual(['has ES']);
      expect(messagesOfCode(keys, { company: 'false' }, 'x')).toEqual(['has base']);
    });

    it('uses the validator without a suffix while none of its two states is active', () => {
      const keys = {
        validator: { has: 'base' },
        'validator.company': { has: 'ES' },
        'validator.export': { has: '-' },
      };

      expect(messagesOfCode(keys, { company: 'false', export: 'false' }, 'x')).toEqual([
        'has base',
      ]);
    });

    it('replaces the validator of its parent state, in any order of the declaration', () => {
      const keys = {
        'validator.register': { has: 'parent' },
        'validator.register:adult': { has: 'child' },
      };

      expect(messagesOfCode(keys, { register: 'true', 'register:adult': 'true' }, 'x')).toEqual([
        'has child',
      ]);
      expect(messagesOfCode(keys, { 'register:adult': 'true', register: 'true' }, 'x')).toEqual([
        'has child',
      ]);
      expect(messagesOfCode(keys, { register: 'true', 'register:adult': 'false' }, 'x')).toEqual([
        'has parent',
      ]);
    });

    it('replaces the validator of a state two levels above it', () => {
      const keys = { 'validator.a': { has: 'top' }, 'validator.a:b:c': { has: 'deep' } };

      expect(messagesOfCode(keys, { a: 'true', 'a:b': 'true', 'a:b:c': 'true' }, 'x')).toEqual([
        'has deep',
      ]);
    });

    it('does not replace the validator of another child of the same parent', () => {
      const keys = {
        'validator.a': { has: 'parent' },
        'validator.a:b': { has: 'b' },
        'validator.a:c': { has: 'c' },
      };

      expect(messagesOfCode(keys, { a: 'true', 'a:b': 'true', 'a:c': 'true' }, 'x')).toEqual([
        'has c',
        'has b',
      ]);
    });

    it('does not replace the validator of a state that is not its parent', () => {
      // `ab` starts with the text `a`, and it is no child of the state `a`.
      const keys = {
        'validator.a': { has: '1' },
        'validator.ab': { has: '2' },
        'validator.x:y': { has: '3' },
      };

      expect(messagesOfCode(keys, { a: 'true', ab: 'true', 'x:y': 'true' }, 'x')).toEqual([
        'has 3',
        'has 2',
        'has 1',
      ]);
    });

    it.each([
      ['null', null],
      ['a template with the result null', '{{ null }}'],
    ])('replaces the other validators and checks nothing for %s', (_name, none) => {
      const keys = {
        validator: { required: true },
        'validator.a': { has: 'parent' },
        'validator.a:b': none,
        'validator.c': { has: '3' },
      };

      expect(messagesOfCode(keys, { a: 'true', 'a:b': 'true', c: 'false' }, '')).toBeNull();
      expect(messagesOfCode(keys, { a: 'true', 'a:b': 'true', c: 'true' }, 'x')).toEqual(['has 3']);
    });

    it('checks nothing when the validator of both active states is null', () => {
      const { state, send } = start({
        states: { company: 'true', export: 'true' },
        form: [
          textInput('code', {
            validator: { required: true },
            'validator.company': null,
            'validator.export': null,
          }),
        ],
      });

      expect(currentOf(state, 'code')['validator']).toBeNull();
      expect(send(state, validateAllAction).validations['code']).toBeNull();
    });
  });

  describe('the computed validator of two active states', () => {
    const makeForm = (company: unknown, exportRules: unknown) => ({
      states: { company: '$form.company === true', export: '$form.export === true' },
      form: [textInput('code', { 'validator.company': company, 'validator.export': exportRules })],
    });
    const bothActive = { company: true, export: true };

    it('has the rules of both, and the value of the state that is declared later', () => {
      const { state } = start({
        ...makeForm({ has: 'ES', minimum: 1 }, { has: '-', message: 'No' }),
        data: bothActive,
      });

      expect(currentOf(state, 'code')['validator']).toEqual({
        has: '-',
        message: 'No',
        minimum: 1,
      });
    });

    it.each([
      [{ required: true }, { required: false }],
      [{ required: false }, { required: true }],
      [{ required: true }, { has: '-' }],
    ])('is required for %j and %j', (company, exportRules) => {
      const { state } = start({ ...makeForm(company, exportRules), data: bothActive });

      expect(currentOf(state, 'code')['validator']).toHaveProperty('required', true);
    });

    it('has no key required when no validator has it', () => {
      const { state } = start({ ...makeForm({ has: 'ES' }, { has: '-' }), data: bothActive });

      expect(currentOf(state, 'code')['validator']).not.toHaveProperty('required');
    });

    it.each([
      ['maxLength', 20, 500, 20],
      ['maxLength', 500, 20, 20],
      ['maximum', 5, 10, 5],
      ['minLength', 3, 1, 3],
      ['minimum', 1, 3, 3],
    ])('has the stricter %s of %d and %d', (rule, company, exportRules, stricter) => {
      const { state } = start({
        ...makeForm({ [rule]: company }, { [rule]: exportRules }),
        data: bothActive,
      });

      expect(currentOf(state, 'code')['validator']).toEqual({ [rule]: stricter });
    });

    it.each([
      ['multipleOf', 5, 2],
      ['maximum', 5, 'ten'],
      ['minimum', 'ten', 5],
    ])(
      'has the %s of the state that is declared later for %j and %j',
      (rule, company, exportRules) => {
        const { state } = start({
          ...makeForm({ [rule]: company }, { [rule]: exportRules }),
          data: bothActive,
        });

        expect(currentOf(state, 'code')['validator']).toEqual({ [rule]: exportRules });
      },
    );

    it.each([null, undefined])(
      'has the limit of one state when the other one has the limit %s',
      (limit) => {
        const { state } = start({
          ...makeForm({ maximum: 10 }, { required: true, maximum: limit }),
          data: bothActive,
        });

        expect(currentOf(state, 'code')['validator']).toEqual({ required: true, maximum: 10 });
      },
    );

    it.each([
      ['the state that is declared later', { required: true }, new RuleOfLibrary('-')],
      ['the state that is declared first', new RuleOfLibrary('-'), { required: true }],
    ])('is required when the validator of %s is no plain object', (_name, company, exportRules) => {
      const { state, send } = start({ ...makeForm(company, exportRules), data: bothActive });

      expect(currentOf(state, 'code')['validator']).toEqual({ required: true });
      expect(send(state, validateAllAction).validations['code']).toEqual(['required']);
    });

    it.each([
      ['a key ~standard', { '~standard': { version: 1 } }],
      ['a symbol key', { [Symbol('kind')]: 'String' }],
      ['a function', { check: () => true }],
    ])('is the validator of one state when both are schemas with %s', (_name, schema) => {
      const company = { ...schema, has: 'ES' };
      const exportSchema = { ...schema, has: '-' };
      const { state } = start({ ...makeForm(company, exportSchema), data: bothActive });

      expect(currentOf(state, 'code')['validator']).toBe(exportSchema);
    });

    it('changes no validator of the definition', () => {
      const company = { required: true };
      const exportRules = { has: '-' };
      start({ ...makeForm(company, exportRules), data: bothActive });

      expect(company).toEqual({ required: true });
      expect(exportRules).toEqual({ has: '-' });
    });

    it('keeps an own key __proto__ of a validator as an own key', () => {
      const company = JSON.parse('{ "__proto__": { "has": "x" } }');
      const { state } = start({ ...makeForm(company, { minimum: 1 }), data: bothActive });

      const computed = currentOf(state, 'code')['validator'];
      expect(Object.keys(computed).sort()).toEqual(['__proto__', 'minimum']);
      expect(Object.getPrototypeOf(computed)).toBe(Object.prototype);
    });

    it('is the validator of the definition, the same object, while one state is active', () => {
      const company = { has: 'ES' };
      const { state } = start({
        ...makeForm(company, { has: '-' }),
        data: { company: true, export: false },
      });

      expect(currentOf(state, 'code')['validator']).toBe(company);
      expect(Object.keys(calculatedOf(state, 'code'))).toEqual(['source', 'current']);
    });

    it('is the validator of the definition, the same object, while the other state has null', () => {
      const company = { has: 'ES' };
      const { state } = start({ ...makeForm(company, null), data: bothActive });

      expect(currentOf(state, 'code')['validator']).toBe(company);
      expect(Object.keys(calculatedOf(state, 'code'))).toEqual(['source', 'current']);
    });

    it('is not made of the values of another key that two active states set', () => {
      const labels = { 'label.company': 'Company code', 'label.export': 'Export code' };
      const { state } = start({
        states: { company: 'true', export: 'true' },
        form: [textInput('code', labels)],
      });

      expect(currentOf(state, 'code')['label']).toBe('Export code');
      expect(Object.keys(calculatedOf(state, 'code'))).toEqual(['source', 'current']);
    });

    it('keeps the computed widget while nothing of it changes', () => {
      const { state, send } = start({
        ...makeForm({ minimum: '{{ $form.low }}' }, { has: '-' }),
        data: { ...bothActive, low: 1 },
      });

      const next = send(state, setWidgetData('other', 1));

      expect(calculatedOf(next, 'code')).toBe(calculatedOf(state, 'code'));
    });

    it('keeps the rendered widget when a change of a validator does not change the computed validator', () => {
      // The value of `has` that the widget shows is the one of `export`.
      const { state, send } = start({
        ...makeForm({ has: '{{ $form.prefix }}' }, { has: '-' }),
        data: { ...bothActive, prefix: 'ES' },
      });
      expect(send(state, validateAllAction).validations['code']).toBeNull();

      const next = send(state, setWidgetData('prefix', 'FR'), setWidgetData('code', 'x'));

      expect(currentOf(next, 'code')).toBe(currentOf(state, 'code'));
      expect(send(next, validateAllAction).validations['code']).toEqual(['has -', 'has FR']);
    });

    it('validates again when a new definition changes a validator but not the computed validator', () => {
      const definition = makeForm({ has: 'ES' }, { has: '-' });
      const { state, send } = start({ ...definition, data: { ...bothActive, code: 'x' } });
      const validated = send(state, validateAllAction);
      expect(validated.validations['code']).toEqual(['has -', 'has ES']);

      const next = send(validated, replaceWith(makeForm({ has: 'FR' }, { has: '-' })));

      expect(next.validations['code']).toEqual(['has -', 'has FR']);
    });
  });

  describe('the validator after one of two active states ends', () => {
    const states = { company: '$form.company === true', export: '$form.export === true' };

    it('is the validator of the definition, the same object, also when the computed one was equal', () => {
      const company = { has: 'ES' };
      const { state, send } = start({
        states,
        form: [textInput('code', { 'validator.company': company, 'validator.export': {} })],
        data: { company: true, export: true },
      });
      expect(currentOf(state, 'code')['validator']).toEqual(company);

      const next = send(state, setWidgetData('export', false));

      expect(currentOf(next, 'code')['validator']).toBe(company);
      expect(Object.keys(calculatedOf(next, 'code'))).toEqual(['source', 'current']);
    });

    it('is the validator of a new definition, also when the computed one was equal', () => {
      const keys = { 'validator.company': { has: 'ES' }, 'validator.export': {} };
      const { state, send } = start({
        states,
        form: [textInput('code', keys)],
        data: { company: true, export: true },
      });
      const validator = { has: 'ES', [Symbol('kind')]: 'String' };

      const next = send(state, replaceWith({ states, form: [textInput('code', { validator })] }));

      expect(currentOf(next, 'code')['validator']).toBe(validator);
      expect(Object.keys(calculatedOf(next, 'code'))).toEqual(['source', 'current']);
    });

    it('checks the value, also when the computed validator had no symbol key of the definition', () => {
      const company = { has: 'ES', [Symbol('kind')]: 'String' };
      const checked: unknown[] = [];
      const reduce = reducer({
        validators: (rules: object): StandardSchemaV1 => {
          checked.push(rules);
          return validators(rules as Rules);
        },
        validateOn: 'eager',
        localization: identityTranslator('en-US'),
        functions: {},
      });
      const keys = { 'validator.company': company, 'validator.export': { has: 'ES' } };
      const actions: Action[] = [
        {
          type: 'INITIALIZE',
          payload: { formName: 'form', formDef: { states, form: [textInput('code', keys)] } },
        },
        setData({ company: true, export: true }),
        setWidgetData('export', false),
        validateAllAction,
      ];
      actions.reduce(reduce, createInitialState('en-US'));

      expect(checked).toHaveLength(1);
      expect(checked[0]).toBe(company);
    });
  });

  describe('a condition of disabled and of readonly for one state', () => {
    const locked = { locked: '$form.locked === true' };

    /** The input `name` with the value for each key of `field`, while the state is active. */
    const fieldWith = (
      field: 'disabled' | 'readonly',
      base: unknown,
      ofState: unknown,
      data: Record<string, unknown> = {},
    ) => {
      const { state } = start({
        states: locked,
        form: [textInput('name', { [field]: base, [`${field}.locked`]: ofState })],
        data: { locked: true, ...data },
      });
      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({});
      return currentOf(state, 'name')[field];
    };

    const bases: [string, unknown][] = [
      ['absent', undefined],
      ['true', true],
      ['false', false],
      ['a condition that is true', { when: 'true' }],
      ['a condition that is false', { when: 'false' }],
    ];
    const cases = (['disabled', 'readonly'] as const).flatMap((field) =>
      bases.map(([name, base]) => [field, name, base] as const),
    );

    it.each(cases)(
      'gives %s the result of the condition when the base is %s',
      (field, _name, base) => {
        expect(fieldWith(field, base, { when: '$form.lock' }, { lock: true })).toBe(true);
        expect(fieldWith(field, base, { when: '$form.lock' }, { lock: false })).toBe(false);
      },
    );

    it.each(cases)(
      'gives %s the base when the state is not active and the base is %s',
      (field, _name, base) => {
        const withoutState = start({
          states: locked,
          form: [textInput('name', { [field]: base })],
        }).state;
        const { state } = start({
          states: locked,
          form: [textInput('name', { [field]: base, [`${field}.locked`]: { when: 'true' } })],
        });

        expect(state.currentStates).toEqual([]);
        expect(currentOf(state, 'name')[field]).toBe(currentOf(withoutState, 'name')[field]);
      },
    );

    it.each([true, false])(
      'gives the fixed value %s of the state before the base condition',
      (fixed) => {
        expect(fieldWith('disabled', { when: 'true' }, fixed)).toBe(fixed);
        expect(fieldWith('disabled', { when: 'false' }, fixed)).toBe(fixed);
      },
    );

    it('works for an action', () => {
      const { state, send } = start({
        states: locked,
        form: [
          {
            kind: 'action',
            uid: 'save',
            type: 'button',
            'disabled.locked': { when: '$form.owner !== "Ann"' },
          },
        ],
        data: { locked: true, owner: 'Bob' },
      });
      expect(currentOf(state, 'save')['disabled']).toBe(true);

      expect(currentOf(send(state, setWidgetData('owner', 'Ann')), 'save')['disabled']).toBe(false);
    });

    it('uses the condition of the state that applies when two states are active', () => {
      const form = [
        textInput('name', {
          'disabled.register': { when: 'true' },
          'disabled.register:adult': { when: 'false' },
          'disabled.busy': { when: 'true' },
        }),
      ];
      const states = { register: 'true', 'register:adult': 'true', busy: 'true' };

      const { state } = start({ states, form });

      expect(currentOf(state, 'name')['disabled']).toBe(false);
    });

    it('evaluates only the condition that applies', () => {
      const calls: string[] = [];
      const functions = {
        call: (name: unknown) => {
          calls.push(String(name));
          return true;
        },
      };
      const { state, send } = start({
        states: locked,
        form: [
          textInput('name', {
            disabled: { when: '$fn.call("base")' },
            'disabled.locked': { when: '$fn.call("locked")' },
          }),
        ],
        data: { locked: true },
        functions,
      });
      expect(new Set(calls)).toEqual(new Set(['locked']));

      calls.length = 0;
      send(state, setWidgetData('locked', false));
      expect(new Set(calls)).toEqual(new Set(['base']));
    });

    it('reads the row of the widget', () => {
      const { state } = start({
        states: locked,
        form: [
          {
            kind: 'input',
            uid: 'users',
            type: 'repeater',
            path: 'users',
            props: {
              template: {
                kind: 'layout',
                uid: 'row',
                type: 'grid',
                children: [
                  {
                    kind: 'input',
                    uid: 'name',
                    type: 'textinput',
                    path: 'users.items.name',
                    'readonly.locked': { when: '$form.users.items.sent' },
                  },
                ],
              },
            },
          },
        ],
        data: { locked: true, users: [{ sent: true }, { sent: false }] },
      });

      expect(currentOf(state, 'name[0]')['readonly']).toBe(true);
      expect(currentOf(state, 'name[1]')['readonly']).toBe(false);
    });

    it('sees the messages of the validation in the same update', () => {
      const { state, send } = start({
        states: { strict: 'true' },
        form: [
          textInput('name', { validator: { required: true } }),
          {
            kind: 'action',
            uid: 'save',
            type: 'button',
            'disabled.strict': { when: '$formIsInvalid' },
          },
        ],
      });
      expect(currentOf(state, 'save')['disabled']).toBe(false);

      expect(currentOf(send(state, validateAllAction), 'save')['disabled']).toBe(true);
    });

    it('names the key of the condition in its error', () => {
      const { state } = start({
        states: locked,
        form: [textInput('name', { 'disabled.locked': { when: '$form.a.b.c' } })],
        data: { locked: true },
      });

      expect(state.instances.errors['name' as never]).toMatchObject({
        code: 11,
        field: 'disabled.locked.when',
      });
    });

    it('gives no error for a condition of a state that is not active', () => {
      const { state, send } = start({
        states: locked,
        form: [
          textInput('name', { disabled: { when: '$form.a.b.c' }, 'disabled.locked': true }),
          textInput('email', { 'readonly.locked': { when: '$form.a.b.c' } }),
        ],
        data: { locked: true },
      });
      expect(Object.keys(state.instances.errors)).toEqual(['email']);

      const unlocked = send(state, setWidgetData('locked', false));
      expect(Object.keys(unlocked.instances.errors)).toEqual(['name']);
    });

    it.each([true, false])(
      'keeps the value %s of a state when the state ends and the base condition fails',
      (fixed) => {
        const { state, send } = start({
          states: locked,
          form: [
            textInput('name', { disabled: { when: '$form.a.b.c' }, 'disabled.locked': fixed }),
          ],
          data: { locked: true },
        });
        expect(currentOf(state, 'name')['disabled']).toBe(fixed);

        const unlocked = send(state, setWidgetData('locked', false));

        expect(unlocked.instances.errors['name' as never]).toMatchObject({
          field: 'disabled.when',
        });
        expect(currentOf(unlocked, 'name')['disabled']).toBe(fixed);
      },
    );

    // Dev mode cannot be turned off again, so this test runs last in this file.
    describe('in dev mode', () => {
      beforeAll(() => enableDevMode());

      it('prints the warning of its expression', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        start({
          states: locked,
          form: [
            textInput('name', { 'disabled.locked': { when: "$form.code.padEnd(4, '-') === ''" } }),
            textInput('email', { 'readonly.locked': { when: "$form.code.padStart(4) === ''" } }),
          ],
          data: { code: 'a' },
        });

        const warnings = warn.mock.calls.map(([message]) => String(message));
        expect(warnings.filter((text) => text.includes('padEnd'))).toHaveLength(1);
        expect(warnings.filter((text) => text.includes('padStart'))).toHaveLength(1);
      });
    });
  });
});
