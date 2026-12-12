import { type StandardSchemaV1 } from '@standard-schema/spec';
import { assert, describe, expect, it } from 'vitest';
import type { CompiledExpression } from '../../compile/compiled-form';
import { type ValidatorFn } from '../../form-validator';
import { isLayoutWidget } from '../../form-widget';
import { identityTranslator } from '../../i18n';
import { instancesByUid } from '../../instances/instances-by-uid';
import { keepResult, keptResultOf, NO_KEPT_RESULT } from '../../instances/kept-results';
import { type Action, type RepeaterRowChange } from '../actions';
import { createInitialState, type State } from '../model';
import { reducer } from '../reducer';
import { moveRowState } from './move-row-state';

const validators: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'move-row-state-spec',
    validate: (value: unknown) => ({ value }),
  },
});

/** Dispatches a sequence of actions from a fresh initial state and returns the final state. */
const drive = (actions: Action[]): State => {
  const reduce = reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: identityTranslator('en-US'),
    functions: {},
  });
  return actions.reduce((state, action) => reduce(state, action), createInitialState('en-US'));
};

const init = (formDef: Record<string, any>): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'move-row-state-form', formDef },
});

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

/** A repeater `users` whose row template holds one input. */
const makeUsersFormDef = (nameUid = 'name') => ({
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
          children: [{ uid: nameUid, kind: 'input', type: 'textinput', path: 'users.items.name' }],
        },
      },
    },
  ],
});

/** The reducer state of the form with `rowCount` empty rows, and the keyed state of the test rows. */
const stateWithRows = (rowCount = 2, nameUid?: string): State => ({
  ...drive([
    init(makeUsersFormDef(nameUid)),
    setData({ users: Array.from({ length: rowCount }, () => ({})) }),
  ]),
  touchedControls: { 'users.1.name': true, other: true },
  validations: { 'users.1.name': ['required'], other: null },
  injectedValidations: { 'users.1.name': ['taken'] },
  widgetPropOverrides: { 'name[1]': { placeholder: 'Second' }, other: { placeholder: 'Other' } },
});

const removed = (index: number): RepeaterRowChange => ({ type: 'removed', index });

