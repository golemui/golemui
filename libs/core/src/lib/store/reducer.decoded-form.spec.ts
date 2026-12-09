import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget, isLayoutWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type Action } from './actions';
import { createInitialState, type State } from './model';
import { reducer } from './reducer';

/**
 * What `INITIALIZE` decodes from a form definition, checked through the reducer: the keys and the
 * values of the decoded widgets, the objects that come from the definition, and the errors of a
 * definition that does not decode.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.decoded-form.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** No test of this file validates an input, so the validator accepts every value. */
const validators: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-spec',
    validate: (value: unknown) => ({ value }),
  },
});

const reduce = reducer({
  validators,
  validateOn: 'eager',
  localization: identityTranslator('en-US'),
  functions: {},
});

/** Dispatches the actions from a new initial state and returns the last state. */
const drive = (actions: Action[]): State => actions.reduce(reduce, createInitialState('en-US'));

const initDocument = (formDef: Record<string, unknown>): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef },
});

const init = (...widgets: Record<string, unknown>[]): Action => initDocument({ form: widgets });

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const setFormHealthOk: Action = {
  type: 'SET_FORM_HEALTH',
  payload: { formHealth: { status: 'ok' } },
};

const display = (uid: string, extra: Record<string, unknown> = {}) => ({
  kind: 'display',
  uid,
  type: 'markdownText',
  props: {},
  ...extra,
});

const input = (uid: string | undefined, path: string, extra: Record<string, unknown> = {}) => ({
  kind: 'input',
  uid,
  type: 'textinput',
  path,
  ...extra,
});

const repeater = (uid: string, path: string, rowWidgets: Record<string, unknown>[]) => ({
  kind: 'input',
  uid,
  type: 'repeater',
  path,
  props: { template: { kind: 'layout', type: 'grid', children: rowWidgets } },
});

/** The source of every instance, by uid. */
const sourcesByUid = (state: State) => {
  const sources: Record<string, FormWidget<string>> = {};
  for (const [uid, instance] of instancesByUid(state.instances)) {
    sources[uid] = instance.source;
  }
  return sources;
};

/**
 * The widgets of the decoded definition, by uid: the root layout and every widget below its
 * layouts. The row template of a repeater is not below a layout, so its widgets are not here.
 */
const decodedWidgetsByUid = (state: State) => {
  const widgets: Record<string, FormWidget<string>> = {};
  const visit = (widget: FormWidget<string>): void => {
    widgets[widget.uid as string] = widget;
    if (isLayoutWidget(widget)) {
      widget.children.forEach(visit);
    }
  };
  visit(state.formDef.form);
  return widgets;
};

/** The widget of the decoded definition with a uid, outside the row templates. */
const decodedWidgetOf = (state: State, uid: string) => decodedWidgetsByUid(state)[uid];

/** The widget of the decoded definition as a plain record, so a test can read any key of it. */
const decodedWidget = (state: State, uid: string): Record<string, any> =>
  decodedWidgetOf(state, uid) as unknown as Record<string, any>;

// `#0` is the root layout that holds the widgets of the form.
const ROOT_UID = '#0';

