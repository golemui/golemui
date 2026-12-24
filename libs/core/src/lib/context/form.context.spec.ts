import { describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type ActionWidget, type FormWidget, type InputWidget } from '../form-widget';
import { instancesByUid } from '../instances/instances-by-uid';
import { type WidgetFlags } from '../instances/widget-instance';
import { identityTranslator } from '../i18n';
import { type FormEvent, type FormSubmitEvent } from '../shared';
import { type Action } from '../store/actions';
import { type DerivedWidget, type Middleware, type State } from '../store/model';
import { FormContext } from './form.context';

/**
 * Runs `FormContext` without a framework. The store builds every widget on `SET_DATA`, so a test
 * emits from the same widget objects the adapters render.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/context/form.context.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The widget of the definition that the instance of a uid was made from. */
const sourceOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.source as FormWidget<string>;

/** The computed widget of a uid. `undefined` while the widget is hidden. */
const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The flags of a uid. `undefined` for a widget without flags. */
const flagsOf = (state: State, uid: string) => instanceOf(state, uid)?.flags as WidgetFlags;

const acceptEveryValue: ValidatorFn<unknown> = () => ({
  '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
});

/** Fails an empty value when the validator descriptor has `required: true`. */
const requiredValidators: ValidatorFn<{ required?: boolean }> = (validator) => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) => {
      const isEmpty = value === undefined || value === null || value === '';
      return validator?.required && isEmpty ? { issues: [{ message: 'required' }] } : { value };
    },
  },
});

type EventWidget = Parameters<FormContext<unknown>['emitEvent']>[1];
type EventType = Parameters<FormContext<unknown>['emitEvent']>[0];

/**
 * Creates a form from a definition and data. It records every form event it sends, and every
 * action that reaches the store after the form is set up.
 */
function createForm(
  formDef: Record<string, any>,
  data: Record<string, any>,
  validators: ValidatorFn<{ required?: boolean }> = acceptEveryValue,
) {
  const actions: Action[] = [];
  const recordActions: Middleware<State, Action> = () => (next) => (action) => {
    actions.push(action);
    next(action);
  };

  const context = new FormContext<unknown>();
  context.initialize({}, [recordActions], validators, 'eager', {}, undefined, {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  actions.length = 0;

  const events: FormEvent[] = [];
  context.events$.subscribe((event) => events.push(event));

  // Adapters emit with the node they render: the source of the widget instance, which a layout
  // passes in its calculated children, not the calculated widget.
  const emitFrom = (eventType: EventType, uid: string, detail?: unknown) => {
    const widget = sourceOf(context.store.getState(), uid);
    if (widget === undefined) {
      throw new Error(`The form has no widget "${uid}"`);
    }
    context.emitEvent(eventType, widget as EventWidget, detail);
  };

  return { context, events, actions, emitFrom };
}

const button = (uid: string, on: Record<string, string>) => ({
  uid,
  kind: 'action',
  type: 'button',
  label: uid,
  on,
});

/** A `users` repeater. Each row has a name input and a menu button. */
const makeUsersFormDef = (rowChildren: unknown[] = []) => ({
  form: [
    button('save', { click: 'saveClicked' }),
    {
      uid: 'users',
      kind: 'input',
      type: 'repeater',
      path: 'users',
      props: {
        template: {
          uid: 'userRow',
          kind: 'layout',
          type: 'grid',
          on: { change: 'userRowChanged' },
          children: [
            { uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' },
            button('userMenu', { click: 'userMenuClicked' }),
            ...rowChildren,
          ],
        },
      },
    },
  ],
});

const threeUsers = () => ({ users: [{ name: 'Ada' }, { name: 'Linus' }, { name: 'Grace' }] });

/** A `teams` repeater. Each team row has a `devs` repeater, and each dev row has a menu button. */
const makeTeamsFormDef = (devRowChildren: unknown[] = []) => ({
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
          type: 'grid',
          children: [
            {
              uid: 'devs',
              kind: 'input',
              type: 'repeater',
              path: 'teams.items.devs',
              on: { change: 'devsChanged' },
              props: {
                template: {
                  uid: 'devRow',
                  kind: 'layout',
                  type: 'grid',
                  children: [button('devMenu', { click: 'devMenuClicked' }), ...devRowChildren],
                },
              },
            },
          ],
        },
      },
    },
  ],
});

