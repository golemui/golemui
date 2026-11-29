import { type StandardSchemaV1 } from '@standard-schema/spec';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget, type InputWidget, type LayoutWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type ExpressionFunctions, type ValidateOn } from '../shared';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';
import {
  createWidgetViewModelReader,
  widgetViewModel,
  widgetViewModel$,
  type WidgetViewModel,
} from './view-model';

/**
 * Drives the real reducer through real actions (same style as reducer.spec.ts) and asserts the view
 * model built from the resulting states.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/view-model.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** Minimal validator descriptor: only `required` is supported, enough to make errors observable. */
type TestValidator = { required?: boolean };

const validators: ValidatorFn<TestValidator> = (validator): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'view-model-spec',
    validate: (value: unknown) => {
      const isEmpty = value === undefined || value === null || value === '';
      if (validator?.required && isEmpty) {
        return { issues: [{ message: 'required' }] };
      }
      return { value };
    },
  },
});

const functions: ExpressionFunctions = {};

const makeReducer = (validateOn: ValidateOn = 'eager') =>
  reducer({
    validators: validators as ValidatorFn<any>,
    validateOn,
    localization: identityTranslator('en-US'),
    functions,
  });

/** Dispatches a sequence of actions from a fresh initial state and returns the final state. */
const drive = (actions: Action[]): State => {
  const reduce = makeReducer();
  return actions.reduce((state, action) => reduce(state, action), createInitialState('en-US'));
};

const init = (formDef: Record<string, any>): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'view-model-form', formDef },
});

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setWidgetData = (path: string, data: unknown): Action => ({
  type: 'SET_WIDGET_DATA',
  payload: { path, data },
});

const setLanguage = (lang: string): Action => ({ type: 'SET_LANGUAGE', payload: { lang } });

const validateAllAction: Action = { type: 'VALIDATE_ALL' };

const injectIssues = (path: string, issues: string[] | null): Action => ({
  type: 'INJECT_VALIDATION_ISSUES',
  payload: { path, issues },
});

const uidsOf = (widgets: { uid?: string }[]): (string | undefined)[] =>
  widgets.map((widget) => widget.uid);

const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The widget of the definition that the instance of a uid was made from. */
const sourceOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.source as FormWidget<string>;

/** The computed widget of a uid. `undefined` while the widget is hidden. */
const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

// -----------------------------------------------------------------------------
// Fixtures
//
// Each fixture is a factory: `initialize` rewrites the `form` array in place, so a shared object
// would be mutated by the first INITIALIZE and reused in a different shape by the next test.
// -----------------------------------------------------------------------------

/**
 * A layout holding a validated input, a state-gated display and a submit button, next to a repeater
 * whose template holds one input. Authored as plain JSON so it runs the real decoder.
 */
const makeBaseFormDef = () => ({
  states: { adult: '$form.age >= 18' },
  form: [
    {
      uid: 'box',
      kind: 'layout',
      type: 'flex',
      children: [
        {
          uid: 'firstName',
          kind: 'input',
          type: 'textinput',
          path: 'firstName',
          validator: { required: true },
        },
        { uid: 'bio', kind: 'display', type: 'heading', include: { in: ['adult'] } },
        { uid: 'save', kind: 'action', type: 'button', actionType: 'submit' },
      ],
    },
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
          children: [{ uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' }],
        },
      },
    },
  ],
});

/** A repeater whose template child interpolates the row through `$item` and `$index`. */
const makeRowScopeFormDef = () => ({
  form: [
    {
      uid: 'lineItems',
      kind: 'input',
      type: 'repeater',
      path: 'lineItems',
      props: {
        template: {
          uid: 'lineItemsRow',
          kind: 'layout',
          type: 'flex',
          children: [
            {
              uid: 'rowTotal',
              kind: 'display',
              type: 'heading',
              props: { text: 'Row {{$index + 1}}: {{$item.quantity}}' },
            },
          ],
        },
      },
    },
  ],
});

/**
 * A repeater whose row prop throws when the row has no `name`. Adding such a row fails the props
 * pass, and the errored state then carries a `users` array longer than `resolvedSources` knows.
 */
