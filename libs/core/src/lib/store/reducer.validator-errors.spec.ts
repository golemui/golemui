import { runInNewContext } from 'node:vm';
import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type I18nTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type Action } from './actions';
import { createInitialState, type State } from './model';
import { reducer } from './reducer';
import { widgetViewModel } from './view-model';

/**
 * A validator that throws, checked through the reducer. The input of that validator gets an error
 * with code 60 and one fixed validation message. The form health stays ok, and the other inputs
 * are validated.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.validator-errors.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** The validator of an input of these tests. */
type TestValidator = {
  /** An empty value fails with the message `required`. */
  required?: boolean;
  /** The name of a rule. The factory throws for it while the rule is not registered. */
  rule?: string;
  /** The schema throws while it validates this value. */
  throwsFor?: string;
  /** The factory throws while the form has this language. */
  throwsInLanguage?: string;
  /** The schema gives a Promise that is rejected. */
  isAsync?: boolean;
};

const FIXED_MESSAGE = 'This field cannot be validated';

/** The error of an input whose validator threw `cause`. */
const validatorError = (path: string, cause: string) => ({
  code: 60,
  message: `[60] The validator of input "${path}" failed: ${cause}`,
  field: 'validator',
  hasGoodUpdate: true,
});

const notRegistered = (rule: string) => `The rule "${rule}" is not registered`;

/**
 * Makes a reducer with validators that can throw.
 *
 * @returns The reducer, `drive`, which sends actions from a state (the initial state by default),
 *   `rules`, the names of the registered rules, `changeLanguage`, which changes the language of
 *   the translator first and then sends `SET_LANGUAGE`, as the bindings do, `rejections`, the
 *   errors of the rejected Promises, and `missingRuleErrors`, each error that the factory threw
 *   for a rule that is not registered.
 */
const makeForm = () => {
  const rules = new Set<string>();
  const rejections: Error[] = [];
  const missingRuleErrors: Error[] = [];
  let lang = 'en-US';
  const translator: I18nTranslator = {
    get lang() {
      return lang;
    },
    translate: (key: TranslationKey): string => `${lang}:${key}`,
    subscribe: () => () => undefined,
  };

  const validators: ValidatorFn<TestValidator> = (validator, localization): StandardSchemaV1 => {
    if (validator.rule !== undefined && !rules.has(validator.rule)) {
      const missingRuleError = new Error(notRegistered(validator.rule));
      missingRuleErrors.push(missingRuleError);
      throw missingRuleError;
    }
    if (validator.throwsInLanguage !== undefined && validator.throwsInLanguage === lang) {
      throw new Error(`No messages for ${lang}`);
    }
    return {
      '~standard': {
        version: 1,
        vendor: 'validator-errors-spec',
        validate: (value: unknown) => {
          if (validator.isAsync) {
            const rejection = new Error('The server call failed');
            rejections.push(rejection);
            return Promise.reject(rejection);
          }
          if (validator.throwsFor !== undefined && value === validator.throwsFor) {
            throw new Error(`Cannot check "${validator.throwsFor}"`);
          }
          const isEmpty = value === undefined || value === null || value === '';
          const message = localization ? localization.translate('required') : 'required';
          return validator.required && isEmpty ? { issues: [{ message }] } : { value };
        },
      },
    };
  };

  const reduce = reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: translator,
    functions: {},
  });
  const drive = (actions: Action[], from: State = createInitialState('en-US')): State =>
    actions.reduce(reduce, from);
  const changeLanguage = (state: State, nextLang: string): State => {
    lang = nextLang;
    return reduce(state, { type: 'SET_LANGUAGE', payload: { lang: nextLang } });
  };
  return { reduce, drive, rules, changeLanguage, rejections, missingRuleErrors };
};

const init = (form: unknown[]): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef: { form } as Record<string, unknown> },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const validateAll: Action = { type: 'VALIDATE_ALL' };

const textInput = (uid: string, path: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...more,
});

const heading = (uid: string, text: unknown) => ({
  uid,
  kind: 'display',
  type: 'heading',
  props: { text },
});