const threeTeams = () => ({ teams: [{ devs: [{}] }, { devs: [{}] }, { devs: [{}, {}] }] });

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe('FormContext.emitEvent', () => {
  describe('row', () => {
    it('should not add a row key for a widget outside a repeater', () => {
      const { events, emitFrom } = createForm(makeUsersFormDef(), threeUsers());

      emitFrom('click', 'save');

      expect(events).toHaveLength(1);
      expect(events[0].name).toBe('saveClicked');
      expect(events[0]).not.toHaveProperty('row');
    });

    it('should add the row of a widget in a flat repeater', () => {
      const { events, emitFrom } = createForm(makeUsersFormDef(), threeUsers());

      emitFrom('click', 'userMenu[1]');

      expect(events[0].name).toBe('userMenuClicked');
      expect(events[0].row).toEqual({ index: 1, indexes: [1], path: 'users.1' });
    });

    it('should add the innermost row and every index of a widget in a nested repeater', () => {
      const { events, emitFrom } = createForm(makeTeamsFormDef(), threeTeams());

      emitFrom('click', 'devMenu[2][1]');

      expect(events[0].row).toEqual({ index: 1, indexes: [2, 1], path: 'teams.2.devs.1' });
    });

    it('should add the outer row for a nested repeater widget', () => {
      const { events, emitFrom } = createForm(makeTeamsFormDef(), threeTeams());

      emitFrom('change', 'devs[2]');

      expect(events[0].name).toBe('devsChanged');
      expect(events[0].row).toEqual({ index: 2, indexes: [2], path: 'teams.2' });
    });

    it('should add the row for the layout widget of a row', () => {
      const { events, emitFrom } = createForm(makeUsersFormDef(), threeUsers());

      emitFrom('change', 'userRow[2]');

      expect(events[0].name).toBe('userRowChanged');
      expect(events[0].row).toEqual({ index: 2, indexes: [2], path: 'users.2' });
    });

    it('should add the row for a handler with a state suffix', () => {
      const formDef = {
        states: { editing: "$form.mode === 'edit'" },
        ...makeUsersFormDef([
          button('editMenu', { click: 'editMenuClicked', 'click.editing': 'editMenuEditClicked' }),
        ]),
      };
      const { events, emitFrom } = createForm(formDef, { mode: 'edit', ...threeUsers() });

      emitFrom('click', 'editMenu[1]');

      expect(events[0].name).toBe('editMenuEditClicked');
      expect(events[0].row).toEqual({ index: 1, indexes: [1], path: 'users.1' });
    });

    it('should read the row and the data from the same state', () => {
      const { context, events, emitFrom } = createForm(makeUsersFormDef(), threeUsers());
      // Removing the first row moves Linus to row 0.
      context.store.dispatch({
        type: 'SET_DATA',
        payload: { data: { users: [{ name: 'Linus' }, { name: 'Grace' }] } },
      });

      emitFrom('click', 'userMenu[0]');

      const { row, data } = events[0];
      expect(row).toEqual({ index: 0, indexes: [0], path: 'users.0' });
      // Index 0 of the event data is the same user.
      expect(data['users'][0]).toEqual({ name: 'Linus' });
    });
  });

  describe('widget', () => {
    it('names an input outside a repeater by its uid, type and path', () => {
      const formDef = {
        form: [
          {
            uid: 'email',
            kind: 'input',
            type: 'textinput',
            path: 'contact.email',
            on: { change: 'emailChanged' },
          },
        ],
      };
      const { events, emitFrom } = createForm(formDef, { contact: { email: 'ada@example.com' } });

      emitFrom('change', 'email');

      expect(events[0].widget).toEqual({ uid: 'email', type: 'textinput', path: 'contact.email' });
    });

    it('names an input of a repeater row by the uid and the path of the row', () => {
      const formDef = makeUsersFormDef([
        {
          uid: 'email',
          kind: 'input',
          type: 'textinput',
          path: 'users.items.email',
          on: { change: 'emailChanged' },
        },
      ]);
      const { events, emitFrom } = createForm(formDef, threeUsers());

      emitFrom('change', 'email[1]');

      expect(events[0].widget).toEqual({
        uid: 'email[1]',
        type: 'textinput',
        path: 'users.1.email',
      });
    });

    it('names an action without a path key', () => {
      const { events, emitFrom } = createForm(makeUsersFormDef(), threeUsers());

      emitFrom('click', 'userMenu[2]');

      expect(events[0].widget).toEqual({ uid: 'userMenu[2]', type: 'button' });
      expect(events[0].widget).not.toHaveProperty('path');
    });

    it('names a layout without a path key', () => {
      const { events, emitFrom } = createForm(makeUsersFormDef(), threeUsers());

      emitFrom('change', 'userRow[0]');

      expect(events[0].widget).toEqual({ uid: 'userRow[0]', type: 'grid' });
    });

    it('names the widget for a handler with a state suffix', () => {
      const formDef = {
        states: { editing: "$form.mode === 'edit'" },
        form: [button('save', { click: 'saveClicked', 'click.editing': 'saveEditClicked' })],
      };
      const { events, emitFrom } = createForm(formDef, { mode: 'edit' });

      emitFrom('click', 'save');

      expect(events[0].name).toBe('saveEditClicked');
      expect(events[0].widget).toEqual({ uid: 'save', type: 'button' });
    });
  });

  describe('handlers with a state suffix', () => {
    const makeStatesFormDef = (states: Record<string, string>) => ({
      states,
      form: [button('save', { click: 'base', 'click.a': 'onA', 'click.bb': 'onBB' })],
    });

    it('sends one event per active state that has a handler, in the order of the active states', () => {
      const { context, events, emitFrom } = createForm(
        makeStatesFormDef({ a: 'true', bb: 'true' }),
        {},
      );

      emitFrom('click', 'save');

      expect(events.map((event) => event.name)).toEqual(['onA', 'onBB']);
      // The calculated widget holds only the handler of the state that is declared later.
      // An event is still sent for every active state that has a handler.
      const calculated = calculatedOf(context.store.getState(), 'save')
        .current as ActionWidget<string>;
      expect(calculated.on?.click).toBe('onBB');
    });

    it('follows the order of the declared states, not the length of their names', () => {
      const { events, emitFrom } = createForm(makeStatesFormDef({ bb: 'true', a: 'true' }), {});

      emitFrom('click', 'save');

      expect(events.map((event) => event.name)).toEqual(['onBB', 'onA']);
    });

    it('sends only the handlers of the states that are active', () => {
      const { events, emitFrom } = createForm(makeStatesFormDef({ a: 'true', bb: 'false' }), {});

      emitFrom('click', 'save');

      expect(events.map((event) => event.name)).toEqual(['onA']);
    });

    it('sends the base handler when no active state has a handler for the event', () => {
      const { events, emitFrom } = createForm(makeStatesFormDef({ other: 'true' }), {});

      emitFrom('click', 'save');

      expect(events.map((event) => event.name)).toEqual(['base']);
    });

    it('sends the base handler when no state is active', () => {
      const { events, emitFrom } = createForm(makeStatesFormDef({ a: 'false' }), {});

      emitFrom('click', 'save');

      expect(events.map((event) => event.name)).toEqual(['base']);
    });

    it('sends no event for an event type the widget has no handler for', () => {
      const { events, emitFrom } = createForm(makeStatesFormDef({ a: 'true' }), {});

      emitFrom('blur', 'save');

      expect(events).toEqual([]);
      // The same widget sends an event for a handler it has.
      emitFrom('click', 'save');
      expect(events).toHaveLength(1);
    });
  });

  describe('validation actions', () => {
    const formDef = {
      form: [
        {
          uid: 'name',
          kind: 'input',
          type: 'textinput',
          path: 'profile.name',
          on: {
            change: 'nameChanged',
            blur: 'nameBlurred',
            filter: 'nameFiltered',
            load: 'loaded',
          },
        },
        { uid: 'noHandlers', kind: 'input', type: 'textinput', path: 'nickname' },
        {
          uid: 'send',
          kind: 'action',
          type: 'button',
          actionType: 'submit',
          on: { click: 'sendClicked' },
        },
        {
          uid: 'cancel',
          kind: 'action',
          type: 'button',
          actionType: 'button',
          on: { click: 'cancelClicked' },
        },
        {
          uid: 'group',
          kind: 'layout',
          type: 'grid',
          on: { change: 'groupChanged' },
          children: [{ uid: 'inGroup', kind: 'input', type: 'textinput', path: 'inGroup' }],
        },
      ],
    };

    it('validates the input on change, with the reason and the path of the widget', () => {
      const { events, actions, emitFrom } = createForm(formDef, {});

      emitFrom('change', 'name');

      expect(events.map((event) => event.name)).toEqual(['nameChanged']);
      expect(actions).toEqual([
        {
          type: 'ATTEMPT_VALIDATION',
          payload: { reason: 'change', path: 'profile.name', uid: 'name' },
        },
      ]);
    });

    it('validates the input on change when the input has no change handler', () => {
      const { events, actions, emitFrom } = createForm(formDef, {});

      emitFrom('change', 'noHandlers');

      expect(events).toEqual([]);
      expect(actions).toEqual([
        {
          type: 'ATTEMPT_VALIDATION',
          payload: { reason: 'change', path: 'nickname', uid: 'noHandlers' },
        },
      ]);
    });

    it('validates the whole form once for a click of a submit button and the submit that follows', () => {
      const { context, events, actions, emitFrom } = createForm(formDef, {});

      // The click only sends its event. The form submit that follows a click validates.
      emitFrom('click', 'send');

      expect(events.map((event) => event.name)).toEqual(['sendClicked']);
      expect(actions).toEqual([]);

      context.emitSubmitEvent();

      expect(actions).toEqual([{ type: 'VALIDATE_ALL' }]);
    });

    it('does not validate on a click of a button that is not a submit button', () => {
      const { events, actions, emitFrom } = createForm(formDef, {});

      emitFrom('click', 'cancel');

      expect(events.map((event) => event.name)).toEqual(['cancelClicked']);
      expect(actions).toEqual([]);
    });

    it('does not validate on a change of a layout', () => {
      const { events, actions, emitFrom } = createForm(formDef, {});

      emitFrom('change', 'group');

      expect(events.map((event) => event.name)).toEqual(['groupChanged']);
      expect(actions).toEqual([]);
    });

    it.each(['blur', 'filter', 'load'] as const)('does not validate on %s of an input', (type) => {
      const { events, actions, emitFrom } = createForm(formDef, {});

      emitFrom(type, 'name', type === 'filter' ? 'Ad' : undefined);

      expect(events).toHaveLength(1);
      expect(actions).toEqual([]);
    });

    it('sends the filter text as the detail of the event', () => {
      const { events, emitFrom } = createForm(formDef, {});

      emitFrom('filter', 'name', 'Ad');

      expect(events[0].name).toBe('nameFiltered');
      expect(events[0].detail).toBe('Ad');
    });
  });

  describe('event data and callback', () => {
    const formDef = {
      states: { vip: '$form.vip === true' },
      form: [
        { uid: 'name', kind: 'input', type: 'textinput', path: 'name', on: { change: 'changed' } },
        {
          uid: 'secret',
          kind: 'input',
          type: 'textinput',
          path: 'secret',
          include: { in: ['vip'] },
        },
      ],
    };

    it('removes the value of a hidden input from the data of the event', () => {
      const { events, emitFrom } = createForm(formDef, { vip: false, name: 'Ada', secret: 'x' });

      emitFrom('change', 'name');

      expect(events[0].data).toEqual({ vip: false, name: 'Ada' });
    });

    it('keeps the value of an input that is visible in the data of the event', () => {
      const { events, emitFrom } = createForm(formDef, { vip: true, name: 'Ada', secret: 'x' });

      emitFrom('change', 'name');

      expect(events[0].data).toEqual({ vip: true, name: 'Ada', secret: 'x' });
    });

    it('sends an undefined detail when the caller gives none', () => {
      const { events, emitFrom } = createForm(formDef, {});

      emitFrom('change', 'name');

      expect(events[0].detail).toBeUndefined();
    });

    it('dispatches a widget prop override from the callback', () => {
      const { context, events, emitFrom } = createForm(formDef, {});
      emitFrom('change', 'name');

      events[0].callback({
        type: 'OVERRIDE_WIDGET_PROP',
        payload: { uid: 'name', prop: 'placeholder', value: 'Your name' },
      });

      const state = context.store.getState();
      expect(state.widgetPropOverrides['name']).toEqual({ placeholder: 'Your name' });
      const calculated = calculatedOf(state, 'name').current as InputWidget<any, string>;
      expect(calculated.props?.['placeholder']).toBe('Your name');
    });

    it('dispatches validation issues from the callback', () => {
      const { context, events, emitFrom } = createForm(formDef, {});
      emitFrom('change', 'name');

      events[0].callback({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: 'name', issues: ['taken'] },
      });

      expect(context.store.getState().injectedValidations['name']).toEqual(['taken']);
    });
  });

  describe('a display widget', () => {
    const customerList = (on?: Record<string, string>, extra: Record<string, unknown> = {}) => ({
      uid: 'list',
      kind: 'display',
      type: 'customer-list',
      ...(on === undefined ? {} : { on }),
      ...extra,
    });
    const vipStates = { vip: '$form.vip === true' };

    it('sends the click name of a display with the detail, the widget and the data', () => {
      const { events, actions, emitFrom } = createForm(
        { form: [customerList({ click: 'rowClicked' })] },
        { name: 'Ada', other: 1 },
      );

      emitFrom('click', 'list', { key: '42' });

      expect(events).toHaveLength(1);
      expect(events[0]).toEqual({
        name: 'rowClicked',
        data: { name: 'Ada', other: 1 },
        detail: { key: '42' },
        widget: { uid: 'list', type: 'customer-list' },
        callback: expect.any(Function),
      });
      expect(events[0]).not.toHaveProperty('row');
      expect(events[0].widget).not.toHaveProperty('path');
      expect(actions).toEqual([]);
    });

    it('names a display of a repeater row by the uid of the row, and adds the row', () => {
      const { events, emitFrom } = createForm(
        makeUsersFormDef([
          { uid: 'userBadge', kind: 'display', type: 'badge', on: { click: 'badgeClicked' } },
        ]),
        threeUsers(),
      );

      emitFrom('click', 'userBadge[1]');

      expect(events.map((event) => event.name)).toEqual(['badgeClicked']);
      expect(events[0].widget).toEqual({ uid: 'userBadge[1]', type: 'badge' });
      expect(events[0].widget).not.toHaveProperty('path');
      expect(events[0].row).toEqual({ index: 1, indexes: [1], path: 'users.1' });
    });

    it('adds the innermost row and every index of a display in a nested repeater', () => {
      const { events, emitFrom } = createForm(
        makeTeamsFormDef([
          { uid: 'devBadge', kind: 'display', type: 'badge', on: { click: 'devBadgeClicked' } },
        ]),
        threeTeams(),
      );

      emitFrom('click', 'devBadge[2][1]');

      expect(events[0].name).toBe('devBadgeClicked');
      expect(events[0].widget).toEqual({ uid: 'devBadge[2][1]', type: 'badge' });
      expect(events[0].row).toEqual({ index: 1, indexes: [2, 1], path: 'teams.2.devs.1' });
    });

    it('sends the click name of the active state of a display, with the detail', () => {
      const { events, emitFrom } = createForm(
        {
          states: vipStates,
          form: [customerList({ click: 'openCustomer', 'click.vip': 'openVipCustomer' })],
        },
        { vip: true },
      );

      emitFrom('click', 'list', { key: '42', index: 1 });

      expect(events.map((event) => event.name)).toEqual(['openVipCustomer']);
      expect(events[0].detail).toEqual({ key: '42', index: 1 });
    });

    it('sends the base click name of a display while the state is not active', () => {
      const { events, emitFrom } = createForm(
        {
          states: vipStates,
          form: [customerList({ click: 'openCustomer', 'click.vip': 'openVipCustomer' })],
        },
        { vip: false },
      );

      emitFrom('click', 'list');

      expect(events.map((event) => event.name)).toEqual(['openCustomer']);
    });

    it('sends one click event of a display for each active state that has a name, in the order of the declared states', () => {
      const { events, emitFrom } = createForm(
        {
          states: { bb: 'true', a: 'true' },
          form: [customerList({ click: 'base', 'click.a': 'onA', 'click.bb': 'onBB' })],
        },
        {},
      );

      emitFrom('click', 'list');

      expect(events.map((event) => event.name)).toEqual(['onBB', 'onA']);
    });

    it('sends no event for a display that has only the click name of a state that is not active', () => {
      const { events, actions, emitFrom } = createForm(
        { states: vipStates, form: [customerList({ 'click.vip': 'openVipCustomer' })] },
        { vip: false },
      );

      emitFrom('click', 'list', { key: '42' });

      expect(events).toEqual([]);
      expect(actions).toEqual([]);
    });

    it.each<{ name: string; on?: Record<string, string> }>([
      { name: 'with no on', on: undefined },
      { name: 'with an empty on', on: {} },
      { name: 'with only another event name in on', on: { load: 'listLoaded' } },
    ])('sends no event for a click of a display $name', ({ on }) => {
      const { events, actions, emitFrom } = createForm({ form: [customerList(on)] }, {});

      emitFrom('click', 'list', { key: '42' });

      expect(events).toEqual([]);
      expect(actions).toEqual([]);
    });

    // The input is required and empty, and the form is eager: a validation would mark it.
    const formWithEveryName = {
      states: { vip: 'true' },
      form: [
        {
          uid: 'email',
          kind: 'input',
          type: 'textinput',
          path: 'email',
          validator: { required: true },
        },
        customerList({
          load: 'listLoaded',
          click: 'openCustomer',
          change: 'listChanged',
          'change.vip': 'listChangedVip',
          filter: 'listFiltered',
          blur: 'listBlurred',
        }),
        { uid: 'plain', kind: 'display', type: 'customer-list' },
      ],
    };

    it.each(['load', 'change', 'filter', 'blur'] as const)(
      'sends no event for %s of a display, also with that name in its definition',
      (eventType) => {
        const { events, emitFrom } = createForm(formWithEveryName, {}, requiredValidators);

        emitFrom(eventType, 'list');

        expect(events).toEqual([]);
      },
    );

    it.each(
      (['load', 'click', 'change', 'filter', 'blur'] as const).flatMap((eventType) =>
        ['list', 'plain'].map((uid) => ({ eventType, uid })),
      ),
    )('dispatches no action for $eventType of the display $uid', ({ eventType, uid }) => {
      const { context, actions, emitFrom } = createForm(formWithEveryName, {}, requiredValidators);
      const stateBefore = context.store.getState();

      emitFrom(eventType, uid);

      expect(actions).toEqual([]);
      const stateIsTheSameObject = context.store.getState() === stateBefore;
      expect(stateIsTheSameObject).toBe(true);
    });

    it('removes the value of a hidden input from the data of a display event', () => {
      const { events, emitFrom } = createForm(
        {
          states: vipStates,
          form: [
            { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
            {
              uid: 'secret',
              kind: 'input',
              type: 'textinput',
              path: 'secret',
              include: { in: ['vip'] },
            },
            customerList({ click: 'rowClicked' }),
          ],
        },
        { vip: false, name: 'Ada', secret: 'x' },
      );

      emitFrom('click', 'list');

      expect(events[0].data).toEqual({ vip: false, name: 'Ada' });
    });

    it('sends an undefined detail when the caller of a display click gives none', () => {
      const { events, emitFrom } = createForm(
        { form: [customerList({ click: 'rowClicked' })] },
        {},
      );

      emitFrom('click', 'list');

      expect('detail' in events[0]).toBe(true);
      expect(events[0].detail).toBeUndefined();
    });

    it('dispatches a widget prop override from the callback of a display event', () => {
      const { context, events, emitFrom } = createForm(
        { form: [customerList({ click: 'rowClicked' })] },
        {},
      );
      emitFrom('click', 'list');

      events[0].callback({
        type: 'OVERRIDE_WIDGET_PROP',
        payload: { uid: 'list', prop: 'caption', value: 'Customers' },
      });

      expect(context.store.getState().widgetPropOverrides['list']).toEqual({
        caption: 'Customers',
      });
    });

    it('sends the click of a display that a state hides', () => {
      const { context, events, emitFrom } = createForm(
        {
          states: vipStates,
          form: [customerList({ click: 'rowClicked' }, { include: { in: ['vip'] } })],
        },
        { vip: false },
      );
      expect(flagsOf(context.store.getState(), 'list')?.hidden).toBe(true);

      emitFrom('click', 'list', { key: '42' });

      expect(events.map((event) => event.name)).toEqual(['rowClicked']);
      expect(events[0].detail).toEqual({ key: '42' });
      expect(events[0].widget).toEqual({ uid: 'list', type: 'customer-list' });
    });
  });
});