const makeThrowingRowPropFormDef = () => ({
  form: [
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
          children: [
            {
              uid: 'greeting',
              kind: 'display',
              type: 'heading',
              props: { text: 'Hi {{$item.name.toUpperCase()}}' },
            },
          ],
        },
      },
    },
  ],
});

/** A repeater inside a repeater template, so row index chains can be asserted. */
const makeNestedRepeaterFormDef = () => ({
  form: [
    {
      uid: 'teams',
      kind: 'input',
      type: 'repeater',
      path: 'teams',
      props: {
        template: {
          uid: 'teamRow',
          kind: 'layout',
          type: 'flex',
          children: [
            {
              uid: 'devs',
              kind: 'input',
              type: 'repeater',
              path: 'teams.items.devs',
              props: {
                template: {
                  uid: 'devRow',
                  kind: 'layout',
                  type: 'flex',
                  children: [
                    {
                      uid: 'devName',
                      kind: 'input',
                      type: 'textinput',
                      path: 'teams.items.devs.items.devName',
                    },
                  ],
                },
              },
            },
          ],
        },
      },
    },
  ],
});

// -----------------------------------------------------------------------------
// 1. widgetViewModel
// -----------------------------------------------------------------------------

describe('widgetViewModel', () => {
  it('mirrors the calculated widget and the data value of a visible input', () => {
    const state = drive([init(makeBaseFormDef()), setData({ firstName: 'Joan', users: [] })]);
    const vm = widgetViewModel<string>(state, 'firstName');

    expect(vm.uid).toBe('firstName');
    expect(vm.widget).toBe(calculatedOf(state, 'firstName').current);
    expect(vm.value).toBe('Joan');
    expect(vm.lang).toBe('en-US');
    expect(vm.hidden).toBe(false);
    expect(vm.children).toEqual([]);
    expect(vm.rows).toEqual([]);
  });

  it('keeps errors empty until the form is touched, then merges schema and injected issues', () => {
    const untouched = drive([init(makeBaseFormDef()), setData({ users: [] })]);
    expect(widgetViewModel(untouched, 'firstName').errors).toEqual([]);
    expect(widgetViewModel(untouched, 'firstName').touched).toBe(false);
    expect(widgetViewModel(untouched, 'save').formInvalid).toBe(false);

    const submitted = drive([init(makeBaseFormDef()), setData({ users: [] }), validateAllAction]);
    expect(widgetViewModel(submitted, 'firstName').errors).toEqual(['required']);
    expect(widgetViewModel(submitted, 'firstName').touched).toBe(true);
    expect(widgetViewModel(submitted, 'save').formInvalid).toBe(true);

    const injected = drive([
      init(makeBaseFormDef()),
      setData({ users: [] }),
      validateAllAction,
      injectIssues('firstName', ['already taken']),
    ]);
    expect(widgetViewModel(injected, 'firstName').errors).toEqual(['required', 'already taken']);
  });

  it('reports the errors of an untouched input once a blur on another input touched the form', () => {
    const required = (uid: string) => ({
      uid,
      kind: 'input',
      type: 'textinput',
      path: uid,
      validator: { required: true },
    });
    const loaded = drive([init({ form: [required('first'), required('second')] }), setData({})]);
    expect(widgetViewModel(loaded, 'second').errors).toEqual([]);

    const state = makeReducer()(loaded, {
      type: 'ATTEMPT_VALIDATION',
      payload: { reason: 'blur', path: 'first', uid: 'first' },
    });

    expect(widgetViewModel(state, 'first')).toMatchObject({ errors: ['required'], touched: true });
    expect(widgetViewModel(state, 'second')).toMatchObject({
      errors: ['required'],
      touched: false,
    });
  });

  it('reports a hidden widget as hidden and recovers when it is revealed', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ users: [] })]);

    // `age` is undefined, so the `adult` state is off and `bio` is hidden.
    const hidden = widgetViewModel(state, 'bio');
    expect(hidden.widget).toBeUndefined();
    expect(hidden.hidden).toBe(true);
    expect(hidden.children).toEqual([]);
    expect(hidden.rows).toEqual([]);

    state = reduce(state, setWidgetData('age', 30));
    const revealed = widgetViewModel(state, 'bio');
    expect(revealed.widget).toBe(calculatedOf(state, 'bio').current);
    expect(revealed.hidden).toBe(false);
  });

  it('returns an empty view model for an unknown uid without throwing', () => {
    const state = drive([init(makeBaseFormDef()), setData({ users: [] })]);
    const vm = widgetViewModel(state, 'does-not-exist');

    expect(vm.widget).toBeUndefined();
    expect(vm.hidden).toBe(false);
    expect(vm.value).toBeUndefined();
    expect(vm.children).toEqual([]);
    expect(vm.rows).toEqual([]);
    expect(vm.errors).toEqual([]);
    expect(vm.touched).toBe(false);
  });

  it('reports the same values the state holds for each slice', () => {
    // A submit attempt with the required input empty, so every slice carries a real value.
    const state = drive([init(makeBaseFormDef()), setData({ users: [] }), validateAllAction]);
    const vm = widgetViewModel<string>(state, 'firstName');
    const box = widgetViewModel(state, 'box');

    expect(vm.widget).toBe(calculatedOf(state, 'firstName').current);
    expect(vm.value).toBe(state.data['firstName']);
    expect(vm.errors).toEqual(state.validations['firstName']);
    expect(vm.touched).toBe(state.touchedControls['firstName']);
    expect(box.children).toBe(
      (calculatedOf(state, 'box').current as LayoutWidget<string>).children,
    );
  });

  describe('layout children', () => {
    it('passes a top-level layout its calculated children by reference', () => {
      const state = drive([init(makeBaseFormDef()), setData({ users: [] })]);
      const vm = widgetViewModel(state, 'box');

      const calculated = calculatedOf(state, 'box').current as LayoutWidget<string>;
      expect(vm.children).toBe(calculated.children);
      // `bio` is hidden, so the visible children are the input and the button.
      expect(uidsOf(vm.children as { uid?: string }[])).toEqual(['firstName', 'save']);
    });

    it('passes a row layout its calculated children by reference', () => {
      const state = drive([init(makeBaseFormDef()), setData({ users: [{}, {}] })]);
      const vm = widgetViewModel(state, 'usersRow[1]');

      expect(uidsOf(vm.children as { uid?: string }[])).toEqual(['name[1]']);
      // The nodes are the widgets of the row, so a binding can pass them unchanged to its renderer.
      expect(vm.children[0]).toBe(instanceOf(state, 'name[1]')?.source);
      expect((vm.children[0] as { path?: string }).path).toBe('users.1.name');
      expect(vm.children).toBe(
        (instanceOf(state, 'usersRow[1]')?.calculated?.current as LayoutWidget<string>).children,
      );
    });
  });

  describe('repeater rows', () => {
    it('lists one indexed row layout node per data row', () => {
      const state = drive([init(makeBaseFormDef()), setData({ users: [{}, {}] })]);
      const vm = widgetViewModel(state, 'users');

      expect(uidsOf(vm.rows)).toEqual(['usersRow[0]', 'usersRow[1]']);
      expect(vm.rows[0]).toBe(sourceOf(state, 'usersRow[0]'));
      expect(vm.rows[1]).toBe(sourceOf(state, 'usersRow[1]'));
    });

    it('reshapes the rows when a row is added or removed', () => {
      const reduce = makeReducer();
      let state = drive([init(makeBaseFormDef()), setData({ users: [{}] })]);
      expect(uidsOf(widgetViewModel(state, 'users').rows)).toEqual(['usersRow[0]']);

      state = reduce(state, setWidgetData('users', [{}, {}]));
      expect(uidsOf(widgetViewModel(state, 'users').rows)).toEqual(['usersRow[0]', 'usersRow[1]']);

      state = reduce(state, setWidgetData('users', [{}]));
      expect(uidsOf(widgetViewModel(state, 'users').rows)).toEqual(['usersRow[0]']);
    });

    it('chains the indexes of nested repeaters', () => {
      const state = drive([
        init(makeNestedRepeaterFormDef()),
        setData({ teams: [{ devs: [] }, { devs: [] }, { devs: [{}, {}] }] }),
      ]);

      const outer = widgetViewModel(state, 'teams');
      expect(uidsOf(outer.rows)).toEqual(['teamRow[0]', 'teamRow[1]', 'teamRow[2]']);

      // The inner repeater instance carries its outer row index in its uid, and its rows carry the
      // full chain.
      const inner = widgetViewModel(state, 'devs[2]');
      expect(uidsOf(inner.rows)).toEqual(['devRow[2][0]', 'devRow[2][1]']);
      expect(inner.rows[0]).toBe(sourceOf(state, 'devRow[2][0]'));

      const innerRow = widgetViewModel(state, 'devRow[2][0]');
      expect(uidsOf(innerRow.children as { uid?: string }[])).toEqual(['devName[2][0]']);
      expect((innerRow.children[0] as { path?: string }).path).toBe('teams.2.devs.0.devName');
    });

    // A derive-owned error publishes the new `data` with the previous derive's `resolvedSources`,
    // so the value array can be longer than the rows the store knows. A row renderer reads `.uid`
    // off every entry, so an `undefined` entry crashes the binding.
    it('skips the rows an errored derive never resolved', () => {
      const reduce = makeReducer();
      const ok = drive([init(makeThrowingRowPropFormDef()), setData({ users: [{ name: 'Ada' }] })]);
      expect(ok.formHealth).toEqual({ status: 'ok' });
      expect(uidsOf(widgetViewModel(ok, 'users').rows)).toEqual(['usersRow[0]']);

      const errored = reduce(ok, setData({ users: [{ name: 'Ada' }, {}] }));

      expect(errored.formHealth.status).toBe('errored');
      expect(errored.data['users']).toHaveLength(2);
      expect(errored.resolvedSources).toBe(ok.resolvedSources);

      const vm = widgetViewModel(errored, 'users');
      expect(vm.rows).not.toContain(undefined);
      expect(uidsOf(vm.rows)).toEqual(['usersRow[0]']);
    });
  });

  describe('a hidden repeater', () => {
    it('lists no rows for a hidden repeater that has rows', () => {
      const formDef = makeBaseFormDef();
      const users = { ...formDef.form[1], include: { when: '$form.showUsers === true' } };
      const state = drive([
        init({ form: [users] }),
        setData({ showUsers: false, users: [{}, {}] }),
      ]);

      expect(instanceOf(state, 'users')?.rows).toHaveLength(2);
      const vm = widgetViewModel(state, 'users');
      expect(vm.hidden).toBe(true);
      expect(vm.rows).toEqual([]);
    });
  });

  // A written uid can end with an index, such as `list[1]`. The view model must not read row
  // indexes from such a uid.
  describe('a written uid that ends with an index', () => {
    it('lists the rows of a repeater whose uid ends with an index', () => {
      const state = drive([
        init({
          form: [
            {
              uid: 'list[1]',
              kind: 'input',
              type: 'repeater',
              path: 'list',
              props: {
                template: {
                  uid: 'listRow',
                  kind: 'layout',
                  type: 'flex',
                  children: [
                    { uid: 'item', kind: 'input', type: 'textinput', path: 'list.items.x' },
                  ],
                },
              },
            },
          ],
        }),
        setData({ list: [{}, {}] }),
      ]);

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(uidsOf(widgetViewModel(state, 'list[1]').rows)).toEqual(['listRow[0]', 'listRow[1]']);
    });

    it('gives a layout in a row whose uid ends with an index the widgets of its row', () => {
      const state = drive([
        init({
          form: [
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
                  children: [
                    {
                      uid: 'box[2]',
                      kind: 'layout',
                      type: 'flex',
                      children: [
                        { uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' },
                      ],
                    },
                  ],
                },
              },
            },
          ],
        }),
        setData({ users: [{}] }),
      ]);

      const vm = widgetViewModel(state, 'box[2][0]');

      expect(uidsOf(vm.children as { uid?: string }[])).toEqual(['name[0]']);
      expect((vm.children[0] as { path?: string }).path).toBe('users.0.name');
    });
  });
});

