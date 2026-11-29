import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../../form-validator';
import { identityTranslator } from '../../i18n';
import { instancesByUid } from '../../instances/instances-by-uid';
import { type Action } from '../actions';
import { createInitialState, type State } from '../model';
import { reducer } from '../reducer';
import { dropRemovedWidgetEntries } from './drop-removed-widget-entries';

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const validators: ValidatorFn<unknown> = () => ({
  '~standard': { version: 1, vendor: 'drop-removed-spec', validate: (value) => ({ value }) },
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
    { type: 'INITIALIZE', payload: { formName: 'drop-removed-form', formDef: { form } } },
    { type: 'SET_DATA', payload: { data } },
  ].reduce((state, action) => reduce(state, action as Action), createInitialState('en-US'));

const textInput = (uid: string, path: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...more,
});

/** A repeater `users` whose rows have the input `name`, with one row. */
const oneUserRow = (): State =>
  loaded(
    [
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
            children: [textInput('name', 'users.items.name')],
          },
        },
      },
    ],
    { users: [{}] },
  );

describe('dropRemovedWidgetEntries', () => {
  it('drops the prop override of a uid that is gone', () => {
    const state: State = {
      ...oneUserRow(),
      widgetPropOverrides: {
        'name[0]': { label: 'First' },
        'name[1]': { label: 'Second' },
      },
    };

    const result = dropRemovedWidgetEntries(state);

    expect(Object.keys(result.widgetPropOverrides)).toEqual(['name[0]']);
    expect(result.widgetPropOverrides['name[0]']).toBe(state.widgetPropOverrides['name[0]']);
  });

  it('drops the touched, validation and injected entries of a path that is gone', () => {
    const state: State = {
      ...oneUserRow(),
      touchedControls: { 'users.0.name': true, 'users.1.name': true },
      validations: { 'users.0.name': null, 'users.1.name': ['Required'] },
      injectedValidations: { 'users.0.name': null, 'users.1.name': ['Taken'] },
    };

    const result = dropRemovedWidgetEntries(state);

    expect(result.touchedControls).toEqual({ 'users.0.name': true });
    expect(result.validations).toEqual({ 'users.0.name': null });
    expect(result.injectedValidations).toEqual({ 'users.0.name': null });
  });

  it('keeps every entry of a widget that is still there, whatever its flags say', () => {
    const withHiddenBio = loaded(
      [
        textInput('bio', 'bio', { include: { when: 'false' } }),
        { uid: 'note', kind: 'display', type: 'markdownText' },
      ],
      {},
    );
    expect(instancesByUid(withHiddenBio.instances).get('bio')?.flags).toEqual({ hidden: true });
    const state: State = {
      ...withHiddenBio,
      touchedControls: { bio: true },
      widgetPropOverrides: { bio: { label: 'Bio' } },
    };

    const result = dropRemovedWidgetEntries(state);

    expect(result).toBe(state);
    expect(result.touchedControls).toBe(state.touchedControls);
    expect(result.widgetPropOverrides).toBe(state.widgetPropOverrides);
  });

  it('returns the same state and the same records when nothing was removed', () => {
    const state: State = {
      ...loaded([textInput('firstName', 'firstName')], {}),
      touchedControls: { firstName: true },
      validations: { firstName: null },
      injectedValidations: { firstName: null },
      widgetPropOverrides: { firstName: { label: 'First' } },
    };

    const result = dropRemovedWidgetEntries(state);

    expect(result).toBe(state);
    expect(result.validations).toBe(state.validations);
    expect(result.injectedValidations).toBe(state.injectedValidations);
  });

  it('keeps the records that did not lose an entry by reference', () => {
    const state: State = {
      ...oneUserRow(),
      touchedControls: { 'users.0.name': true },
      widgetPropOverrides: { 'name[0]': {}, 'name[1]': {} },
    };

    const result = dropRemovedWidgetEntries(state);

    expect(result).not.toBe(state);
    expect(result.touchedControls).toBe(state.touchedControls);
    expect(result.widgetPropOverrides).not.toBe(state.widgetPropOverrides);
  });

  it('keeps the entries of both widgets when a written uid is also the uid of a row widget', () => {
    const state: State = {
      ...loaded(
        [
          {
            uid: 'contacts',
            kind: 'input',
            type: 'repeater',
            path: 'contacts',
            props: {
              template: {
                uid: 'contactRow',
                kind: 'layout',
                type: 'flex',
                children: [textInput('phone', 'contacts.items.phone')],
              },
            },
          },
          textInput('phone[0]', 'outside'),
        ],
        { contacts: [{}] },
      ),
      touchedControls: { 'contacts.0.phone': true, outside: true },
      validations: { 'contacts.0.phone': ['Required'], outside: ['Required'] },
    };

    const result = dropRemovedWidgetEntries(state);

    expect(result).toBe(state);
  });
});