describe('FormContext.emitSubmitEvent', () => {
  it('blocks submission from a definition with a duplicate uid', () => {
    const { context } = createForm({ form: [button('same', {}), button('same', {})] }, {});
    const send = vi.fn();
    context.submit$.subscribe(send);
    context.emitSubmitEvent();
    expect(context.store.getState().formHealth).toMatchObject({ code: 21 });
    expect(context.store.getState().isFormValid).toBe(false);
    expect(send).not.toHaveBeenCalled();
    context.store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth: { status: 'ok' } } });
    context.emitSubmitEvent();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'rejects an overlapping row uid and recovers with a valid replacement (host clears health: %s)',
    (clearHealth) => {
      const good = makeUsersFormDef();
      const { context } = createForm(good, { users: [] });
      const before = context.store.getState();
      const send = vi.fn();
      context.submit$.subscribe(send);
      const replacement = makeUsersFormDef([button('a-b', {})]);
      context.store.dispatch({
        type: 'REPLACE_DEFINITION',
        payload: {
          formDef: { form: [{ kind: 'input', type: 'b[0]', path: 'a' }, ...replacement.form] },
        },
      });
      expect(context.store.getState().formHealth).toMatchObject({ code: 21 });
      expect(context.store.getState().instances).toBe(before.instances);
      expect(context.store.getState().isFormValid).toBe(false);
      context.emitSubmitEvent();
      expect(send).not.toHaveBeenCalled();
      if (clearHealth) {
        context.store.dispatch({
          type: 'SET_FORM_HEALTH',
          payload: { formHealth: { status: 'ok' } },
        });
      }
      context.store.dispatch({ type: 'REPLACE_DEFINITION', payload: { formDef: good } });
      expect(context.store.getState().isFormValid).toBe(true);
      context.emitSubmitEvent();
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  describe('a form that stopped', () => {
    const nameForm = {
      form: [{ uid: 'name', kind: 'input', type: 'textinput', path: 'name' }],
    };

    const setHealth = (
      context: FormContext<unknown>,
      formHealth: State['formHealth'] = { status: 'ok' },
    ) => {
      context.store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });
    };

    const countSubmits = (context: FormContext<unknown>) => {
      const send = vi.fn();
      context.submit$.subscribe(send);
      return send;
    };

    it.each([
      ['a widget that could not be loaded', 30],
      ['an error that the host set', 10_001],
    ])('sends no submit event after %s, and sends one when the health is ok again', (_, code) => {
      const { context } = createForm(nameForm, { name: 'Ada' });
      const send = countSubmits(context);
      setHealth(context, { status: 'errored', code, message: 'stopped' });

      context.emitSubmitEvent();

      // Only the health stops the submit: every input is valid.
      expect(context.store.getState().isFormValid).toBe(true);
      expect(send).not.toHaveBeenCalled();

      setHealth(context);
      context.emitSubmitEvent();

      expect(send).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['is not JSON', '{ "form": ['],
      ['has no form', {}],
      ['has its form in a second form key', { form: { form: [] } }],
    ])(
      'sends no submit event for a definition that %s, also after the host sets the health to ok',
      (_, formDef) => {
        const { context } = createForm(nameForm, { name: 'Ada' });
        const send = countSubmits(context);
        context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
        context.store.dispatch({ type: 'SET_DATA', payload: { data: { name: 'Ada' } } });

        context.emitSubmitEvent();

        expect(context.store.getState().formHealth.status).toBe('errored');
        expect(send).not.toHaveBeenCalled();

        setHealth(context);
        context.emitSubmitEvent();

        expect(context.store.getState().formHealth).toEqual({ status: 'ok' });
        expect(send).not.toHaveBeenCalled();
      },
    );

    it('sends no submit event after a replacement that is refused, and sends one for the definition that the form kept when the host sets the health to ok', () => {
      const { context } = createForm(nameForm, { name: 'Ada' });
      const send = countSubmits(context);
      context.store.dispatch({ type: 'REPLACE_DEFINITION', payload: { formDef: {} } });

      context.emitSubmitEvent();

      expect(context.store.getState().formHealth.status).toBe('errored');
      expect(send).not.toHaveBeenCalled();

      setHealth(context);
      context.emitSubmitEvent();

      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0].data).toEqual({ name: 'Ada' });
    });

    it('sends a submit event for a definition with no widget', () => {
      const { context } = createForm({ form: [] }, { name: 'Ada' });
      const send = countSubmits(context);

      context.emitSubmitEvent();

      expect(send).toHaveBeenCalledTimes(1);
    });
  });

  it('should not add a widget or a row key to the submit event', () => {
    const { context } = createForm(makeUsersFormDef(), threeUsers());
    const submitEvents: FormSubmitEvent[] = [];
    context.submit$.subscribe((event) => submitEvents.push(event));

    context.emitSubmitEvent();

    expect(submitEvents).toHaveLength(1);
    expect(submitEvents[0]).not.toHaveProperty('widget');
    expect(submitEvents[0]).not.toHaveProperty('row');
  });

  describe('data and validity', () => {
    const formDef = {
      states: { vip: '$form.vip === true' },
      form: [
        {
          uid: 'name',
          kind: 'input',
          type: 'textinput',
          path: 'name',
          validator: { required: true },
        },
        {
          uid: 'secret',
          kind: 'input',
          type: 'textinput',
          path: 'secret',
          include: { in: ['vip'] },
        },
      ],
    };

    const collectSubmits = (context: FormContext<unknown>) => {
      const submitEvents: FormSubmitEvent[] = [];
      context.submit$.subscribe((event) => submitEvents.push(event));
      return submitEvents;
    };

    it('sends no submit event while the form is invalid, and sends one when it is valid', () => {
      const { context } = createForm(formDef, { vip: false }, requiredValidators);
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      expect(submitEvents).toEqual([]);
      expect(context.store.getState().isFormValid).toBe(false);

      context.store.dispatch({ type: 'SET_DATA', payload: { data: { vip: false, name: 'Ada' } } });
      context.emitSubmitEvent();

      expect(submitEvents).toHaveLength(1);
    });

    it('sends no submit event when a validator throws, and sends one when the validators work', () => {
      const failingValidators: ValidatorFn<{ required?: boolean }> = () => {
        throw new Error('Unknown custom rule');
      };
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { context: failingContext } = createForm(formDef, { name: 'Ada' }, failingValidators);
      const failingSubmits = collectSubmits(failingContext);

      expect(() => failingContext.emitSubmitEvent()).not.toThrow();
      consoleError.mockRestore();

      // The input whose validator threw is not valid, and the health of the form stays ok.
      expect(failingSubmits).toEqual([]);
      const failedState = failingContext.store.getState();
      expect(failedState.formHealth).toEqual({ status: 'ok' });
      expect(failedState.instances.errors).toMatchObject({
        name: { code: 60, field: 'validator' },
      });

      const { context } = createForm(formDef, { name: 'Ada' }, requiredValidators);
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      expect(submitEvents).toHaveLength(1);
    });

    it('sends no submit event while an input has an error and no computed values, and sends one when it is computed', () => {
      const formWithRule = {
        form: [
          {
            uid: 'amount',
            kind: 'input',
            type: 'textinput',
            path: 'amount',
            disabled: { when: '$form.rules.locked' },
          },
        ],
      };
      // The data has no `rules`, so the condition throws and the input was never computed.
      const { context } = createForm(formWithRule, { amount: 5 }, requiredValidators);
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      const blocked = context.store.getState();
      expect(submitEvents).toEqual([]);
      expect(blocked.formHealth).toEqual({ status: 'ok' });
      expect(blocked.isFormValid).toBe(false);
      expect(blocked.instances.errors).toMatchObject({
        amount: { code: 11, field: 'disabled.when', hasGoodUpdate: false },
      });

      context.store.dispatch({
        type: 'SET_DATA',
        payload: { data: { amount: 5, rules: { locked: false } } },
      });
      context.emitSubmitEvent();

      expect(context.store.getState().instances.errors).toEqual({});
      expect(submitEvents).toHaveLength(1);
      expect(submitEvents[0].data).toEqual({ amount: 5, rules: { locked: false } });
    });

    it('keeps a submit button with a $formIsInvalid condition enabled while an input has an error and no computed values, and sends no submit event', () => {
      const formWithButton = {
        form: [
          {
            uid: 'amount',
            kind: 'input',
            type: 'textinput',
            path: 'amount',
            disabled: { when: '$form.rules.locked' },
            validator: { required: true },
          },
          {
            uid: 'send',
            kind: 'action',
            type: 'button',
            actionType: 'submit',
            disabled: { when: '$formIsInvalid' },
          },
        ],
      };
      const { context } = createForm(formWithButton, {}, requiredValidators);
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      const state = context.store.getState();
      // `$formIsInvalid` reads the validation messages, and such an input has none.
      expect(state.isFormValid).toBe(false);
      expect(instancesByUid(state.instances).get('send')?.flags).toEqual({ disabled: false });
      expect(submitEvents).toEqual([]);
    });

    it('sends a submit event while a display widget has an error and no computed values', () => {
      const formWithHeading = {
        form: [
          {
            uid: 'title',
            kind: 'display',
            type: 'heading',
            props: { text: 'Hello {{ $form.user.name }}' },
          },
          { uid: 'amount', kind: 'input', type: 'textinput', path: 'amount' },
        ],
      };
      const { context } = createForm(formWithHeading, { amount: 5 }, requiredValidators);
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      expect(context.store.getState().instances.errors).toMatchObject({
        title: { code: 40, field: 'props.text', hasGoodUpdate: false },
      });
      expect(submitEvents).toHaveLength(1);
      expect(submitEvents[0].data).toEqual({ amount: 5 });
    });

    it('removes the value of a hidden input from the submitted data', () => {
      const { context } = createForm(
        formDef,
        { vip: false, name: 'Ada', secret: 'x' },
        requiredValidators,
      );
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      expect(submitEvents[0].data).toEqual({ vip: false, name: 'Ada' });
    });

    it('keeps the value of a visible input in the submitted data', () => {
      const { context } = createForm(
        formDef,
        { vip: true, name: 'Ada', secret: 'x' },
        requiredValidators,
      );
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      expect(submitEvents[0].data).toEqual({ vip: true, name: 'Ada', secret: 'x' });
    });

    it('keeps a Date value that no input shows in the submitted data', () => {
      const createdAt = new Date('2026-01-01');
      const { context } = createForm(
        formDef,
        { vip: false, name: 'Ada', createdAt },
        requiredValidators,
      );
      const submitEvents = collectSubmits(context);

      context.emitSubmitEvent();

      expect(submitEvents[0].data['createdAt']).toBeInstanceOf(Date);
      expect(submitEvents[0].data['createdAt'].getTime()).toBe(createdAt.getTime());
    });

    it('dispatches validation issues from the callback of the submit event', () => {
      const { context } = createForm(formDef, { vip: false, name: 'Ada' }, requiredValidators);
      const submitEvents = collectSubmits(context);
      context.emitSubmitEvent();

      submitEvents[0].callback({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: 'name', issues: ['taken'] },
      });

      expect(context.store.getState().injectedValidations['name']).toEqual(['taken']);
    });
  });
});

