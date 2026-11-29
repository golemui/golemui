import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { innermostRowIndex } from '../instances/widget-instance';
import { type DotPath } from '../shared';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * The default values of inputs, checked through the reducer: each test sends `INITIALIZE` and
 * `SET_DATA`, and reads the data and the widget instances of the state that results.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.default-values.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** No test of this file needs a validation error, so the validator accepts every value. */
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

const init = (...widgets: Record<string, unknown>[]): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef: { form: widgets } },
});

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const inputChild = (uid: string, path: string, extra: Record<string, unknown> = {}) => ({
  kind: 'input',
  uid,
  type: 'text',
  path,
  props: {},
  ...extra,
});

const displayChild = (uid: string) => ({
  kind: 'display',
  uid,
  type: 'markdownText',
  props: {},
});

const repeater = (
  uid: string,
  path: string,
  children: unknown[],
  extra: Record<string, unknown> = {},
) => ({
  kind: 'input',
  uid,
  type: 'repeater',
  path,
  props: {
    template: {
      kind: 'layout',
      uid: `${uid}-template`,
      type: 'flex',
      children,
    },
  },
  ...extra,
});

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The widget of the definition that the instance of a uid was made from. */
const sourceOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.source as FormWidget<string>;

/** The item path and the index of the innermost row around an instance. */
type InnermostRow = { itemPath: DotPath; index: number };

/** The innermost row around the instance of a uid. `undefined` outside a repeater row. */
const innermostRowOf = (state: State, uid: string) => {
  const instance = instanceOf(state, uid);
  if (instance === undefined || instance.rowIndexes.length === 0) {
    return undefined as unknown as InnermostRow;
  }
  return { itemPath: instance.itemPath, index: innermostRowIndex(instance) } as InnermostRow;
};

/** The source of every instance, by uid. */
const sourcesByUid = (state: State) => {
  const sources: Record<string, FormWidget<string>> = {};
  for (const [uid, instance] of instancesByUid(state.instances)) {
    sources[uid] = instance.source;
  }
  return sources;
};

/** The computed widget of every instance that has one, by uid. */
const calculatedByUid = (state: State) => {
  const calculated: Record<string, DerivedWidget<FormWidget<string>>> = {};
  for (const [uid, instance] of instancesByUid(state.instances)) {
    if (instance.calculated !== undefined) {
      calculated[uid] = instance.calculated;
    }
  }
  return calculated;
};

/** The innermost row around every instance in a repeater row, by uid. */
const innermostRowsByUid = (state: State) => {
  const rows: Record<string, InnermostRow> = {};
  for (const [uid, instance] of instancesByUid(state.instances)) {
    if (instance.rowIndexes.length > 0) {
      rows[uid] = { itemPath: instance.itemPath as DotPath, index: innermostRowIndex(instance) };
    }
  }
  return rows;
};

