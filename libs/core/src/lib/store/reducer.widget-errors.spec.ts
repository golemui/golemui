import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type WidgetFlags } from '../instances/widget-instance';
import { type ExpressionFunctions } from '../shared';
import { ExpressionRejectedError } from '../utils/check-expression';
import { pruneHiddenData } from '../utils/form';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';
import { widgetViewModel } from './view-model';

/**
 * The errors of single widgets, checked through the reducer. An expression of a widget that
 * throws gives an error to that widget. The form health stays ok, and the form computes every
 * other widget.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.widget-errors.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The flags of a uid. `undefined` for a widget without flags. */
const flagsOf = (state: State, uid: string) => instanceOf(state, uid)?.flags as WidgetFlags;

/** The computed widget of a uid. `undefined` for a widget without one. */
const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The computed props of a uid. */
const propsOf = (state: State, uid: string) =>
  calculatedOf(state, uid).current.props as Record<string, unknown>;

/** The report: the error of each widget that has one, by uid. */
const errorsOf = (state: State) => state.instances.errors;

/** Only `required` is supported. An empty value fails it with the message `required`. */
const validators: ValidatorFn<{ required?: boolean }> = (validator): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-spec',
    validate: (value: unknown) => {
      const isEmpty = value === undefined || value === null || value === '';
      return validator?.required && isEmpty ? { issues: [{ message: 'required' }] } : { value };
    },
  },
});

/**
 * A translator whose language can change. A translation is `<language>:<key>`. While `broken` is
 * true, every translation throws `thrown`. The translation of `brokenKey` throws it too.
 */
const makeTranslator = () => {
  let lang = 'en-US';
  const translator = {
    broken: false,
    brokenKey: undefined as TranslationKey | undefined,
    thrown: new Error('no catalog') as unknown,
    get lang() {
      return lang;
    },
    setLang(nextLang: string) {
      lang = nextLang;
    },
    translate(key: TranslationKey): string {
      if (translator.broken || key === translator.brokenKey) {
        throw translator.thrown;
      }
      return `${lang}:${key}`;
    },
    subscribe(): () => void {
      return () => undefined;
    },
  } satisfies I18nTranslator & Record<string, unknown>;
  return translator;
};

/**
 * Makes a reducer with a new translator.
 *
 * @returns The reducer, the translator, `drive`, which sends actions from a state (the initial
 *   state by default), and `changeLanguage`, which changes the language of the translator first
 *   and then sends `SET_LANGUAGE`, as the bindings do.
 */
const makeForm = (functions: ExpressionFunctions = {}) => {
  const translator = makeTranslator();
  const reduce = reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: translator,
    functions,
  });
  const drive = (actions: Action[], from: State = createInitialState('en-US')): State =>
    actions.reduce(reduce, from);
  const changeLanguage = (state: State, lang: string): State => {
    translator.setLang(lang);
    return reduce(state, { type: 'SET_LANGUAGE', payload: { lang } });
  };
  return { reduce, translator, drive, changeLanguage };
};

const { drive } = makeForm();

const init = (form: unknown[], more: Record<string, unknown> = {}): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef: { form, ...more } as Record<string, unknown> },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const replaceWith = (form: unknown[]): Action => ({
  type: 'REPLACE_DEFINITION',
  payload: { formDef: { form } as Record<string, unknown> },
});

const validateAll: Action = { type: 'VALIDATE_ALL' };

const heading = (uid: string, text: unknown, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'display',
  type: 'heading',
  props: { text },
  ...more,
});

const textInput = (uid: string, path: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...more,
});

const button = (uid: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'action',
  type: 'button',
  actionType: 'submit',
  ...more,
});

const layout = (uid: string, children: unknown[], more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'layout',
  type: 'flex',
  children,
  ...more,
});

const repeater = (uid: string, path: string, rowWidgets: unknown[]) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: layout(`${uid}Row`, rowWidgets) },
});

/** The message of a `{{ }}` that reads a property of `undefined`. */
const cannotRead = (expression: string, property: string) =>
  `[40] Failed to evaluate '{{${expression}}}': Cannot read properties of undefined (reading '${property}')`;

// -----------------------------------------------------------------------------
// The tests
// -----------------------------------------------------------------------------