describe('FormContext.getData', () => {
  const formDef = {
    states: { vip: '$form.vip === true' },
    form: [
      { uid: 'name', kind: 'input', type: 'textinput', path: 'name', on: { change: 'changed' } },
      { uid: 'secret', kind: 'input', type: 'textinput', path: 'secret', include: { in: ['vip'] } },
    ],
  };

  it('returns the data of an event sent at the same moment', () => {
    const { context, events, emitFrom } = createForm(formDef, {
      vip: false,
      name: 'Ada',
      secret: 'x',
    });

    emitFrom('change', 'name');

    expect(context.getData()).toEqual({ vip: false, name: 'Ada' });
    expect(context.getData()).toEqual(events[0].data);
  });

  it('returns the data after a setData', () => {
    const { context } = createForm(formDef, { name: 'Ada' });

    context.store.dispatch({ type: 'SET_DATA', payload: { data: { vip: true, secret: 'y' } } });

    expect(context.getData()).toEqual({ vip: true, secret: 'y' });
  });

  it('returns a copy that the caller can change without changing the form', () => {
    const { context } = createForm(formDef, { name: 'Ada', tags: ['a'] });

    const data = context.getData();
    data['name'] = 'Linus';
    data['tags'].push('b');

    expect(context.getData()).toEqual({ name: 'Ada', tags: ['a'] });
  });
});

