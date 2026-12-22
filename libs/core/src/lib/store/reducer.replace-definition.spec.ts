import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CompiledWidget, forEachCompiledWidget } from '../compile/compiled-form';
import { errorCodes } from '../errors';
import { type ValidatorFn } from '../form-validator';
import {
  type FormWidget,
  type InputWidget,
  isLayoutWidget,
  type LayoutWidget,
} from '../form-widget';
import { type I18nTranslator, identityTranslator, type TranslationKey } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { forEachInstance, type WidgetFlags } from '../instances/widget-instance';
import { type ExpressionFunctions } from '../shared';
import { type ExpressionPolicy } from '../utils/check-expression';
import { enableDevMode } from '../utils/dev-mode';
import { pruneHiddenData } from '../utils/form';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type FormHealth, type State } from './model';
import { reducer } from './reducer';
import { widgetViewModel } from './view-model';

/**
 * A form that is on the screen gets a new definition, checked through the reducer: each test
 * starts a form, sends `REPLACE_DEFINITION`, and reads the state that results.
 *
 * The last block turns dev mode on. Dev mode cannot be turned off, so that block stays the last
 * one of this file.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.replace-definition.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** The one rule that the validator of this file knows. */
type TestValidator = { required?: boolean };

/**
 * @param messageOf - Gives the message of an empty required value.
 * @returns A validator factory, as `@golemui/gui-validators` is one.
 */
const makeValidators =
  (
    messageOf: (localization: I18nTranslator | undefined) => string = () => 'required',
  ): ValidatorFn<TestValidator> =>
  (validator, localization): StandardSchemaV1 => ({
    '~standard': {
      version: 1,
      vendor: 'reducer-spec',
      validate: (value: unknown) => {
        const isEmpty = value === undefined || value === null || value === '';
        if (validator?.required && isEmpty) {
          return { issues: [{ message: messageOf(localization) }] };
        }
        return { value };
      },
    },
  });

const makeReducer = ({
  functions = {},
  localization = identityTranslator('en-US'),
  validators = makeValidators(),
  expressionPolicy = 'warn',
}: {
  functions?: ExpressionFunctions;
  localization?: I18nTranslator;
  validators?: ValidatorFn<TestValidator>;
  expressionPolicy?: ExpressionPolicy;
} = {}) =>
  reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization,
    functions,
    expressionPolicy,
  });

type Reduce = ReturnType<typeof makeReducer>;

/** Sends the actions to a form with no definition, and returns the last state. */
const drive = (actions: Action[], reduce: Reduce = makeReducer()): State =>
  actions.reduce(reduce, createInitialState('en-US'));

const init = (formDef: Record<string, any>): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef },
});

const replaceWith = (formDef: Record<string, any> | string): Action => ({
  type: 'REPLACE_DEFINITION',
  payload: { formDef },
});

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setWidgetData = (path: string, data: unknown): Action => ({
  type: 'SET_WIDGET_DATA',
  payload: { path, data },
});

/** The write of a repeater after the user removed the row at `index`. `rows` is the new list. */
const removeRow = (path: string, rows: unknown[], index: number): Action => ({
  type: 'SET_WIDGET_DATA',
  payload: { path, data: rows, rowChange: { type: 'removed', index } },
});

const blur = (path: string, uid: string): Action => ({
  type: 'ATTEMPT_VALIDATION',
  payload: { reason: 'blur', path, uid },
});

const validateAllAction: Action = { type: 'VALIDATE_ALL' };

const injectIssues = (path: string, issues: string[] | null): Action => ({
  type: 'INJECT_VALIDATION_ISSUES',
  payload: { path, issues },
});

const overrideProp = (uid: string, prop: string, value: unknown): Action => ({
  type: 'OVERRIDE_WIDGET_PROP',
  payload: { uid, prop, value },
});

const setHealth = (formHealth: FormHealth): Action => ({
  type: 'SET_FORM_HEALTH',
  payload: { formHealth },
});

/** A text input whose uid is also its path. */
const textInput = (uid: string, fields: Record<string, any> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path: uid,
  ...fields,
});

const required = { validator: { required: true } };

const heading = (uid: string, fields: Record<string, any> = {}) => ({
  uid,
  kind: 'display',
  type: 'heading',
  ...fields,
});

/** A repeater whose uid is also its path, with the row layout `<uid>Row`. */
const repeater = (uid: string, rowWidgets: Record<string, any>[], path: string = uid) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: { uid: `${uid}Row`, kind: 'layout', type: 'flex', children: rowWidgets } },
});

/**
 * A repeater whose row input has a path outside the row. The whole derive fails with code 11
 * while the list `broken` has a row, and works again when the list has no row.
 */
const repeaterThatFails = repeater('broken', [
  { ...textInput('brokenName'), path: 'other.items.name' },
]);

/** Two headings with a click name. The click name of `title` is the argument. */
const twoHeadings = (titleClick: unknown) => ({
  form: [
    heading('title', { on: { click: titleClick } }),
    heading('note', { on: { click: 'noteClicked' } }),
  ],
});

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The computed widget of a uid. `undefined` while the widget is hidden. */
const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The flags of a uid. `undefined` for a widget without flags. */
const flagsOf = (state: State, uid: string) => instanceOf(state, uid)?.flags as WidgetFlags;

const inputOf = (state: State, uid: string) =>
  calculatedOf(state, uid).current as InputWidget<any, string>;

const propsOf = (state: State, uid: string): Record<string, any> =>
  calculatedOf(state, uid).current.props ?? {};

/** The uids that a layout has as its children, in their order. */
const childUidsOf = (state: State, uid: string): (string | undefined)[] =>
  (calculatedOf(state, uid).current as LayoutWidget<string>).children.map(
    (child) => child.uid as string | undefined,
  );

/** The uid of every instance, in the order of the document. */
const instanceUidsOf = (state: State): string[] => {
  const uids: string[] = [];
  forEachInstance(state.instances.root, (instance) => uids.push(instance.uid));
  return uids;
};

/** The widget of the stored definition with a uid, outside the row layouts. */
const definedWidgetOf = (state: State, uid: string) => {
  let found: FormWidget<string> | undefined;
  const visit = (widget: FormWidget<string>): void => {
    if (widget.uid === uid) {
      found = widget;
    }
    if (isLayoutWidget(widget)) {
      widget.children.forEach(visit);
    }
  };
  visit(state.formDef.form);
  return found as FormWidget<string>;
};

/** Every compiled widget of the state by its uid, the widgets of the row layouts too. */
const compiledWidgetsOf = (state: State) => {
  const widgets: Record<string, CompiledWidget> = {};
  forEachCompiledWidget(state.compiled.root, (widget) => {
    widgets[widget.source.uid as string] = widget;
  });
  return widgets;
};

/** The uid of every compiled widget of the definition that waits. Empty when none waits. */
const waitingUidsOf = (state: State): string[] => {
  const uids: string[] = [];
  forEachCompiledWidget(state.pendingDefinition?.compiled.root, (widget) => {
    uids.push(widget.source.uid as string);
  });
  return uids;
};

/** The errors that a widget shows: the components hide them while the input is not touched. */
const shownErrors = (state: State, uid: string): string[] => {
  const viewModel = widgetViewModel(state, uid);
  return viewModel.touched ? viewModel.errors : [];
};

/**
 * @returns A reducer, a heading whose text is evaluated one time in each derive, and a function
 *   that counts the derives of a call. The text has characters around the `{{ }}`: the form
 *   keeps the result of a value that is exactly one `{{ }}` and does not evaluate it in each
 *   derive.
 */
const makeDeriveCounter = () => {
  let derives = 0;
  const reduce = makeReducer({
    functions: {
      countDerive: () => {
        derives += 1;
        return 'seen';
      },
    },
  });
  const counter = heading('counter', { props: { text: 'Derive: {{ $fn.countDerive() }}' } });
  const derivesOf = (run: () => void): number => {
    const derivesBefore = derives;
    run();
    return derives - derivesBefore;
  };
  return { reduce, counter, derivesOf };
};

