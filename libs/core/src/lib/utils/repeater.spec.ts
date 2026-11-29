import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { type Action } from '../store/actions';
import { createInitialState, type State } from '../store/model';
import { reducer } from '../store/reducer';
import { getFormEventRow, toRepeaterItemUid } from './repeater';

const validators: ValidatorFn<unknown> = () => ({
  '~standard': { version: 1, vendor: 'repeater-spec', validate: (value) => ({ value }) },
});

const reduce = reducer({
  validators,
  validateOn: 'eager',
  localization: identityTranslator('en-US'),
  functions: {},
});

/** The state after `INITIALIZE` and `SET_DATA`, so the widget instances fit the data. */
const loaded = (form: unknown[], data: Record<string, unknown>): State =>
  [
    { type: 'INITIALIZE', payload: { formName: 'repeater-form', formDef: { form } } },
    { type: 'SET_DATA', payload: { data } },
  ].reduce((state, action) => reduce(state, action as Action), createInitialState('en-US'));

const repeater = (uid: string, path: string, rowUid: string, rowWidgets: unknown[]) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: { uid: rowUid, kind: 'layout', type: 'flex', children: rowWidgets } },
});

const textInput = (uid: string, path: string) => ({ uid, kind: 'input', type: 'textinput', path });

const button = (uid: string) => ({ uid, kind: 'action', type: 'button' });

describe('toRepeaterItemUid', () => {
  it('adds one index suffix for each nesting level', () => {
    expect(toRepeaterItemUid('dev-name', [2])).toBe('dev-name[2]');
    expect(toRepeaterItemUid('dev-name', [2, 0])).toBe('dev-name[2][0]');
  });

  it('throws when it gets no index', () => {
    expect(() => toRepeaterItemUid('dev-name', [])).toThrowError(
      'Repeater indexes cannot be an empty array',
    );
  });
});

describe('getFormEventRow', () => {
  const usersForm = () =>
    loaded(
      [
        repeater('users', 'users', 'usersRow', [textInput('name', 'users.items.name')]),
        button('save'),
      ],
      { users: [{}, {}] },
    );

  it('should return undefined for a widget that is not in a repeater', () => {
    expect(getFormEventRow(usersForm(), 'save')).toBeUndefined();
  });

  it('should return the row of a widget in a flat repeater', () => {
    expect(getFormEventRow(usersForm(), 'name[1]')).toEqual({
      index: 1,
      indexes: [1],
      path: 'users.1',
    });
  });

  it('should return the innermost row and every index, outermost first, in a nested repeater', () => {
    const state = loaded(
      [
        repeater('teams', 'teams', 'teamRow', [
          repeater('devs', 'teams.items.devs', 'devRow', [button('devMenu')]),
        ]),
      ],
      { teams: [{ devs: [] }, { devs: [] }, { devs: [{}, {}] }] },
    );

    expect(getFormEventRow(state, 'devMenu[2][1]')).toEqual({
      index: 1,
      indexes: [2, 1],
      path: 'teams.2.devs.1',
    });
  });

  it('returns undefined for a uid that no widget of the form has', () => {
    expect(getFormEventRow(usersForm(), 'name[5]')).toBeUndefined();
  });

  it('gives a new list of indexes, so a change of the list by the host changes no later event', () => {
    const state = usersForm();
    const first = getFormEventRow(state, 'name[1]');
    first?.indexes.push(9);

    expect(getFormEventRow(state, 'name[1]')?.indexes).toEqual([1]);
  });

  it('returns undefined for a written uid outside a repeater that is also the uid of a row widget', () => {
    const state = loaded(
      [
        repeater('contacts', 'contacts', 'contactRow', [
          textInput('phone', 'contacts.items.phone'),
        ]),
        textInput('phone[0]', 'outside'),
      ],
      { contacts: [{}] },
    );

    expect(getFormEventRow(state, 'phone[0]')).toBeUndefined();
  });
});