describe('FormContext.initialize', () => {
  const formDef = {
    form: [
      {
        uid: 'title',
        kind: 'display',
        type: 'heading',
        include: { when: "$form.name.startsWith('A')" },
      },
    ],
  };

  const stateWithPolicy = (expressionPolicy?: 'warn' | 'strict') => {
    const context = new FormContext<unknown>();
    context.initialize({}, [], acceptEveryValue, 'eager', {}, undefined, {}, {}, expressionPolicy);
    context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
    context.store.dispatch({ type: 'SET_DATA', payload: { data: { name: 'Ada' } } });
    return context.store.getState();
  };

  it.each([undefined, 'warn' as const])(
    'runs a method outside the allowed list with the %s expression policy',
    (expressionPolicy) => {
      const state = stateWithPolicy(expressionPolicy);

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(flagsOf(state, 'title')).toEqual({ hidden: false });
    },
  );

  it('fails a method outside the allowed list with the strict expression policy', () => {
    const state = stateWithPolicy('strict');

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(state.instances.errors).toEqual({
      title: expect.objectContaining({ code: 50, field: 'include.when', hasGoodUpdate: false }),
    });
  });

  describe('metaScopeRoots', () => {
    /** Starts a form with one heading and the meta `{ user: { name: 'Ada' } }`. */
    const stateWithHeading = (
      text: string,
      initialize: (context: FormContext<unknown>) => void,
    ) => {
      const context = new FormContext<unknown>();
      initialize(context);
      context.store.dispatch({
        type: 'INITIALIZE',
        payload: {
          formName: 'test',
          formDef: { form: [{ uid: 'title', kind: 'display', type: 'heading', props: { text } }] },
        },
      });
      context.store.dispatch({ type: 'SET_META', payload: { meta: { user: { name: 'Ada' } } } });
      context.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
      return context.store.getState();
    };

    it('reads the names of metaScopeRoots', () => {
      const state = stateWithHeading('Hi {{ $user.name }}', (context) => {
        context.initialize({}, [], acceptEveryValue, 'eager', {}, undefined, {}, {}, 'warn', [
          'user',
        ]);
      });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(calculatedOf(state, 'title').current.props?.['text']).toBe('Hi Ada');
    });

    it('does not throw for a list that is not valid', () => {
      const initializeWithScopeValueName = (context: FormContext<unknown>): void => {
        context.initialize({}, [], acceptEveryValue, 'eager', {}, undefined, {}, {}, 'warn', [
          'fn',
        ]);
      };

      expect(() => initializeWithScopeValueName(new FormContext<unknown>())).not.toThrow();

      const state = stateWithHeading('Hi {{ $user.name }}', initializeWithScopeValueName);

      expect(state.formHealth.status).toBe('errored');
      if (state.formHealth.status === 'errored') {
        expect(state.formHealth.code).toBe(24);
      }
    });

    it('does not throw for a list whose read throws', () => {
      // A revoked Proxy throws at each read.
      const { proxy: revokedList, revoke } = Proxy.revocable(['user'], {});
      revoke();
      const initializeWithRevokedList = (context: FormContext<unknown>): void => {
        context.initialize(
          {},
          [],
          acceptEveryValue,
          'eager',
          {},
          undefined,
          {},
          {},
          'warn',
          revokedList,
        );
      };

      expect(() => initializeWithRevokedList(new FormContext<unknown>())).not.toThrow();

      const state = stateWithHeading('Hi {{ $user.name }}', initializeWithRevokedList);

      expect(state.formHealth.status).toBe('errored');
      if (state.formHealth.status === 'errored') {
        expect(state.formHealth.code).toBe(24);
        expect(state.formHealth.message).toContain('metaScopeRoots cannot be read: ');
      }
    });

    it('gives a form without the last argument no configured name', () => {
      const state = stateWithHeading('Hi {{ $user?.name }}', (context) => {
        context.initialize({}, [], acceptEveryValue, 'eager', {}, undefined, {}, {}, 'warn');
      });

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(calculatedOf(state, 'title').current.props?.['text']).toBe('Hi ');
    });
  });

  describe('defaults', () => {
    it('uses a translator that returns the translation key', () => {
      const context = new FormContext<unknown>();
      context.initialize({}, [], acceptEveryValue, 'eager', {}, undefined, {});

      expect(context.localization.translate('some.key')).toBe('some.key');
    });

    it('uses no host functions when none are given', () => {
      const context = new FormContext<unknown>();
      context.initialize({}, [], acceptEveryValue, 'eager', {}, undefined, {});
      context.store.dispatch({
        type: 'INITIALIZE',
        payload: {
          formName: 'test',
          formDef: { states: { adult: '$fn.isAdult($form.age)', always: 'true' }, form: [] },
        },
      });
      context.store.dispatch({ type: 'SET_DATA', payload: { data: { age: 30 } } });

      const state = context.store.getState();

      expect(state.currentStates).toEqual(['always']);
      expect(state.formHealth).toEqual({ status: 'ok' });
    });

    it('calls the host functions that are given', () => {
      const context = new FormContext<unknown>();
      context.initialize(
        {},
        [],
        acceptEveryValue,
        'eager',
        {},
        undefined,
        {},
        { isAdult: (age: number) => age >= 18 },
      );
      context.store.dispatch({
        type: 'INITIALIZE',
        payload: {
          formName: 'test',
          formDef: { states: { adult: '$fn.isAdult($form.age)' }, form: [] },
        },
      });
      context.store.dispatch({ type: 'SET_DATA', payload: { data: { age: 30 } } });

      expect(context.store.getState().currentStates).toEqual(['adult']);
    });
  });
});