describe('moveRowState', () => {
  it('copies the surviving template cache with its dependencies and rebases retained child sources', () => {
    const before = stateWithRows();
    const previous = instancesByUid(before.instances).get('name[1]');
    assert.isDefined(previous);
    const expression: CompiledExpression = { source: '$meta', evaluate: (scope) => scope['$meta'] };
    const reads = ['$meta'];
    const scope = { $meta: { name: 'Bea' } };
    const value = ['Bea'];
    keepResult(previous.source, expression, reads, scope, 'en-US', 0, 0, value);
    const moved = moveRowState(before, 'users', removed(0));
    assert.isDefined(moved.pendingRowInstances);
    const instances = instancesByUid(moved.pendingRowInstances);
    const child = instances.get('name[0]');
    const layout = instances.get('usersRow[0]');
    assert.isDefined(child);
    assert.isDefined(layout);
    assert.isDefined(layout.calculated);
    assert(isLayoutWidget(layout.calculated.current));
    expect(layout.calculated.current.children).toHaveLength(1);
    expect(layout.calculated.current.children[0]).toBe(child.source);
    expect(child.itemPath).toBe('users.0');
    expect(child.path).toBe('users.0.name');
    expect(child.calculated?.source).toBe(child.source);
    expect(child.calculated?.current).toMatchObject({ uid: 'name[0]', path: 'users.0.name' });
    expect(previous.calculated?.current).toMatchObject({ uid: 'name[1]', path: 'users.1.name' });
    expect(child.children).toBe(previous.children);
    expect(keptResultOf(child.source, expression, reads, scope, 'en-US', 0, 0)).toBe(value);
    keepResult(child.source, expression, reads, { $meta: {} }, 'en-US', 0, 0, ['new']);
    expect(keptResultOf(child.source, expression, reads, scope, 'en-US', 0, 0)).toBe(
      NO_KEPT_RESULT,
    );
    expect(keptResultOf(previous.source, expression, reads, scope, 'en-US', 0, 0)).toBe(value);
  });

  it('renames the keys of the rows after a removed row', () => {
    const state = moveRowState(stateWithRows(), 'users', removed(0));

    expect(state.touchedControls).toEqual({ 'users.0.name': true, other: true });
    expect(state.validations).toEqual({ 'users.0.name': ['required'], other: null });
    expect(state.injectedValidations).toEqual({ 'users.0.name': ['taken'] });
    expect(state.widgetPropOverrides).toEqual({
      'name[0]': { placeholder: 'Second' },
      other: { placeholder: 'Other' },
    });
  });

  it('leaves an issue that a widget reported at its position, and keeps that position touched', () => {
    const before: State = {
      ...stateWithRows(),
      touchedControls: { 'users.0.name': true },
      validations: {},
      injectedValidations: { 'users.0.name': ['Invalid date'] },
      widgetReportedIssuePaths: { 'users.0.name': true },
    };

    const state = moveRowState(before, 'users', removed(0));

    expect(state.injectedValidations).toEqual({ 'users.0.name': ['Invalid date'] });
    expect(state.widgetReportedIssuePaths).toEqual({ 'users.0.name': true });
    expect(state.touchedControls).toEqual({ 'users.0.name': true });
  });

  it('moves an issue that the app sent while a reported issue of a later row stays', () => {
    const before: State = {
      ...stateWithRows(3),
      injectedValidations: { 'users.1.name': ['taken'], 'users.2.name': ['Invalid date'] },
      widgetReportedIssuePaths: { 'users.2.name': true },
      touchedControls: { 'users.1.name': true, 'users.2.name': true },
    };

    const state = moveRowState(before, 'users', removed(0));

    expect(state.injectedValidations).toEqual({
      'users.0.name': ['taken'],
      'users.2.name': ['Invalid date'],
    });
    expect(state.touchedControls).toEqual({
      'users.0.name': true,
      'users.1.name': true,
      'users.2.name': true,
    });
  });

  it('deletes an issue of the app that would move onto a reported issue', () => {
    const before: State = {
      ...stateWithRows(),
      injectedValidations: { 'users.0.name': ['Invalid date'], 'users.1.name': ['taken'] },
      widgetReportedIssuePaths: { 'users.0.name': true },
    };

    const state = moveRowState(before, 'users', removed(0));

    expect(state.injectedValidations).toEqual({ 'users.0.name': ['Invalid date'] });
  });

  it('returns the same state when no key moves', () => {
    const before = stateWithRows();

    expect(moveRowState(before, 'users', removed(5))).toBe(before);
    expect(moveRowState(before, 'owners', removed(0))).toBe(before);
  });

  it('drops the touched state, messages, causes and overrides of the last row even when no later row shifts', () => {
    const before = { ...stateWithRows(), validatorErrors: { 'users.1.name': 'broken' } };
    const after = moveRowState(before, 'users', removed(1));
    expect(after.touchedControls).toEqual({ other: true });
    expect(after.validations).toEqual({ other: null });
    expect(after.validatorErrors).toEqual({});
    expect(after.injectedValidations).toEqual({});
    expect(after.widgetPropOverrides).toEqual({ other: { placeholder: 'Other' } });
  });

  it('keeps the record of a map whose keys did not change', () => {
    const before = { ...stateWithRows(), injectedValidations: {} };

    const state = moveRowState(before, 'users', removed(0));

    expect(state).not.toBe(before);
    expect(state.injectedValidations).toBe(before.injectedValidations);
  });

  it.each([-1, 0.5, Number.NaN])('ignores the row position %s', (index) => {
    const before = stateWithRows();

    expect(moveRowState(before, 'users', removed(index))).toBe(before);
  });

  it('ignores a type it does not know', () => {
    const before = stateWithRows();
    const unknownChange = { type: 'moved', index: 0 } as unknown as RepeaterRowChange;

    expect(moveRowState(before, 'users', unknownChange)).toBe(before);
  });

  it('keeps a key named __proto__ as a key', () => {
    const before = {
      ...stateWithRows(),
      touchedControls: JSON.parse('{ "__proto__": true, "users.1.name": true }'),
    };

    const state = moveRowState(before, 'users', removed(0));

    expect(Object.keys(state.touchedControls).sort()).toEqual(['__proto__', 'users.0.name']);
    expect(Object.getPrototypeOf(state.touchedControls)).toBe(Object.prototype);
  });

  it('accepts an override on a widget whose uid is a name of Object.prototype', () => {
    const before: State = {
      ...stateWithRows(),
      widgetPropOverrides: {
        constructor: { placeholder: 'Static' },
      } as State['widgetPropOverrides'],
    };

    const state = moveRowState(before, 'users', removed(0));

    expect(state.widgetPropOverrides).toEqual({ constructor: { placeholder: 'Static' } });
  });

  it('keeps the brackets of a template uid', () => {
    const before: State = {
      ...stateWithRows(2, 'name[x]'),
      widgetPropOverrides: { 'name[x][1]': { placeholder: 'Second' } },
    };

    const state = moveRowState(before, 'users', removed(0));

    expect(state.widgetPropOverrides).toEqual({ 'name[x][0]': { placeholder: 'Second' } });
  });

  describe('the data that SET_DATA set while a new definition waits', () => {
    /** The form has an error of the host, and a new definition waits. */
    const waitForHost: Action[] = [
      init(makeUsersFormDef()),
      {
        type: 'SET_FORM_HEALTH',
        payload: { formHealth: { status: 'errored', code: 10_001, message: 'stopped' } },
      },
      { type: 'REPLACE_DEFINITION', payload: { formDef: makeUsersFormDef('fullName') } },
    ];

    /** The state after the host sent `data` while the definition waited. */
    const waitingStateWith = (data: Record<string, any>): State =>
      drive([...waitForHost, setData(data)]);

    it('removes the row from that data, and keeps the rest of the definition that waits', () => {
      const before = waitingStateWith({ users: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] });

      const state = moveRowState(before, 'users', removed(1));

      expect(state.pendingDefinition?.dataSetWhileWaiting).toEqual({
        users: [{ name: 'a' }, { name: 'c' }],
      });
      expect(state.pendingDefinition?.compiled).toBe(before.pendingDefinition?.compiled);
      expect(state.pendingDefinition?.formDef).toBe(before.pendingDefinition?.formDef);
      expect(state.data).toBe(before.data);
    });

    it('does not change the list that the host sent, and keeps the row objects of the host', () => {
      const users = [{ name: 'a' }, { name: 'b' }];
      const lastRow = users[1];
      const before = waitingStateWith({ users });

      const state = moveRowState(before, 'users', removed(0));

      expect(users).toHaveLength(2);
      expect(before.pendingDefinition?.dataSetWhileWaiting).toEqual({
        users: [{ name: 'a' }, { name: 'b' }],
      });
      expect(state.pendingDefinition?.dataSetWhileWaiting?.['users'][0]).toBe(lastRow);
    });

    it('removes the row of a list inside a row, and keeps the other rows by reference', () => {
      const firstUser = { name: 'a', tags: [{ tag: 'x' }] };
      const before = waitingStateWith({
        users: [firstUser, { name: 'b', tags: [{ tag: 'y' }, { tag: 'z' }] }],
      });

      const state = moveRowState(before, 'users.1.tags', removed(0));

      const recordedUsers = state.pendingDefinition?.dataSetWhileWaiting?.['users'];
      expect(recordedUsers).toEqual([firstUser, { name: 'b', tags: [{ tag: 'z' }] }]);
      expect(recordedUsers[0]).toBe(firstUser);
    });

    it.each([
      ['that data has no list at the path', { users: 'none' }, 0],
      ['that data has no value at the path', { owners: [{ name: 'a' }] }, 0],
      ['the row came after that data', { users: [{ name: 'a' }] }, 1],
    ])('returns the same state when %s', (_case, data, index) => {
      const before = waitingStateWith(data);

      expect(moveRowState(before, 'users', removed(index))).toBe(before);
    });

    it('returns the same state when no SET_DATA came while the definition waited', () => {
      const before = drive(waitForHost);
      expect(before.pendingDefinition).toBeDefined();

      expect(moveRowState(before, 'users', removed(0))).toBe(before);
    });

    it.each([-1, 0.5, Number.NaN])('ignores the row position %s for that data too', (index) => {
      const before = waitingStateWith({ users: [{ name: 'a' }, { name: 'b' }] });

      expect(moveRowState(before, 'users', removed(index))).toBe(before);
    });

    it('adds no key for a definition that waits to a state in which none waits', () => {
      const state = moveRowState(stateWithRows(), 'users', removed(0));

      expect('pendingDefinition' in state).toBe(false);
    });

    it('keeps that data as it is, and throws no error, when a read of it throws', () => {
      // A copy of the group does not keep this key, so a widget can write the list of the group.
      const group = {};
      Object.defineProperty(group, 'users', {
        enumerable: false,
        get: () => {
          throw new Error('users cannot be read');
        },
      });
      const before = waitingStateWith({ group });

      expect(moveRowState(before, 'group.users', removed(0))).toBe(before);
    });

    it('keeps that data as it is when the list is inside an object that is not a plain object', () => {
      // A copy of an instance of a class would lose its type.
      class Group {
        constructor(public users: { name: string }[]) {}
      }
      const before = waitingStateWith({ group: new Group([{ name: 'a' }, { name: 'b' }]) });

      expect(moveRowState(before, 'group.users', removed(0))).toBe(before);
    });

    it('keeps that data as it is when it has no key for an empty segment of the path', () => {
      const before = waitingStateWith({ group: { users: [{ name: 'a' }, { name: 'b' }] } });

      expect(moveRowState(before, 'group..users', removed(0))).toBe(before);
    });
  });
});