describe('reducer: the decoded form definition', () => {
  it('uses the decoded widgets of formDef as the sources of the instances', () => {
    const state = drive([init(display('title'))]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(sourcesByUid(state)[ROOT_UID]).toBe(state.formDef.form);
    expect(sourcesByUid(state)['title']).toBe(state.formDef.form.children[0]);
  });

  it.each<[string, Record<string, unknown>, Record<string, unknown>]>([
    [
      'display',
      { kind: 'display', uid: 'title', type: 'heading' },
      {
        kind: 'display',
        uid: 'title',
        type: 'heading',
        size: undefined,
        include: undefined,
        exclude: undefined,
        on: undefined,
        props: undefined,
      },
    ],
    [
      'action',
      { kind: 'action', uid: 'save', type: 'button' },
      {
        kind: 'action',
        uid: 'save',
        type: 'button',
        actionType: undefined,
        size: undefined,
        include: undefined,
        exclude: undefined,
        label: undefined,
        disabled: undefined,
        on: undefined,
        props: undefined,
      },
    ],
    [
      'input',
      { kind: 'input', uid: 'name', type: 'textinput', path: 'name' },
      {
        kind: 'input',
        uid: 'name',
        type: 'textinput',
        size: undefined,
        include: undefined,
        exclude: undefined,
        disabled: undefined,
        readonly: undefined,
        on: undefined,
        props: undefined,
        label: undefined,
        path: 'name',
        defaultValue: undefined,
        validator: undefined,
      },
    ],
    [
      'layout',
      { kind: 'layout', uid: 'section', type: 'flex', children: [] },
      {
        kind: 'layout',
        uid: 'section',
        type: 'flex',
        size: undefined,
        include: undefined,
        exclude: undefined,
        props: undefined,
        on: undefined,
        children: [],
      },
    ],
  ])(
    'decodes a widget of kind %s with every key of that kind, also the keys that are not set',
    (_kind, widget, decoded) => {
      const state = drive([init(widget)]);

      expect(state.formHealth).toEqual({ status: 'ok' });
      // `toStrictEqual` fails when a key with the value undefined is missing.
      expect(decodedWidget(state, widget['uid'] as string)).toStrictEqual(decoded);
    },
  );

  it('keeps a state suffix on size and label, and drops a suffix on props and an unknown key', () => {
    const widget = {
      kind: 'input',
      uid: 'name',
      type: 'textinput',
      path: 'name',
      label: 'Name',
      'label.zoom': 'Zoomed name',
      'label.admin': 'Admin name',
      'size.zoom': 2,
      'props.zoom': { placeholder: 'dropped' },
      extra: 'dropped',
    };

    const state = drive([init(widget)]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(decodedWidget(state, 'name')).toStrictEqual({
      kind: 'input',
      uid: 'name',
      type: 'textinput',
      size: undefined,
      'size.zoom': 2,
      include: undefined,
      exclude: undefined,
      disabled: undefined,
      readonly: undefined,
      on: undefined,
      props: undefined,
      label: 'Name',
      'label.zoom': 'Zoomed name',
      'label.admin': 'Admin name',
      path: 'name',
      defaultValue: undefined,
      validator: undefined,
    });
  });
});

describe('reducer: objects that the decoded form takes from the definition', () => {
  it.each<[string, Record<string, unknown>]>([
    ['display', { kind: 'display', uid: 'w', type: 'heading' }],
    ['action', { kind: 'action', uid: 'w', type: 'button' }],
    ['input', { kind: 'input', uid: 'w', type: 'textinput', path: 'w' }],
    ['layout', { kind: 'layout', uid: 'w', type: 'flex', children: [] }],
  ])('keeps the props object of the definition in a widget of kind %s', (_kind, widget) => {
    const props = { text: 'Hello', style: { bold: true } };

    const state = drive([init({ ...widget, props })]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(decodedWidget(state, 'w')['props']).toBe(props);
  });

  it('keeps the other prop values of a repeater and the place of its template', () => {
    const header = { text: 'Users' };
    const footer = { text: 'End of the list' };
    const template = {
      kind: 'layout',
      uid: 'usersRow',
      type: 'flex',
      children: [input('name', 'users.items.name')],
    };

    const state = drive([
      init({
        kind: 'input',
        uid: 'users',
        type: 'repeater',
        path: 'users',
        props: { header, template, footer },
      }),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    const props = decodedWidget(state, 'users')['props'];
    expect(Object.keys(props)).toEqual(['header', 'template', 'footer']);
    expect(props['header']).toBe(header);
    expect(props['footer']).toBe(footer);
  });

  it('keeps the default value, the validator and the label params of the definition', () => {
    const defaultValue = { city: 'Paris' };
    const validator = { required: true };
    const params = { count: 2 };

    const state = drive([
      init(
        input('address', 'address', {
          label: { key: 'address.label', params },
          defaultValue,
          validator,
        }),
      ),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    const widget = decodedWidget(state, 'address');
    expect(widget['defaultValue']).toBe(defaultValue);
    expect(widget['validator']).toBe(validator);
    expect(widget['label'].params).toBe(params);
  });

  it('gives the on object of a widget all five event keys, in order', () => {
    const state = drive([
      init({ kind: 'action', uid: 'save', type: 'button', on: { click: 'saveClicked' } }),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(Object.entries(decodedWidget(state, 'save')['on'])).toEqual([
      ['load', undefined],
      ['click', 'saveClicked'],
      ['change', undefined],
      ['filter', undefined],
      ['blur', undefined],
    ]);
  });
});

describe('reducer: values that the decoder rejects or changes', () => {
  it.each<[string, Record<string, unknown>, string]>([
    [
      'size: null',
      display('title', { size: null }),
      '[22] form.children[0].size: null is not a valid number',
    ],
    [
      'label: null',
      input('name', 'name', { label: null }),
      '[22] form.children[0].label: no alternative matched (tried 2); form.children[0].label: null is not a valid string or null is not a valid object',
    ],
    [
      'children: null',
      { kind: 'layout', uid: 'section', type: 'flex', children: null },
      '[22] form.children[0].children: null is not a valid array',
    ],
    [
      'uid: 7',
      { kind: 'display', uid: 7, type: 'heading' },
      '[22] form.children[0].uid: 7 is not a valid string',
    ],
  ])('gives code 22 for a widget with %s', (_value, widget, message) => {
    const state = drive([init(widget)]);

    expect(state.formHealth).toEqual({ status: 'errored', code: 22, message });
    expect(sourcesByUid(state)).toEqual({});
  });

  it('decodes an include with both in and when as an include with in only', () => {
    const state = drive([
      initDocument({
        states: { admin: '$form.role === "admin"' },
        form: [display('title', { include: { in: ['admin'], when: '$form.show === true' } })],
      }),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    const include = decodedWidget(state, 'title')['include'];
    expect(Object.keys(include)).toEqual(['in']);
    expect(include).toEqual({ in: ['admin'] });
  });
});

describe('reducer: two widgets with one uid', () => {
  it.each<[string, Record<string, unknown>[], string]>([
    [
      'two display widgets',
      [display('title'), display('title')],
      '[21] Duplicate UID "title": Assigned to widget "markdownText" and "markdownText".',
    ],
    [
      'a display widget and an input',
      [display('name'), input('name', 'lastName')],
      '[21] Duplicate UID "name": Assigned to widget "markdownText" and "textinput" at "lastName".',
    ],
    [
      'two inputs with the same path and type and no uid',
      [input(undefined, 'email'), input(undefined, 'email')],
      '[21] Duplicate UID "email-textinput": Assigned to widget "textinput" at "email" and "textinput" at "email".',
    ],
    [
      'two widgets of one row layout',
      [
        repeater('contacts', 'contacts', [
          input('phone', 'contacts.items.home', { label: 'Home' }),
          input('phone', 'contacts.items.mobile', { label: 'Mobile' }),
        ]),
      ],
      '[21] Duplicate UID "phone": Assigned to widget "textinput" at "contacts.items.home" and "textinput" at "contacts.items.mobile".',
    ],
    [
      'two inputs of one row layout with the same path and type and no uid',
      [
        repeater('contacts', 'contacts', [
          input(undefined, 'contacts.items.home'),
          input(undefined, 'contacts.items.home'),
        ]),
      ],
      '[21] Duplicate UID "contacts.items.home-textinput": Assigned to widget "textinput" at "contacts.items.home" and "textinput" at "contacts.items.home".',
    ],
    [
      'the row layouts of two repeaters',
      [
        repeater('home', 'home', [input('street', 'home.items.street')]),
        repeater('work', 'work', [input('street', 'work.items.street')]),
      ],
      '[21] Duplicate UID "street": Assigned to widget "textinput" at "home.items.street" and "textinput" at "work.items.street".',
    ],
    [
      'two repeaters at one path whose row inputs have no uid',
      [
        repeater('first', 'rows', [input(undefined, 'rows.items.name')]),
        repeater('second', 'rows', [input(undefined, 'rows.items.name')]),
      ],
      '[21] Duplicate UID "rows.items.name-textinput": Assigned to widget "textinput" at "rows.items.name" and "textinput" at "rows.items.name".',
    ],
    [
      'a widget outside a repeater and a widget of a row layout',
      [
        display('title'),
        repeater('contacts', 'contacts', [input('title', 'contacts.items.title')]),
      ],
      '[21] Duplicate UID "title": Assigned to widget "markdownText" and "textinput" at "contacts.items.title".',
    ],
    [
      'a row layout and the row layout of a repeater inside it',
      [
        repeater('teams', 'teams', [
          input('name', 'teams.items.name'),
          repeater('devs', 'teams.items.devs', [input('name', 'teams.items.devs.items.name')]),
        ]),
      ],
      '[21] Duplicate UID "name": Assigned to widget "textinput" at "teams.items.name" and "textinput" at "teams.items.devs.items.name".',
    ],
  ])('reports code 21 for %s', (_widgets, form, message) => {
    const state = drive([init(...form)]);

    expect(state.formHealth).toEqual({ status: 'errored', code: 21, message });
  });

  it('keeps the decoded definition and builds no widget after code 21', () => {
    const state = drive([init(display('title'), display('title'))]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 21,
      message: '[21] Duplicate UID "title": Assigned to widget "markdownText" and "markdownText".',
    });
    expect(sourcesByUid(state)).toEqual({});
    expect(state.formDef.form.uid).toBe(ROOT_UID);
    expect(state.formDef.form.children.map((child: FormWidget<string>) => child.uid)).toEqual([
      'title',
      'title',
    ]);
    // The decoder adds every key of the kind, so these are the decoded widgets.
    expect(state.formDef.form.children[1]).toStrictEqual({
      kind: 'display',
      uid: 'title',
      type: 'markdownText',
      size: undefined,
      include: undefined,
      exclude: undefined,
      on: undefined,
      props: {},
    });
  });

  it('names the first repeated uid in the order of the document, also inside a row layout', () => {
    const state = drive([
      init(
        repeater('contacts', 'contacts', [
          input('phone', 'contacts.items.home'),
          input('phone', 'contacts.items.mobile'),
        ]),
        display('title'),
        display('title'),
      ),
    ]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 21,
      message:
        '[21] Duplicate UID "phone": Assigned to widget "textinput" at "contacts.items.home" and "textinput" at "contacts.items.mobile".',
    });
  });

  it('names the first repeated uid in the order of the document, also outside a row layout', () => {
    const state = drive([
      init(
        display('title'),
        display('title'),
        repeater('contacts', 'contacts', [
          input('phone', 'contacts.items.home'),
          input('phone', 'contacts.items.mobile'),
        ]),
      ),
    ]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 21,
      message: '[21] Duplicate UID "title": Assigned to widget "markdownText" and "markdownText".',
    });
  });

  it('builds no widget after code 21 for a uid of a row layout', () => {
    const state = drive([
      init(
        repeater('contacts', 'contacts', [
          input('phone', 'contacts.items.home'),
          input('phone', 'contacts.items.mobile'),
        ]),
      ),
      setData({ contacts: [{}] }),
    ]);

    expect(state.instances.root).toBeUndefined();
    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 21,
      message:
        '[21] Duplicate UID "phone": Assigned to widget "textinput" at "contacts.items.home" and "textinput" at "contacts.items.mobile".',
    });
  });

  it('computes no widget after code 21 when the app sets the health to ok', () => {
    const errored = drive([
      init(
        input('name', 'firstName', { defaultValue: 'Ada' }),
        input('name', 'lastName', { defaultValue: 'Lovelace' }),
      ),
    ]);
    expect(errored.formHealth).toEqual({
      status: 'errored',
      code: 21,
      message:
        '[21] Duplicate UID "name": Assigned to widget "textinput" at "firstName" and "textinput" at "lastName".',
    });

    const cleared = reduce(errored, setFormHealthOk);
    const state = reduce(cleared, setData({ role: 'admin' }));

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(sourcesByUid(state)).toEqual({});
    // No input exists, so no default value is written.
    expect(Object.keys(state.data)).toEqual(['role']);
    expect(state.data).toEqual({ role: 'admin' });
  });
});

describe('reducer: written uids that the decoder rejects', () => {
  const memberNames = [
    'constructor',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    'toLocaleString',
    'toString',
    'valueOf',
    '__proto__',
    '__defineGetter__',
    '__defineSetter__',
    '__lookupGetter__',
    '__lookupSetter__',
  ];
  const memberNameRule =
    'is a name that every JavaScript object has. A uid cannot be constructor, hasOwnProperty, isPrototypeOf, propertyIsEnumerable, toLocaleString, toString, valueOf, __proto__, __defineGetter__, __defineSetter__, __lookupGetter__ or __lookupSetter__.';
  const indexRule =
    'ends with an index in brackets. The form adds the row indexes to the uids of the widgets of a repeater row, so a written uid cannot end with one.';

  it('gives code 22 for a uid that every JavaScript object has', () => {
    const state = drive([init(display('toString'))]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 22,
      message: `[22] form.children[0].uid: Uid "toString" ${memberNameRule}`,
    });
    expect(sourcesByUid(state)).toEqual({});
  });

  it('names every own name of Object.prototype in the rule', () => {
    expect([...memberNames].sort()).toEqual(Object.getOwnPropertyNames(Object.prototype).sort());
  });

  it.each(memberNames)('gives code 22 for the uid %s', (uid) => {
    const state = drive([init(display(uid))]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 22,
      message: `[22] form.children[0].uid: Uid "${uid}" ${memberNameRule}`,
    });
  });

  it('gives code 22 for a uid that ends with an index in brackets', () => {
    const state = drive([
      init(
        repeater('contacts', 'contacts', [input('phone', 'contacts.items.phone')]),
        input('phone[0]', 'outside'),
      ),
      setData({ contacts: [{}] }),
    ]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 22,
      message: `[22] form.children[1].uid: Uid "phone[0]" ${indexRule}`,
    });
    expect(sourcesByUid(state)).toEqual({});
  });

  it.each<[string, Record<string, unknown>[], string, string]>([
    ['an input', [input('valueOf', 'name')], 'form.children[0].uid', 'valueOf'],
    [
      'a layout',
      [{ kind: 'layout', uid: '__proto__', type: 'flex', children: [] }],
      'form.children[0].uid',
      '__proto__',
    ],
    [
      'a button',
      [{ kind: 'action', uid: 'constructor', type: 'button', label: 'Send' }],
      'form.children[0].uid',
      'constructor',
    ],
    [
      'a widget of a row layout',
      [repeater('contacts', 'contacts', [input('hasOwnProperty', 'contacts.items.phone')])],
      'form.children[0].props.template.children[0].uid',
      'hasOwnProperty',
    ],
    [
      'the row layout of a repeater',
      [
        {
          ...repeater('contacts', 'contacts', []),
          props: { template: { kind: 'layout', uid: 'toString', type: 'grid', children: [] } },
        },
      ],
      'form.children[0].props.template.uid',
      'toString',
    ],
  ])('gives code 22 for a uid that every object has on %s', (_place, form, location, uid) => {
    const state = drive([init(...form)]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 22,
      message: `[22] ${location}: Uid "${uid}" ${memberNameRule}`,
    });
  });

  it.each<[string, Record<string, unknown>[], string, string]>([
    ['a display outside a repeater', [display('address[2]')], 'form.children[0].uid', 'address[2]'],
    [
      'a repeater',
      [repeater('list[1]', 'list', [input('name', 'list.items.name')])],
      'form.children[0].uid',
      'list[1]',
    ],
    [
      'a layout of a row layout',
      [repeater('users', 'users', [{ kind: 'layout', uid: 'box[2]', type: 'flex', children: [] }])],
      'form.children[0].props.template.children[0].uid',
      'box[2]',
    ],
    [
      'the row layout of a repeater',
      [
        {
          ...repeater('users', 'users', []),
          props: { template: { kind: 'layout', uid: 'row[0]', type: 'grid', children: [] } },
        },
      ],
      'form.children[0].props.template.uid',
      'row[0]',
    ],
    ['a display with two indexes', [display('cell[0][1]')], 'form.children[0].uid', 'cell[0][1]'],
    [
      'a display with a leading zero in its index',
      [display('item[01]')],
      'form.children[0].uid',
      'item[01]',
    ],
  ])('gives code 22 for a uid that ends with an index on %s', (_place, form, location, uid) => {
    const state = drive([init(...form)]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 22,
      message: `[22] ${location}: Uid "${uid}" ${indexRule}`,
    });
  });

  it('gives code 22 for the uid of the root layout of a document', () => {
    const state = drive([
      initDocument({ form: { kind: 'layout', uid: 'valueOf', type: 'grid', children: [] } }),
    ]);

    expect(state.formHealth).toEqual({
      status: 'errored',
      code: 22,
      message: `[22] form.uid: Uid "valueOf" ${memberNameRule}`,
    });
  });

  it.each([
    'toStringField',
    'myConstructor',
    'proto',
    'name[x]',
    'list[]',
    'a[0]b',
    'item0',
    'phone[-1]',
  ])('starts a form with the uid %s', (uid) => {
    const state = drive([init(display(uid))]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(Object.keys(sourcesByUid(state))).toEqual([ROOT_UID, uid]);
  });
});
