import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type Action } from './actions';
import { createInitialState, type State } from './model';
import { reducer } from './reducer';

/**
 * Which widget instance an action reads: the actions visit the instances in the order of the
 * document, and they find an instance by its uid only when a widget has that uid.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.document-order.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

type TestValidator = { required?: boolean };

const validators: ValidatorFn<TestValidator> = (validator): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'document-order-spec',
    validate: (value: unknown) => {
      const isEmpty = value === undefined || value === null || value === '';
      if (validator?.required && isEmpty) {
        return { issues: [{ message: 'required' }] };
      }
      return { value };
    },
  },
});

const reduce = reducer({
  validators: validators as ValidatorFn<any>,
  validateOn: 'eager',
  localization: identityTranslator('en-US'),
  functions: {},
});

const drive = (actions: Action[], from: State = createInitialState('en-US')): State =>
  actions.reduce(reduce, from);

const init = (form: unknown[]): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'document-order-form', formDef: { form } },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const validateAll: Action = { type: 'VALIDATE_ALL' };

const flagsOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid)?.flags;

const textInput = (uid: string, path: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...more,
});

const required = { validator: { required: true } };

const repeater = (uid: string, path: string, rowUid: string, rowWidgets: unknown[]) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: { uid: rowUid, kind: 'layout', type: 'flex', children: rowWidgets } },
});

afterEach(() => {
  vi.restoreAllMocks();
});

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: the order of the document', () => {
  it('validates two inputs of one path in the order of the document', () => {
    const firstRequired = drive([
      init([textInput('first', 'x', required), textInput('second', 'x')]),
      setData({}),
      validateAll,
    ]);
    const lastRequired = drive([
      init([textInput('second', 'x'), textInput('first', 'x', required)]),
      setData({}),
      validateAll,
    ]);

    expect(firstRequired.validations['x']).toBeNull();
    expect(lastRequired.validations['x']).toEqual(['required']);
  });

  it('visits a uid that is a whole number at its place in the document', () => {
    const state = drive([
      init([textInput('a', 'x', required), textInput('7', 'x')]),
      setData({}),
      validateAll,
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(state.validations['x']).toBeNull();
  });

  it('overrides the first visible input of a path in the order of the document', () => {
    const state = drive([
      init([textInput('a', 'x'), textInput('7', 'x')]),
      setData({}),
      { type: 'OVERRIDE_WIDGET_PROP', payload: { path: 'x', prop: 'label', value: 'L' } },
    ]);

    expect(state.widgetPropOverrides).toEqual({ a: { label: 'L' } });
  });

  it('overrides a hidden input by its path when no visible input has the path', () => {
    const state = drive([
      init([textInput('shown', 'y'), textInput('hidden', 'x', { include: { when: 'false' } })]),
      setData({}),
      { type: 'OVERRIDE_WIDGET_PROP', payload: { path: 'x', prop: 'label', value: 'L' } },
    ]);

    expect(flagsOf(state, 'hidden')).toEqual({ hidden: true });
    expect(state.widgetPropOverrides).toEqual({ hidden: { label: 'L' } });
  });

  it('touches the path of every visible input and of no hidden input', () => {
    const state = drive([
      init([
        textInput('shown', 'shown'),
        textInput('hidden', 'hidden', { include: { when: 'false' } }),
        { uid: 'note', kind: 'display', type: 'heading' },
        repeater('users', 'users', 'usersRow', [
          textInput('name', 'users.items.name', { include: { when: '$index !== 1' } }),
        ]),
      ]),
      setData({ users: [{}, {}] }),
      validateAll,
    ]);

    expect(flagsOf(state, 'name[1]')).toEqual({ hidden: true });
    expect(state.touchedControls).toEqual({ shown: true, users: true, 'users.0.name': true });
  });
});

describe('reducer: a uid that every object has as a member', () => {
  it('warns for a uid of no widget that every object has as a member', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const before = drive([init([textInput('email', 'email')]), setData({})]);

    const state = reduce(before, {
      type: 'OVERRIDE_WIDGET_PROP',
      payload: { uid: 'constructor', prop: 'label', value: 'L' },
    });

    expect(state).toBe(before);
    expect(warn).toHaveBeenCalledWith('Widget with uid "constructor" not found');
  });
});

// A written uid can end with an index and be the uid of a row widget too. Each action then reads
// each of the two instances, and not the last one two times.
describe('reducer: a written uid that is also the uid of a row widget', () => {
  const contactsForm = () => [
    repeater('contacts', 'contacts', 'contactRow', [
      textInput('phone', 'contacts.items.phone', required),
    ]),
    textInput('phone[0]', 'outside', required),
  ];

  it('validates the input of the row and the input outside the repeater', () => {
    const state = drive([init(contactsForm()), setData({ contacts: [{}, {}] }), validateAll]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(state.validations).toEqual({
      contacts: null,
      'contacts.0.phone': ['required'],
      'contacts.1.phone': ['required'],
      outside: ['required'],
    });
  });

  it('keeps the touched state and the validation of the input outside when a row is removed', () => {
    const submitted = drive([init(contactsForm()), setData({ contacts: [{}, {}] }), validateAll]);
    expect(submitted.touchedControls['outside']).toBe(true);

    const state = reduce(submitted, {
      type: 'SET_WIDGET_DATA',
      payload: { path: 'contacts', data: [{}], rowChange: { type: 'removed', index: 0 } },
    });

    expect(state.touchedControls['outside']).toBe(true);
    expect(state.validations['outside']).toEqual(['required']);
    expect(state.isFormValid).toBe(false);
  });
});