describe('an error of a value of a widget', () => {
  const form = [
    heading('title', 'Hello {{ $form.user.name }}'),
    textInput('city', 'city', { label: 'City' }),
  ];

  it('keeps the form health ok and gives the error to the widget', () => {
    const state = drive([init(form), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)).toEqual({
      title: {
        code: 40,
        message: cannotRead('$form.user.name', 'name'),
        field: 'props.text',
        hasGoodUpdate: false,
      },
    });
  });

  it('computes the other widgets of the form', () => {
    const state = drive([init(form), setData({})]);

    expect(instanceOf(state, 'title')?.calculated).toBeUndefined();
    expect(calculatedOf(state, 'city').current).toMatchObject({ label: 'City' });
    expect(state.isFormValid).toBe(true);
  });

  it('keeps the computed widget of the last derive without an error', () => {
    const good = drive([init(form), setData({ user: { name: 'Ada' } })]);
    expect(errorsOf(good)).toEqual({});

    const failed = drive([setData({})], good);

    expect(failed.formHealth).toEqual({ status: 'ok' });
    expect(calculatedOf(failed, 'title')).toBe(calculatedOf(good, 'title'));
    expect(propsOf(failed, 'title')['text']).toBe('Hello Ada');
    expect(errorsOf(failed)).toEqual({
      title: {
        code: 40,
        message: cannotRead('$form.user.name', 'name'),
        field: 'props.text',
        hasGoodUpdate: true,
      },
    });
  });

  it('removes the error when the value can be computed again', () => {
    const failed = drive([init(form), setData({ user: { name: 'Ada' } }), setData({})]);

    const recovered = drive([setData({ user: { name: 'Bo' } })], failed);

    expect(errorsOf(recovered)).toEqual({});
    expect(propsOf(recovered, 'title')['text']).toBe('Hello Bo');
  });

  it('gives the first good update to a widget that had none', () => {
    const failed = drive([init(form), setData({})]);

    const recovered = drive([setData({ user: { name: 'Ada' } })], failed);

    expect(errorsOf(recovered)).toEqual({});
    expect(propsOf(recovered, 'title')['text']).toBe('Hello Ada');
  });

  it.each([
    ['the label', { label: 'Total {{ $form.a.b }}' }, 'label'],
    ['a prop', { props: { placeholder: '{{ $form.a.b }}' } }, 'props.placeholder'],
    ['a rule of the validator', { validator: { required: '{{ $form.a.b }}' } }, 'validator'],
  ])('names %s as the field that failed', (_name, fields, field) => {
    const state = drive([init([textInput('amount', 'amount', fields)]), setData({})]);

    expect(errorsOf(state)).toEqual({
      amount: { code: 40, message: cannotRead('$form.a.b', 'b'), field, hasGoodUpdate: false },
    });
  });

  it('gives the error of the first value that fails, in the order of the computation', () => {
    const input = textInput('amount', 'amount', {
      props: { placeholder: '{{ $form.c.d }}' },
      label: 'Total {{ $form.a.b }}',
    });

    const state = drive([init([input]), setData({})]);

    expect(errorsOf(state)['amount']).toMatchObject({ field: 'label' });
  });

  it('gives code 50 for an expression that the form rejects', () => {
    const state = drive([init([heading('title', "{{ $form.injected = 'yes' }}")]), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(state.data).toEqual({});
    expect(errorsOf(state)['title']).toMatchObject({
      code: 50,
      message: expect.stringContaining('[50] Rejected expression "$form.injected = \'yes\'"'),
      field: 'props.text',
      hasGoodUpdate: false,
    });
  });

  it('gives code 40 for a param of a translation that throws', () => {
    const text = { key: 'greeting', params: { name: '$form.user.name' } };

    const state = drive([init([heading('title', text)]), setData({})]);

    expect(errorsOf(state)['title']).toMatchObject({
      code: 40,
      message: expect.stringContaining("[40] Failed to evaluate i18n param '$form.user.name'"),
      field: 'props.text',
    });
  });

  it('gives code 40 for a param of a translation that cannot be parsed', () => {
    const text = { key: 'greeting', params: { name: '$form..x' } };

    const state = drive([init([heading('title', text)]), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)['title']).toMatchObject({
      code: 40,
      message: expect.stringContaining("[40] Failed to evaluate i18n param '$form..x'"),
      field: 'props.text',
      hasGoodUpdate: false,
    });
  });

  it('gives the message of a thrown value that is no Error', () => {
    const functions = {
      fail: () => {
        throw null;
      },
    };
    const state = makeForm(functions).drive([
      init([heading('title', 'Hi {{ $fn.fail() }}')]),
      setData({}),
    ]);

    expect(errorsOf(state)['title']).toMatchObject({
      code: 40,
      message: "[40] Failed to evaluate '{{$fn.fail()}}': null",
    });
  });
});

describe('an error of a condition of a widget', () => {
  const form = [
    textInput('amount', 'amount', { disabled: { when: '$form.rules.locked' } }),
    textInput('city', 'city', { label: 'City' }),
  ];
  const cannotReadLocked = "[11] Cannot read properties of undefined (reading 'locked')";

  it('keeps the form health ok and keeps the last result of the conditions', () => {
    const locked = drive([init(form), setData({ rules: { locked: true } })]);
    expect(flagsOf(locked, 'amount')).toEqual({ disabled: true });

    const failed = drive([setData({})], locked);

    expect(failed.formHealth).toEqual({ status: 'ok' });
    expect(flagsOf(failed, 'amount')).toBe(flagsOf(locked, 'amount'));
    expect(errorsOf(failed)).toEqual({
      amount: {
        code: 11,
        message: cannotReadLocked,
        field: 'disabled.when',
        hasGoodUpdate: true,
      },
    });
    expect(calculatedOf(failed, 'city').current).toMatchObject({ label: 'City' });
  });

  it('computes the values of the widget again while its conditions keep their last result', () => {
    const formWithValues = [
      textInput('amount', 'amount', {
        label: 'Amount {{ $form.n }}',
        disabled: { when: '$form.rules.locked' },
        validator: { required: '{{ $form.req }}' },
      }),
    ];
    const locked = drive([
      init(formWithValues),
      setData({ rules: { locked: true }, n: 1, req: true }),
    ]);
    expect(calculatedOf(locked, 'amount').current).toMatchObject({
      label: 'Amount 1',
      validator: { required: true },
    });

    const failed = drive([setData({ n: 2, req: false }), validateAll], locked);

    expect(errorsOf(failed)['amount']).toMatchObject({
      field: 'disabled.when',
      hasGoodUpdate: true,
    });
    expect(flagsOf(failed, 'amount')).toEqual({ disabled: true });
    expect(calculatedOf(failed, 'amount').current).toMatchObject({
      label: 'Amount 2',
      validator: { required: false },
    });
    // The validation uses the validator of this computation, which requires no value.
    expect(failed.validations).toEqual({ amount: null });
  });

  it('computes the conditions again when they can be evaluated', () => {
    const failed = drive([init(form), setData({ rules: { locked: true } }), setData({})]);

    const recovered = drive([setData({ rules: { locked: false } })], failed);

    expect(errorsOf(recovered)).toEqual({});
    expect(flagsOf(recovered, 'amount')).toEqual({ disabled: false });
  });

  it('gives no flags and no computed widget to a widget with no result of before', () => {
    const state = drive([init(form), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(flagsOf(state, 'amount')).toBeUndefined();
    expect(instanceOf(state, 'amount')?.calculated).toBeUndefined();
    expect(errorsOf(state)).toEqual({
      amount: {
        code: 11,
        message: cannotReadLocked,
        field: 'disabled.when',
        hasGoodUpdate: false,
      },
    });
  });

  it.each(['include', 'exclude', 'disabled', 'readonly'])(
    'names the condition `%s` as the field that failed',
    (condition) => {
      const input = textInput('amount', 'amount', { [condition]: { when: '$form.rules.on' } });

      const state = drive([init([input]), setData({})]);

      expect(errorsOf(state)['amount']).toMatchObject({ code: 11, field: `${condition}.when` });
    },
  );

  it('keeps a widget hidden that its own condition hid, and reports its error', () => {
    const input = textInput('iban', 'iban', { include: { when: '$form.rules.visible' } });
    const hidden = drive([init([input]), setData({ rules: { visible: false } })]);
    expect(flagsOf(hidden, 'iban')).toEqual({ hidden: true });

    const failed = drive([setData({})], hidden);

    expect(flagsOf(failed, 'iban')).toBe(flagsOf(hidden, 'iban'));
    expect(instanceOf(failed, 'iban')?.calculated).toBeUndefined();
    expect(errorsOf(failed)['iban']).toMatchObject({
      code: 11,
      field: 'include.when',
      hasGoodUpdate: true,
    });
    expect(failed.isFormValid).toBe(true);
  });

  it('reports the error of the condition when a value of the widget fails too', () => {
    const input = textInput('amount', 'amount', {
      label: 'Amount {{ $form.a.b }}',
      disabled: { when: '$form.rules.locked' },
    });
    const good = drive([init([input]), setData({ rules: { locked: false }, a: { b: 1 } })]);

    const failed = drive([setData({})], good);

    expect(errorsOf(failed)).toEqual({
      amount: {
        code: 11,
        message: cannotReadLocked,
        field: 'disabled.when',
        hasGoodUpdate: true,
      },
    });
    expect(calculatedOf(failed, 'amount')).toBe(calculatedOf(good, 'amount'));
  });

  it('gives code 50 for a condition that the form rejects', () => {
    const input = textInput('amount', 'amount', { include: { when: '$form.shown = true' } });

    const state = drive([init([input]), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)['amount']).toMatchObject({
      code: 50,
      field: 'include.when',
      hasGoodUpdate: false,
    });
  });

  it('gives the message of a thrown value that is no Error', () => {
    const functions = {
      fail: () => {
        throw null;
      },
    };
    const input = textInput('amount', 'amount', { disabled: { when: '$fn.fail()' } });

    const state = makeForm(functions).drive([init([input]), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)['amount']).toMatchObject({ code: 11, message: '[11] null' });
  });

  it('keeps computing other widgets when the thrown value has no readable prototype', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const functions = {
      fail: () => {
        throw proxy;
      },
    };
    const input = textInput('amount', 'amount', { disabled: { when: '$fn.fail()' } });

    const state = makeForm(functions).drive([
      init([input, heading('title', 'Order')]),
      setData({}),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)['amount']).toMatchObject({ code: 11, field: 'disabled.when' });
    expect(propsOf(state, 'title')['text']).toBe('Order');
  });
});

describe('a widget below a hidden widget', () => {
  const form = [
    layout('box', [textInput('iban', 'iban', { include: { when: '$form.rules.visible' } })], {
      include: { when: '$form.show === true' },
    }),
  ];

  it('gets no error while the widget above it is hidden', () => {
    const state = drive([init(form), setData({ show: false })]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)).toEqual({});
    expect(flagsOf(state, 'iban')).toEqual({ hidden: true });
  });

  it('loses its error when the widget above it becomes hidden', () => {
    const failed = drive([init(form), setData({ show: true })]);
    expect(errorsOf(failed)['iban']).toMatchObject({ code: 11, field: 'include.when' });

    const hidden = drive([setData({ show: false })], failed);

    expect(errorsOf(hidden)).toEqual({});
    expect(instanceOf(hidden, 'iban')?.error).toBeUndefined();
  });

  it('has no good update when it appears with its section while its own condition fails', () => {
    const shown = drive([init(form), setData({ show: true, rules: { visible: true } })]);
    expect(flagsOf(shown, 'iban')).toEqual({ hidden: false });
    const hidden = drive([setData({ show: false, rules: { visible: true } })], shown);

    const appeared = drive([setData({ show: true })], hidden);

    expect(appeared.formHealth).toEqual({ status: 'ok' });
    expect(flagsOf(appeared, 'box')).toEqual({ hidden: false });
    expect(flagsOf(appeared, 'iban')).toBeUndefined();
    expect(instanceOf(appeared, 'iban')?.calculated).toBeUndefined();
    expect(errorsOf(appeared)).toEqual({
      iban: {
        code: 11,
        message: "[11] Cannot read properties of undefined (reading 'visible')",
        field: 'include.when',
        hasGoodUpdate: false,
      },
    });
    expect(appeared.isFormValid).toBe(false);
  });
});

describe('an error of a widget of a repeater row', () => {
  const form = [repeater('users', 'users', [heading('greeting', 'Hi {{ $item.name.first }}')])];
  const removeFirst = (users: unknown[]): Action => ({
    type: 'SET_WIDGET_DATA',
    payload: { path: 'users', data: users, rowChange: { type: 'removed', index: 0 } },
  });

  it('keeps an unavailable survivor unavailable after a control removes its predecessor', () => {
    const before = drive([init(form), setData({ users: [{ name: { first: 'Ada' } }, {}] })]);
    const after = drive([removeFirst([{}])], before);
    expect(calculatedOf(after, 'greeting[0]')).toBeUndefined();
    expect(errorsOf(after)).toEqual({
      'greeting[0]': expect.objectContaining({ code: 40, hasGoodUpdate: false }),
    });
    expect(propsOf(drive([setData({ users: [{}] })], before), 'greeting[0]')['text']).toBe(
      'Hi Ada',
    );
  });

  it('keeps the last greeting of the surviving row and gives its computed widget the uid of the new index', () => {
    const before = drive([
      init(form),
      setData({ users: [{ name: { first: 'Ada' } }, { name: { first: 'Bea' } }] }),
    ]);
    const after = drive([removeFirst([{}])], before);
    expect(calculatedOf(after, 'greeting[0]').current).toMatchObject({
      uid: 'greeting[0]',
      props: { text: 'Hi Bea' },
    });
    expect(errorsOf(after)['greeting[0]'].hasGoodUpdate).toBe(true);
    expect(calculatedOf(before, 'greeting[1]').current.uid).toBe('greeting[1]');
  });

  it('moves condition history and kept results with the item and updates nested row paths', () => {
    const definition = [
      repeater('users', 'users', [
        heading('notice', 'Visible', { include: { when: '$item.rules.show' } }),
        heading('saved', '{{ [$item.name] }}'),
        heading('index', '{{ $index }}'),
        repeater('pets', 'users.items.pets', [
          textInput('pet', 'users.items.pets.items.name', { label: 'Pet {{ $item.detail.name }}' }),
        ]),
      ]),
    ];
    const ada = { name: 'Ada', rules: { show: false } };
    const bea = { name: 'Bea', rules: { show: true }, pets: [{ detail: { name: 'Sam' } }] };
    const started = drive([init(definition), setData({ users: [ada, bea] })]);
    const survivor = { name: 'Bea', pets: [{}] };
    const before = drive([setData({ users: [ada, survivor] })], started);
    const kept = propsOf(before, 'saved[1]')['text'];
    const after = drive([removeFirst([survivor])], before);
    expect(widgetViewModel(after, 'notice[0]').hidden).toBe(false);
    // A widget that shows the fallback is not hidden either, so check the kept condition result.
    expect(errorsOf(after)['notice[0]']?.hasGoodUpdate).toBe(true);
    expect(instanceOf(after, 'notice[0]')?.ownFlags).toEqual(
      instanceOf(before, 'notice[1]')?.ownFlags,
    );
    expect(propsOf(after, 'saved[0]')['text']).toBe(kept);
    expect(propsOf(after, 'index[0]')['text']).toBe(0);
    expect(instanceOf(after, 'pet[0][0]')).toMatchObject({
      rowIndexes: [0, 0],
      itemPath: 'users.0.pets.0',
      path: 'users.0.pets.0.name',
      calculated: { current: { uid: 'pet[0][0]', path: 'users.0.pets.0.name', label: 'Pet Sam' } },
    });
  });

  it('keeps the published tree during two frozen removals and restores the last survivor on recovery', () => {
    const before = drive([
      init(form),
      setData({ users: ['Ada', 'Bea', 'Cam'].map((first) => ({ name: { first } })) }),
    ]);
    const frozen = drive(
      [
        {
          type: 'SET_FORM_HEALTH',
          payload: { formHealth: { status: 'errored', code: 77, message: 'waiting' } },
        },
        removeFirst([{}, {}]),
        removeFirst([{}]),
      ],
      before,
    );
    expect(frozen.instances).toBe(before.instances);
    const after = drive(
      [{ type: 'SET_FORM_HEALTH', payload: { formHealth: { status: 'ok' } } }],
      frozen,
    );
    expect(after.formHealth).toEqual({ status: 'ok' });
    expect(calculatedOf(after, 'greeting[0]').current).toMatchObject({
      uid: 'greeting[0]',
      props: { text: 'Hi Cam' },
    });
    expect(Object.keys(errorsOf(after))).toEqual(['greeting[0]']);
    expect(instanceOf(after, 'greeting[1]')).toBeUndefined();
  });

  it('gives the error to the widget of that row, and computes the other rows', () => {
    const state = drive([init(form), setData({ users: [{ name: { first: 'Ada' } }, {}] })]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(propsOf(state, 'greeting[0]')['text']).toBe('Hi Ada');
    expect(errorsOf(state)).toEqual({
      'greeting[1]': {
        code: 40,
        message: cannotRead('$item.name.first', 'first'),
        field: 'props.text',
        hasGoodUpdate: false,
      },
    });
  });

  it('removes the error of a row that the data no longer has', () => {
    const failed = drive([init(form), setData({ users: [{ name: { first: 'Ada' } }, {}] })]);

    const withOneRow = drive([setData({ users: [{ name: { first: 'Ada' } }] })], failed);

    expect(errorsOf(withOneRow)).toEqual({});
  });

  it('reports nothing for a rejected expression of a row while the repeater has no row', () => {
    const rejected = [
      repeater('users', 'users', [heading('greeting', "{{ $form.injected = 'yes' }}")]),
      heading('title', 'Users'),
    ];
    const empty = drive([init(rejected), setData({ users: [] })]);
    expect(empty.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(empty)).toEqual({});

    const withRow = drive([setData({ users: [{}] })], empty);

    expect(withRow.formHealth).toEqual({ status: 'ok' });
    expect(instanceOf(withRow, 'usersRow[0]')?.calculated).toBeDefined();
    expect(propsOf(withRow, 'title')['text']).toBe('Users');
    expect(errorsOf(withRow)).toEqual({
      'greeting[0]': expect.objectContaining({ code: 50, hasGoodUpdate: false }),
    });
  });

  it('lists the errors in the order of the document', () => {
    const state = drive([
      init([heading('first', '{{ $form.a.b }}'), ...form, heading('last', '{{ $form.a.b }}')]),
      setData({ users: [{}, {}] }),
    ]);

    expect(Object.keys(errorsOf(state))).toEqual(['first', 'greeting[0]', 'greeting[1]', 'last']);
  });
});

describe('the validity of a form with an error of a widget', () => {
  it('runs value expressions once on an override when the validation result stays the same', () => {
    let evaluations = 0;
    const form = makeForm({ observe: () => ++evaluations });
    const started = form.drive([
      init([
        textInput('code', 'code', { validator: { required: true } }),
        heading('trace', 'Pass {{ $fn.observe() }}'),
      ]),
      setData({ code: 'valid' }),
      validateAll,
    ]);
    evaluations = 0;
    const after = form.drive(
      [
        {
          type: 'OVERRIDE_WIDGET_PROP',
          payload: { uid: 'code', prop: 'placeholder', value: 'Code' },
        },
      ],
      started,
    );
    expect(after.isFormValid).toBe(true);
    expect(evaluations).toBe(1);
  });
  const required = { validator: { required: true } };

  it('keeps the title of a failed layout and renders the children that participate in submit', () => {
    const code = textInput('code', 'code', {
      ...required,
      include: { when: '$form.show === true' },
    });
    const section = layout('section', [code], { props: { title: '{{ $form.banner.text }}' } });
    const hidden = drive([init([section]), setData({ banner: { text: 'Code' } })]);
    const visible = drive([setData({ show: true }), validateAll], hidden);
    expect(widgetViewModel(visible, 'section').children.map((child) => child.uid)).toEqual([
      'code',
    ]);
    expect(propsOf(visible, 'section')['title']).toBe('Code');
    expect(visible.validations['code']).toEqual(['required']);
    expect(visible.touchedControls['code']).toBe(true);
    expect(visible.isFormValid).toBe(false);
    expect(errorsOf(visible)['section']).toMatchObject({ code: 40, hasGoodUpdate: true });
    const filled = drive([setData({ show: true, code: 'A' }), validateAll], visible);
    expect(calculatedOf(filled, 'section')).toBe(calculatedOf(visible, 'section'));
    expect(filled.isFormValid).toBe(true);
    expect(pruneHiddenData(filled)).toEqual({ show: true, code: 'A' });
    const hiddenAgain = drive([setData({ show: false, code: 'A' }), validateAll], filled);
    expect(widgetViewModel(hiddenAgain, 'section').children).toEqual([]);
    expect(hiddenAgain.touchedControls).toEqual({});
    expect(pruneHiddenData(hiddenAgain)).toEqual({ show: false });
  });

  it('is not valid while an input has no good update', () => {
    const form = [textInput('amount', 'amount', { label: 'Amount {{ $form.a.b }}' })];

    const failed = drive([init(form), setData({})]);
    expect(failed.formHealth).toEqual({ status: 'ok' });
    expect(failed.isFormValid).toBe(false);

    const recovered = drive([setData({ a: { b: 1 } })], failed);
    expect(recovered.isFormValid).toBe(true);
  });

  it('does not validate and does not touch an input without a good update at a submit', () => {
    const form = [
      textInput('amount', 'amount', { label: 'Amount {{ $form.a.b }}', ...required }),
      textInput('city', 'city', required),
    ];

    const state = drive([init(form), setData({}), validateAll]);

    expect(state.validations).toEqual({ city: ['required'] });
    expect(state.touchedControls).toEqual({ city: true });
    expect(state.isFormValid).toBe(false);
  });

  it('does not touch an input that appears with an error after a submit', () => {
    const form = [
      textInput('amount', 'amount', {
        include: { when: '$form.show === true' },
        label: 'Amount {{ $form.a.b }}',
        ...required,
      }),
    ];
    const submitted = drive([init(form), setData({}), validateAll]);

    const shown = drive([setData({ show: true })], submitted);
    const recovered = drive([setData({ show: true, a: { b: 1 } })], shown);

    expect(errorsOf(shown)['amount']).toMatchObject({ hasGoodUpdate: false });
    expect(shown.touchedControls).toEqual({});
    expect(shown.validations).toEqual({});
    expect(recovered.touchedControls).toEqual({});
    expect(recovered.validations).toEqual({});
    expect(recovered.isFormValid).toBe(true);
    expect(drive([validateAll], recovered).validations).toEqual({ amount: ['required'] });
  });

  it('keeps the validation result when an already touched input reappears', () => {
    const form = [
      textInput('amount', 'amount', {
        include: { when: '$form.show === true' },
        ...required,
      }),
    ];
    const submitted = drive([init(form), setData({ show: true, amount: '5' }), validateAll]);

    const shown = drive([setData({}), setData({ show: true })], submitted);

    expect(shown.touchedControls).toEqual({ amount: true });
    expect(shown.validations).toEqual({ amount: null });
  });

  it('validates an input that has an error and a good update', () => {
    const form = [textInput('amount', 'amount', { label: 'Amount {{ $form.a.b }}', ...required })];
    const good = drive([init(form), setData({ a: { b: 1 }, amount: '5' })]);

    const failed = drive([setData({ amount: '5' }), validateAll], good);
    expect(errorsOf(failed)['amount']).toMatchObject({ hasGoodUpdate: true });
    expect(failed.validations).toEqual({ amount: null });
    expect(failed.isFormValid).toBe(true);

    const empty = drive([setData({}), validateAll], failed);
    expect(empty.validations).toEqual({ amount: ['required'] });
    expect(empty.isFormValid).toBe(false);
  });

  it('validates an input that has an error of a value with the validator of its last computation without an error', () => {
    const form = [
      textInput('amount', 'amount', {
        label: 'Amount {{ $form.a.b }}',
        validator: { required: '{{ $form.req }}' },
      }),
    ];
    const good = drive([init(form), setData({ a: { b: 1 }, req: true })]);

    // The label fails, so the input keeps the validator of before, which requires a value.
    const failed = drive([setData({ req: false }), validateAll], good);
    expect(errorsOf(failed)['amount']).toMatchObject({ field: 'label', hasGoodUpdate: true });
    expect(failed.validations).toEqual({ amount: ['required'] });

    const recovered = drive([setData({ a: { b: 1 }, req: false }), validateAll], failed);
    expect(errorsOf(recovered)).toEqual({});
    expect(recovered.validations).toEqual({ amount: null });
  });

  it('gives $formIsInvalid false and an empty $errors while an input without a good update makes the form not valid', () => {
    const form = [
      textInput('amount', 'amount', { disabled: { when: '$form.rules.locked' }, ...required }),
      heading('invalid', '{{ $formIsInvalid }}'),
      heading('messages', '{{ $errors }}'),
      button('send', { disabled: { when: '$formIsInvalid' } }),
    ];

    const state = drive([init(form), setData({}), validateAll]);

    expect(errorsOf(state)['amount']).toMatchObject({ hasGoodUpdate: false });
    expect(state.isFormValid).toBe(false);
    // Both variables read the validation messages, and such an input has none.
    expect(propsOf(state, 'invalid')['text']).toBe(false);
    expect(propsOf(state, 'messages')['text']).toEqual({});
    expect(flagsOf(state, 'send')).toEqual({ disabled: false });
  });

  it('stays valid when a display widget or an action has no good update', () => {
    const form = [
      heading('title', 'Hello {{ $form.a.b }}'),
      button('send', { label: 'Send {{ $form.a.b }}' }),
      textInput('city', 'city'),
    ];

    const state = drive([init(form), setData({}), validateAll]);

    expect(Object.keys(errorsOf(state))).toEqual(['title', 'send']);
    expect(state.isFormValid).toBe(true);
  });

  it.each([
    ['a visible input', false, [textInput('city', 'city')]],
    ['a visible input two levels below', false, [layout('inner', [textInput('city', 'city')])]],
    ['a display widget only', true, [heading('note', 'Note')]],
    ['a hidden input only', true, [textInput('city', 'city', { include: { when: 'false' } })]],
  ])(
    'for a layout without a good update that holds %s, the valid state of the form is %s',
    (_name, isFormValid, children) => {
      const form = [layout('box', children, { props: { gap: '{{ $form.a.b }}' } })];

      const state = drive([init(form), setData({})]);

      expect(errorsOf(state)['box']).toMatchObject({ field: 'props.gap', hasGoodUpdate: false });
      expect(state.isFormValid).toBe(isFormValid);
    },
  );
});

describe('an error of a widget in a language change', () => {
  const form = [heading('title', { key: 'title' }), heading('plain', 'Plain')];

  it('gives the error to each widget whose translation throws, with its texts of before', () => {
    const { drive: driveForm, translator, changeLanguage } = makeForm();
    const english = driveForm([init(form), setData({})]);
    expect(propsOf(english, 'title')['text']).toBe('en-US:title');

    translator.broken = true;
    const failed = changeLanguage(english, 'es-ES');

    expect(failed.formHealth).toEqual({ status: 'ok' });
    expect(failed.lang).toBe('es-ES');
    expect(calculatedOf(failed, 'title')).toBe(calculatedOf(english, 'title'));
    expect(errorsOf(failed)).toEqual({
      title: { code: 12, message: '[12] no catalog', field: 'props.text', hasGoodUpdate: true },
    });

    translator.broken = false;
    const french = changeLanguage(failed, 'fr-FR');
    expect(errorsOf(french)).toEqual({});
    expect(propsOf(french, 'title')['text']).toBe('fr-FR:title');
  });

  it('keeps the text of before only for the widget whose translation throws', () => {
    const twoTexts = [heading('title', { key: 'title' }), heading('note', { key: 'note' })];
    const { drive: driveForm, translator, changeLanguage } = makeForm();
    const english = driveForm([init(twoTexts), setData({})]);

    translator.brokenKey = 'title';
    const spanish = changeLanguage(english, 'es-ES');

    expect(propsOf(spanish, 'title')['text']).toBe('en-US:title');
    expect(propsOf(spanish, 'note')['text']).toBe('es-ES:note');
    expect(errorsOf(spanish)).toEqual({
      title: { code: 12, message: '[12] no catalog', field: 'props.text', hasGoodUpdate: true },
    });
  });

  it('gives the code of the thrown value when it is a number', () => {
    const { drive: driveForm, translator } = makeForm();
    translator.broken = true;
    translator.thrown = Object.assign(new Error('no catalog'), { code: 77 });

    const state = driveForm([init(form), setData({})]);

    expect(errorsOf(state)['title']).toMatchObject({ code: 77, message: '[77] no catalog' });
  });

  it('reads a numeric code on a thrown function', () => {
    const { drive: driveForm, translator } = makeForm();
    translator.brokenKey = 'title';
    translator.thrown = Object.assign(() => undefined, { code: 77 });

    const state = driveForm([init(form), setData({})]);

    expect(errorsOf(state)['title']).toMatchObject({ code: 77, field: 'props.text' });
  });

  it('gives code 12 when the code of the thrown value is no number', () => {
    const { drive: driveForm, translator } = makeForm();
    translator.broken = true;
    translator.thrown = Object.assign(new Error('no file'), { code: 'ENOENT' });

    const state = driveForm([init(form), setData({})]);

    expect(errorsOf(state)['title']).toMatchObject({ code: 12, message: '[12] no file' });
  });

  it('keeps computing other widgets when reading the thrown code fails', () => {
    const { drive: driveForm, translator } = makeForm();
    translator.brokenKey = 'title';
    translator.thrown = {
      message: 'no catalog',
      get code(): number {
        throw new Error('no code');
      },
    };

    const state = driveForm([init(form), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(errorsOf(state)['title']).toEqual({
      code: 12,
      message: '[12] no catalog',
      field: 'props.text',
      hasGoodUpdate: false,
    });
    expect(propsOf(state, 'plain')['text']).toBe('Plain');
  });

  it('keeps the report while the translator throws the same NaN code', () => {
    const { drive: driveForm, translator } = makeForm();
    translator.brokenKey = 'title';
    translator.thrown = { code: NaN, message: 'no catalog' };
    const failed = driveForm([init(form), setData({})]);

    const next = driveForm([setData({ city: 'Girona' })], failed);

    expect(errorsOf(failed)['title']).toMatchObject({ code: NaN });
    expect(errorsOf(next)).toBe(errorsOf(failed));
  });

  it('computes a widget again that has an error and no good update', () => {
    const { drive: driveForm, translator, changeLanguage } = makeForm();
    translator.broken = true;
    const failed = driveForm([init(form), setData({})]);
    expect(errorsOf(failed)['title']).toMatchObject({ code: 12, hasGoodUpdate: false });

    translator.broken = false;
    const french = changeLanguage(failed, 'fr-FR');

    expect(errorsOf(french)).toEqual({});
    expect(propsOf(french, 'title')['text']).toBe('fr-FR:title');
  });

  it('keeps the error of a condition, because no condition is evaluated', () => {
    const { drive: driveForm, changeLanguage } = makeForm();
    const input = textInput('amount', 'amount', { disabled: { when: '$form.rules.locked' } });
    const failed = driveForm([init([input]), setData({ rules: { locked: true } }), setData({})]);

    const french = changeLanguage(failed, 'fr-FR');

    expect(errorsOf(french)).toBe(errorsOf(failed));
    expect(errorsOf(french)['amount']).toMatchObject({ code: 11, hasGoodUpdate: true });
  });

  it('computes the valid state of the form again', () => {
    const { drive: driveForm, translator, changeLanguage } = makeForm();
    translator.broken = true;
    const failed = driveForm([
      init([textInput('amount', 'amount', { label: { key: 'amount' } })]),
      setData({}),
    ]);
    expect(failed.isFormValid).toBe(false);

    translator.broken = false;
    const french = changeLanguage(failed, 'fr-FR');

    expect(french.isFormValid).toBe(true);
  });
});

describe('a derive that fails as a whole in a form with an error of a widget', () => {
  it('keeps the rejection code when reading the rows fails the whole derive', () => {
    const form = [repeater('users', 'users', [])];
    const previous = drive([init(form), setData({ users: [] })]);
    const rejected = new ExpressionRejectedError({
      code: 'EXPRESSION_REJECTED',
      expression: '$form.users',
      message: 'Cannot read the rows',
      failsIn: 'every-policy',
    });
    const users = Object.defineProperty([{}], '0', {
      get() {
        throw rejected;
      },
    });

    const next = drive([setData({ users })], previous);

    expect(next.formHealth).toEqual({
      status: 'errored',
      code: 50,
      message: `[50] ${rejected.message}`,
    });
    expect(next.instances).toBe(previous.instances);
  });

  it('sets the form health and keeps the instances and the report of before', () => {
    const form = [
      heading('title', 'Hello {{ $form.user.name }}'),
      repeater('users', 'users', [textInput('name', 'people.items.name')]),
    ];
    const before = drive([init(form), setData({ users: [] })]);
    expect(before.formHealth).toEqual({ status: 'ok' });
    expect(Object.keys(errorsOf(before))).toEqual(['title']);

    const after = drive([setData({ users: [{}] })], before);

    expect(after.formHealth).toMatchObject({ status: 'errored', code: 11 });
    expect(after.instances).toBe(before.instances);
    expect(errorsOf(after)).toBe(errorsOf(before));
  });
});

describe('a new definition with an error of a widget', () => {
  it('shows the new definition, and the widget with the error has no good update', () => {
    const shown = drive([init([heading('title', 'Hi')]), setData({})]);
    const next = [heading('title', 'Hi {{ $form.missing.deep }}'), heading('note', 'Note')];

    const replaced = drive([replaceWith(next)], shown);

    expect(replaced.formHealth).toEqual({ status: 'ok' });
    expect(replaced.pendingDefinition).toBeUndefined();
    expect(propsOf(replaced, 'note')['text']).toBe('Note');
    expect(errorsOf(replaced)).toEqual({
      title: {
        code: 40,
        message: cannotRead('$form.missing.deep', 'deep'),
        field: 'props.text',
        hasGoodUpdate: false,
      },
    });
  });

  it('keeps the good update of a widget that the new definition did not change', () => {
    const title = heading('title', 'Hello {{ $form.user.name }}');
    const failed = drive([
      init([title, heading('note', 'Note')]),
      setData({ user: { name: 'Ada' } }),
      setData({}),
    ]);

    const replaced = drive([replaceWith([title, heading('note', 'Other note')])], failed);

    expect(propsOf(replaced, 'note')['text']).toBe('Other note');
    expect(propsOf(replaced, 'title')['text']).toBe('Hello Ada');
    expect(errorsOf(replaced)['title']).toMatchObject({ code: 40, hasGoodUpdate: true });
  });
});

describe('the report of the errors of the widgets', () => {
  const form = [heading('title', 'Hello {{ $form.a.b.c }}'), textInput('city', 'city')];

  it('is the same empty object in every state of a form without an error', () => {
    const first = drive([init(form), setData({ a: { b: { c: 1 } } })]);
    const second = drive([setData({ a: { b: { c: 2 } } })], first);

    expect(errorsOf(first)).toEqual({});
    expect(errorsOf(second)).toBe(errorsOf(first));
  });

  it('is the same object, with the same instance, while no entry changed', () => {
    const failed = drive([init(form), setData({})]);
    expect(Object.keys(errorsOf(failed))).toEqual(['title']);

    const next = drive([setData({ city: 'Girona' })], failed);

    expect(next.data).toEqual({ city: 'Girona' });
    expect(errorsOf(next)).toBe(errorsOf(failed));
    expect(instanceOf(next, 'title')).toBe(instanceOf(failed, 'title'));
  });

  it('keeps the report when a changed widget still gives the same error', () => {
    const failed = drive([init(form), setData({})]);

    const replaced = drive(
      [replaceWith([heading('title', 'Hi {{ $form.a.b.c }}'), form[1]])],
      failed,
    );

    expect(instanceOf(replaced, 'title')?.source).not.toBe(instanceOf(failed, 'title')?.source);
    expect(errorsOf(replaced)).toBe(errorsOf(failed));
    expect(instanceOf(replaced, 'title')?.error).toBe(errorsOf(failed)['title']);
  });

  it('gets a new entry when the message of the error changes', () => {
    const failed = drive([init(form), setData({})]);

    const next = drive([setData({ a: {} })], failed);

    expect(errorsOf(next)).not.toBe(errorsOf(failed));
    expect(errorsOf(next)['title']).toMatchObject({
      code: 40,
      message: cannotRead('$form.a.b.c', 'c'),
    });
  });

  it('has the error of the instance of each widget', () => {
    const state = drive([init(form), setData({})]);

    expect(instanceOf(state, 'title')?.error).toBe(errorsOf(state)['title']);
    expect(instanceOf(state, 'city')?.error).toBeUndefined();
  });
});