describe('FormContext.useStore', () => {
  const formDef = {
    form: [
      { uid: 'name', kind: 'input', type: 'textinput', path: 'name', on: { change: 'named' } },
    ],
  };

  it('shows the given store and sends it no action', () => {
    const started = createForm(formDef, { name: 'Ada' });
    const store = started.context.store;
    const stateBefore = store.getState();
    const context = new FormContext<unknown>();

    context.useStore(store, {});

    expect(context.store === store).toBe(true);
    expect(started.actions).toEqual([]);
    expect(store.getState() === stateBefore).toBe(true);
    expect(context.getData()).toEqual({ name: 'Ada' });
  });

  it('sends the events of its widgets with the data of the store, and not through another context of that store', () => {
    const started = createForm(formDef, { name: 'Ada' });
    const context = new FormContext<unknown>();
    context.useStore(started.context.store, {});
    const events: FormEvent[] = [];
    context.events$.subscribe((event) => events.push(event));

    context.emitEvent(
      'change',
      sourceOf(started.context.store.getState(), 'name') as EventWidget,
      'detail',
    );

    expect(events).toEqual([expect.objectContaining({ name: 'named', data: { name: 'Ada' } })]);
    expect(started.events).toEqual([]);
  });

  describe('and a callback that the host calls after the form shows another store', () => {
    /** The callback of a widget event, and the callback of a submit event. */
    const keepCallbacks = (context: FormContext<unknown>) => {
      const callbacks: FormEvent['callback'][] = [];
      context.events$.subscribe((event) => callbacks.push(event.callback));
      context.submit$.subscribe((event) => callbacks.push(event.callback));
      context.emitEvent('change', sourceOf(context.store.getState(), 'name') as EventWidget);
      context.emitSubmitEvent();
      return callbacks;
    };
    const injectIssue = (callback: FormEvent['callback'], issue: string) =>
      callback({ type: 'INJECT_VALIDATION_ISSUES', payload: { path: 'name', issues: [issue] } });
    const issuesOf = (store: FormContext<unknown>['store']) =>
      store.getState().injectedValidations['name'];
    const storeOf = (name: string) => createForm(formDef, { name }).context.store;

    it('acts on the started store of its event', () => {
      const context = new FormContext<unknown>();
      const [first, second] = [storeOf('Ada'), storeOf('Grace')];
      context.useStore(first, {});
      const [callbackOfEvent, callbackOfSubmit] = keepCallbacks(context);
      context.useStore(second, {});

      injectIssue(callbackOfEvent, 'from the event');
      expect(issuesOf(first)).toEqual(['from the event']);
      injectIssue(callbackOfSubmit, 'from the submit');
      expect(issuesOf(first)).toEqual(['from the submit']);
      expect(issuesOf(second)).toBeUndefined();
    });

    it('acts on the new store when the form created the store of its event', () => {
      const { context } = createForm(formDef, { name: 'Ada' });
      const [callbackOfEvent, callbackOfSubmit] = keepCallbacks(context);
      const second = storeOf('Grace');
      context.useStore(second, {});

      injectIssue(callbackOfEvent, 'from the event');
      expect(issuesOf(second)).toEqual(['from the event']);
      injectIssue(callbackOfSubmit, 'from the submit');
      expect(issuesOf(second)).toEqual(['from the submit']);
    });

    it('acts on the new store when the form had a started store only before its event', () => {
      const context = new FormContext<unknown>();
      const started = storeOf('Ada');
      context.useStore(started, {});
      context.initialize({}, [], acceptEveryValue, 'eager', {}, identityTranslator(), {});
      context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'own', formDef } });
      context.store.dispatch({ type: 'SET_DATA', payload: { data: { name: 'Grace' } } });
      const [callbackOfEvent, callbackOfSubmit] = keepCallbacks(context);

      injectIssue(callbackOfEvent, 'from the event');
      expect(issuesOf(context.store)).toEqual(['from the event']);
      injectIssue(callbackOfSubmit, 'from the submit');
      expect(issuesOf(context.store)).toEqual(['from the submit']);
      expect(issuesOf(started)).toBeUndefined();
    });
  });

  it('keeps the loaders, the item renderers, the translator and the dependencies', async () => {
    const { store } = createForm(formDef, {}).context;
    const context = new FormContext<unknown>();
    const languageBefore = store.getState().lang;
    const component = {};
    const itemRenderers = { option: () => null };
    const localization = { ...identityTranslator('ar') };
    const dependencies = { service: {} };

    context.useStore(
      store,
      { textinput: async () => component },
      itemRenderers as never,
      localization,
      dependencies,
    );

    expect(await context.widgetRegistry.loadWidget('textinput')).toBe(component);
    expect(context.itemRenderers).toBe(itemRenderers);
    expect(context.localization).toBe(localization);
    expect(context.dependencies).toBe(dependencies);
    // The translator does not change the language of the store.
    expect(store.getState().lang).toBe(languageBefore);
  });

  it('has no item renderer, no dependency and a translator that returns the key when only the store and the loaders are given', () => {
    const context = new FormContext<unknown>();

    context.useStore(createForm(formDef, {}).context.store, {});

    expect(context.itemRenderers).toEqual({});
    expect(context.dependencies).toEqual({});
    expect(context.localization.translate('some.key')).toBe('some.key');
  });
});