const errorsOf = (state: State) => state.instances.errors;

const propsOf = (state: State, uid: string) =>
  instancesByUid(state.instances).get(uid)?.calculated?.current.props as Record<string, unknown>;

/** An input whose rule `iban` is not registered, and an input with a validator that works. */
const form = [
  textInput('iban', 'iban', { validator: { rule: 'iban' } }),
  textInput('city', 'city', { validator: { required: true } }),
];

// -----------------------------------------------------------------------------
// The tests
// -----------------------------------------------------------------------------

describe('a validator that throws', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Hides the console lines of the validators that throw. */
  const withoutConsoleLines = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

  it('gives its input an error with code 60 and keeps the form health ok', () => {
    withoutConsoleLines();
    const { drive } = makeForm();

    const state = drive([init(form), setData({}), validateAll]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)).toEqual({ iban: validatorError('iban', notRegistered('iban')) });
    expect(state.validatorErrors).toEqual({ iban: notRegistered('iban') });
  });

  it('validates the other inputs in the same validation', () => {
    withoutConsoleLines();
    const { drive } = makeForm();

    const state = drive([init(form), setData({}), validateAll]);

    expect(state.validations).toEqual({ iban: [FIXED_MESSAGE], city: ['en-US:required'] });
  });

  it('gives the input one fixed validation message, which the field shows after a submit', () => {
    withoutConsoleLines();
    const { drive } = makeForm();

    const state = drive([init(form), setData({ city: 'Girona' }), validateAll]);

    expect(widgetViewModel(state, 'iban')).toMatchObject({
      errors: [FIXED_MESSAGE],
      touched: true,
      widgetError: validatorError('iban', notRegistered('iban')),
    });
    expect(widgetViewModel(state, 'iban').widget).toMatchObject({ path: 'iban' });
  });

  it('makes the form not valid, and $formIsInvalid and $errors see the message', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const withReaders = [
      ...form,
      heading('invalid', '{{ $formIsInvalid }}'),
      heading('messages', '{{ $errors.iban }}'),
    ];

    const state = drive([init(withReaders), setData({ city: 'Girona' }), validateAll]);

    expect(state.isFormValid).toBe(false);
    expect(propsOf(state, 'invalid')['text']).toBe(true);
    expect(propsOf(state, 'messages')['text']).toEqual([FIXED_MESSAGE]);
  });

  it('does not stop the derive', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const withNote = [...form, heading('note', 'Note: {{ $form.note }}')];
    const failed = drive([init(withNote), setData({ note: 'a' }), validateAll]);

    const next = drive([setData({ note: 'b' })], failed);

    expect(propsOf(next, 'note')['text']).toBe('Note: b');
    expect(errorsOf(next)).toEqual({ iban: validatorError('iban', notRegistered('iban')) });
  });

  it('runs the validator again at the next validation, and the error is gone when it works', () => {
    withoutConsoleLines();
    const { drive, rules } = makeForm();
    const failed = drive([init(form), setData({ city: 'Girona' }), validateAll]);
    expect(failed.isFormValid).toBe(false);

    rules.add('iban');
    const validated = drive([validateAll], failed);

    expect(validated.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(validated)).toEqual({});
    expect(validated.validatorErrors).toEqual({});
    expect(validated.validations).toEqual({ iban: null, city: null });
    expect(validated.isFormValid).toBe(true);
  });

  it('keeps the same error object and the same instances while the validator throws the same value', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const first = drive([init(form), setData({ city: 'Girona' }), validateAll]);

    const second = drive([validateAll], first);

    expect(errorsOf(first)['iban']).toEqual(validatorError('iban', notRegistered('iban')));
    expect(second.instances).toBe(first.instances);
    expect(second.validatorErrors).toBe(first.validatorErrors);
    expect(second.validations['iban']).toBe(first.validations['iban']);
  });

  it('writes the thrown value to the console one time while it stays the same', () => {
    const consoleError = withoutConsoleLines();
    const { drive, missingRuleErrors } = makeForm();

    drive([init(form), setData({}), validateAll, validateAll, setData({ city: 'a' }), validateAll]);

    // The validator ran and threw in each validation.
    expect(missingRuleErrors).toHaveLength(3);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(
      '[GolemUI] The validator of input "iban" failed:',
      expect.objectContaining({ message: notRegistered('iban') }),
    );
  });

  it('writes a thrown value to the console again when it is another one', () => {
    const consoleError = withoutConsoleLines();
    const { drive } = makeForm();
    const choosy = [textInput('code', 'code', { validator: { throwsFor: 'x' } })];
    const failed = drive([init(choosy), setData({ code: 'x' }), validateAll]);
    const worked = drive([setData({ code: 'y' }), validateAll], failed);
    expect(errorsOf(worked)).toEqual({});

    const failedAgain = drive([setData({ code: 'x' }), validateAll], worked);

    expect(errorsOf(failedAgain)).toEqual({ code: validatorError('code', 'Cannot check "x"') });
    expect(consoleError).toHaveBeenCalledTimes(2);
  });

  it('removes the error while the input is hidden, and gives it again when the input shows', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const gated = [
      textInput('iban', 'iban', {
        validator: { rule: 'iban' },
        exclude: { when: '$form.hide === true' },
      }),
    ];
    const failed = drive([init(gated), setData({}), validateAll]);
    expect(failed.isFormValid).toBe(false);

    const hidden = drive([setData({ hide: true })], failed);
    const shown = drive([setData({})], hidden);

    expect(errorsOf(hidden)).toEqual({});
    expect(hidden.isFormValid).toBe(true);
    expect(errorsOf(shown)).toEqual({ iban: validatorError('iban', notRegistered('iban')) });
    expect(shown.isFormValid).toBe(false);
  });

  it('gives the error of a value of the same input first, and the error of the validator after it', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const labelled = [
      textInput('iban', 'iban', {
        label: 'IBAN of {{ $form.user.name }}',
        validator: { rule: 'iban' },
      }),
    ];
    const computed = drive([init(labelled), setData({ user: { name: 'Ada' } })]);

    const bothFail = drive([setData({}), validateAll], computed);
    const labelWorks = drive([setData({ user: { name: 'Ada' } })], bothFail);

    expect(errorsOf(bothFail)).toEqual({
      iban: expect.objectContaining({ code: 40, field: 'label', hasGoodUpdate: true }),
    });
    expect(bothFail.validations).toEqual({ iban: [FIXED_MESSAGE] });
    expect(errorsOf(labelWorks)).toEqual({ iban: validatorError('iban', notRegistered('iban')) });
  });

  it.each([
    ['the first', { rule: 'iban' }, { required: true }],
    ['the last', { required: true }, { rule: 'iban' }],
  ])(
    'gives two inputs of one path the error when the validator of %s one throws',
    (_name, firstValidator, lastValidator) => {
      withoutConsoleLines();
      const { drive } = makeForm();
      const twice = [
        textInput('first', 'iban', { validator: firstValidator }),
        textInput('last', 'iban', { validator: lastValidator }),
      ];

      const state = drive([init(twice), setData({}), validateAll]);

      expect(state.validations).toEqual({ iban: [FIXED_MESSAGE] });
      expect(errorsOf(state)).toEqual({
        first: validatorError('iban', notRegistered('iban')),
        last: validatorError('iban', notRegistered('iban')),
      });
    },
  );

  it('tries each validator even when an earlier input of the same path threw', () => {
    withoutConsoleLines();
    const { drive, missingRuleErrors } = makeForm();
    const twice = [
      textInput('first', 'iban', { validator: { rule: 'first' } }),
      textInput('last', 'iban', { validator: { rule: 'last' } }),
    ];

    const state = drive([init(twice), setData({}), validateAll]);

    expect(missingRuleErrors.map((error) => error.message)).toEqual([
      notRegistered('first'),
      notRegistered('last'),
    ]);
    expect(state.validations).toEqual({ iban: [FIXED_MESSAGE] });
    expect(errorsOf(state)).toEqual({
      first: validatorError('iban', notRegistered('first')),
      last: validatorError('iban', notRegistered('first')),
    });
  });

  it.each(['first', 'last'])(
    'drops the validator error when the %s input threw and only the other input remains',
    (failedPosition) => {
      withoutConsoleLines();
      const { drive } = makeForm();
      const broken = textInput('broken', 'iban', { validator: { rule: 'iban' } });
      const working = textInput('working', 'iban', { validator: { required: true } });
      const inputs = failedPosition === 'first' ? [broken, working] : [working, broken];
      const failed = drive([init(inputs), setData({ iban: 'ES00' }), validateAll]);
      expect(errorsOf(failed)['working']).toEqual(validatorError('iban', notRegistered('iban')));

      const replaced = drive(
        [{ type: 'REPLACE_DEFINITION', payload: { formDef: { form: [working] } } }],
        failed,
      );

      expect(replaced.validatorErrors).toEqual({});
      expect(replaced.validations).toEqual({ iban: null });
      expect(errorsOf(replaced)).toEqual({});
      expect(replaced.isFormValid).toBe(true);
    },
  );

  describe('in a repeater row', () => {
    const rows = [
      {
        uid: 'users',
        kind: 'input',
        type: 'repeater',
        path: 'users',
        props: {
          template: {
            uid: 'usersRow',
            kind: 'layout',
            type: 'flex',
            children: [textInput('name', 'users.items.name', { validator: { throwsFor: 'x' } })],
          },
        },
      },
    ];

    it('gives the error to the input of the row, with the path of the row', () => {
      withoutConsoleLines();
      const { drive } = makeForm();

      const state = drive([
        init(rows),
        setData({ users: [{ name: 'a' }, { name: 'x' }] }),
        validateAll,
      ]);

      expect(errorsOf(state)).toEqual({
        'name[1]': validatorError('users.1.name', 'Cannot check "x"'),
      });
      expect(state.validations['users.0.name']).toBeNull();
      expect(state.validations['users.1.name']).toEqual([FIXED_MESSAGE]);
    });

    it('moves the error with its row when a row before it is removed', () => {
      withoutConsoleLines();
      const { drive } = makeForm();
      const failed = drive([
        init(rows),
        setData({ users: [{ name: 'a' }, { name: 'x' }] }),
        validateAll,
      ]);

      const removed = drive(
        [
          {
            type: 'SET_WIDGET_DATA',
            payload: {
              path: 'users',
              data: [{ name: 'x' }],
              rowChange: { type: 'removed', index: 0 },
            },
          },
        ],
        failed,
      );

      expect(errorsOf(removed)).toEqual({
        'name[0]': validatorError('users.0.name', 'Cannot check "x"'),
      });
      expect(removed.validatorErrors).toEqual({ 'users.0.name': 'Cannot check "x"' });
      expect(removed.validations).toMatchObject({ 'users.0.name': [FIXED_MESSAGE] });
      expect(removed.validations).not.toHaveProperty('users.1.name');
    });
  });

  it('drops the error when a new definition has no input with the path', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const failed = drive([init(form), setData({ city: 'Girona' }), validateAll]);

    const replaced = drive(
      [{ type: 'REPLACE_DEFINITION', payload: { formDef: { form: [form[1]] } } }],
      failed,
    );

    expect(errorsOf(replaced)).toEqual({});
    expect(replaced.validatorErrors).toEqual({});
    expect(replaced.isFormValid).toBe(true);
  });

  it('gives the error of a schema that gives a Promise, and handles the rejected Promise', async () => {
    const consoleError = withoutConsoleLines();
    const { drive, rejections } = makeForm();
    const asyncForm = [textInput('email', 'email', { validator: { isAsync: true } })];

    const state = drive([init(asyncForm), setData({}), validateAll, validateAll]);
    // An unhandled rejection of one of the two Promises would fail this test run.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(errorsOf(state)).toEqual({
      email: validatorError('email', 'Schema validation must be synchronous'),
    });
    expect(rejections).toHaveLength(2);
    expect(consoleError.mock.calls).toEqual([
      ['[GolemUI] The validator of input "email" failed:', expect.any(TypeError)],
      ['[GolemUI] The validator of input "email" gave a Promise that was rejected:', rejections[0]],
    ]);
    // `toEqual` takes two errors with the same message as equal. The line is of the first Promise.
    expect(consoleError.mock.calls[1][1]).toBe(rejections[0]);
  });

  it('handles a schema result that is a rejected Promise from another realm', async () => {
    const consoleError = withoutConsoleLines();
    const reason = new Error('Rejected in the other realm');
    const promise = runInNewContext('Promise.reject(reason)', { reason }) as Promise<
      StandardSchemaV1.Result<unknown>
    >;
    const reduce = reducer({
      validators: () => ({
        '~standard': { version: 1, vendor: 'other-realm', validate: () => promise },
      }),
      validateOn: 'eager',
      localization: {
        lang: 'en-US',
        translate: (key) => key,
        subscribe: () => () => undefined,
      },
      functions: {},
    });
    const actions = [
      init([textInput('email', 'email', { validator: { required: true } })]),
      setData({ email: 'ada@example.com' }),
      validateAll,
    ];

    const state = actions.reduce(reduce, createInitialState('en-US'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(state.isFormValid).toBe(false);
    expect(errorsOf(state)).toEqual({
      email: validatorError('email', 'Schema validation must be synchronous'),
    });
    expect(consoleError.mock.calls[1][1]).toBe(reason);
  });

  it('writes no rejection line for a schema result that is a fulfilled Promise', async () => {
    const consoleError = withoutConsoleLines();
    const reduce = reducer({
      validators: () => ({
        '~standard': {
          version: 1,
          vendor: 'fulfilled',
          validate: (value: unknown) => Promise.resolve({ value }),
        },
      }),
      validateOn: 'eager',
      localization: {
        lang: 'en-US',
        translate: (key) => key,
        subscribe: () => () => undefined,
      },
      functions: {},
    });
    const actions = [
      init([textInput('email', 'email', { validator: { required: true } })]),
      setData({ email: 'ada@example.com' }),
      validateAll,
    ];

    const state = actions.reduce(reduce, createInitialState('en-US'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(errorsOf(state)).toEqual({
      email: validatorError('email', 'Schema validation must be synchronous'),
    });
    expect(consoleError.mock.calls).toEqual([
      ['[GolemUI] The validator of input "email" failed:', expect.any(TypeError)],
    ]);
  });

  it('gives the error to the input whose validator throws now, while another input keeps its error', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const three = [
      textInput('iban', 'iban', { validator: { rule: 'iban' } }),
      textInput('code', 'code', { validator: { throwsFor: 'x' } }),
      textInput('zip', 'zip', { validator: { throwsFor: 'x' } }),
    ];
    const first = drive([init(three), setData({ code: 'x', zip: 'y' }), validateAll]);
    expect(Object.keys(errorsOf(first))).toEqual(['iban', 'code']);

    const second = drive([setData({ code: 'y', zip: 'x' }), validateAll], first);

    expect(errorsOf(second)).toEqual({
      iban: validatorError('iban', notRegistered('iban')),
      zip: validatorError('zip', 'Cannot check "x"'),
    });
    expect(errorsOf(second)['iban']).toBe(errorsOf(first)['iban']);
    expect(second.validations).toEqual({ iban: [FIXED_MESSAGE], code: null, zip: [FIXED_MESSAGE] });
  });

  it('validates with a health of code 60 that the host set, as with every other code of the host', () => {
    const { drive } = makeForm();
    const hostHealth = { status: 'errored', code: 60, message: 'The host set this' } as const;
    const started = drive([init([form[1]]), setData({})]);

    const validated = drive(
      [{ type: 'SET_FORM_HEALTH', payload: { formHealth: hostHealth } }, validateAll],
      started,
    );

    expect(validated.formHealth).toEqual(hostHealth);
    expect(validated.validations).toEqual({ city: ['en-US:required'] });
  });

  it.each([
    ['required', { required: true }, '', 'en-US:required'],
    ['a validator that throws', { throwsFor: 'x' }, 'x', FIXED_MESSAGE],
  ] as const)(
    'updates conditions, values and validity when an override finds or clears %s',
    (_name, validator, badValue, message) => {
      withoutConsoleLines();
      const { drive } = makeForm();
      const widgets = [
        textInput('other', 'other'),
        textInput('code', 'code', { validator }),
        heading('invalid', '{{ $formIsInvalid }}'),
        heading('errors', '{{ $errors }}'),
        { ...heading('notice', 'Check the code'), include: { when: '$formIsInvalid' } },
      ];
      const override = (value: string): Action => ({
        type: 'OVERRIDE_WIDGET_PROP',
        payload: { uid: 'code', prop: 'placeholder', value },
      });
      const failed = drive([
        init(widgets),
        setData({ code: 'a' }),
        validateAll,
        setData({ code: badValue }),
        override('One'),
      ]);
      expect(failed.isFormValid).toBe(false);
      expect(propsOf(failed, 'invalid')['text']).toBe(true);
      expect(propsOf(failed, 'errors')['text']).toEqual({ code: [message] });
      expect(instancesByUid(failed.instances).get('notice')?.calculated).toBeDefined();
      const recovered = drive([setData({ code: 'a' }), override('Two')], failed);
      expect(recovered.isFormValid).toBe(true);
      expect(propsOf(recovered, 'invalid')['text']).toBe(false);
      expect(propsOf(recovered, 'errors')['text']).toEqual({});
      expect(instancesByUid(recovered.instances).get('notice')?.calculated).toBeUndefined();
    },
  );

  it('makes the form not valid at once when the validation after a prop override finds the error', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const choosy = [textInput('code', 'code', { validator: { throwsFor: 'x' } })];
    // A data write does not validate a touched input again, so the error is not found here.
    const written = drive([
      init(choosy),
      setData({ code: 'y' }),
      validateAll,
      setData({ code: 'x' }),
    ]);
    expect(written.isFormValid).toBe(true);
    expect(errorsOf(written)).toEqual({});

    const overridden = drive(
      [
        {
          type: 'OVERRIDE_WIDGET_PROP',
          payload: { path: 'code', prop: 'placeholder', value: 'A' },
        },
      ],
      written,
    );

    expect(errorsOf(overridden)).toEqual({ code: validatorError('code', 'Cannot check "x"') });
    expect(overridden.validations).toEqual({ code: [FIXED_MESSAGE] });
    expect(overridden.isFormValid).toBe(false);
  });

  it('removes the error at once when the validation after a prop override finds that the validator works', () => {
    withoutConsoleLines();
    const { drive } = makeForm();
    const choosy = [textInput('code', 'code', { validator: { throwsFor: 'x' } })];
    // A data write does not validate a touched input again, so the error stays here.
    const written = drive([
      init(choosy),
      setData({ code: 'x' }),
      validateAll,
      setData({ code: 'y' }),
    ]);
    expect(errorsOf(written)).toEqual({ code: validatorError('code', 'Cannot check "x"') });
    expect(written.isFormValid).toBe(false);

    const overridden = drive(
      [
        {
          type: 'OVERRIDE_WIDGET_PROP',
          payload: { path: 'code', prop: 'placeholder', value: 'A' },
        },
      ],
      written,
    );

    expect(errorsOf(overridden)).toEqual({});
    expect(overridden.validations).toEqual({ code: null });
    expect(overridden.isFormValid).toBe(true);
  });
});