// -----------------------------------------------------------------------------
// 2. createWidgetViewModelReader
// -----------------------------------------------------------------------------

describe('createWidgetViewModelReader', () => {
  it('returns the identical object while nothing relevant to the widget changed', () => {
    const reduce = makeReducer();
    let state = drive([
      init(makeBaseFormDef()),
      setData({ firstName: 'Joan', users: [{ name: 'a' }] }),
    ]);
    const read = createWidgetViewModelReader();

    const before = read(state, 'firstName');
    // A change on an unrelated path re-derives the whole form, and the reference-stable props pass
    // keeps this widget's slices untouched.
    state = reduce(state, setWidgetData('users.0.name', 'b'));
    const after = read(state, 'firstName');

    expect(after).toBe(before);
  });

  it('builds a new view model when the value changes and reuses the untouched errors array', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ users: [] }), validateAllAction]);
    const read = createWidgetViewModelReader();

    const before = read<string>(state, 'firstName');
    expect(before.errors).toEqual(['required']);

    state = reduce(state, setWidgetData('firstName', 'Anna'));
    const after = read<string>(state, 'firstName');

    expect(after).not.toBe(before);
    expect(after.value).toBe('Anna');
    // Nothing re-validated, so the validation slices are unchanged and the array is reused.
    expect(after.errors).toBe(before.errors);
  });

  it('returns the identical repeater view model across a change outside the repeater', () => {
    const reduce = makeReducer();
    let state = drive([
      init(makeBaseFormDef()),
      setData({ users: [{ name: 'a' }, { name: 'b' }] }),
    ]);
    const read = createWidgetViewModelReader();

    const before = read(state, 'users');
    state = reduce(state, setWidgetData('firstName', 'Joan'));

    expect(read(state, 'users')).toBe(before);
  });

  it('rebuilds the rows when a row is appended through a container path write', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ users: [{ name: 'Ada' }] })]);
    const read = createWidgetViewModelReader();

    const before = read(state, 'users');
    expect(uidsOf(before.rows)).toEqual(['usersRow[0]']);

    state = reduce(state, setWidgetData('users.1', { name: 'Grace' }));
    const after = read(state, 'users');

    expect(after).not.toBe(before);
    expect(uidsOf(after.rows)).toEqual(['usersRow[0]', 'usersRow[1]']);
  });

  it('reuses the rows array when only the form-invalid flag changed', () => {
    const reduce = makeReducer();
    let state = drive([
      init(makeBaseFormDef()),
      setData({ users: [{ name: 'a' }, { name: 'b' }] }),
    ]);
    const read = createWidgetViewModelReader();

    const before = read(state, 'users');
    // A submit attempt leaves the repeater and its rows untouched but flips `formInvalid`.
    state = reduce(state, validateAllAction);
    const after = read(state, 'users');

    expect(after).not.toBe(before);
    expect(after.formInvalid).toBe(true);
    expect(after.rows).toBe(before.rows);
  });

  it('returns the identical view model when VALIDATE_ALL finds the same failure again', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ users: [] }), validateAllAction]);
    const read = createWidgetViewModelReader();

    const before = read<string>(state, 'firstName');
    expect(before.errors).toEqual(['required']);
    state = reduce(state, validateAllAction);

    expect(read(state, 'firstName')).toBe(before);
  });

  it('reuses the children array when only the form-invalid flag changed', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ users: [{ name: 'a' }] })]);
    const read = createWidgetViewModelReader();

    const before = read(state, 'usersRow[0]');
    state = reduce(state, validateAllAction);
    const after = read(state, 'usersRow[0]');

    expect(after).not.toBe(before);
    expect(after.formInvalid).toBe(true);
    expect(after.children).toBe(before.children);
  });

  it('builds a new view model when the language changes', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ firstName: 'Joan', users: [] })]);
    const read = createWidgetViewModelReader();

    const before = read(state, 'firstName');
    state = reduce(state, setLanguage('es'));
    const after = read(state, 'firstName');

    expect(after).not.toBe(before);
    expect(after.lang).toBe('es');
  });

  it('returns a stable empty view model for a uid that no longer exists', () => {
    const reduce = makeReducer();
    let state = drive([init(makeBaseFormDef()), setData({ users: [{}, {}] })]);
    const read = createWidgetViewModelReader();

    // Remove the second row: its widgets disappear from the derive.
    state = reduce(state, setWidgetData('users', [{}]));
    const first = read(state, 'name[1]');
    const second = read(state, 'name[1]');

    expect(first.widget).toBeUndefined();
    expect(second).toBe(first);
    expect(first.children).toEqual([]);
    expect(first.rows).toEqual([]);
    expect(first.errors).toEqual([]);
  });

  it('updates a row widget reading $item only when that row changes', () => {
    const reduce = makeReducer();
    let state = drive([
      init(makeRowScopeFormDef()),
      setData({ lineItems: [{ quantity: 2 }, { quantity: 5 }] }),
    ]);
    const read = createWidgetViewModelReader();

    const firstRowBefore = read(state, 'rowTotal[0]');
    const secondRowBefore = read(state, 'rowTotal[1]');
    expect(secondRowBefore.widget?.props?.['text']).toBe('Row 2: 5');

    state = reduce(state, setWidgetData('lineItems.1.quantity', 9));

    expect(read(state, 'rowTotal[0]')).toBe(firstRowBefore);
    const secondRowAfter = read(state, 'rowTotal[1]');
    expect(secondRowAfter).not.toBe(secondRowBefore);
    expect(secondRowAfter.widget?.props?.['text']).toBe('Row 2: 9');
  });

  it('keeps the view model of a layout when a widget below it gets a new computed widget', () => {
    const reduce = makeReducer();
    const formDef = {
      form: [
        {
          uid: 'box',
          kind: 'layout',
          type: 'flex',
          children: [
            {
              uid: 'title',
              kind: 'input',
              type: 'textinput',
              path: 'title',
              label: '{{ $form.t }}',
            },
          ],
        },
      ],
    };
    let state = drive([init(formDef), setData({ t: 'A' })]);
    const read = createWidgetViewModelReader();
    const before = read(state, 'box');
    const titleBefore = read(state, 'title');
    const boxInstanceBefore = instanceOf(state, 'box');

    state = reduce(state, setData({ t: 'B' }));

    expect(read(state, 'title')).not.toBe(titleBefore);
    expect((read(state, 'title').widget as InputWidget<unknown, string>).label).toBe('B');
    // The instance of the layout is a new object, because an instance below it changed.
    expect(instanceOf(state, 'box')).not.toBe(boxInstanceBefore);
    expect(read(state, 'box')).toBe(before);
  });

  it('keeps the view model of a repeater when a widget in a row gets a new computed widget', () => {
    const reduce = makeReducer();
    const formDef = {
      form: [
        { uid: 'title', kind: 'input', type: 'textinput', path: 'title' },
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
              children: [
                {
                  uid: 'name',
                  kind: 'input',
                  type: 'textinput',
                  path: 'users.items.name',
                  label: '{{ $form.title }}',
                },
              ],
            },
          },
        },
      ],
    };
    let state = drive([init(formDef), setData({ title: 'A', users: [{}, {}] })]);
    const read = createWidgetViewModelReader();
    const before = read(state, 'users');
    const rowInstancesBefore = instanceOf(state, 'users')?.rows;

    state = reduce(state, setWidgetData('title', 'B'));

    expect((read(state, 'name[1]').widget as InputWidget<unknown, string>).label).toBe('B');
    // A row instance changed, so the repeater has a new list of row instances.
    expect(instanceOf(state, 'users')?.rows).not.toBe(rowInstancesBefore);
    expect(read(state, 'users')).toBe(before);
  });

  it('lists every row after the form recovers from an errored derive', () => {
    const reduce = makeReducer();
    const formDef = {
      form: [
        { uid: 'title', kind: 'input', type: 'textinput', path: 'config.title' },
        {
          uid: 'banner',
          kind: 'display',
          type: 'heading',
          props: { text: '{{ $form.config.title.toUpperCase() }}' },
        },
        ...makeBaseFormDef().form.slice(1),
      ],
    };
    const ok = drive([
      init(formDef),
      setData({ config: { title: 'a' }, users: [{ name: 'Ada' }] }),
    ]);
    const read = createWidgetViewModelReader();
    expect(uidsOf(read(ok, 'users').rows)).toEqual(['usersRow[0]']);

    // A number has no `toUpperCase`, so this derive fails. Each row has a name, so the derive that
    // recovers writes no default value into the array.
    const errored = reduce(
      ok,
      setData({ config: { title: 5 }, users: [{ name: 'Ada' }, { name: 'Bob' }] }),
    );
    expect(errored.formHealth.status).toBe('errored');
    expect(uidsOf(read(errored, 'users').rows)).toEqual(['usersRow[0]']);

    const recovered = reduce(errored, setWidgetData('config.title', 'b'));

    expect(recovered.formHealth).toEqual({ status: 'ok' });
    // The array of the rows and the computed widget of the repeater are the objects of before.
    expect(recovered.data['users']).toBe(errored.data['users']);
    expect(instanceOf(recovered, 'users')?.calculated).toBe(
      instanceOf(errored, 'users')?.calculated,
    );
    expect(uidsOf(read(recovered, 'users').rows)).toEqual(['usersRow[0]', 'usersRow[1]']);
  });

  it('lists the rows of data written while a health of the host stopped the derive, after the next change', () => {
    const reduce = makeReducer();
    const formHealth = (health: State['formHealth']): Action => ({
      type: 'SET_FORM_HEALTH',
      payload: { formHealth: health },
    });
    let state = drive([
      init(makeBaseFormDef()),
      setData({ firstName: 'Ann', users: [{ name: 'Ada' }] }),
    ]);
    const read = createWidgetViewModelReader();
    expect(uidsOf(read(state, 'users').rows)).toEqual(['usersRow[0]']);

    // A health of the host stops the derive, so the second row gets no instance yet.
    state = reduce(state, formHealth({ status: 'errored', code: 10_001, message: 'Offline' }));
    state = reduce(state, setData({ firstName: 'Ann', users: [{ name: 'Ada' }, { name: 'Bob' }] }));
    expect(uidsOf(read(state, 'users').rows)).toEqual(['usersRow[0]']);
    state = reduce(state, formHealth({ status: 'ok' }));
    const usersBefore = state.data['users'];

    state = reduce(state, setWidgetData('firstName', 'Bea'));

    expect(state.data['users']).toBe(usersBefore);
    expect(uidsOf(read(state, 'users').rows)).toEqual(['usersRow[0]', 'usersRow[1]']);
  });

  it('lists no rows after a repeater is hidden, also when each row is hidden by its own condition', () => {
    const reduce = makeReducer();
    const formDef = {
      form: [
        { uid: 'showUsers', kind: 'input', type: 'textinput', path: 'showUsers' },
        {
          uid: 'users',
          kind: 'input',
          type: 'repeater',
          path: 'users',
          include: { when: "$form.showUsers === 'yes'" },
          props: {
            template: {
              uid: 'usersRow',
              kind: 'layout',
              type: 'flex',
              include: { when: 'false' },
              children: [
                { uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' },
              ],
            },
          },
        },
      ],
    };
    const shown = drive([init(formDef), setData({ showUsers: 'yes', users: [{}, {}] })]);
    const read = createWidgetViewModelReader();
    expect(uidsOf(read(shown, 'users').rows)).toEqual(['usersRow[0]', 'usersRow[1]']);

    const hidden = reduce(shown, setWidgetData('showUsers', 'no'));

    // Only the computed widget of the repeater changed: the hidden rows keep their instances.
    expect(instanceOf(hidden, 'users')?.rows).toBe(instanceOf(shown, 'users')?.rows);
    expect(hidden.data['users']).toBe(shown.data['users']);
    expect(read(hidden, 'users').rows).toEqual([]);
  });

  it('lists only the rows that the value has after an errored derive removed one', () => {
    const reduce = makeReducer();
    const formDef = {
      form: [
        { uid: 'title', kind: 'input', type: 'textinput', path: 'config.title' },
        {
          uid: 'banner',
          kind: 'display',
          type: 'heading',
          props: { text: '{{ $form.config.title.toUpperCase() }}' },
        },
        ...makeBaseFormDef().form.slice(1),
      ],
    };
    const ok = drive([
      init(formDef),
      setData({ config: { title: 'a' }, users: [{ name: 'Ada' }, { name: 'Bob' }] }),
    ]);
    const read = createWidgetViewModelReader();
    expect(uidsOf(read(ok, 'users').rows)).toEqual(['usersRow[0]', 'usersRow[1]']);

    const errored = reduce(ok, setData({ config: { title: 5 }, users: [{ name: 'Ada' }] }));

    expect(errored.formHealth.status).toBe('errored');
    // The failed derive keeps the instances of the derive before, with two rows.
    expect(instanceOf(errored, 'users')?.rows).toBe(instanceOf(ok, 'users')?.rows);
    expect(uidsOf(read(errored, 'users').rows)).toEqual(['usersRow[0]']);
  });

  it('lists no rows when an errored derive wrote a text at the path of a repeater with rows', () => {
    const reduce = makeReducer();
    const formDef = {
      form: [
        { uid: 'title', kind: 'input', type: 'textinput', path: 'config.title' },
        {
          uid: 'banner',
          kind: 'display',
          type: 'heading',
          props: { text: '{{ $form.config.title.toUpperCase() }}' },
        },
        ...makeBaseFormDef().form.slice(1),
      ],
    };
    const ok = drive([
      init(formDef),
      setData({ config: { title: 'a' }, users: [{ name: 'Ada' }] }),
    ]);

    const errored = reduce(ok, setData({ config: { title: 5 }, users: 'none' }));

    expect(errored.formHealth.status).toBe('errored');
    expect(instanceOf(errored, 'users')?.rows).toHaveLength(1);
    expect(widgetViewModel(errored, 'users').rows).toEqual([]);
  });

  it('gives the new row widget when a row is removed and added again between two reads', () => {
    const reduce = makeReducer();
    const first = drive([
      init(makeBaseFormDef()),
      setData({ users: [{ name: 'a' }, { name: 'b' }] }),
    ]);
    const read = createWidgetViewModelReader();
    const before = read(first, 'users');

    const removed = reduce(first, setWidgetData('users', [{ name: 'a' }]));
    const addedAgain = reduce(removed, setWidgetData('users', [{ name: 'a' }, { name: 'c' }]));
    const after = read(addedAgain, 'users');

    expect(after.rows[0]).toBe(before.rows[0]);
    expect(after.rows[1]).not.toBe(before.rows[1]);
    expect(after.rows[1]).toBe(instanceOf(addedAgain, 'usersRow[1]')?.source);
  });

  it('keeps the list of rows when a value inside a row changes', () => {
    const reduce = makeReducer();
    let state = drive([
      init(makeBaseFormDef()),
      setData({ users: [{ name: 'a' }, { name: 'b' }] }),
    ]);
    const read = createWidgetViewModelReader();
    const before = read(state, 'users');

    state = reduce(state, setWidgetData('users.0.name', 'c'));
    const after = read(state, 'users');

    expect(after).not.toBe(before);
    expect(after.value).toEqual([{ name: 'c' }, { name: 'b' }]);
    expect(after.rows).toBe(before.rows);
  });
});

