import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from './form-validator';
import { createFormStore } from './form-store';
import { identityTranslator } from './i18n';
import { instancesByUid } from './instances/instances-by-uid';
import { type Action } from './store/actions';
import { type Middleware, type State } from './store/model';

/**
 * Runs the store without a framework.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/form-store.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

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

const makeFormDef = () => ({
  states: { adult: '$form.age >= 18' },
  form: [
    {
      uid: 'name',
      kind: 'input',
      type: 'textinput',
      path: 'name',
      validator: { required: true },
    },
    { uid: 'bio', kind: 'display', type: 'heading', include: { in: ['adult'] } },
    {
      uid: 'users',
      kind: 'input',
      type: 'repeater',
      path: 'users',
      props: {
        template: {
          uid: 'userRow',
          kind: 'layout',
          type: 'flex',
          children: [
            { uid: 'userName', kind: 'input', type: 'textinput', path: 'users.items.name' },
          ],
        },
      },
    },
  ],
});

const makeStore = (
  middlewares: Middleware<State, Action>[] = [],
  validateOn: Parameters<typeof createFormStore>[2] = 'eager',
  lang = 'en-US',
) => createFormStore(middlewares, requiredValidators, validateOn, identityTranslator(lang));

/** A store with a form, data and a full validation pass, so no record is empty. */
const makeReadyStore = (middlewares: Middleware<State, Action>[] = []) => {
  const store = makeStore(middlewares);
  store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef: makeFormDef() } });
  store.dispatch({
    type: 'SET_DATA',
    payload: { data: { name: 'Ada', age: 20, users: [{ name: 'Linus' }] } },
  });
  store.dispatch({ type: 'VALIDATE_ALL' });
  return store;
};

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe('createFormStore', () => {
  describe('metaScopeRoots', () => {
    const makeStoreWithNames = (metaScopeRoots: readonly string[]) =>
      createFormStore(
        [],
        requiredValidators,
        'eager',
        identityTranslator('en-US'),
        {},
        'warn',
        metaScopeRoots,
      );

    const initializeHeading = (store: ReturnType<typeof makeStoreWithNames>) => {
      store.dispatch({
        type: 'INITIALIZE',
        payload: {
          formName: 'test',
          formDef: {
            form: [
              {
                uid: 'title',
                kind: 'display',
                type: 'heading',
                props: { text: 'Hi {{ $user.name }}' },
              },
            ],
          },
        },
      });
    };

    it('reads the names of metaScopeRoots', () => {
      const store = makeStoreWithNames(['user']);
      initializeHeading(store);
      store.dispatch({ type: 'SET_META', payload: { meta: { user: { name: 'Ada' } } } });
      store.dispatch({ type: 'SET_DATA', payload: { data: {} } });

      const title = instancesByUid(store.getState().instances).get('title');

      expect(store.getState().formHealth).toEqual({ status: 'ok' });
      expect(title?.calculated?.current.props?.['text']).toBe('Hi Ada');
    });

    it('does not throw for a list that is not valid', () => {
      let store: ReturnType<typeof makeStoreWithNames> | undefined;

      expect(() => {
        store = makeStoreWithNames(['fn']);
      }).not.toThrow();

      if (store !== undefined) {
        initializeHeading(store);
      }
      const formHealth = store?.getState().formHealth;

      expect(formHealth?.status).toBe('errored');
      if (formHealth?.status === 'errored') {
        expect(formHealth.code).toBe(24);
      }
    });
  });

  it('starts with the language of the translator', () => {
    expect(makeStore([], 'eager', 'fr-FR').getState().lang).toBe('fr-FR');
  });

  describe('middlewares', () => {
    it('runs the first middleware outermost: a before, b before, b after, a after', () => {
      const calls: string[] = [];
      const named =
        (name: string): Middleware<State, Action> =>
        () =>
        (next) =>
        (action) => {
          calls.push(`${name}:before:${action.type}`);
          next(action);
          calls.push(`${name}:after:${action.type}`);
        };
      const store = makeStore([named('a'), named('b')]);

      store.dispatch({ type: 'SET_META', payload: { meta: {} } });

      expect(calls).toEqual([
        'a:before:SET_META',
        'b:before:SET_META',
        'b:after:SET_META',
        'a:after:SET_META',
      ]);
    });

    it('returns the reduced state from getState after next, and the old state before next', () => {
      const seen: { before?: unknown; after?: unknown } = {};
      const reader: Middleware<State, Action> = (api) => (next) => (action) => {
        seen.before = api.getState().meta;
        next(action);
        seen.after = api.getState().meta;
      };
      const store = makeStore([reader]);

      store.dispatch({ type: 'SET_META', payload: { meta: { mode: 'dev' } } });

      expect(seen.before).toEqual({});
      expect(seen.after).toEqual({ mode: 'dev' });
    });

    it('sends an action dispatched by a middleware through the whole chain', () => {
      const seenByFirst: string[] = [];
      const first: Middleware<State, Action> = () => (next) => (action) => {
        seenByFirst.push(action.type);
        next(action);
      };
      const second: Middleware<State, Action> = (api) => (next) => (action) => {
        next(action);
        if (action.type === 'SET_META') {
          api.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'fr-FR' } });
        }
      };
      const store = makeStore([first, second]);

      store.dispatch({ type: 'SET_META', payload: { meta: {} } });

      expect(seenByFirst).toEqual(['SET_META', 'SET_LANGUAGE']);
      expect(store.getState().lang).toBe('fr-FR');
    });
  });

  describe('state$', () => {
    it('emits the current state to a new subscriber, and one state per changing action', () => {
      const store = makeStore();
      const states: State[] = [];
      store.state$.subscribe((state) => states.push(state));
      expect(states).toHaveLength(1);

      store.dispatch({ type: 'SET_META', payload: { meta: { a: 1 } } });

      expect(states).toHaveLength(2);
      expect(states[1]).toBe(store.getState());
    });

    it('does not emit when the reducer returns the same state', () => {
      const store = makeStore([], 'blur');
      const states: State[] = [];
      store.state$.subscribe((state) => states.push(state));
      const before = store.getState();

      // The form validates on blur only, so a change is ignored.
      store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'change', path: 'name', uid: 'name' },
      });

      expect(store.getState()).toBe(before);
      expect(states).toHaveLength(1);

      store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'blur', path: 'name', uid: 'name' },
      });

      expect(states).toHaveLength(2);
    });
  });

  describe('which parts of the state an action replaces', () => {
    type StatePart =
      | 'data'
      | 'formDef'
      | 'instances'
      | 'currentStates'
      | 'validations'
      | 'touchedControls';

    const allParts: StatePart[] = [
      'data',
      'formDef',
      'instances',
      'currentStates',
      'validations',
      'touchedControls',
    ];

    // `kept` parts are the same object after the action. `replaced` parts are a new object. A part
    // in neither list is not checked, because a new object there is not required. The payloads
    // keep `age` at 20, so no condition gives a new result, and no prop of this form reads the
    // data, the meta or a translation: only the override changes the instances. The form has a
    // state, so each derive gives a new list of the active states.
    const rows: { name: string; action: Action; kept: StatePart[]; replaced: StatePart[] }[] = [
      {
        name: 'SET_DATA',
        action: {
          type: 'SET_DATA',
          payload: { data: { name: 'Grace', age: 20, users: [{ name: 'Linus' }] } },
        },
        kept: ['formDef', 'instances', 'validations', 'touchedControls'],
        replaced: ['data', 'currentStates'],
      },
      {
        name: 'SET_WIDGET_DATA',
        action: { type: 'SET_WIDGET_DATA', payload: { path: 'name', data: 'Grace' } },
        kept: ['formDef', 'instances', 'validations', 'touchedControls'],
        replaced: ['data', 'currentStates'],
      },
      {
        name: 'SET_META',
        action: { type: 'SET_META', payload: { meta: { mode: 'dev' } } },
        kept: ['data', 'formDef', 'instances', 'validations', 'touchedControls'],
        replaced: ['currentStates'],
      },
      {
        name: 'SET_LANGUAGE',
        action: { type: 'SET_LANGUAGE', payload: { lang: 'fr-FR' } },
        kept: allParts,
        replaced: [],
      },
      {
        name: 'OVERRIDE_WIDGET_PROP',
        action: {
          type: 'OVERRIDE_WIDGET_PROP',
          payload: { uid: 'name', prop: 'placeholder', value: 'Your name' },
        },
        kept: ['data', 'formDef', 'touchedControls'],
        replaced: ['instances', 'currentStates'],
      },
      {
        name: 'INJECT_VALIDATION_ISSUES',
        action: { type: 'INJECT_VALIDATION_ISSUES', payload: { path: 'name', issues: ['taken'] } },
        kept: ['data', 'formDef', 'instances', 'validations'],
        replaced: ['currentStates', 'touchedControls'],
      },
      {
        name: 'ATTEMPT_VALIDATION',
        action: {
          type: 'ATTEMPT_VALIDATION',
          payload: { reason: 'blur', path: 'name', uid: 'name' },
        },
        kept: ['data', 'formDef'],
        replaced: ['validations', 'touchedControls'],
      },
      {
        name: 'VALIDATE_ALL',
        action: { type: 'VALIDATE_ALL' },
        kept: ['data', 'formDef'],
        replaced: ['validations', 'touchedControls'],
      },
      {
        name: 'SET_FORM_HEALTH',
        action: { type: 'SET_FORM_HEALTH', payload: { formHealth: { status: 'ok' } } },
        kept: allParts,
        replaced: [],
      },
      {
        name: 'INITIALIZE',
        action: { type: 'INITIALIZE', payload: { formName: 'test', formDef: makeFormDef() } },
        kept: [],
        replaced: allParts,
      },
    ];

    it.each(rows)('$name', ({ action, kept, replaced }) => {
      let before: State | undefined;
      let after: State | undefined;
      const recorder: Middleware<State, Action> = (api) => (next) => (nextAction) => {
        if (nextAction === action) {
          before = api.getState();
        }
        next(nextAction);
        if (nextAction === action) {
          after = api.getState();
        }
      };
      const store = makeReadyStore([recorder]);

      store.dispatch(action);

      expect(before).toBeDefined();
      expect(after).toBeDefined();
      for (const part of kept) {
        expect(after?.[part], `${part} is kept`).toBe(before?.[part]);
      }
      for (const part of replaced) {
        expect(after?.[part], `${part} is replaced`).not.toBe(before?.[part]);
      }
    });
  });
});