describe('FormContext.callFromWidget', () => {
  const formDef = {
    form: [
      { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
      { uid: 'save', kind: 'action', type: 'button', on: { click: 'saveClicked' } },
    ],
  };
  const form = { isConnected: true };
  const endOfScript = () => new Promise<void>((resolve) => queueMicrotask(resolve));

  /** A form that writes the calls of its widgets, its events and its submits into one list. */
  const createRecordedForm = (kind: 'a started store' | 'its own store') => {
    const calls: string[] = [];
    const own = createForm(formDef, { name: 'Ada' }).context;
    let context = own;
    if (kind === 'a started store') {
      context = new FormContext<unknown>();
      context.useStore(own.store, {});
    }
    context.events$.subscribe((event) => calls.push(event.name));
    context.submit$.subscribe(() => calls.push('submit'));
    return {
      context,
      calls,
      callFromWidget: (name: string) => context.callFromWidget(() => calls.push(name)),
      clickSave: () =>
        context.emitEvent('click', sourceOf(context.store.getState(), 'save') as EventWidget),
    };
  };

  it.each(['a started store', 'its own store'] as const)(
    'runs a call at once in a form with %s',
    (kind) => {
      const { calls, callFromWidget } = createRecordedForm(kind);

      callFromWidget('value');

      expect(calls).toEqual(['value']);
    },
  );

  it('runs the calls during a blur that a script causes after the script, in their order', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');

    context.inputEventStarts(form);
    callFromWidget('value');
    callFromWidget('blur');
    expect(calls).toEqual([]);
    await endOfScript();

    expect(calls).toEqual(['value', 'blur']);
    callFromWidget('next value');
    expect(calls).toEqual(['value', 'blur', 'next value']);
  });

  it('keeps the calls of two blurs of one script', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');

    context.inputEventStarts(form);
    callFromWidget('first blur');
    context.inputEventStarts(form);
    callFromWidget('second blur');
    await endOfScript();

    expect(calls).toEqual(['first blur', 'second blur']);
  });

  it('runs the calls of a blur that a waiting call causes', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');

    context.inputEventStarts(form);
    context.callFromWidget(() => {
      calls.push('first blur');
      context.inputEventStarts(form);
      callFromWidget('second blur');
    });
    await endOfScript();
    await endOfScript();

    expect(calls).toEqual(['first blur', 'second blur']);
  });

  it('drops the calls during a blur when the script takes the form out of the document', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');
    const removedForm = { isConnected: true };

    context.inputEventStarts(removedForm);
    callFromWidget('value');
    removedForm.isConnected = false;
    await endOfScript();
    expect(calls).toEqual([]);

    // The form is back, for example after `<KeepAlive>`.
    callFromWidget('next value');
    expect(calls).toEqual(['next value']);
  });

  it('drops the calls during a blur when the form is gone, also while its elements stay in the document', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');

    context.inputEventStarts(form);
    callFromWidget('value');
    context.isFormGone = true;
    await endOfScript();

    expect(calls).toEqual([]);
  });

  it('runs no call after the form is gone', () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');
    context.isFormGone = true;

    callFromWidget('value');

    expect(calls).toEqual([]);
  });

  it('runs the calls during a blur before a click and a submit of the same script', async () => {
    const { context, calls, callFromWidget, clickSave } = createRecordedForm('a started store');

    context.inputEventStarts(form);
    callFromWidget('blur before the click');
    clickSave();
    context.inputEventStarts(form);
    callFromWidget('blur before the submit');
    context.emitSubmitEvent();
    expect(calls).toEqual([
      'blur before the click',
      'saveClicked',
      'blur before the submit',
      'submit',
    ]);

    await endOfScript();
    expect(calls).toHaveLength(4);
  });

  it('runs the calls during a blur before it returns the data in the same script', () => {
    const { context } = createRecordedForm('a started store');

    context.inputEventStarts(form);
    context.callFromWidget(() =>
      context.store.dispatch({ type: 'SET_DATA', payload: { data: { name: 'Grace' } } }),
    );

    expect(context.getData()).toEqual({ name: 'Grace' });
  });

  it('drops the calls during a blur when the script takes the form out of the document and reads its data', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');
    const removedForm = { isConnected: true };

    context.inputEventStarts(removedForm);
    callFromWidget('value');
    removedForm.isConnected = false;

    expect(context.getData()).toEqual({ name: 'Ada' });
    await endOfScript();
    expect(calls).toEqual([]);
  });

  it('runs the calls after a call that throws, and reports the exception as a listener does', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');
    const reports: (() => void)[] = [];

    context.inputEventStarts(form);
    context.callFromWidget(() => {
      throw new Error('The middleware failed');
    });
    callFromWidget('blur');
    vi.stubGlobal('queueMicrotask', (report: () => void) => reports.push(report));
    context.runWaitingCalls();
    vi.unstubAllGlobals();

    expect(calls).toEqual(['blur']);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toThrow('The middleware failed');
  });

  it('keeps no call when the browser cannot queue a microtask', () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');
    vi.stubGlobal('queueMicrotask', undefined);
    expect(() => context.inputEventStarts(form)).toThrow();
    vi.unstubAllGlobals();

    callFromWidget('value');

    expect(calls).toEqual(['value']);
  });

  it('gives the calls that waited to runInZone, and nothing when no call waited', async () => {
    const { context, calls, callFromWidget } = createRecordedForm('a started store');
    context.runInZone = (runCalls) => {
      calls.push('start');
      runCalls();
      calls.push('end');
    };

    context.inputEventStarts(form);
    await endOfScript();
    expect(calls).toEqual([]);

    context.inputEventStarts(form);
    callFromWidget('value');
    await endOfScript();
    expect(calls).toEqual(['start', 'value', 'end']);
  });

  it('runs each call at once in a form with its own store, also during a blur and after the form is gone', () => {
    const { context, calls, callFromWidget } = createRecordedForm('its own store');
    const queueMicrotaskSpy = vi.spyOn(globalThis, 'queueMicrotask');

    context.inputEventStarts(form);
    callFromWidget('during a blur');
    context.isFormGone = true;
    callFromWidget('after the end');

    expect(calls).toEqual(['during a blur', 'after the end']);
    expect(queueMicrotaskSpy).not.toHaveBeenCalled();
    queueMicrotaskSpy.mockRestore();
  });
});