// -----------------------------------------------------------------------------
// 3. widgetViewModel$
// -----------------------------------------------------------------------------

describe('widgetViewModel$', () => {
  it('emits only when the widget view model actually changed', () => {
    const reduce = makeReducer();
    const initial = drive([
      init(makeBaseFormDef()),
      setData({ firstName: 'Joan', users: [{ name: 'a' }] }),
    ]);
    const subject = new BehaviorSubject<State>(initial);

    const emissions: WidgetViewModel[] = [];
    const subscription = subject
      .pipe(widgetViewModel$('firstName'))
      .subscribe((vm) => emissions.push(vm));

    expect(emissions.length).toBe(1);

    // A change on an unrelated path: no new emission.
    subject.next(reduce(subject.getValue(), setWidgetData('users.0.name', 'b')));
    expect(emissions.length).toBe(1);

    // The widget's own value changes: one new emission.
    subject.next(reduce(subject.getValue(), setWidgetData('firstName', 'Anna')));
    expect(emissions.length).toBe(2);
    expect(emissions[1].value).toBe('Anna');

    subscription.unsubscribe();
  });

  it('emits the rows of a repeater when a row is added', () => {
    const reduce = makeReducer();
    const subject = new BehaviorSubject<State>(
      drive([init(makeBaseFormDef()), setData({ users: [{}] })]),
    );

    const emissions: WidgetViewModel[] = [];
    const subscription = subject
      .pipe(widgetViewModel$('users'))
      .subscribe((vm) => emissions.push(vm));

    subject.next(reduce(subject.getValue(), setWidgetData('users', [{}, {}])));

    expect(emissions.length).toBe(2);
    expect(uidsOf(emissions[1].rows)).toEqual(['usersRow[0]', 'usersRow[1]']);

    subscription.unsubscribe();
  });
});