describe('reducer: default values', () => {
  it('writes the default value of an input that has no value yet', () => {
    // `SET_DATA` copies only the root object, so the state shares `address` with this object.
    const data = { address: {} };

    const state = drive([
      init(
        inputChild('firstName', 'user.firstName', { defaultValue: 'Ada' }),
        inputChild('city', 'address.city', { defaultValue: 'London' }),
      ),
      setData(data),
    ]);

    expect(state.data).toEqual({ user: { firstName: 'Ada' }, address: { city: 'London' } });
    expect(data).toEqual({ address: {} });
  });

  it('keeps a value that is already in the data, including a cleared one', () => {
    const afterSetData = drive([
      init(
        inputChild('firstName', 'firstName', { defaultValue: 'Ada' }),
        inputChild('lastName', 'lastName', { defaultValue: 'Lovelace' }),
        inputChild('age', 'age', { defaultValue: 42 }),
      ),
      setData({ firstName: '', lastName: null, age: undefined }),
    ]);

    expect(afterSetData.data).toEqual({ firstName: '', lastName: null, age: undefined });
    expect('age' in afterSetData.data).toBe(true);

    // A derive that writes no default keeps the data object.
    const afterSecondDerive = reduce(afterSetData, { type: 'SET_META', payload: { meta: {} } });

    expect(afterSecondDerive.formHealth).toEqual({ status: 'ok' });
    expect(afterSecondDerive.data).toBe(afterSetData.data);
  });

  it('writes undefined at the path of an input without a default, creating its parents', () => {
    const state = drive([init(inputChild('firstName', 'user.profile.firstName')), setData({})]);

    expect(state.data).toEqual({ user: { profile: { firstName: undefined } } });
    expect(state.data['user'].profile).toHaveProperty('firstName');
  });

  it('ignores widgets that are not inputs', () => {
    const afterSetData = drive([init(displayChild('note')), setData({})]);

    expect(afterSetData.data).toEqual({});
    expect(Object.keys(afterSetData.data)).toEqual([]);

    const afterSecondDerive = reduce(afterSetData, { type: 'SET_META', payload: { meta: {} } });

    expect(afterSecondDerive.formHealth).toEqual({ status: 'ok' });
    expect(afterSecondDerive.data).toBe(afterSetData.data);
  });

  it('creates the rows of a repeater default and then fills the inputs of those rows', () => {
    const state = drive([
      init(
        repeater(
          'users',
          'users',
          [inputChild('name', 'users.items.name', { defaultValue: 'anon' })],
          {
            defaultValue: [{}, {}],
          },
        ),
      ),
      setData({}),
    ]);

    expect(state.data).toEqual({ users: [{ name: 'anon' }, { name: 'anon' }] });
    expect(sourceOf(state, 'name[0]')).toBeDefined();
    expect(state.resolvedSources['name[1]']).toBeDefined();
    expect(innermostRowOf(state, 'name[1]')).toEqual({ itemPath: 'users.1', index: 1 });
  });

  it('fills the inputs of rows that are already in the data', () => {
    const state = drive([
      init(
        repeater('users', 'users', [
          inputChild('name', 'users.items.name', { defaultValue: 'anon' }),
        ]),
      ),
      setData({ users: [{ name: 'Ada' }, {}] }),
    ]);

    expect(state.data).toEqual({ users: [{ name: 'Ada' }, { name: 'anon' }] });
  });

  it('resolves nested repeater defaults in one derive', () => {
    const devName = inputChild('devName', 'teams.items.devs.items.name', { defaultValue: 'dev' });
    const devs = repeater('devs', 'teams.items.devs', [devName], { defaultValue: [{}] });

    const state = drive([
      init(repeater('teams', 'teams', [devs], { defaultValue: [{}, {}] })),
      setData({}),
    ]);

    expect(state.data).toEqual({
      teams: [{ devs: [{ name: 'dev' }] }, { devs: [{ name: 'dev' }] }],
    });
    expect(state.resolvedSources['devName[1][0]']).toBeDefined();
    expect(innermostRowOf(state, 'devName[1][0]')).toEqual({
      itemPath: 'teams.1.devs.0',
      index: 0,
    });
  });

  it('clones the default value so the widget definition cannot be mutated through the data', () => {
    const defaultValue = { street: 'Main' };

    const state = drive([init(inputChild('address', 'address', { defaultValue })), setData({})]);

    expect(state.data['address']).toEqual({ street: 'Main' });
    expect(state.data['address']).not.toBe(defaultValue);
  });

  it('leaves the touched flags alone', () => {
    const touched = drive([
      init(inputChild('firstName', 'firstName', { defaultValue: 'Ada' })),
      setData({ firstName: 'Grace' }),
      {
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: 'blur', path: 'firstName', uid: 'firstName' },
      },
    ]);
    expect(touched.touched).toBe(true);
    expect(touched.touchedControls).toEqual({ firstName: true });

    // The new data has no first name, so this derive writes its default.
    const defaulted = reduce(touched, setData({}));

    expect(defaulted.data['firstName']).toBe('Ada');
    expect(defaulted.touched).toBe(true);
    expect(defaulted.touchedControls).toBe(touched.touchedControls);
  });

  it('rebuilds the sources and the innermost rows of the widgets for a form without repeaters', () => {
    const state = drive([init(inputChild('firstName', 'firstName')), setData({})]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    // `#0` is the root layout that holds the widgets of the form.
    expect(Object.keys(sourcesByUid(state))).toEqual(['#0', 'firstName']);
    expect(sourceOf(state, 'firstName')).toEqual(inputChild('firstName', 'firstName'));
    expect(innermostRowsByUid(state)).toEqual({});
  });

  it('removes the widgets of the last row when the repeater has no row any more', () => {
    const state = drive([
      init(repeater('users', 'users', [inputChild('name', 'users.items.name')])),
      setData({ users: [{}] }),
      setData({ users: [] }),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(Object.keys(sourcesByUid(state))).toEqual(['#0', 'users']);
    expect(innermostRowsByUid(state)).toEqual({});
    expect(Object.keys(calculatedByUid(state))).toEqual(['#0', 'users']);
  });
});
