import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../../form-validator';
import { identityTranslator } from '../../i18n';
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
});