describe('a validator that throws in a language change', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const withoutConsoleLines = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

  it('removes the message and the error when the validator works in the new language', () => {
    withoutConsoleLines();
    const { drive, changeLanguage } = makeForm();
    const localized = [textInput('iban', 'iban', { validator: { throwsInLanguage: 'en-US' } })];
    const failed = drive([init(localized), setData({ iban: 'ES00' }), validateAll]);
    expect(failed.validations).toEqual({ iban: [FIXED_MESSAGE] });

    const translated = changeLanguage(failed, 'ca-ES');

    expect(translated.validations).toEqual({ iban: null });
    // `toStrictEqual`, because `toEqual` accepts a key with the value `undefined`.
    expect(translated.validatorErrors).toStrictEqual({});
    expect(errorsOf(translated)).toEqual({});
    expect(translated.isFormValid).toBe(true);
  });

  it('gives the message and the error to an input whose validator throws in the new language', () => {
    withoutConsoleLines();
    const { drive, changeLanguage } = makeForm();
    const localized = [
      textInput('iban', 'iban', { validator: { throwsInLanguage: 'ca-ES' } }),
      textInput('city', 'city', { validator: { required: true } }),
    ];
    const validated = drive([init(localized), setData({ iban: 'ES00' }), validateAll]);
    expect(validated.validations).toEqual({ iban: null, city: ['en-US:required'] });

    const translated = changeLanguage(validated, 'ca-ES');

    expect(translated.validations).toEqual({ iban: [FIXED_MESSAGE], city: ['ca-ES:required'] });
    expect(errorsOf(translated)).toEqual({ iban: validatorError('iban', 'No messages for ca-ES') });
    expect(translated.isFormValid).toBe(false);
  });

  it('keeps the error of another input when the validator of one input works in the new language', () => {
    withoutConsoleLines();
    const { drive, changeLanguage } = makeForm();
    const two = [
      textInput('iban', 'iban', { validator: { rule: 'iban' } }),
      textInput('code', 'code', { validator: { throwsInLanguage: 'en-US' } }),
    ];
    const failed = drive([init(two), setData({}), validateAll]);
    expect(Object.keys(errorsOf(failed))).toEqual(['iban', 'code']);

    const translated = changeLanguage(failed, 'ca-ES');

    expect(translated.validatorErrors).toStrictEqual({ iban: notRegistered('iban') });
    expect(errorsOf(translated)).toEqual({ iban: validatorError('iban', notRegistered('iban')) });
    expect(translated.validations).toEqual({ iban: [FIXED_MESSAGE], code: null });
  });

  it('keeps the error object and the causes of a validator that throws the same value in the new language', () => {
    withoutConsoleLines();
    const { drive, changeLanguage } = makeForm();
    const failed = drive([init(form), setData({}), validateAll]);

    const translated = changeLanguage(failed, 'ca-ES');

    expect(translated.validations).toEqual({ iban: [FIXED_MESSAGE], city: ['ca-ES:required'] });
    expect(translated.validatorErrors).toBe(failed.validatorErrors);
    expect(errorsOf(translated)).toBe(errorsOf(failed));
  });

  it('gives no message in a language change to an input that had none, also when its value is not valid now', () => {
    const { drive, changeLanguage } = makeForm();
    const twoRequired = [
      textInput('name', 'name', { validator: { required: true } }),
      textInput('city', 'city', { validator: { required: true } }),
    ];
    // A data write does not validate again, so `city` keeps its result without a message.
    const english = drive([
      init(twoRequired),
      setData({ city: 'Girona' }),
      validateAll,
      setData({}),
    ]);
    expect(english.validations).toEqual({ name: ['en-US:required'], city: null });

    const translated = changeLanguage(english, 'ca-ES');

    expect(translated.validations).toEqual({ name: ['ca-ES:required'], city: null });
    expect(translated.validatorErrors).toBe(english.validatorErrors);
  });

  it('keeps the message and the error of an input that is hidden in the language change', () => {
    withoutConsoleLines();
    const { drive, changeLanguage } = makeForm();
    const gated = [
      textInput('iban', 'iban', {
        validator: { rule: 'iban' },
        exclude: { when: '$form.hide === true' },
      }),
      textInput('city', 'city', { validator: { required: true } }),
    ];
    const hidden = drive([init(gated), setData({}), validateAll, setData({ hide: true })]);

    const translated = changeLanguage(hidden, 'ca-ES');

    expect(translated.validations).toEqual({ iban: [FIXED_MESSAGE], city: ['ca-ES:required'] });
    expect(translated.validatorErrors).toEqual({ iban: notRegistered('iban') });
    expect(errorsOf(translated)).toEqual({});
  });
});