/** A translator whose language can change. A translation is `<language>:<key>`. */
const makeTranslator = () => {
  let lang = 'en-US';
  return {
    get lang() {
      return lang;
    },
    setLang(nextLang: string) {
      lang = nextLang;
    },
    translate(key: TranslationKey): string {
      return `${lang}:${key}`;
    },
    subscribe(): () => void {
      return () => undefined;
    },
  } satisfies I18nTranslator & Record<string, unknown>;
};

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: REPLACE_DEFINITION', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the user state', () => {
    it('keeps data, meta, touched state, validation results, injected issues and overrides of the widgets that stay', () => {
      const before = drive([
        init({ form: [textInput('name', required), textInput('email')] }),
        setData({ name: 'Ada', email: 'ada@example.com' }),
        { type: 'SET_META', payload: { meta: { tenant: 'acme' } } },
        blur('name', 'name'),
        injectIssues('email', ['Email is taken']),
        overrideProp('email', 'placeholder', 'you@example.com'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [textInput('name', required), textInput('email'), textInput('phone')],
        }),
      );

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data['name']).toBe('Ada');
      expect(after.data['email']).toBe('ada@example.com');
      expect(after.meta).toBe(before.meta);
      expect(after.touchedControls).toEqual({ name: true, email: true });
      expect(after.validations).toBe(before.validations);
      expect(after.injectedValidations).toEqual({ email: ['Email is taken'] });
      expect(shownErrors(after, 'email')).toEqual(['Email is taken']);
      expect(propsOf(after, 'email')['placeholder']).toBe('you@example.com');
      expect(inputOf(after, 'phone').path).toBe('phone');
    });

    it('drops the entries of a removed input when an injected issue lets the form show a definition that waits', () => {
      const reduce = makeReducer({ expressionPolicy: 'strict' });
      const buildsTooMuch = '($form.text + $form.text).length > 0';
      const waiting = drive(
        [
          init({ form: [textInput('name'), textInput('email', required)] }),
          setData({ name: 'Ada', email: '', text: 'a'.repeat(6_000_000) }),
          blur('email', 'email'),
          injectIssues('email', ['Email is taken']),
          overrideProp('email', 'placeholder', 'you@example.com'),
          // The state fails while `name` has no message, so the definition waits.
          replaceWith({
            states: { taken: `!!$errors.name || ${buildsTooMuch}` },
            form: [textInput('name')],
          }),
        ],
        reduce,
      );
      expect(waitingUidsOf(waiting)).toContain('name');

      const after = reduce(waiting, injectIssues('name', ['Name is taken']));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(waitingUidsOf(after)).toEqual([]);
      expect(after.injectedValidations).toEqual({ name: ['Name is taken'] });
      expect(after.touchedControls).toEqual({ name: true });
      expect(after.validations).toEqual({ name: null });
      expect(after.widgetPropOverrides).toEqual({});
    });

    it('computes a definition that waits when the host clears the error of the derive', () => {
      const waiting = drive(
        [
          init({ form: [textInput('name')] }),
          setData({ text: 'a'.repeat(6_000_000) }),
          replaceWith({
            states: { long: '($form.text + $form.text).length > 0' },
            form: [textInput('email')],
          }),
        ],
        makeReducer({ expressionPolicy: 'strict' }),
      );
      expect(waiting.formHealth.status).toBe('errored');

      const after = makeReducer({ expressionPolicy: 'strict' })(
        waiting,
        setHealth({ status: 'ok' }),
      );

      // The definition fails again, so the form does not hide its error.
      expect(after.formHealth).toEqual(waiting.formHealth);
      expect(waitingUidsOf(after)).toContain('email');
    });

    it('keeps the language, the form name, the touched flag of the form and the submit attempt', () => {
      const reduce = makeReducer();
      const before = drive(
        [
          init({ form: [textInput('name')] }),
          setData({ name: 'Ada' }),
          { type: 'SET_LANGUAGE', payload: { lang: 'es-ES' } },
          validateAllAction,
        ],
        reduce,
      );

      const after = reduce(before, replaceWith({ form: [textInput('name'), textInput('phone')] }));

      expect(after.lang).toBe('es-ES');
      expect(after.formName).toBe('test-form');
      expect(after.touched).toBe(true);
      expect(after.allControlsValidated).toBe(true);
    });

    it('keeps the definition object, the instance and the computed widget of every widget that did not change', () => {
      const makeForm = (emailLabel: string) => ({
        form: [textInput('name'), textInput('email', { label: emailLabel })],
      });
      const before = drive([init(makeForm('Email')), setData({ name: 'Ada' })]);
      const rootUid = before.formDef.form.uid as string;

      const after = makeReducer()(before, replaceWith(makeForm('Work email')));

      expect(definedWidgetOf(after, 'name')).toBe(definedWidgetOf(before, 'name'));
      expect(instanceOf(after, 'name')).toBe(instanceOf(before, 'name'));
      expect(calculatedOf(after, 'name')).toBe(calculatedOf(before, 'name'));
      expect(calculatedOf(after, 'email')).not.toBe(calculatedOf(before, 'email'));
      expect(inputOf(after, 'email').label).toBe('Work email');
      // The root layout holds its children, so it is computed again, with the object of `name`.
      expect(calculatedOf(after, rootUid)).not.toBe(calculatedOf(before, rootUid));
      const root = calculatedOf(after, rootUid).current as LayoutWidget<string>;
      expect(root.children[0]).toBe(definedWidgetOf(before, 'name'));
      expect(root.children[1]).toBe(definedWidgetOf(after, 'email'));
      expect(after.formDef.form).toBe(after.compiled.root?.source);
      expect(after.data).toBe(before.data);
    });

    it('gives a display a new widget object when the new definition changes only its click name', () => {
      const before = drive([init(twoHeadings('titleClicked')), setData({})]);

      const after = makeReducer()(before, replaceWith(twoHeadings('titleOpened')));

      expect(after.formHealth).toEqual({ status: 'ok' });
      const titleIsTheSameObject =
        definedWidgetOf(after, 'title') === definedWidgetOf(before, 'title');
      expect(titleIsTheSameObject).toBe(false);
      expect(definedWidgetOf(after, 'title')).toHaveProperty('on', { click: 'titleOpened' });
      expect(instanceOf(after, 'title')?.source.on).toEqual({ click: 'titleOpened' });
      const noteIsTheSameObject =
        definedWidgetOf(after, 'note') === definedWidgetOf(before, 'note');
      expect(noteIsTheSameObject).toBe(true);
      const noteInstanceIsTheSameObject = instanceOf(after, 'note') === instanceOf(before, 'note');
      expect(noteInstanceIsTheSameObject).toBe(true);
    });

    it('keeps the widget object of a display whose click name did not change', () => {
      const before = drive([init(twoHeadings('titleClicked')), setData({})]);

      const after = makeReducer()(before, replaceWith(twoHeadings('titleClicked')));

      const titleIsTheSameObject =
        definedWidgetOf(after, 'title') === definedWidgetOf(before, 'title');
      expect(titleIsTheSameObject).toBe(true);
      const titleInstanceIsTheSameObject =
        instanceOf(after, 'title') === instanceOf(before, 'title');
      expect(titleInstanceIsTheSameObject).toBe(true);
    });

    it('applies a changed label, disabled, readonly, validator and include, and removes a field that the new definition drops', () => {
      const states = { adult: '$form.age >= 18' };
      const before = drive([
        init({
          states,
          form: [
            textInput('name', {
              label: 'Name',
              disabled: true,
              props: { hint: 'h', icon: 'user' },
            }),
            textInput('age'),
            heading('note', { include: { in: ['adult'] } }),
          ],
        }),
        setData({ name: 'Ada', age: 20 }),
      ]);
      expect(calculatedOf(before, 'note')).toBeDefined();

      const after = makeReducer()(
        before,
        replaceWith({
          states,
          form: [
            textInput('name', {
              label: 'Full name',
              readonly: true,
              props: { hint: 'h' },
              ...required,
            }),
            textInput('age'),
            heading('note', { include: { when: '$form.age < 18' } }),
          ],
        }),
      );

      const name = inputOf(after, 'name');
      expect(name.label).toBe('Full name');
      expect(name.readonly).toBe(true);
      expect(name.validator).toEqual({ required: true });
      expect(name.disabled).toBeUndefined();
      expect(name.props).toEqual({ hint: 'h' });
      expect(flagsOf(after, 'note')).toEqual({ hidden: true });
      expect(calculatedOf(after, 'note')).toBeUndefined();
    });

    it('keeps the value of an input that stays when the new definition gives it a default value', () => {
      const before = drive([
        init({ form: [textInput('name'), textInput('city')] }),
        setData({ name: 'Ada' }),
      ]);
      expect(before.data).toEqual({ name: 'Ada', city: undefined });

      const after = makeReducer()(
        before,
        replaceWith({
          form: [
            textInput('name', { defaultValue: 'Anon' }),
            textInput('city', { defaultValue: 'Vic' }),
          ],
        }),
      );

      // The path of `city` exists with no value, so its default value is not written.
      expect(after.data).toEqual({ name: 'Ada', city: undefined });
      expect(inputOf(after, 'city').defaultValue).toBe('Vic');
    });

    it('runs one derive for a definition that adds an input, and two when the validator of an input that stays changes after a validation', () => {
      const { reduce, counter, derivesOf } = makeDeriveCounter();
      const makeForm = (moreInputs: Record<string, any>[]) => ({
        form: [counter, textInput('name', required), ...moreInputs],
      });
      const before = drive([init(makeForm([])), setData({})], reduce);

      let added = before;
      const derivesOfAddedInput = derivesOf(() => {
        added = reduce(before, replaceWith(makeForm([textInput('phone')])));
      });
      expect(inputOf(added, 'phone').path).toBe('phone');
      expect(derivesOfAddedInput).toBe(1);

      const blurred = reduce(added, blur('name', 'name'));
      const derivesOfNewValidator = derivesOf(() => {
        reduce(blurred, replaceWith(makeForm([textInput('phone', required)])));
      });
      expect(derivesOfNewValidator).toBe(2);
    });

    it('runs one derive for a definition that removes an input with a value, because the data is deleted before the derive', () => {
      const { reduce, counter, derivesOf } = makeDeriveCounter();
      const makeForm = (moreInputs: Record<string, any>[]) => ({
        form: [counter, textInput('name'), ...moreInputs],
      });
      const before = drive(
        [init(makeForm([textInput('phone')])), setData({ phone: '555' })],
        reduce,
      );

      let after = before;
      const derives = derivesOf(() => {
        after = reduce(before, replaceWith(makeForm([])));
      });

      expect(after.data).not.toHaveProperty('phone');
      expect(derives).toBe(1);
    });

    it('computes the widgets of the new definition when no derive ran before', () => {
      const started = drive([init({ form: [textInput('name')] })]);
      expect(calculatedOf(started, 'name')).toBeUndefined();

      const after = makeReducer()(
        started,
        replaceWith({ form: [textInput('name'), textInput('city', { defaultValue: 'Vic' })] }),
      );

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(inputOf(after, 'city').path).toBe('city');
      expect(after.data).toEqual({ name: undefined, city: 'Vic' });
    });

    it('returns the state itself for the definition that the form has', () => {
      const makeForm = () => ({
        states: { adult: '$form.age >= 18' },
        form: [
          textInput('name', { label: 'Name' }),
          repeater('users', [{ ...textInput('city'), path: 'users.items.city' }]),
        ],
      });
      const before = drive([init(makeForm()), setData({ name: 'Ada', users: [{}] })]);
      expect(before.formHealth).toEqual({ status: 'ok' });

      expect(makeReducer()(before, replaceWith(makeForm()))).toBe(before);
      expect(makeReducer()(before, replaceWith(JSON.stringify(makeForm())))).toBe(before);
    });

    it('returns the state itself for the definition that the form has, also when a text of it does not parse', () => {
      // The state `busy` is never active, so no derive evaluates the text.
      const makeForm = () => ({
        states: { busy: '$meta.busy === true' },
        form: [textInput('name', { label: 'Name', 'label.busy': '{{ $form. }}' })],
      });
      const before = drive([init(makeForm()), setData({ name: 'Ada' })]);
      expect(before.formHealth).toEqual({ status: 'ok' });

      expect(makeReducer()(before, replaceWith(makeForm()))).toBe(before);
    });
  });

  describe('the data of a removed input', () => {
    it('deletes the value from the data and from the submit data, and derives without it', () => {
      const mailLine = heading('mailLine', { props: { text: 'Mail: {{$form.email}}' } });
      const before = drive([
        init({ form: [textInput('name'), textInput('email'), mailLine] }),
        setData({ name: 'Ada', email: 'ada@example.com' }),
      ]);
      expect(propsOf(before, 'mailLine')['text']).toBe('Mail: ada@example.com');

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), { ...mailLine }] }),
      );

      expect(instanceOf(after, 'email')).toBeUndefined();
      expect(after.data).toEqual({ name: 'Ada' });
      expect('email' in after.data).toBe(false);
      expect(pruneHiddenData(after)).toEqual({ name: 'Ada' });
      expect(propsOf(after, 'mailLine')['text']).toBe('Mail: ');
    });

    it('drops the touched state, the validation result, the injected issues and the overrides of the removed input', () => {
      const before = drive([
        init({ form: [textInput('name', required), textInput('email', required)] }),
        setData({ name: 'Ada' }),
        blur('email', 'email'),
        injectIssues('email', ['Email is taken']),
        overrideProp('email', 'placeholder', 'you@example.com'),
      ]);
      expect(before.validations['email']).toEqual(['required']);
      expect(before.isFormValid).toBe(false);

      const after = makeReducer()(before, replaceWith({ form: [textInput('name', required)] }));

      expect(after.touchedControls).toEqual({});
      expect(after.validations).toEqual({ name: null });
      expect(after.injectedValidations).toEqual({});
      expect(after.widgetPropOverrides).toEqual({});
      expect(after.isFormValid).toBe(true);
    });

    it('deletes the value of a removed input that has a prop override', () => {
      const before = drive([
        init({ form: [textInput('name'), textInput('email')] }),
        setData({ name: 'Ada', email: 'ada@example.com' }),
        overrideProp('email', 'placeholder', 'you@example.com'),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [textInput('name')] }));

      expect(after.data).toEqual({ name: 'Ada' });
      expect(after.widgetPropOverrides).toEqual({});
    });

    it('keeps the value when an input of the new definition has the same path', () => {
      const before = drive([
        init({ form: [textInput('email')] }),
        setData({ email: 'ada@example.com' }),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [{ ...textInput('contact'), path: 'email' }] }),
      );

      expect(instanceOf(after, 'email')).toBeUndefined();
      expect(after.data['email']).toBe('ada@example.com');
      expect(widgetViewModel(after, 'contact').value).toBe('ada@example.com');
    });

    it('keeps the value when an input of the new definition has a path inside it', () => {
      const city = { ...textInput('city'), path: 'address.city' };
      const before = drive([
        init({ form: [textInput('address'), city] }),
        setData({ address: { city: 'Oslo', zip: '0150' } }),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [{ ...city }] }));

      expect(after.data['address']).toEqual({ city: 'Oslo', zip: '0150' });
    });

    it('keeps the value when an input that stays has a path above it', () => {
      const address = textInput('address', { defaultValue: { city: 'Vic' } });
      const city = { ...textInput('city'), path: 'address.city' };
      const before = drive([
        init({ form: [address, city] }),
        setData({ address: { city: 'Oslo' } }),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [{ ...address }] }));

      // The value at `address.city` is a part of the value of the input `address`, which stays.
      expect(after.data).toBe(before.data);
      expect(widgetViewModel(after, 'address').value).toEqual({ city: 'Oslo' });
    });

    it('keeps a value inside the value of a row input that stays, and deletes the value of a row input that is gone', () => {
      const rowInput = (uid: string, path: string) => ({ ...textInput(uid), path });
      const makeForm = (rowInputs: Record<string, any>[]) => ({
        form: [repeater('users', rowInputs)],
      });
      const before = drive([
        init(
          makeForm([
            rowInput('address', 'users.items.address'),
            rowInput('city', 'users.items.address.city'),
            rowInput('age', 'users.items.age'),
          ]),
        ),
        setData({ users: [{ address: { city: 'Oslo' }, age: 36 }] }),
      ]);

      const after = makeReducer()(
        before,
        replaceWith(makeForm([rowInput('address', 'users.items.address')])),
      );

      // The repeater stays too, and it does not keep the value of its row input `age`.
      expect(after.data).toEqual({ users: [{ address: { city: 'Oslo' } }] });
    });

    it.each([
      {
        name: 'plain values',
        rowInputPath: 'tags.items',
        rows: ['a', 'b'],
      },
      {
        name: 'objects',
        rowInputPath: 'tags.items.label',
        rows: [{ label: 'a' }, { label: 'b' }],
      },
    ])(
      'keeps the rows of $name when a repeater becomes another input with the same path',
      ({ rowInputPath, rows }) => {
        const before = drive([
          init({ form: [repeater('tags', [{ ...textInput('tag'), path: rowInputPath }])] }),
          setData({ tags: rows }),
        ]);
        expect(instanceOf(before, 'tag[1]')).toBeDefined();

        // The new input has the whole list as its value, so the removal of the row inputs
        // must not change the list.
        const after = makeReducer()(
          before,
          replaceWith({ form: [{ uid: 'tags', kind: 'input', type: 'chips', path: 'tags' }] }),
        );

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toBe(before.data);
        expect(widgetViewModel(after, 'tags').value).toEqual(rows);
      },
    );

    it('starts from the default value when an input with the same path comes back in a later definition', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name'), textInput('email')] }),
        setData({ email: 'ada@example.com' }),
      ]);

      const removed = reduce(before, replaceWith({ form: [textInput('name')] }));
      const back = reduce(
        removed,
        replaceWith({ form: [textInput('name'), textInput('email', { defaultValue: 'x@y.z' })] }),
      );

      expect(removed.data).not.toHaveProperty('email');
      expect(back.data['email']).toBe('x@y.z');
    });

    it('treats a new path of an input as a removal of the old path and an addition of the new path', () => {
      const before = drive([
        init({ form: [{ ...textInput('contact'), path: 'email' }] }),
        setData({ email: 'ada@example.com' }),
        blur('email', 'contact'),
      ]);
      expect(before.touchedControls).toEqual({ email: true });

      const after = makeReducer()(
        before,
        replaceWith({
          form: [{ ...textInput('contact'), path: 'workEmail', defaultValue: 'w@x.y' }],
        }),
      );

      expect(after.data).toEqual({ workEmail: 'w@x.y' });
      expect(after.touchedControls).toEqual({});
      expect(widgetViewModel(after, 'contact').value).toBe('w@x.y');
    });

    it('starts from the default value when an input moves to a path above its old path', () => {
      const before = drive([
        init({ form: [{ ...textInput('amount'), path: 'totals.amount' }] }),
        setData({ totals: { amount: 5 } }),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [{ ...textInput('amount'), path: 'totals', defaultValue: 0 }] }),
      );

      // No input had the path `totals` before, so the object there was no value of an input.
      expect(after.data).toEqual({ totals: 0 });
    });

    it('deletes the value of a hidden input that the new definition removes', () => {
      const secret = textInput('secret', { include: { when: '$form.showSecret === true' } });
      const before = drive([
        init({ form: [textInput('name'), secret] }),
        setData({ name: 'Ada', secret: 'shh' }),
      ]);
      expect(flagsOf(before, 'secret')).toEqual({ hidden: true });

      const after = makeReducer()(before, replaceWith({ form: [textInput('name')] }));

      expect(after.data).toEqual({ name: 'Ada' });
    });

    it('deletes the row values of an input that is removed from the row layout of a repeater', () => {
      const nameInput = { ...textInput('name'), path: 'users.items.name' };
      const ageInput = { ...textInput('age'), path: 'users.items.age' };
      const before = drive([
        init({ form: [repeater('users', [nameInput, ageInput])] }),
        setData({
          users: [
            { name: 'Ada', age: 36 },
            { name: 'Linus', age: 54 },
          ],
        }),
      ]);
      expect(calculatedOf(before, 'age[0]')).toBeDefined();

      const after = makeReducer()(
        before,
        replaceWith({ form: [repeater('users', [{ ...nameInput }])] }),
      );

      expect(instanceOf(after, 'age[0]')).toBeUndefined();
      expect(after.data['users']).toEqual([{ name: 'Ada' }, { name: 'Linus' }]);
    });

    it('deletes the value in every row of the data when the host clears its error, also in a row that came while the error stopped the derive', () => {
      const reduce = makeReducer();
      const nameInput = { ...textInput('name'), path: 'users.items.name' };
      const ageInput = { ...textInput('age'), path: 'users.items.age' };
      const stopped = drive(
        [
          init({ form: [repeater('users', [nameInput, ageInput])] }),
          setData({ users: [{ name: 'Ada', age: 36 }] }),
          setHealth({ status: 'errored', code: 10_001, message: 'stopped' }),
          // No derive runs, so the second row gets no instance.
          setData({
            users: [
              { name: 'Ada', age: 36 },
              { name: 'Linus', age: 54 },
            ],
          }),
        ],
        reduce,
      );
      expect(instanceOf(stopped, 'age[0]')).toBeDefined();
      expect(instanceOf(stopped, 'age[1]')).toBeUndefined();

      const waiting = reduce(
        stopped,
        replaceWith({ form: [repeater('users', [{ ...nameInput }])] }),
      );
      expect(waiting.data).toBe(stopped.data);

      const after = reduce(waiting, setHealth({ status: 'ok' }));

      expect(after.data['users']).toEqual([{ name: 'Ada' }, { name: 'Linus' }]);
    });

    it('deletes the value in every row of the data, also in a row that came after a derive that failed', () => {
      const reduce = makeReducer();
      const nameInput = { ...textInput('name'), path: 'users.items.name' };
      const ageInput = { ...textInput('age'), path: 'users.items.age' };
      // Only the derive writes the default row, and a failed derive keeps the data of before. So
      // the instances of the form can be built for its data while its derive fails.
      const brokenWithDefaultRow = { ...repeaterThatFails, defaultValue: [{}] };
      const failed = drive(
        [
          init({ form: [repeater('users', [nameInput, ageInput]), brokenWithDefaultRow] }),
          setData({ users: [{ name: 'Ada', age: 36 }], broken: [] }),
          // The data has no list `broken` any more, so the default value gives it a row. This
          // derive fails and builds no row.
          setData({
            users: [
              { name: 'Ada', age: 36 },
              { name: 'Linus', age: 54 },
            ],
          }),
        ],
        reduce,
      );
      expect(failed.formHealth.status).toBe('errored');
      expect(instanceOf(failed, 'age[1]')).toBeUndefined();

      const after = reduce(failed, replaceWith({ form: [repeater('users', [{ ...nameInput }])] }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({ users: [{ name: 'Ada' }, { name: 'Linus' }] });
    });

    it('deletes no value for the definition that the form has while a health error of the host stopped the derive', () => {
      const reduce = makeReducer();
      const makeForm = () => ({
        form: [repeater('users', [{ ...textInput('name'), path: 'users.items.name' }])],
      });
      const stopped = drive(
        [
          init(makeForm()),
          setData({ users: [{ name: 'Ada' }, { name: 'Linus' }] }),
          setHealth({ status: 'errored', code: 10_001, message: 'stopped' }),
          setData({ users: [{ name: 'Grace' }], note: 'kept' }),
        ],
        reduce,
      );

      const after = reduce(stopped, replaceWith(makeForm()));

      expect(after.data).toBe(stopped.data);
      expect(after.compiled).toBe(stopped.compiled);
      expect(after.instances).toBe(stopped.instances);
    });

    it('deletes the rows of a repeater that the new definition removes', () => {
      const nameInput = { ...textInput('name'), path: 'users.items.name' };
      const before = drive([
        init({ form: [textInput('title'), repeater('users', [nameInput])] }),
        setData({ title: 'Team', users: [{ name: 'Ada' }, { name: 'Linus' }] }),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [textInput('title')] }));

      expect(after.data).toEqual({ title: 'Team' });
      expect('users' in after.data).toBe(false);
    });

    it('sets each row value of a repeater of plain values to undefined when its row input is removed, and keeps the rows', () => {
      const before = drive([
        init({ form: [repeater('tags', [{ ...textInput('tag'), path: 'tags.items' }])] }),
        setData({ tags: ['a', 'b', 'c'] }),
      ]);
      expect(calculatedOf(before, 'tag[2]')).toBeDefined();

      const after = makeReducer()(
        before,
        replaceWith({ form: [repeater('tags', [heading('tag')])] }),
      );

      expect(after.data['tags']).toEqual([undefined, undefined, undefined]);
      // Each entry exists with no value. An empty place of the array would give no row.
      expect(Object.keys(after.data['tags'])).toEqual(['0', '1', '2']);
      expect(calculatedOf(after, 'tagsRow[2]')).toBeDefined();
    });

    it('keeps the index and the value of an input that stays on an array index', () => {
      const coordinate = (index: number) => ({
        ...textInput(`c${index}`),
        path: `coords.${index}`,
      });
      const before = drive([
        init({ form: [coordinate(0), coordinate(1)] }),
        setData({ coords: ['x', 'y'] }),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [coordinate(1)] }));

      expect(after.data['coords']).toEqual([undefined, 'y']);
      expect(widgetViewModel(after, 'c1').value).toBe('y');
    });

    it('keeps the value while the derive of the new definition fails, and deletes it when the definition is computed', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name'), textInput('phone')] }),
        setData({ name: 'Ada', phone: '555', broken: [{}] }),
      ]);

      const errored = reduce(before, replaceWith({ form: [textInput('name'), repeaterThatFails] }));
      expect(errored.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.calculateWidgetFlagsError,
      });
      expect(errored.data).toBe(before.data);
      expect(widgetViewModel(errored, 'phone').value).toBe('555');

      // The next change of the data computes the new definition.
      const recovered = reduce(errored, setWidgetData('broken', []));
      expect(recovered.formHealth).toEqual({ status: 'ok' });
      expect(recovered.data).toEqual({ name: 'Ada', broken: [] });
      expect(instanceUidsOf(recovered)).toEqual(['#0', 'name', 'broken']);
      expect(widgetViewModel(recovered, 'broken').value).toEqual([]);
    });

    it('deletes the value that the user wrote into a removed input while the new definition waited', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name'), textInput('phone')] }),
        setData({ name: 'Ada', phone: '555', broken: [{}] }),
      ]);
      const errored = reduce(before, replaceWith({ form: [textInput('name'), repeaterThatFails] }));

      // The input `phone` of the definition before is still on the screen.
      const written = reduce(errored, setWidgetData('phone', '777'));
      expect(written.formHealth.status).toBe('errored');
      expect(written.data).toEqual({ name: 'Ada', phone: '777', broken: [{}] });

      const recovered = reduce(written, setWidgetData('broken', []));
      expect(recovered.formHealth).toEqual({ status: 'ok' });
      expect(recovered.data).toEqual({ name: 'Ada', broken: [] });
      expect(pruneHiddenData(recovered)).toEqual({ name: 'Ada', broken: [] });
    });

    it('deletes no value for a definition that was never computed, when a newer definition replaces it', () => {
      const reduce = makeReducer();
      // The data has a value that no input of the form has.
      const before = drive([
        init({ form: [textInput('name')] }),
        setData({ name: 'Ada', phone: '555', broken: [{}] }),
      ]);
      const errored = reduce(
        before,
        replaceWith({ form: [textInput('name'), textInput('phone'), repeaterThatFails] }),
      );
      expect(errored.formHealth.status).toBe('errored');

      const after = reduce(errored, replaceWith({ form: [textInput('name'), textInput('email')] }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({ name: 'Ada', phone: '555', broken: [{}], email: undefined });
      expect(instanceUidsOf(after)).toEqual(['#0', 'name', 'email']);
    });

    it('deletes no value when the widgets of the new definition cannot be built, and deletes it with the next definition', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name'), textInput('phone')] }),
        setData({ name: 'Ada', phone: '555', users: [{ name: 'Linus' }] }),
      ]);
      // The path of the row input is not inside the row of its repeater.
      const rowInputOutsideItsRow = { ...textInput('rowName'), path: 'people.items.name' };

      const errored = reduce(
        before,
        replaceWith({ form: [textInput('name'), repeater('users', [rowInputOutsideItsRow])] }),
      );
      expect(errored.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.calculateWidgetFlagsError,
      });
      expect(errored.data).toEqual({ name: 'Ada', phone: '555', users: [{ name: 'Linus' }] });

      const after = reduce(errored, replaceWith({ form: [textInput('name')] }));
      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({ name: 'Ada', users: [{ name: 'Linus' }] });
    });
  });

  describe('data that SET_DATA sets while a new definition waits', () => {
    const stopped: FormHealth = { status: 'errored', code: 10_001, message: 'stopped' };
    const contactLine = heading('contactLine', {
      props: { text: 'Contact: {{$form.contact.name}}' },
    });
    /** It has no input `phone`. Its text cannot be computed while the data has no `contact`. */
    const withoutPhone = { form: [textInput('name'), textInput('vat'), contactLine] };
    const record = { name: 'Acme', vat: 'ES-1', phone: '933 000 000', contact: { name: 'Ada' } };
    const showNameAndPhone = [
      init({ form: [textInput('name'), textInput('phone')] }),
      setData({ name: 'Ada', phone: '555' }),
    ];
    const waitForHostWithoutAge = [
      init({ form: [textInput('name'), textInput('age')] }),
      setData({ name: 'Ada', age: 30 }),
      setHealth(stopped),
      replaceWith({ form: [textInput('name')] }),
    ];
    const title = { ...textInput('title'), path: 'items.items.title' };
    /** The form shows a repeater, and a definition without it waits for the host. */
    const waitForHostWithoutItems = [
      init({ form: [textInput('name'), repeater('items', [title])] }),
      setData({ name: 'Ada', items: [{ title: 'old' }] }),
      setHealth(stopped),
      replaceWith({ form: [textInput('name')] }),
    ];

    it('keeps a value of that data at the path of an input that the new definition does not have', () => {
      const reduce = makeReducer();
      const waiting = drive(
        [
          ...showNameAndPhone,
          setWidgetData('broken', [{}]),
          replaceWith({ form: [...withoutPhone.form, repeaterThatFails] }),
        ],
        reduce,
      );
      expect(waiting.formHealth.status).toBe('errored');

      const after = reduce(waiting, setData(record));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.pendingDefinition).toBeUndefined();
      expect(instanceOf(after, 'phone')).toBeUndefined();
      expect(after.data).toEqual(record);
      expect(pruneHiddenData(after)).toEqual(record);
    });

    it('gives the data of the same actions with a definition that did not wait', () => {
      const withoutPhoneThatCanFail = { form: [...withoutPhone.form, repeaterThatFails] };
      const waited = drive([
        ...showNameAndPhone,
        setWidgetData('broken', [{}]),
        replaceWith(withoutPhoneThatCanFail),
        setData(record),
      ]);
      // The data has no row in `broken` when the definition comes, so the definition does not wait.
      const didNotWait = drive([
        ...showNameAndPhone,
        replaceWith(withoutPhoneThatCanFail),
        setData(record),
      ]);

      expect(didNotWait.data).toEqual(record);
      expect(waited.data).toEqual(didNotWait.data);
    });

    it('keeps a value of that data when the host clears the error that stopped the derive after it', () => {
      const reduce = makeReducer();
      const frozen = drive(
        [...showNameAndPhone, setHealth(stopped), replaceWith(withoutPhone), setData(record)],
        reduce,
      );
      expect(frozen.formHealth).toEqual(stopped);
      expect(frozen.pendingDefinition?.dataSetWhileWaiting).toBe(frozen.data);

      const after = reduce(frozen, setHealth({ status: 'ok' }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.pendingDefinition).toBeUndefined();
      expect(after.data).toEqual(record);
    });

    it('keeps the row values of that data for a row input that the new definition does not have', () => {
      const reduce = makeReducer();
      const title = { ...textInput('title'), path: 'items.items.title' };
      const note = { ...textInput('note'), path: 'items.items.note' };
      const rows = [
        { title: 'a', note: 'x' },
        { title: 'b', note: 'y' },
      ];
      const waiting = drive(
        [
          init({ form: [repeater('items', [title, note])] }),
          setData({ items: [{ title: 'a', note: 'old' }], broken: [{}] }),
          replaceWith({ form: [repeater('items', [{ ...title }]), repeaterThatFails] }),
        ],
        reduce,
      );
      expect(waiting.formHealth.status).toBe('errored');

      const after = reduce(waiting, setData({ items: rows }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(instanceOf(after, 'note[0]')).toBeUndefined();
      expect(after.data['items']).toEqual(rows);
    });

    it('shows a definition that reads the value of an input that it removes, and gives the widget that reads it an error', () => {
      const reduce = makeReducer();
      const statusLine = heading('statusLine', {
        props: { text: 'Status: {{$form.order.status}}' },
      });
      const replaced = drive(
        [
          init({ form: [{ ...textInput('status'), path: 'order.status' }] }),
          setData({ order: { status: 'draft' } }),
          replaceWith({ form: [statusLine] }),
        ],
        reduce,
      );
      // The definition is computed without the value of the input that it removes. The error of
      // one widget does not make the definition wait.
      expect(replaced.formHealth).toEqual({ status: 'ok' });
      expect(replaced.pendingDefinition).toBeUndefined();
      expect(replaced.data).toEqual({});
      expect(replaced.instances.errors).toEqual({
        statusLine: {
          code: errorCodes.resolveStringInterpolationError,
          message:
            "[40] Failed to evaluate '{{$form.order.status}}': Cannot read properties of undefined (reading 'status')",
          field: 'props.text',
          hasGoodUpdate: false,
        },
      });

      const after = reduce(replaced, setData({ order: { status: 'approved' } }));

      expect(after.instances.errors).toEqual({});
      expect(after.data).toEqual({ order: { status: 'approved' } });
      expect(propsOf(after, 'statusLine')['text']).toBe('Status: approved');
    });

    it('deletes a value that a widget wrote after that data, and keeps the other values of that data', () => {
      const frozen = drive([
        init({ form: [textInput('name'), textInput('phone'), textInput('fax')] }),
        setData({ name: 'Ada', phone: '555', fax: '556' }),
        setHealth(stopped),
        replaceWith(withoutPhone),
        setData({ ...record, fax: '933 000 001' }),
        // The input `phone` of the definition before is still on the screen.
        setWidgetData('phone', '777'),
      ]);
      expect(frozen.data['phone']).toBe('777');

      const after = makeReducer()(frozen, setHealth({ status: 'ok' }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({
        name: 'Acme',
        vat: 'ES-1',
        fax: '933 000 001',
        contact: { name: 'Ada' },
      });
    });

    it('keeps the values of that data when a newer definition takes the place of the definition that waits', () => {
      const after = drive([
        ...showNameAndPhone,
        setHealth(stopped),
        replaceWith(withoutPhone),
        setData(record),
        replaceWith({ form: [...withoutPhone.form, textInput('note')] }),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(instanceUidsOf(after)).toEqual(['#0', 'name', 'vat', 'contactLine', 'note']);
      expect(after.data).toEqual({ ...record, note: undefined });
    });

    it('deletes the values of that data when the definition that the form shows came again after it', () => {
      const after = drive([
        ...showNameAndPhone,
        setHealth(stopped),
        replaceWith(withoutPhone),
        setData(record),
        // No definition waits after this one, so the data is the data of the form that shows.
        replaceWith({ form: [textInput('name'), textInput('phone')] }),
        replaceWith(withoutPhone),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({ name: 'Acme', vat: 'ES-1', contact: { name: 'Ada' } });
    });

    it('keeps the value of a removed input that SET_DATA sent again', () => {
      const reduce = makeReducer();
      const waiting = drive(
        [
          ...showNameAndPhone,
          setWidgetData('broken', [{}]),
          replaceWith({ form: [...withoutPhone.form, repeaterThatFails] }),
        ],
        reduce,
      );

      // The host reads the data of the form, changes what the definition needs, and sends it back.
      const after = reduce(waiting, setData({ ...pruneHiddenData(waiting), broken: [] }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({ name: 'Ada', phone: '555', broken: [] });
    });

    it('compares a value with the data of the last SET_DATA', () => {
      const after = drive([
        ...showNameAndPhone,
        setHealth(stopped),
        replaceWith(withoutPhone),
        setData({ ...record, phone: 'first' }),
        setData({ ...record, phone: 'second' }),
        // The value of the first SET_DATA. Only the data of the last one counts.
        setWidgetData('phone', 'first'),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect('phone' in after.data).toBe(false);
    });

    it('deletes a value that cannot be compared with the value of that data, and throws no error', () => {
      const makeValueThatHoldsItself = (): Record<string, unknown> => {
        const value: Record<string, unknown> = {};
        value['self'] = value;
        return value;
      };

      const after = drive([
        ...showNameAndPhone,
        setHealth(stopped),
        replaceWith(withoutPhone),
        setData({ ...record, phone: makeValueThatHoldsItself() }),
        setWidgetData('phone', makeValueThatHoldsItself()),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect('phone' in after.data).toBe(false);
      expect(after.data['vat']).toBe('ES-1');
    });

    it('deletes a value that a widget wrote when a read of that data throws', () => {
      const rowWithTitleThatThrows = {};
      Object.defineProperty(rowWithTitleThatThrows, 'title', {
        enumerable: true,
        get: () => {
          throw new Error('title cannot be read');
        },
      });

      const after = drive([
        ...waitForHostWithoutItems,
        setData({ name: 'Acme', items: [rowWithTitleThatThrows] }),
        // The repeater of the definition before is still on the screen.
        setWidgetData('items', [{ title: 'b' }]),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect('items' in after.data).toBe(false);
    });

    it('keeps a list of that data that a widget writes again with the same rows', () => {
      const rows = [{ title: 'a' }, { title: 'b' }];
      const copiesOfRows = rows.map((row) => ({ ...row }));

      const after = drive([
        ...waitForHostWithoutItems,
        setData({ name: 'Acme', items: rows }),
        setWidgetData('items', copiesOfRows),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data['items']).toEqual(rows);
    });

    it('deletes a key that a widget wrote with the value undefined where that data has no key', () => {
      const after = drive([
        ...waitForHostWithoutAge,
        setData({ name: 'Acme' }),
        // An emptied number input writes undefined.
        setWidgetData('age', undefined),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect('age' in after.data).toBe(false);
    });

    it('keeps a key of that data whose value is undefined', () => {
      const after = drive([
        ...waitForHostWithoutAge,
        setData({ name: 'Acme', age: undefined }),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect('age' in after.data).toBe(true);
    });

    it('keeps a NaN of that data', () => {
      const after = drive([
        ...waitForHostWithoutAge,
        setData({ name: 'Acme', age: Number.NaN }),
        setHealth({ status: 'ok' }),
      ]);

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data['age']).toBeNaN();
    });

    describe('a list with an empty place', () => {
      /** A list of two rows whose first place is empty. `Array.prototype.every` skips it. */
      const makeRowsWithEmptyPlace = (): unknown[] => {
        const rows: unknown[] = [];
        rows[1] = { title: 'b' };
        return rows;
      };

      it('deletes a list of that data when a widget wrote into an empty place of it', () => {
        const after = drive([
          ...waitForHostWithoutItems,
          setData({ name: 'Ada', items: makeRowsWithEmptyPlace() }),
          setWidgetData('items.0.title', 'x'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect('items' in after.data).toBe(false);
      });

      it('deletes a list of that data when a widget wrote it again with an empty place', () => {
        const after = drive([
          ...waitForHostWithoutItems,
          setData({ name: 'Ada', items: [{ title: 'a' }, { title: 'b' }] }),
          setWidgetData('items', makeRowsWithEmptyPlace()),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect('items' in after.data).toBe(false);
      });

      it('keeps a list of that data with an empty place that no widget changed', () => {
        const after = drive([
          ...waitForHostWithoutItems,
          setData({ name: 'Ada', items: makeRowsWithEmptyPlace() }),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data['items']).toEqual(makeRowsWithEmptyPlace());
      });
    });

    describe('a repeater row that the user removes while the definition waits', () => {
      const note = { ...textInput('note'), path: 'items.items.note' };
      /** The form shows a repeater with the row inputs `title` and `note`. */
      const showItems = [
        init({ form: [repeater('items', [title, note])] }),
        setData({ items: [{ title: 'a', note: 'old' }] }),
      ];
      const withoutNote = replaceWith({ form: [repeater('items', [{ ...title }])] });
      const makeRows = () => [
        { title: 'a', note: 'x' },
        { title: 'b', note: 'y' },
        { title: 'c', note: 'z' },
      ];
      /** The list that a repeater component writes: copies of the rows that stay. */
      const rowsWithout = (index: number) =>
        structuredClone(makeRows().filter((_, position) => position !== index));

      it('keeps the row values of that data in the rows after the removed row', () => {
        const waited = drive([
          ...showItems,
          setHealth(stopped),
          withoutNote,
          setData({ items: makeRows() }),
          removeRow('items', rowsWithout(0), 0),
          setHealth({ status: 'ok' }),
        ]);
        const didNotWait = drive([
          ...showItems,
          withoutNote,
          setData({ items: makeRows() }),
          removeRow('items', rowsWithout(0), 0),
        ]);

        expect(waited.formHealth).toEqual({ status: 'ok' });
        expect(waited.data['items']).toEqual([
          { title: 'b', note: 'y' },
          { title: 'c', note: 'z' },
        ]);
        expect(waited.data).toEqual(didNotWait.data);
      });

      it('keeps the row values of that data after two removed rows', () => {
        const after = drive([
          ...showItems,
          setHealth(stopped),
          withoutNote,
          setData({ items: makeRows() }),
          removeRow('items', rowsWithout(0), 0),
          removeRow('items', [{ title: 'c', note: 'z' }], 0),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data['items']).toEqual([{ title: 'c', note: 'z' }]);
      });

      it('deletes a value that a widget wrote into a row that moved', () => {
        const after = drive([
          ...showItems,
          setHealth(stopped),
          withoutNote,
          setData({ items: makeRows() }),
          removeRow('items', rowsWithout(0), 0),
          // The row `c` is at the position 1 now. That data had the note `y` there before.
          setWidgetData('items.1.note', 'y'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data['items']).toEqual([{ title: 'b', note: 'y' }, { title: 'c' }]);
      });

      it('keeps the row values of that data in a repeater inside a row', () => {
        const tag = { ...textInput('tag'), path: 'users.items.tags.items.tag' };
        const color = { ...textInput('color'), path: 'users.items.tags.items.color' };
        const usersWith = (tagWidgets: Record<string, any>[]) =>
          repeater('users', [repeater('tags', tagWidgets, 'users.items.tags')]);

        const after = drive([
          init({ form: [usersWith([tag, color])] }),
          setData({ users: [{ tags: [{ tag: 'old', color: 'old' }] }] }),
          setHealth(stopped),
          replaceWith({ form: [usersWith([{ ...tag }])] }),
          setData({
            users: [
              { tags: [{ tag: 'a', color: 'red' }] },
              {
                tags: [
                  { tag: 'b', color: 'blue' },
                  { tag: 'c', color: 'green' },
                ],
              },
            ],
          }),
          removeRow('users.1.tags', [{ tag: 'c', color: 'green' }], 0),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data['users']).toEqual([
          { tags: [{ tag: 'a', color: 'red' }] },
          { tags: [{ tag: 'c', color: 'green' }] },
        ]);
      });

      it('computes a definition that reads the list of a removed repeater after the user removed a row', () => {
        const count = heading('count', {
          props: { text: 'You added {{$form.items.length}} items' },
        });

        const after = drive([
          ...showItems,
          setHealth(stopped),
          replaceWith({ form: [count] }),
          setData({ items: makeRows() }),
          removeRow('items', rowsWithout(0), 0),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(propsOf(after, 'count')['text']).toBe('You added 2 items');
        expect(after.data['items']).toEqual([
          { title: 'b', note: 'y' },
          { title: 'c', note: 'z' },
        ]);
      });

      it('keeps an object of that data in a row that moved, and deletes an object that a widget added there', () => {
        const phoneOfRow = { ...textInput('phone'), path: 'items.items.contact.phone' };
        const withoutPhone = replaceWith({ form: [repeater('items', [{ ...title }])] });
        const rows = [{ title: 'a', contact: {} }, { title: 'b', contact: {} }, { title: 'c' }];

        const after = drive([
          init({ form: [repeater('items', [title, phoneOfRow])] }),
          setData({ items: [{ title: 'old' }] }),
          setHealth(stopped),
          withoutPhone,
          setData({ items: rows }),
          removeRow('items', structuredClone(rows.slice(1)), 0),
          // The rows `b` and `c` are at the positions 0 and 1 now. Only `b` has an object of
          // that data.
          setWidgetData('items.0.contact.phone', '5'),
          setWidgetData('items.1.contact.phone', '6'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data['items']).toEqual([{ title: 'b', contact: {} }, { title: 'c' }]);
      });

      it('deletes the row values of that data in the moved rows when the write does not report the row', () => {
        const after = drive([
          ...showItems,
          setHealth(stopped),
          withoutNote,
          setData({ items: makeRows() }),
          // A repeater that sends no `rowChange`. The store cannot know which row is gone.
          setWidgetData('items', rowsWithout(0)),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data['items']).toEqual([{ title: 'b' }, { title: 'c' }]);
      });
    });

    describe('an object of that data that the removal leaves with no key', () => {
      /** The form shows `name` and an input on `contact.phone`, and it has an error of the host. */
      const showContactPhone = [
        init({ form: [textInput('name'), { ...textInput('phone'), path: 'contact.phone' }] }),
        setData({ name: 'Ada' }),
        setHealth(stopped),
      ];
      /** It has no input on `contact.phone`, and its text reads `contact.name`. */
      const withContactLine = replaceWith({ form: [textInput('name'), contactLine] });
      /** The form shows `name` and an input on `a.b.c`, and a definition without it waits. */
      const waitForHostWithoutDeepInput = [
        init({ form: [textInput('name'), { ...textInput('deep'), path: 'a.b.c' }] }),
        setData({ name: 'Ada' }),
        setHealth(stopped),
        replaceWith({ form: [textInput('name')] }),
      ];

      it('keeps an empty object of that data after it deletes a value that a widget wrote into it', () => {
        const after = drive([
          ...showContactPhone,
          withContactLine,
          setData({ name: 'Acme', contact: {} }),
          // The input of the definition before is still on the screen.
          setWidgetData('contact.phone', '5'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme', contact: {} });
      });

      it('keeps an object of that data as an empty object when a widget changed its only value', () => {
        const after = drive([
          ...showContactPhone,
          withContactLine,
          setData({ name: 'Acme', contact: { phone: '933' } }),
          setWidgetData('contact.phone', '5'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme', contact: {} });
      });

      it('deletes an empty object that a widget added inside an object of that data', () => {
        const after = drive([
          ...waitForHostWithoutDeepInput,
          setData({ name: 'Acme', a: {} }),
          setWidgetData('a.b.c', '1'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme', a: {} });
      });

      it.each([
        ['no value', { name: 'Acme' }],
        ['a text', { name: 'Acme', a: 'none' }],
      ])('deletes an empty object when that data has %s at its path', (_case, dataOfHost) => {
        const after = drive([
          ...waitForHostWithoutDeepInput,
          setData(dataOfHost),
          setWidgetData('a.b.c', '1'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme' });
      });

      it('deletes an empty object, and throws no error, when a read of that data throws', () => {
        // A copy of this object does not keep the key `b`, so a widget can write below `a.b`.
        const objectWithKeyThatThrows = {};
        Object.defineProperty(objectWithKeyThatThrows, 'b', {
          enumerable: false,
          get: () => {
            throw new Error('b cannot be read');
          },
        });

        const after = drive([
          ...waitForHostWithoutDeepInput,
          setData({ name: 'Acme', a: objectWithKeyThatThrows }),
          setWidgetData('a.b.c', '1'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme', a: {} });
      });

      it('deletes an object of that data that is not a plain object, also after the user removed a row', () => {
        class Order {
          constructor(public items: Record<string, string>[]) {}
        }
        const makeRows = () => [
          { title: 'a', note: 'x' },
          { title: 'b', note: 'y' },
        ];
        const orderItems = repeater(
          'items',
          [
            { ...textInput('title'), path: 'order.items.items.title' },
            { ...textInput('note'), path: 'order.items.items.note' },
          ],
          'order.items',
        );
        const actionsWith = (rowRemoval: Action[]): Action[] => [
          init({ form: [textInput('name'), orderItems] }),
          setData({ name: 'Ada' }),
          setHealth(stopped),
          replaceWith({ form: [textInput('name')] }),
          setData({ name: 'Acme', order: new Order(makeRows()) }),
          ...rowRemoval,
          // A widget changes a row, so the list of the removed repeater is removed.
          setWidgetData('order.items.0.note', 'typed'),
          setHealth({ status: 'ok' }),
        ];

        const afterRowRemoval = drive(
          actionsWith([removeRow('order.items', structuredClone(makeRows().slice(1)), 0)]),
        );
        const withoutRowRemoval = drive(actionsWith([]));

        expect(afterRowRemoval.formHealth).toEqual({ status: 'ok' });
        expect(afterRowRemoval.data).toEqual({ name: 'Acme' });
        expect(withoutRowRemoval.data).toEqual({ name: 'Acme' });
      });

      it('deletes the object that a widget added for a path with an empty segment', () => {
        const after = drive([
          init({ form: [textInput('name'), { ...textInput('dotted'), path: '.c' }] }),
          setData({ name: 'Ada' }),
          setHealth(stopped),
          replaceWith({ form: [textInput('name')] }),
          setData({ name: 'Acme' }),
          // The write keeps the empty segment as the key ''.
          setWidgetData('.c', '2'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme' });
      });

      it('deletes an empty object when only a getter of a class in that data gives an object at its path', () => {
        // `a.b` is no own key of that data. Only the getter of the class gives it.
        class WithGetter {
          get b(): object {
            return {};
          }
        }

        const after = drive([
          ...waitForHostWithoutDeepInput,
          setData({ name: 'Acme', a: new WithGetter() }),
          setWidgetData('a.b.c', '1'),
          setHealth({ status: 'ok' }),
        ]);

        expect(after.formHealth).toEqual({ status: 'ok' });
        expect(after.data).toEqual({ name: 'Acme' });
      });
    });
  });

  describe('touched state and shown errors when a validator changes', () => {
    it('validates again for a visible input with a new validator, and not for a hidden one', () => {
      const makeForm = (secretValidator: TestValidator) => ({
        states: { adult: '$form.age >= 18' },
        form: [
          textInput('name', required),
          textInput('secret', { validator: secretValidator, include: { in: ['adult'] } }),
        ],
      });
      const reduce = makeReducer();
      const hiddenBefore = drive([
        init(makeForm({ required: true })),
        setData({ age: 10 }),
        blur('name', 'name'),
      ]);
      expect(calculatedOf(hiddenBefore, 'secret')).toBeUndefined();

      const hiddenAfter = reduce(hiddenBefore, replaceWith(makeForm({ required: false })));
      // A validation builds a new record, so the same object means that no validation ran.
      expect(hiddenAfter.validations).toBe(hiddenBefore.validations);

      const visibleBefore = reduce(hiddenBefore, setWidgetData('age', 30));
      expect(calculatedOf(visibleBefore, 'secret')).toBeDefined();
      const visibleAfter = reduce(visibleBefore, replaceWith(makeForm({ required: false })));
      expect(visibleAfter.validations).not.toBe(visibleBefore.validations);
    });

    it('shows the error of a new validator on a touched input in the same action', () => {
      const before = drive([
        init({ form: [textInput('name'), textInput('email')] }),
        setData({}),
        blur('name', 'name'),
      ]);
      expect(shownErrors(before, 'name')).toEqual([]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name', required), textInput('email')] }),
      );

      expect(after.touchedControls['name']).toBe(true);
      expect(shownErrors(after, 'name')).toEqual(['required']);
      expect(after.isFormValid).toBe(false);
    });

    it('hides the error of a touched input in the same action when the new validator does not give it', () => {
      const before = drive([
        init({ form: [textInput('name', required)] }),
        setData({}),
        blur('name', 'name'),
      ]);
      expect(shownErrors(before, 'name')).toEqual(['required']);

      const after = makeReducer()(before, replaceWith({ form: [textInput('name')] }));

      expect(after.touchedControls['name']).toBe(true);
      expect(shownErrors(after, 'name')).toEqual([]);
      expect(after.isFormValid).toBe(true);
    });

    it('updates the result of an untouched input whose validator changed, and shows nothing', () => {
      const before = drive([
        init({ form: [textInput('name'), textInput('email')] }),
        setData({}),
        blur('name', 'name'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), textInput('email', required)] }),
      );

      expect(after.validations['email']).toEqual(['required']);
      expect(after.touchedControls['email']).toBeUndefined();
      expect(shownErrors(after, 'email')).toEqual([]);
      expect(after.isFormValid).toBe(false);
    });

    it('validates nothing when no validation action has run', () => {
      const before = drive([init({ form: [textInput('name')] }), setData({})]);

      const after = makeReducer()(before, replaceWith({ form: [textInput('name', required)] }));

      expect(after.validations).toEqual({});
      expect(shownErrors(after, 'name')).toEqual([]);
      expect(after.isFormValid).toBe(true);
    });

    it('does not validate an input that is added before a submit attempt', () => {
      const before = drive([
        init({ form: [textInput('name')] }),
        setData({}),
        blur('name', 'name'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), textInput('phone', required)] }),
      );

      expect(after.validations).toEqual({ name: null });
      expect(after.touchedControls['phone']).toBeUndefined();
      expect(after.isFormValid).toBe(true);
    });

    it('touches and validates an input that is added after a submit attempt', () => {
      const before = drive([
        init({ form: [textInput('name')] }),
        setData({ name: 'Ada' }),
        validateAllAction,
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), textInput('phone', required)] }),
      );

      expect(after.touchedControls['phone']).toBe(true);
      expect(shownErrors(after, 'phone')).toEqual(['required']);
      expect(after.isFormValid).toBe(false);
    });

    it('touches and validates an input that stays and gets a new path after a submit attempt', () => {
      const before = drive([
        init({ form: [{ ...textInput('contact', required), path: 'email' }] }),
        setData({}),
        validateAllAction,
      ]);
      expect(shownErrors(before, 'contact')).toEqual(['required']);

      const after = makeReducer()(
        before,
        replaceWith({ form: [{ ...textInput('contact', required), path: 'workEmail' }] }),
      );

      expect(after.touchedControls).toEqual({ workEmail: true });
      expect(shownErrors(after, 'contact')).toEqual(['required']);
      expect(after.isFormValid).toBe(false);
    });

    it('validates an input that stays and gets a new validator after a removal emptied the validation results', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name')] }),
        setData({}),
        blur('name', 'name'),
      ]);
      const removed = reduce(before, replaceWith({ form: [textInput('email')] }));
      expect(removed.validations).toEqual({});

      const after = reduce(removed, replaceWith({ form: [textInput('email', required)] }));

      expect(after.validations).toEqual({ email: ['required'] });
      expect(after.isFormValid).toBe(false);
    });

    it('keeps the injected issues of an input whose validator changed', () => {
      const before = drive([
        init({ form: [textInput('email')] }),
        setData({}),
        blur('email', 'email'),
        injectIssues('email', ['Email is taken']),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [textInput('email', required)] }));

      expect(shownErrors(after, 'email')).toEqual(['required', 'Email is taken']);
    });

    it('keeps the object of the touched state when it validates a touched input with a new validator', () => {
      const before = drive([
        init({ form: [textInput('name'), textInput('email')] }),
        setData({}),
        blur('name', 'name'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name', required), textInput('email')] }),
      );

      expect(shownErrors(after, 'name')).toEqual(['required']);
      expect(after.touchedControls).toBe(before.touchedControls);
    });

    it('validates again when the input with a new validator comes before an input whose label changed', () => {
      const before = drive([
        init({ form: [textInput('name'), textInput('email', { label: 'Email' })] }),
        setData({}),
        blur('name', 'name'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [textInput('name', required), textInput('email', { label: 'Work email' })],
        }),
      );

      expect(shownErrors(after, 'name')).toEqual(['required']);
      expect(after.isFormValid).toBe(false);
    });

    it('does not validate an input whose uid had a display widget before, as for an added input', () => {
      const before = drive([
        init({ form: [textInput('name'), heading('extra')] }),
        setData({}),
        blur('name', 'name'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), textInput('extra', required)] }),
      );

      expect(after.validations).toEqual({ name: null });
      expect(after.isFormValid).toBe(true);
    });

    it('validates again in the first derive that works, when the derive of the new definition failed', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name'), textInput('email', required)] }),
        setData({ broken: [{}] }),
        blur('name', 'name'),
        blur('email', 'email'),
      ]);
      expect(shownErrors(before, 'name')).toEqual([]);
      expect(shownErrors(before, 'email')).toEqual(['required']);

      // The new definition changes both validators, and its derive fails.
      const errored = reduce(
        before,
        replaceWith({
          form: [textInput('name', required), textInput('email'), repeaterThatFails],
        }),
      );
      expect(errored.formHealth.status).toBe('errored');
      expect(errored.validations).toBe(before.validations);

      const recovered = reduce(errored, setWidgetData('broken', []));

      expect(recovered.formHealth).toEqual({ status: 'ok' });
      expect(shownErrors(recovered, 'name')).toEqual(['required']);
      expect(shownErrors(recovered, 'email')).toEqual([]);
      expect(recovered.isFormValid).toBe(false);
    });

    it('validates with the validators of the new definition when the host clears the error that stopped its derive', () => {
      const reduce = makeReducer();
      const hostHealth: FormHealth = { status: 'errored', code: 10_001, message: 'stopped' };
      const stopped = drive(
        [
          init({ form: [textInput('name')] }),
          setData({}),
          blur('name', 'name'),
          setHealth(hostHealth),
        ],
        reduce,
      );
      const waiting = reduce(stopped, replaceWith({ form: [textInput('name', required)] }));
      expect(inputOf(waiting, 'name').validator).toBeUndefined();
      expect(waiting.validations).toEqual({ name: null });

      const cleared = reduce(waiting, setHealth({ status: 'ok' }));

      expect(inputOf(cleared, 'name').validator).toEqual({ required: true });
      expect(cleared.validations).toEqual({ name: ['required'] });
      expect(cleared.isFormValid).toBe(false);
    });

    it('validates with the validators of the new definition when a submit attempt came while it waited', () => {
      const reduce = makeReducer();
      const before = drive([init({ form: [textInput('name')] }), setData({ broken: [{}] })]);
      const errored = reduce(
        before,
        replaceWith({
          form: [textInput('name', required), textInput('email', required), repeaterThatFails],
        }),
      );

      // The submit attempt validates the widgets that the form shows.
      const submitted = reduce(errored, validateAllAction);
      expect(submitted.formHealth.status).toBe('errored');
      expect(submitted.validations).toEqual({ name: null });

      const recovered = reduce(submitted, setWidgetData('broken', []));

      expect(recovered.formHealth).toEqual({ status: 'ok' });
      expect(recovered.validations).toEqual({
        name: ['required'],
        email: ['required'],
        broken: null,
      });
      expect(recovered.touchedControls).toEqual({ name: true, email: true, broken: true });
      expect(recovered.isFormValid).toBe(false);
    });

    it('validates again when the new definition changes only a state, and the validator of a touched input follows that state', () => {
      const makeDefinition = (mode: string) => ({
        states: { strict: `$form.mode === "${mode}"` },
        form: [textInput('name', { validator: {}, 'validator.strict': { required: true } })],
      });
      const before = drive([
        init(makeDefinition('a')),
        setData({ mode: 'a' }),
        blur('name', 'name'),
      ]);
      expect(shownErrors(before, 'name')).toEqual(['required']);

      const after = makeReducer()(before, replaceWith(makeDefinition('b')));

      expect(after.compiled.root).toBe(before.compiled.root);
      expect(inputOf(after, 'name').validator).toEqual({});
      expect(shownErrors(after, 'name')).toEqual([]);
      expect(after.isFormValid).toBe(true);
    });

    it('validates again when a definition that changes only a state waited for the host to clear its error', () => {
      const reduce = makeReducer();
      const makeDefinition = (mode: string) => ({
        states: { strict: `$form.mode === "${mode}"` },
        form: [textInput('name', { validator: {}, 'validator.strict': { required: true } })],
      });
      const stopped = drive(
        [
          init(makeDefinition('a')),
          setData({ mode: 'b' }),
          blur('name', 'name'),
          setHealth({ status: 'errored', code: 10_001, message: 'stopped' }),
        ],
        reduce,
      );
      expect(stopped.validations).toEqual({ name: null });
      const waiting = reduce(stopped, replaceWith(makeDefinition('b')));
      expect(waiting.validations).toEqual({ name: null });

      const cleared = reduce(waiting, setHealth({ status: 'ok' }));

      expect(inputOf(cleared, 'name').validator).toEqual({ required: true });
      expect(shownErrors(cleared, 'name')).toEqual(['required']);
      expect(cleared.isFormValid).toBe(false);
    });

    it('runs two derives when a definition after a submit attempt adds an input and changes a validator', () => {
      const { reduce, counter, derivesOf } = makeDeriveCounter();
      const before = drive(
        [init({ form: [counter, textInput('name')] }), setData({}), validateAllAction],
        reduce,
      );

      let after = before;
      const derives = derivesOf(() => {
        after = reduce(
          before,
          replaceWith({
            form: [counter, textInput('name', required), textInput('phone', required)],
          }),
        );
      });

      expect(after.validations).toEqual({ name: ['required'], phone: ['required'] });
      expect(after.touchedControls).toEqual({ name: true, phone: true });
      expect(derives).toBe(2);
    });

    it('validates the new path when an input that stays changes its path after a validation', () => {
      const before = drive([
        init({ form: [{ ...textInput('contact', required), path: 'email' }] }),
        setData({}),
        blur('email', 'contact'),
      ]);
      expect(before.validations).toEqual({ email: ['required'] });

      const after = makeReducer()(
        before,
        replaceWith({ form: [{ ...textInput('contact', required), path: 'workEmail' }] }),
      );

      expect(after.validations).toEqual({ workEmail: ['required'] });
      expect(after.touchedControls).toEqual({});
      expect(shownErrors(after, 'contact')).toEqual([]);
      expect(after.isFormValid).toBe(false);
    });

    describe('an input with another uid at the path of a touched input', () => {
      // An input without a written uid has the uid `<path>-<type>`, so a new type gives a new uid.
      const nameInput = (type: string, fields: Record<string, any> = {}) => ({
        kind: 'input',
        type,
        path: 'name',
        ...fields,
      });

      it('validates again when the new input has another validator', () => {
        const before = drive([
          init({ form: [nameInput('textinput', required)] }),
          setData({}),
          blur('name', 'name-textinput'),
        ]);
        expect(shownErrors(before, 'name-textinput')).toEqual(['required']);

        const after = makeReducer()(before, replaceWith({ form: [nameInput('textarea')] }));

        expect(after.touchedControls['name']).toBe(true);
        expect(shownErrors(after, 'name-textarea')).toEqual([]);
        expect(after.isFormValid).toBe(true);
      });

      it('validates with the new validator when a submit attempt computes the new definition first', () => {
        const reduce = makeReducer();
        const hostHealth: FormHealth = { status: 'errored', code: 10_001, message: 'stopped' };
        const stopped = drive(
          [
            init({ form: [nameInput('textinput')] }),
            setData({}),
            blur('name', 'name-textinput'),
            setHealth(hostHealth),
          ],
          reduce,
        );
        const replaced = reduce(stopped, replaceWith({ form: [nameInput('textarea', required)] }));
        const cleared = reduce(replaced, setHealth({ status: 'ok' }));

        // The submit attempt validates the widgets of before, and its derive computes the new ones.
        const submitted = reduce(cleared, validateAllAction);

        expect(inputOf(submitted, 'name-textarea').validator).toEqual({ required: true });
        expect(submitted.validations).toEqual({ name: ['required'] });
        expect(submitted.isFormValid).toBe(false);
      });

      it('does not validate when the new input has the same validator', () => {
        const before = drive([
          init({ form: [nameInput('textinput', required)] }),
          setData({}),
          blur('name', 'name-textinput'),
        ]);

        const after = makeReducer()(
          before,
          replaceWith({ form: [nameInput('textarea', required)] }),
        );

        expect(after.validations).toBe(before.validations);
        expect(shownErrors(after, 'name-textarea')).toEqual(['required']);
      });

      it('does not validate when only an input before the last input of the path has another validator', () => {
        // The last visible input of a path gives the result of that path.
        const before = drive([
          init({ form: [nameInput('textinput', { uid: 'last', ...required })] }),
          setData({}),
          blur('name', 'last'),
        ]);

        const after = makeReducer()(
          before,
          replaceWith({
            form: [
              nameInput('textarea', { uid: 'first' }),
              nameInput('textinput', { uid: 'last', ...required }),
            ],
          }),
        );

        expect(after.validations).toBe(before.validations);
        expect(after.validations).toEqual({ name: ['required'] });
      });
    });

    it('validates again when the new definition shows a touched input that a condition hid, with another validator', () => {
      const before = drive([
        init({
          form: [
            textInput('show'),
            textInput('name', { ...required, include: { when: '$form.show === true' } }),
          ],
        }),
        setData({ show: true }),
        blur('name', 'name'),
        setWidgetData('show', false),
      ]);
      expect(calculatedOf(before, 'name')).toBeUndefined();
      expect(before.validations['name']).toEqual(['required']);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('show'), textInput('name')] }),
      );

      expect(shownErrors(after, 'name')).toEqual([]);
      expect(after.isFormValid).toBe(true);
    });

    it('counts a validator that holds itself as another validator, and throws no error', () => {
      // `self` is the first key, so a comparison of two copies reaches it before the other keys.
      const validatorThatHoldsItself = () => {
        const meta: Record<string, unknown> = { self: undefined, max: 3 };
        meta['self'] = meta;
        return { required: true, meta };
      };
      const before = drive([
        init({ form: [textInput('email', { validator: validatorThatHoldsItself() })] }),
        setData({ email: '' }),
        blur('email', 'email'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('email', { validator: validatorThatHoldsItself() })] }),
      );

      expect(after.formHealth).toEqual({ status: 'ok' });
      // A validation builds a new record.
      expect(after.validations).not.toBe(before.validations);
      expect(after.validations).toEqual({ email: ['required'] });
    });
  });

  describe('prop overrides', () => {
    it('drops the override of a prop that the new definition changes, and keeps the others', () => {
      const before = drive([
        init({ form: [textInput('city', { props: { options: ['Oslo'], hint: 'h' } })] }),
        setData({}),
        overrideProp('city', 'options', ['Bergen']),
        overrideProp('city', 'hint', 'loaded'),
        overrideProp('city', 'placeholder', 'Pick one'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [textInput('city', { props: { options: ['Oslo', 'Rome'], hint: 'h' } })],
        }),
      );

      expect(after.widgetPropOverrides).toEqual({
        city: { hint: 'loaded', placeholder: 'Pick one' },
      });
      expect(propsOf(after, 'city')).toEqual({
        options: ['Oslo', 'Rome'],
        hint: 'loaded',
        placeholder: 'Pick one',
      });
    });

    it('drops the override of a prop when only a key with a state suffix changed', () => {
      const states = { adult: '$form.age >= 18' };
      const before = drive([
        init({ states, form: [textInput('name', { props: { hint: 'h', 'hint.adult': 'a' } })] }),
        setData({}),
        overrideProp('name', 'hint', 'loaded'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({
          states,
          form: [textInput('name', { props: { hint: 'h', 'hint.adult': 'b' } })],
        }),
      );

      expect(after.widgetPropOverrides).toEqual({});
      expect(propsOf(after, 'name')['hint']).toBe('h');
    });

    it('drops the override of a prop that the new definition gives to a widget without props', () => {
      const before = drive([
        init({ form: [textInput('city')] }),
        setData({}),
        overrideProp('city', 'placeholder', 'Pick one'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('city', { props: { placeholder: 'Your city' } })] }),
      );

      expect(after.widgetPropOverrides).toEqual({});
      expect(propsOf(after, 'city')['placeholder']).toBe('Your city');
    });

    it('drops the override of a prop when the new definition removes every prop of the widget', () => {
      const before = drive([
        init({ form: [textInput('city', { props: { placeholder: 'Your city' } })] }),
        setData({}),
        overrideProp('city', 'placeholder', 'Pick one'),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [textInput('city')] }));

      expect(after.widgetPropOverrides).toEqual({});
      expect(propsOf(after, 'city')['placeholder']).toBeUndefined();
    });

    it('drops every override of a uid whose kind or type changed', () => {
      const before = drive([
        init({
          form: [
            textInput('city', { props: { hint: 'h' } }),
            heading('banner', { props: { text: 'Hi' } }),
          ],
        }),
        setData({}),
        overrideProp('city', 'placeholder', 'Pick one'),
        overrideProp('banner', 'tone', 'warm'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [
            { ...textInput('city', { props: { hint: 'h' } }), type: 'select' },
            { uid: 'banner', kind: 'action', type: 'button', props: { text: 'Hi' } },
          ],
        }),
      );

      expect(after.widgetPropOverrides).toEqual({});
      expect(propsOf(after, 'city')).toEqual({ hint: 'h' });
    });

    it('keeps the override of a prop with the same value when another key of the widget changed', () => {
      // The host builds the date again for each definition, so the input is compiled again.
      const makeForm = (label: string) => ({
        form: [
          textInput('birth', {
            label,
            props: { min: new Date('1900-01-01'), options: [{ value: 'a' }], hint: 'h' },
          }),
        ],
      });
      const before = drive([
        init(makeForm('Birth')),
        setData({}),
        overrideProp('birth', 'hint', 'loaded'),
        overrideProp('birth', 'options', [{ value: 'b' }]),
      ]);

      const after = makeReducer()(before, replaceWith(makeForm('Date of birth')));

      expect(instanceOf(after, 'birth')).not.toBe(instanceOf(before, 'birth'));
      expect(after.widgetPropOverrides).toBe(before.widgetPropOverrides);
      expect(propsOf(after, 'birth')['hint']).toBe('loaded');
      expect(propsOf(after, 'birth')['options']).toEqual([{ value: 'b' }]);
    });

    it('keeps the override of a widget without props in both definitions when its label changed', () => {
      const before = drive([
        init({ form: [textInput('city', { label: 'City' })] }),
        setData({}),
        overrideProp('city', 'placeholder', 'Pick one'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('city', { label: 'Home city' })] }),
      );

      expect(instanceOf(after, 'city')).not.toBe(instanceOf(before, 'city'));
      expect(after.widgetPropOverrides).toBe(before.widgetPropOverrides);
      expect(propsOf(after, 'city')['placeholder']).toBe('Pick one');
    });

    it('keeps an override with the name __proto__ when another override of the widget is dropped', () => {
      // The widget is hidden, so the form does not compute it: the name is no valid prop name.
      const makeForm = (hint: string) => ({
        form: [textInput('city', { include: { when: 'false' }, props: { hint } })],
      });
      const before = drive([
        init(makeForm('h')),
        setData({}),
        overrideProp('city', '__proto__', { loaded: true }),
        overrideProp('city', 'hint', 'loaded'),
      ]);

      const after = makeReducer()(before, replaceWith(makeForm('another hint')));

      const overridesOfCity = after.widgetPropOverrides['city'];
      expect(Object.keys(overridesOfCity)).toEqual(['__proto__']);
      expect(Object.getOwnPropertyDescriptor(overridesOfCity, '__proto__')?.value).toEqual({
        loaded: true,
      });
      expect(Object.getPrototypeOf(overridesOfCity)).toBe(Object.prototype);
    });

    it('drops the override of a prop of a row widget when the row layout changes that prop', () => {
      const makeForm = (hint: string) => ({
        form: [
          repeater('users', [
            { ...textInput('name'), path: 'users.items.name', props: { hint, icon: 'user' } },
          ]),
        ],
      });
      const before = drive([
        init(makeForm('First name')),
        setData({ users: [{ name: 'Ada' }, { name: 'Linus' }] }),
        overrideProp('name[1]', 'hint', 'loaded'),
        overrideProp('name[1]', 'icon', 'star'),
      ]);

      const after = makeReducer()(before, replaceWith(makeForm('Given name')));

      expect(after.widgetPropOverrides).toEqual({ 'name[1]': { icon: 'star' } });
      expect(propsOf(after, 'name[1]')).toEqual({ hint: 'Given name', icon: 'star' });
    });

    it('drops the override of a prop whose values cannot be compared, and removes the data of a removed input in the same action', () => {
      // The params hold themselves, and each definition has new params.
      const makeGreeting = () => {
        const params: Record<string, unknown> = { count: 1 };
        params['self'] = params;
        return heading('greeting', {
          props: { text: { key: 'hello', default: 'Hello', params }, tone: 'warm' },
        });
      };
      const before = drive([
        init({ form: [textInput('name'), textInput('phone'), makeGreeting()] }),
        setData({ name: 'Ada', phone: '555' }),
        overrideProp('greeting', 'text', 'Hi'),
        overrideProp('greeting', 'tone', 'cold'),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), makeGreeting()] }),
      );

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data).toEqual({ name: 'Ada' });
      expect(after.widgetPropOverrides).toEqual({ greeting: { tone: 'cold' } });
    });
  });

  describe('an issue that a widget reported itself', () => {
    const reportIssues = (path: string, issues: string[]): Action => ({
      type: 'INJECT_VALIDATION_ISSUES',
      payload: { path, issues, reportedByWidget: true },
    });

    const datePicker = (uid: string, fields: Record<string, any> = {}) => ({
      uid,
      kind: 'input',
      type: 'datepicker',
      path: 'birthday',
      ...fields,
    });

    /** A form whose date picker rejected the text of its user. */
    const makeBefore = (widgets: Record<string, any>[]) =>
      drive([init({ form: widgets }), setData({}), reportIssues('birthday', ['Invalid date'])]);

    it('drops the issue when the input at its path has another type', () => {
      const before = makeBefore([datePicker('birthday')]);
      expect(before.isFormValid).toBe(false);

      const after = makeReducer()(before, replaceWith({ form: [textInput('birthday')] }));

      expect(after.injectedValidations).toEqual({});
      expect(after.widgetReportedIssuePaths).toEqual({});
      expect(after.touchedControls).toEqual({ birthday: true });
      expect(after.isFormValid).toBe(true);
    });

    it('drops the issue when the input at its path has another uid', () => {
      const before = makeBefore([datePicker('birthday')]);

      const after = makeReducer()(before, replaceWith({ form: [datePicker('dateOfBirth')] }));

      expect(after.injectedValidations).toEqual({});
      expect(after.widgetReportedIssuePaths).toEqual({});
      expect(after.isFormValid).toBe(true);
    });

    it('keeps the issue when the input keeps its uid and its type, also when its instance is new', () => {
      const before = makeBefore([datePicker('birthday', { label: 'Birthday' })]);

      const after = makeReducer()(
        before,
        replaceWith({ form: [datePicker('birthday', { label: 'Date of birth' })] }),
      );

      expect(instanceOf(after, 'birthday')).not.toBe(instanceOf(before, 'birthday'));
      expect(after.injectedValidations).toBe(before.injectedValidations);
      expect(after.widgetReportedIssuePaths).toBe(before.widgetReportedIssuePaths);
      expect(after.isFormValid).toBe(false);
    });

    it('keeps the issue while one of two inputs with its path keeps its uid and its type', () => {
      const before = makeBefore([datePicker('picker'), datePicker('calendar')]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [{ ...textInput('picker'), path: 'birthday' }, datePicker('calendar')],
        }),
      );

      expect(after.injectedValidations).toEqual({ birthday: ['Invalid date'] });
      expect(after.widgetReportedIssuePaths).toEqual({ birthday: true });
    });

    it('keeps the issue when the first of two inputs with its path keeps its uid and its type', () => {
      const before = makeBefore([datePicker('picker'), datePicker('calendar')]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [datePicker('picker'), { ...textInput('calendar'), path: 'birthday' }],
        }),
      );

      expect(after.injectedValidations).toEqual({ birthday: ['Invalid date'] });
      expect(after.widgetReportedIssuePaths).toEqual({ birthday: true });
    });

    it('keeps an issue that the host injected when the input at its path has another type', () => {
      const before = drive([
        init({ form: [datePicker('birthday')] }),
        setData({}),
        injectIssues('birthday', ['Too young']),
      ]);

      const after = makeReducer()(before, replaceWith({ form: [textInput('birthday')] }));

      expect(after.injectedValidations).toEqual({ birthday: ['Too young'] });
      expect(after.isFormValid).toBe(false);
    });

    it('drops the issue of a row input whose type changes, and keeps the issue of a row input that stays', () => {
      const rowPicker = (uid: string, path: string, type = 'datepicker') => ({
        uid,
        kind: 'input',
        type,
        path,
      });
      const before = drive([
        init({
          form: [
            repeater('users', [rowPicker('born', 'users.items.born')]),
            repeater('pets', [rowPicker('adopted', 'pets.items.adopted'), heading('note')]),
          ],
        }),
        setData({ users: [{}, {}], pets: [{}, {}] }),
        reportIssues('users.1.born', ['Invalid date']),
        reportIssues('pets.1.adopted', ['Invalid date']),
      ]);

      const after = makeReducer()(
        before,
        replaceWith({
          form: [
            repeater('users', [rowPicker('born', 'users.items.born', 'textinput')]),
            // Another widget of the row layout changes, so the row layouts are built again.
            repeater('pets', [
              rowPicker('adopted', 'pets.items.adopted'),
              heading('note', { props: { text: 'New' } }),
            ]),
          ],
        }),
      );

      expect(instanceOf(after, 'petsRow[1]')).not.toBe(instanceOf(before, 'petsRow[1]'));
      expect(after.injectedValidations).toEqual({ 'pets.1.adopted': ['Invalid date'] });
      expect(after.widgetReportedIssuePaths).toEqual({ 'pets.1.adopted': true });
    });
  });

  describe('form health', () => {
    const makeBefore = () =>
      drive([init({ form: [textInput('name')] }), setData({ name: 'Ada' }), blur('name', 'name')]);

    it('keeps the definition and the instances and reports code 22 for a function as the click name of a display', () => {
      const before = drive([init(twoHeadings('titleClicked')), setData({})]);

      const after = makeReducer()(before, replaceWith(twoHeadings(() => 'titleOpened')));

      expect(after.formHealth).toEqual({
        status: 'errored',
        code: 22,
        message:
          '[22] form.children[0].on.click: A form definition is JSON and cannot contain a function. Write a widget as an object, a computed text as a "{{ }}" template, a condition as a "when" rule, a value for one state as a key with a state suffix, and an event handler as an event name.',
      });
      const formDefIsTheSameObject = after.formDef === before.formDef;
      expect(formDefIsTheSameObject).toBe(true);
      const compiledIsTheSameObject = after.compiled === before.compiled;
      expect(compiledIsTheSameObject).toBe(true);
      const instancesAreTheSameObject = after.instances === before.instances;
      expect(instancesAreTheSameObject).toBe(true);
      expect(definedWidgetOf(after, 'title')).toHaveProperty('on', { click: 'titleClicked' });
    });

    it('keeps the whole state and reports a parse error when the definition is not JSON', () => {
      const before = makeBefore();

      const after = makeReducer()(before, replaceWith('{ not json'));

      expect(after.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.initializeParseError,
      });
      expect({ ...after, formHealth: before.formHealth }).toEqual(before);
      expect(after.formDef).toBe(before.formDef);
      expect(after.compiled).toBe(before.compiled);
      expect(after.instances).toBe(before.instances);
    });

    it.each(['null', '42'])(
      'keeps the whole state and reports an errored health for the JSON text %s',
      (formDef) => {
        const before = makeBefore();

        const after = makeReducer()(before, replaceWith(formDef));

        expect(after.formHealth).toMatchObject({
          status: 'errored',
          code: errorCodes.initializeUnknownError,
        });
        expect({ ...after, formHealth: before.formHealth }).toEqual(before);
      },
    );

    it('keeps the whole state and reports an errored health for a definition that is an array of widgets', () => {
      const before = makeBefore();

      const after = makeReducer()(
        before,
        replaceWith([textInput('name')] as unknown as Record<string, any>),
      );

      expect(after.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.initializeMalformedFormShapeError,
      });
      expect({ ...after, formHealth: before.formHealth }).toEqual(before);
    });

    it('keeps the definition, the compiled form and the instances when two widgets of the new definition have the same uid', () => {
      const before = makeBefore();

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), { ...textInput('name'), path: 'other' }] }),
      );

      expect(after.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.initializeUidCollisionError,
      });
      expect(after.formDef).toBe(before.formDef);
      expect(after.compiled).toBe(before.compiled);
      expect(after.instances).toBe(before.instances);
    });

    it('keeps the definition, the compiled form and the instances when the keys of a prop object can be listed one time only', () => {
      const before = makeBefore();
      let listings = 0;
      const props = new Proxy(
        { text: 'Hello' },
        {
          ownKeys(target): (string | symbol)[] {
            listings += 1;
            if (listings > 1) {
              throw new Error('the keys are gone');
            }
            return Reflect.ownKeys(target);
          },
        },
      );

      const after = makeReducer()(
        before,
        replaceWith({ form: [textInput('name'), heading('title', { props })] }),
      );

      expect(after.formHealth).toEqual({
        status: 'errored',
        code: errorCodes.initializeUnknownError,
        message: '[22] The form definition cannot be read: the keys are gone',
      });
      expect(after.formDef).toBe(before.formDef);
      expect(after.compiled).toBe(before.compiled);
      expect(after.instances).toBe(before.instances);
    });

    it('recovers with the next definition that can be used', () => {
      const reduce = makeReducer();
      const errored = reduce(makeBefore(), replaceWith({ form: { uid: 'x', kind: 'input' } }));
      expect(errored.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.initializeMalformedFormShapeError,
      });

      const after = reduce(errored, replaceWith({ form: [textInput('name'), textInput('email')] }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.data['name']).toBe('Ada');
      expect(after.touchedControls).toEqual({ name: true });
      expect(inputOf(after, 'email').path).toBe('email');
    });

    it('computes the data that came during a definition error when the form gets its definition again', () => {
      const reduce = makeReducer();
      const before = drive([
        init({
          form: [textInput('name'), heading('line', { props: { text: 'Hi {{$form.name}}' } })],
        }),
        setData({ name: 'Ada' }),
      ]);
      const errored = reduce(before, replaceWith('{ not json'));
      const written = reduce(errored, setWidgetData('name', 'Grace'));
      expect(propsOf(written, 'line')['text']).toBe('Hi Ada');

      const after = reduce(
        written,
        replaceWith({
          form: [textInput('name'), heading('line', { props: { text: 'Hi {{$form.name}}' } })],
        }),
      );

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.compiled).toBe(before.compiled);
      expect(after.formDef).toBe(before.formDef);
      expect(propsOf(after, 'line')['text']).toBe('Hi Grace');
    });

    it('reports a derive error of the new definition, keeps the user state and the widgets of before, and recovers with the next definition', () => {
      const reduce = makeReducer();
      const before = reduce(makeBefore(), setWidgetData('broken', [{}]));

      const errored = reduce(before, replaceWith({ form: [textInput('name'), repeaterThatFails] }));
      expect(errored.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.calculateWidgetFlagsError,
      });
      expect(errored.data['name']).toBe('Ada');
      expect(errored.touchedControls).toEqual({ name: true });
      expect(waitingUidsOf(errored)).toEqual(['#0', 'name', 'broken', 'brokenRow', 'brokenName']);
      expect(errored.instances).toBe(before.instances);

      const after = reduce(errored, replaceWith({ form: [textInput('name'), textInput('email')] }));
      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(after.pendingDefinition).toBeUndefined();
      expect(instanceOf(after, 'broken')).toBeUndefined();
      expect(inputOf(after, 'name').path).toBe('name');
      expect(inputOf(after, 'email').path).toBe('email');
    });

    it('changes only the form health while the derive of the new definition fails, and the new definition waits', () => {
      const reduce = makeReducer();
      const before = drive(
        [
          init({ form: [textInput('name', required), textInput('phone')] }),
          setData({ phone: '555', broken: [{}] }),
          blur('name', 'name'),
          injectIssues('phone', ['Not reachable']),
          overrideProp('phone', 'hint', 'loaded'),
        ],
        reduce,
      );

      const errored = reduce(before, replaceWith({ form: [textInput('name'), repeaterThatFails] }));

      expect(errored.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.calculateWidgetFlagsError,
      });
      expect(waitingUidsOf(errored)).toEqual(['#0', 'name', 'broken', 'brokenRow', 'brokenName']);
      expect({ ...errored, formHealth: before.formHealth, pendingDefinition: undefined }).toEqual(
        before,
      );
      expect(errored.formDef).toBe(before.formDef);
      expect(errored.compiled).toBe(before.compiled);
      expect(errored.instances).toBe(before.instances);
      expect(errored.data).toBe(before.data);
      expect(errored.widgetPropOverrides).toBe(before.widgetPropOverrides);
      expect(errored.injectedValidations).toBe(before.injectedValidations);
      expect(errored.validations).toBe(before.validations);
      expect(errored.touchedControls).toBe(before.touchedControls);
    });

    it('gives back the form of before when the definition that the form shows comes again', () => {
      const reduce = makeReducer();
      const makeForm = () => ({ form: [textInput('name', required), textInput('phone')] });
      const before = drive(
        [
          init(makeForm()),
          setData({ name: 'Ada', phone: '555', broken: [{}] }),
          blur('name', 'name'),
          overrideProp('phone', 'hint', 'loaded'),
        ],
        reduce,
      );
      const errored = reduce(before, replaceWith({ form: [textInput('name'), repeaterThatFails] }));
      expect(errored.formHealth.status).toBe('errored');

      const after = reduce(errored, replaceWith(makeForm()));

      expect(after).toEqual(before);
      expect(after.pendingDefinition).toBeUndefined();
      expect(after.formDef).toBe(before.formDef);
      expect(after.compiled).toBe(before.compiled);
      expect(after.instances).toBe(before.instances);
      expect(after.data).toBe(before.data);
    });

    it('gives a widget that comes back after a definition that was never computed the state of a direct change', () => {
      const select = (options: string[]) => ({
        ...textInput('city', { props: { options } }),
        type: 'select',
      });
      const email = (label: string) => textInput('email', { label, ...required });
      const first = { form: [select(['Vic']), email('Email'), textInput('name')] };
      const third = { form: [select(['Olot', 'Ripoll']), email('Work email'), textInput('name')] };
      const makeBefore = (reduce: Reduce) =>
        drive(
          [
            init(first),
            setData({ email: 'ada@example.com', broken: [{}] }),
            blur('email', 'email'),
            overrideProp('city', 'options', ['From the server']),
          ],
          reduce,
        );
      const reduce = makeReducer();

      const direct = reduce(makeBefore(reduce), replaceWith(third));
      const errored = reduce(
        makeBefore(reduce),
        replaceWith({ form: [textInput('name'), repeaterThatFails] }),
      );
      expect(errored.formHealth.status).toBe('errored');
      const through = reduce(errored, replaceWith(third));

      expect(through.formHealth).toEqual({ status: 'ok' });
      expect(through.data).toEqual({ email: 'ada@example.com', broken: [{}] });
      expect(through.widgetPropOverrides).toEqual({});
      expect(propsOf(through, 'city')['options']).toEqual(['Olot', 'Ripoll']);
      expect(through.touchedControls).toEqual({ email: true });
      expect(through.validations).toEqual({ city: null, email: null, name: null });
      expect(through.data).toEqual(direct.data);
      expect(through.widgetPropOverrides).toEqual(direct.widgetPropOverrides);
      expect(through.touchedControls).toEqual(direct.touchedControls);
      expect(through.validations).toEqual(direct.validations);
      expect(through.isFormValid).toBe(direct.isFormValid);
    });

    it('keeps the definition that waits when the next definition cannot be used', () => {
      const reduce = makeReducer();
      const errored = [
        setWidgetData('broken', [{}]),
        replaceWith({ form: [textInput('name'), repeaterThatFails] }),
      ].reduce(reduce, makeBefore());

      const rejected = reduce(errored, replaceWith('{ not json'));

      expect(rejected.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.initializeParseError,
      });
      expect(rejected.pendingDefinition).toBe(errored.pendingDefinition);
      expect(waitingUidsOf(rejected)).toEqual(['#0', 'name', 'broken', 'brokenRow', 'brokenName']);
    });

    it('prints nothing for a definition that cannot be used when the form health reports it', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const rejected = makeReducer()(makeBefore(), replaceWith('{ not json'));

      expect(rejected.formHealth).toMatchObject({ code: errorCodes.initializeParseError });
      expect(error).not.toHaveBeenCalled();
    });

    it('keeps the root layout of the definition that the form shows while a definition with another root waits', () => {
      const makeRoot = (uid: string, children: Record<string, any>[]) => ({
        uid,
        kind: 'layout',
        type: 'grid',
        children,
      });
      const before = drive([
        init({ form: makeRoot('first', [textInput('name')]) }),
        setData({ name: 'Ada', broken: [{}] }),
      ]);

      const errored = makeReducer()(
        before,
        replaceWith({ form: makeRoot('second', [textInput('name'), repeaterThatFails]) }),
      );

      expect(errored.formHealth.status).toBe('errored');
      expect(errored.formDef.form.uid).toBe('first');
      expect(errored.instances.root?.uid).toBe('first');
      expect(widgetViewModel(errored, 'first').widget).toBeDefined();
    });

    it('finds no widget for an override of a widget that only the definition that waits has', () => {
      const reduce = makeReducer();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const select = { ...textInput('city', { props: { options: [] } }), type: 'select' };
      const errored = [
        setWidgetData('broken', [{}]),
        replaceWith({ form: [textInput('name'), select, repeaterThatFails] }),
      ].reduce(reduce, makeBefore());

      const overridden = reduce(errored, overrideProp('city', 'options', ['Vic', 'Olot']));

      expect(overridden).toBe(errored);
      expect(warn).toHaveBeenCalledWith('Widget with uid "city" not found');
    });

    it('compares the overrides that came while the definition waited with the props of the new definition', () => {
      const reduce = makeReducer();
      const city = (options: string[]) => ({
        ...textInput('city', { props: { options, placeholder: 'City' } }),
        type: 'select',
      });
      const errored = drive([
        init({ form: [city(['Vic']), textInput('name')] }),
        setData({ name: 'Ada', broken: [{}] }),
        replaceWith({ form: [city(['Loading']), textInput('name'), repeaterThatFails] }),
      ]);
      const overridden = [
        overrideProp('city', 'options', ['From the server']),
        overrideProp('city', 'placeholder', 'Your city'),
      ].reduce(reduce, errored);

      const computed = reduce(overridden, setWidgetData('broken', []));

      expect(overridden.widgetPropOverrides).toEqual({
        city: { options: ['From the server'], placeholder: 'Your city' },
      });
      expect(computed.formHealth.status).toBe('ok');
      expect(computed.widgetPropOverrides).toEqual({ city: { placeholder: 'Your city' } });
      expect(propsOf(computed, 'city')).toMatchObject({
        options: ['Loading'],
        placeholder: 'Your city',
      });
    });

    it('gives each widget its own computed widget in the first derive that works, also when the new definition moved the widgets', () => {
      const reduce = makeReducer();
      const before = drive([
        init({
          form: [textInput('name', { label: 'Name' }), textInput('email', { label: 'Email' })],
        }),
        setData({ name: 'Ada', email: 'ada@example.com', broken: [{}] }),
      ]);

      const errored = reduce(
        before,
        replaceWith({
          form: [
            repeaterThatFails,
            textInput('email', { label: 'Email' }),
            textInput('name', { label: 'Full name' }),
          ],
        }),
      );
      expect(errored.formHealth.status).toBe('errored');
      expect(inputOf(errored, 'name').label).toBe('Name');

      const recovered = reduce(errored, setWidgetData('broken', []));

      expect(recovered.formHealth).toEqual({ status: 'ok' });
      expect(instanceUidsOf(recovered)).toEqual(['#0', 'broken', 'email', 'name']);
      expect(inputOf(recovered, 'name').label).toBe('Full name');
      expect(inputOf(recovered, 'email').label).toBe('Email');
      expect(instanceOf(recovered, 'email')).toBe(instanceOf(before, 'email'));
      expect(widgetViewModel(recovered, 'name').value).toBe('Ada');
    });

    it('computes isFormValid from the widgets of before when the derive of the new definition fails', () => {
      const reduce = makeReducer();
      const before = drive([
        init({ form: [textInput('name', required)] }),
        setData({ broken: [{}] }),
        blur('name', 'name'),
      ]);
      expect(before.isFormValid).toBe(false);

      // The new definition has no input with a validator, and its derive fails.
      const errored = reduce(before, replaceWith({ form: [repeaterThatFails] }));
      expect(errored.formHealth.status).toBe('errored');
      expect(errored.validations).toEqual({ name: ['required'] });
      expect(errored.isFormValid).toBe(false);

      const recovered = reduce(errored, setWidgetData('broken', []));
      expect(recovered.validations).toEqual({});
      expect(recovered.isFormValid).toBe(true);
    });

    describe.each([
      { name: 'a widget that could not be loaded', code: errorCodes.widgetCouldNotBeLoaded },
      { name: 'an error that the host set', code: 10_001 },
      { name: 'a validator that failed', code: errorCodes.validationError },
    ])('a health error that a new definition does not clear: $name', ({ code }) => {
      const reduce = makeReducer();
      const makeErrored = () =>
        reduce(makeBefore(), setHealth({ status: 'errored', code, message: 'stopped' }));

      it('keeps the error, and the new definition waits without a derive', () => {
        const errored = makeErrored();

        const after = reduce(
          errored,
          replaceWith({ form: [textInput('name'), textInput('email')] }),
        );

        expect(after.formHealth).toBe(errored.formHealth);
        expect(waitingUidsOf(after)).toEqual(['#0', 'name', 'email']);
        expect(after.formDef).toBe(errored.formDef);
        expect(after.compiled).toBe(errored.compiled);
        expect(after.instances).toBe(errored.instances);
        expect(instanceOf(after, 'email')).toBeUndefined();
      });

      it('deletes no data of a removed input while the error stays', () => {
        const errored = makeErrored();

        const after = reduce(errored, replaceWith({ form: [textInput('email')] }));

        expect(after.data).toBe(errored.data);
      });

      it('keeps the whole state when the new definition cannot be used', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const errored = makeErrored();

        expect(reduce(errored, replaceWith('{ not json'))).toBe(errored);
      });

      it('prints the error of a definition that cannot be used, because the form health does not report it', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const errored = makeErrored();

        reduce(errored, replaceWith('{ not json'));

        expect(error).toHaveBeenCalledTimes(1);
        const message: string = error.mock.calls[0][0];
        expect(message).toContain('[GolemUI] The new form definition cannot be used');
        expect(message).toContain(`[${errorCodes.initializeParseError}]`);
      });

      it('prints nothing for a definition that can be used', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        reduce(makeErrored(), replaceWith({ form: [textInput('email')] }));

        expect(error).not.toHaveBeenCalled();
      });

      it('computes the definition that waits when the host clears the error', () => {
        const waiting = reduce(makeErrored(), replaceWith({ form: [textInput('email')] }));

        const cleared = reduce(waiting, setHealth({ status: 'ok' }));

        expect(cleared.formHealth).toEqual({ status: 'ok' });
        expect(cleared.pendingDefinition).toBeUndefined();
        expect(instanceUidsOf(cleared)).toEqual(['#0', 'email']);
        expect(cleared.data).not.toHaveProperty('name');
      });

      it('computes the newest definition when two definitions came while the error stayed', () => {
        const first = reduce(makeErrored(), replaceWith({ form: [textInput('email')] }));
        const second = reduce(first, replaceWith({ form: [textInput('name'), textInput('city')] }));
        expect(waitingUidsOf(second)).toEqual(['#0', 'name', 'city']);

        const cleared = reduce(second, setHealth({ status: 'ok' }));

        expect(instanceUidsOf(cleared)).toEqual(['#0', 'name', 'city']);
        expect(cleared.data['name']).toBe('Ada');
      });

      it('has no definition that waits after the definition that the form shows comes again', () => {
        const errored = makeErrored();
        const waiting = reduce(errored, replaceWith({ form: [textInput('email')] }));

        const after = reduce(waiting, replaceWith({ form: [textInput('name')] }));

        expect(after.pendingDefinition).toBeUndefined();
        expect(after.formHealth).toBe(errored.formHealth);
        expect(after.compiled).toBe(errored.compiled);
        expect(after.data).toBe(errored.data);
      });
    });

    it('starts again without the definition that waited', () => {
      const reduce = makeReducer();
      const errored = [
        setWidgetData('broken', [{}]),
        replaceWith({ form: [textInput('name'), repeaterThatFails] }),
      ].reduce(reduce, makeBefore());
      expect(errored.pendingDefinition).toBeDefined();

      const started = reduce(errored, init({ form: [textInput('email')] }));
      const after = reduce(started, setData({ broken: [] }));

      expect(started.pendingDefinition).toBeUndefined();
      expect(instanceUidsOf(after)).toEqual(['#0', 'email']);
    });

    it('builds every widget new for the first definition that can be used after a start with a repeated uid', () => {
      const reduce = makeReducer();
      const started = drive([
        init({
          states: { adult: '$form.age >= 18' },
          form: [textInput('name'), { ...textInput('name'), path: 'other' }],
        }),
      ]);
      expect(started.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.initializeUidCollisionError,
      });
      expect(started.compiled.root).toBeUndefined();
      expect(started.instances.root).toBeUndefined();

      const after = reduce(started, replaceWith({ form: [textInput('name'), textInput('email')] }));

      expect(after.formHealth).toEqual({ status: 'ok' });
      expect(instanceUidsOf(after)).toEqual(['#0', 'name', 'email']);
      const compiledWidgets = compiledWidgetsOf(after);
      for (const uid of instanceUidsOf(after)) {
        expect(instanceOf(after, uid)?.compiledRevision, uid).toBe(compiledWidgets[uid].revision);
      }
      expect(inputOf(after, 'email').path).toBe('email');
    });
  });

  describe('repeater rows', () => {
    it('builds new row widgets for a changed row layout and keeps the rows of an unchanged repeater', () => {
      const makeForm = (nameLabel: string) => ({
        form: [
          repeater('users', [{ ...textInput('name'), path: 'users.items.name', label: nameLabel }]),
          repeater('teams', [{ ...textInput('title'), path: 'teams.items.title' }]),
        ],
      });
      const before = drive([
        init(makeForm('Name')),
        setData({ users: [{ name: 'Ada' }, { name: 'Linus' }], teams: [{ title: 'Core' }] }),
      ]);

      const after = makeReducer()(before, replaceWith(makeForm('Full name')));

      expect(inputOf(after, 'name[0]').label).toBe('Full name');
      expect(inputOf(after, 'name[1]').label).toBe('Full name');
      expect(calculatedOf(after, 'name[0]')).not.toBe(calculatedOf(before, 'name[0]'));
      expect(calculatedOf(after, 'title[0]')).toBe(calculatedOf(before, 'title[0]'));
      expect(instanceOf(after, 'teamsRow[0]')).toBe(instanceOf(before, 'teamsRow[0]'));
      expect(after.data).toBe(before.data);
    });

    it('keeps the widgets of a changed row layout that the new definition does not change', () => {
      const makeForm = (nameLabel: string, titleLabel: string) => ({
        form: [
          repeater('users', [
            { ...textInput('name'), path: 'users.items.name', label: nameLabel },
            heading('note', { props: { text: 'A user' } }),
          ]),
          repeater('teams', [
            { ...textInput('title'), path: 'teams.items.title', label: titleLabel },
          ]),
        ],
      });
      const reduce = makeReducer();
      const before = drive([
        init(makeForm('Name', 'Title')),
        setData({ users: [{ name: 'Ada' }, { name: 'Linus' }], teams: [{ title: 'Core' }] }),
      ]);

      const teamsChanged = reduce(before, replaceWith(makeForm('Name', 'Team title')));
      expect(instanceOf(teamsChanged, 'note[0]')).toBe(instanceOf(before, 'note[0]'));
      expect(instanceOf(teamsChanged, 'name[1]')).toBe(instanceOf(before, 'name[1]'));
      expect(inputOf(teamsChanged, 'title[0]').label).toBe('Team title');

      const usersChanged = reduce(before, replaceWith(makeForm('Full name', 'Title')));
      expect(instanceOf(usersChanged, 'note[0]')).toBe(instanceOf(before, 'note[0]'));
      expect(instanceOf(usersChanged, 'note[1]')).toBe(instanceOf(before, 'note[1]'));
      expect(inputOf(usersChanged, 'name[0]').label).toBe('Full name');
    });

    it('builds new row widgets when the path of a repeater changes', () => {
      const makeForm = (path: string) => ({
        form: [repeater('users', [{ ...textInput('name'), path: `${path}.items.name` }], path)],
      });
      const before = drive([
        init(makeForm('users')),
        setData({ users: [{ name: 'Ada' }], people: [{ name: 'Grace' }] }),
      ]);

      const after = makeReducer()(before, replaceWith(makeForm('people')));

      expect(inputOf(after, 'name[0]').path).toBe('people.0.name');
      expect(widgetViewModel(after, 'name[0]').value).toBe('Grace');
      expect(after.data).toEqual({ people: [{ name: 'Grace' }] });
    });
  });

  describe('widget identity', () => {
    it('finds an input without a uid by its path and type when it moves', () => {
      const name = { kind: 'input', type: 'textinput', path: 'name' };
      const email = { kind: 'input', type: 'textinput', path: 'email' };
      const before = drive([init({ form: [{ ...name }, { ...email }] }), setData({ name: 'Ada' })]);
      expect(calculatedOf(before, 'name-textinput')).toBeDefined();

      const after = makeReducer()(before, replaceWith({ form: [{ ...email }, { ...name }] }));

      expect(calculatedOf(after, 'name-textinput')).toBe(calculatedOf(before, 'name-textinput'));
      expect(childUidsOf(after, after.formDef.form.uid as string)).toEqual([
        'email-textinput',
        'name-textinput',
      ]);
    });

    it('gives a display without a uid another uid when a widget is added before it', () => {
      const title = { kind: 'display', type: 'heading', props: { text: 'Title' } };
      const before = drive([init({ form: [{ ...title }] }), setData({})]);
      const [titleUid] = childUidsOf(before, before.formDef.form.uid as string);

      const after = makeReducer()(before, replaceWith({ form: [textInput('name'), { ...title }] }));

      const [, movedTitleUid] = childUidsOf(after, after.formDef.form.uid as string);
      expect(movedTitleUid).not.toBe(titleUid);
      expect(instanceOf(after, titleUid as string)).toBeUndefined();
    });
  });

  describe('the declared states', () => {
    it('computes the active states with a new expression of a state, and compiles no widget again', () => {
      const makeForm = (adultAge: number) => ({
        states: { adult: `$form.age >= ${adultAge}` },
        form: [textInput('age'), heading('note', { include: { in: ['adult'] } })],
      });
      const before = drive([init(makeForm(18)), setData({ age: 20 })]);
      expect(before.currentStates).toEqual(['adult']);

      const after = makeReducer()(before, replaceWith(makeForm(21)));

      expect(after.compiled.root).toBe(before.compiled.root);
      expect(after.formDef.form).toBe(before.formDef.form);
      expect(after.formDef.states).toEqual({ adult: '$form.age >= 21' });
      expect(after.currentStates).toEqual([]);
      expect(flagsOf(after, 'note')).toEqual({ hidden: true });
      expect(instanceOf(after, 'age')).toBe(instanceOf(before, 'age'));
    });

    it('has no active state after a definition without states', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const note = heading('note', { include: { in: ['adult'] } });
      const before = drive([
        init({ states: { adult: '$form.age >= 18' }, form: [textInput('age'), note] }),
        setData({ age: 20 }),
      ]);
      expect(before.currentStates).toEqual(['adult']);
      expect(flagsOf(before, 'note')).toEqual({ hidden: false });

      const after = makeReducer()(before, replaceWith({ form: [textInput('age'), { ...note }] }));

      expect(after.currentStates).toEqual([]);
      expect(flagsOf(after, 'note')).toEqual({ hidden: true });
      // The widget `note` did not change, and its state is not declared any more.
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][0]).toContain('references undefined state "adult" (on note)');
    });

    it('reports a state name that is not declared any more for a widget that stays, when the new definition gives a state another name', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const note = heading('note', { include: { in: ['senior'] } });
      const before = drive([
        init({
          states: { adult: '$form.age >= 18', senior: '$form.age >= 65' },
          form: [textInput('age'), note],
        }),
        setData({ age: 70 }),
      ]);
      expect(error).not.toHaveBeenCalled();

      makeReducer()(
        before,
        replaceWith({
          states: { adult: '$form.age >= 18', minor: '$form.age < 18' },
          form: [textInput('age'), { ...note }],
        }),
      );

      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][0]).toContain('references undefined state "senior" (on note)');
    });

    it('reports a state name that is not declared for a widget that the new definition adds, and not again for a widget that stays', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const states = { adult: '$form.age >= 18' };
      const before = drive([
        init({ states, form: [heading('first', { include: { in: ['senior'] } })] }),
        setData({}),
      ]);
      expect(error).toHaveBeenCalledTimes(1);
      error.mockClear();

      makeReducer()(
        before,
        replaceWith({
          states,
          form: [
            heading('first', { include: { in: ['senior'] } }),
            heading('second', { exclude: { from: ['minor'] } }),
          ],
        }),
      );

      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][0]).toContain('references undefined state "minor" (on second)');
    });
  });

  describe('a language change while a new definition waits', () => {
    /** A form whose validation message and whose title have the language of the translator. */
    const makeForm = () => {
      const translator = makeTranslator();
      const reduce = makeReducer({
        localization: translator,
        validators: makeValidators((localization) => `${localization?.lang}:required`),
      });
      const changeLanguage = (state: State, lang: string): State => {
        translator.setLang(lang);
        return reduce(state, { type: 'SET_LANGUAGE', payload: { lang } });
      };
      const title = heading('title', { props: { text: { key: 'title' } } });
      const before = drive(
        [init({ form: [title, textInput('name', required)] }), setData({}), blur('name', 'name')],
        reduce,
      );
      // The widgets have other places than in the definition before.
      const movedForm = [textInput('name', required), repeaterThatFails, title];
      return { reduce, changeLanguage, before, movedForm };
    };

    it('translates the widgets that the form shows and the validation messages while the derive of the new definition fails', () => {
      const { reduce, changeLanguage, before, movedForm } = makeForm();
      expect(propsOf(before, 'title')['text']).toBe('en-US:title');
      expect(before.validations).toEqual({ name: ['en-US:required'] });
      const errored = [setWidgetData('broken', [{}]), replaceWith({ form: movedForm })].reduce(
        reduce,
        before,
      );
      expect(errored.formHealth.status).toBe('errored');

      const translated = changeLanguage(errored, 'es-ES');

      expect(translated.lang).toBe('es-ES');
      expect(translated.formHealth).toBe(errored.formHealth);
      expect(instanceUidsOf(translated)).toEqual(['#0', 'title', 'name']);
      expect(propsOf(translated, 'title')['text']).toBe('es-ES:title');
      expect(translated.validations).toEqual({ name: ['es-ES:required'] });

      const recovered = reduce(translated, setWidgetData('broken', []));
      expect(recovered.formHealth).toEqual({ status: 'ok' });
      expect(instanceUidsOf(recovered)).toEqual(['#0', 'name', 'broken', 'title']);
      expect(propsOf(recovered, 'title')['text']).toBe('es-ES:title');
    });

    it('translates the widgets that the form shows while a health error of the host stops the derive of the new definition', () => {
      const { reduce, changeLanguage, before, movedForm } = makeForm();
      const hostHealth: FormHealth = { status: 'errored', code: 10_001, message: 'stopped' };
      const stopped = reduce(before, setHealth(hostHealth));
      const waiting = reduce(
        stopped,
        replaceWith({ form: movedForm.filter((widget) => widget !== repeaterThatFails) }),
      );
      expect(waiting.instances).toBe(before.instances);

      const translated = changeLanguage(waiting, 'es-ES');

      expect(translated.formHealth).toEqual(hostHealth);
      expect(instanceUidsOf(translated)).toEqual(['#0', 'title', 'name']);
      expect(propsOf(translated, 'title')['text']).toBe('es-ES:title');

      const cleared = reduce(translated, setHealth({ status: 'ok' }));
      expect(instanceUidsOf(cleared)).toEqual(['#0', 'name', 'title']);
      expect(propsOf(cleared, 'title')['text']).toBe('es-ES:title');
    });
  });

  // Dev mode cannot be turned off, so this block is the last one of the file.
  describe('the warnings of expressions in dev mode', () => {
    // `padEnd` is a method outside the allowed list: it runs with the `warn` policy.
    const conditionWithWarning = (field: string): string =>
      `$form.${field}.padEnd(4, '-') === 'ab--'`;

    const warningStart = (expression: string): string =>
      `[GolemUI] Expression "${expression}" fails with expressionPolicy 'strict':`;

    it('prints the warning of an expression of a widget that the new definition adds or changes, and not again of a widget that stays', () => {
      enableDevMode();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const first = heading('first', { include: { when: conditionWithWarning('first') } });
      const before = drive([
        init({ form: [first, heading('second')] }),
        setData({ first: 'ab', second: 'ab', third: 'ab' }),
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockClear();

      const reduce = makeReducer();
      const added = reduce(
        before,
        replaceWith({
          form: [
            { ...first },
            heading('second', { include: { when: conditionWithWarning('second') } }),
            heading('third', { props: { text: `{{ ${conditionWithWarning('third')} }}` } }),
          ],
        }),
      );

      expect(added.formHealth).toEqual({ status: 'ok' });
      expect(warn).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls[0][0]).toContain(warningStart(conditionWithWarning('second')));
      expect(warn.mock.calls[1][0]).toContain(warningStart(conditionWithWarning('third')));
    });

    it('prints the warning of a state whose expression is new, and not again of a state that stays', () => {
      enableDevMode();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const makeForm = (states: Record<string, string>) => ({ states, form: [heading('title')] });
      const before = drive([
        init(makeForm({ short: conditionWithWarning('code') })),
        setData({ code: 'ab' }),
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockClear();

      makeReducer()(
        before,
        replaceWith(
          makeForm({
            short: conditionWithWarning('code'),
            long: conditionWithWarning('name'),
          }),
        ),
      );

      // The text of a state has parentheses around its expression.
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain(warningStart(`(${conditionWithWarning('name')})`));
    });

    it('prints the warning of a text of a widget that the new definition adds, and not again of a text of a widget that stays', () => {
      enableDevMode();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const textWithWarning = (field: string): string => `{{ ${conditionWithWarning(field)} }}`;
      const first = heading('first', { props: { text: textWithWarning('first') } });
      const before = drive([init({ form: [first] }), setData({ first: 'ab', second: 'ab' })]);
      expect(warn).toHaveBeenCalledTimes(1);
      warn.mockClear();

      makeReducer()(
        before,
        replaceWith({
          form: [{ ...first }, heading('second', { props: { text: textWithWarning('second') } })],
        }),
      );

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain(warningStart(conditionWithWarning('second')));
    });

    it('prints no warning for the definition that the form has', () => {
      enableDevMode();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const makeForm = () => ({
        states: { short: conditionWithWarning('code') },
        form: [heading('first', { include: { when: conditionWithWarning('first') } })],
      });
      const before = drive([init(makeForm()), setData({ code: 'ab', first: 'ab' })]);
      expect(warn).toHaveBeenCalledTimes(2);
      warn.mockClear();

      makeReducer()(before, replaceWith(makeForm()));

      expect(warn).not.toHaveBeenCalled();
    });
  });
});
