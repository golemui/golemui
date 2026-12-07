import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { type $Errors } from '../shared';
import { type Action } from '../store/actions';
import { createInitialState, type State } from '../store/model';
import { reducer } from '../store/reducer';
import { calculateValidationVariables, isSameErrors, pruneHiddenData } from './form';

// -----------------------------------------------------------------------------
// Test helpers: the states come from the real reducer, as in view-model.spec.ts.
// -----------------------------------------------------------------------------

// No form of this file has a validator, so every value is valid.
const validators: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'form-spec',
    validate: (value: unknown) => ({ value }),
  },
});

const makeReducer = () =>
  reducer({
    validators: validators as ValidatorFn<any>,
    validateOn: 'eager',
    localization: identityTranslator('en-US'),
    functions: {},
  });

/** Dispatches a sequence of actions from a fresh initial state and returns the final state. */
const drive = (actions: Action[]): State => {
  const reduce = makeReducer();
  return actions.reduce((state, action) => reduce(state, action), createInitialState('en-US'));
};

const init = (formDef: Record<string, any>): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'form-spec', formDef },
});

const setData = (data: Record<string, any>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

type WidgetJson = Record<string, unknown>;

/** The state after `INITIALIZE` with `form` and `SET_DATA` with `data`. */
const stateWithData = (form: WidgetJson[], data: Record<string, any>): State =>
  drive([init({ form }), setData(data)]);

const textInputJson = (uid: string, path: string, fields: WidgetJson = {}): WidgetJson => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...fields,
});

/** A repeater at `path` whose row template is a flex layout with `children`. */
const repeaterJson = (path: string, children: WidgetJson[]): WidgetJson => ({
  uid: path,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: { uid: `${path}Row`, kind: 'layout', type: 'flex', children } },
});

const hidden: WidgetJson = { include: { when: 'false' } };

describe('utils.form', () => {
  // The reducer gives `validations: {}` after SET_DATA, so each test sets the validations it reads.
  describe('calculateValidationVariables', () => {
    /** A visible text input at each path. */
    const inputsAt = (...paths: string[]) => paths.map((path) => textInputJson(path, path));

    /** A repeater `users` with one text input in each row, at `users.<index>.name`. */
    const usersRepeater = () => [
      repeaterJson('users', [textInputJson('name', 'users.items.name')]),
    ];

    it('skips the error of a hidden input', () => {
      const state: State = {
        ...stateWithData([textInputJson('vat', 'vat', hidden)], {}),
        validations: { vat: ['required'] },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: false, $errors: {} });
    });

    it('skips an error on a path that no input owns', () => {
      const state: State = {
        ...stateWithData(inputsAt('name'), {}),
        validations: { ghost: ['required'] },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: false, $errors: {} });
    });

    it('keeps the error when a visible input has the same path as a hidden input', () => {
      const state: State = {
        ...stateWithData(
          [textInputJson('companyVat', 'vat', hidden), textInputJson('personVat', 'vat')],
          {},
        ),
        validations: { vat: ['required'] },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: true, $errors: { vat: ['required'] } });
    });

    it('returns $formIsInvalid: false and empty $errors when validations is empty', () => {
      const state: State = { ...stateWithData(inputsAt('name'), {}), validations: {} };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: false, $errors: {} });
    });

    it('returns $formIsInvalid: false when all validations are null (valid)', () => {
      const state: State = {
        ...stateWithData(inputsAt('age', 'name'), {}),
        validations: { age: null, name: null },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: false, $errors: {} });
    });

    it('sets $formIsInvalid: true when any field has errors', () => {
      const state: State = {
        ...stateWithData(inputsAt('age'), {}),
        validations: { age: ['Too young'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$formIsInvalid).toBe(true);
    });

    it('populates $errors with the dot path of each invalid field', () => {
      const state: State = {
        ...stateWithData(inputsAt('age', 'address.zip'), {}),
        validations: { age: ['Too young'], 'address.zip': ['Invalid zip'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toMatchObject({
        age: ['Too young'],
        address: { zip: ['Invalid zip'] },
      });
    });

    it('ignores null entries in $errors', () => {
      const state: State = {
        ...stateWithData(inputsAt('age', 'name'), {}),
        validations: { age: ['Too young'], name: null },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).not.toHaveProperty('name');
      expect(result.$errors).toMatchObject({ age: ['Too young'] });
    });

    it('replaces the message of a container with the errors of row 0 when that row has an error', () => {
      const state: State = {
        ...stateWithData(usersRepeater(), { users: [{ name: '' }, { name: 'B' }] }),
        validations: {
          users: ['min 2'],
          'users.0.name': ['required'],
          'users.1.name': ['too short'],
        },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({
        $formIsInvalid: true,
        $errors: { users: [{ name: ['required'] }, { name: ['too short'] }] },
      });
    });

    it('keeps the message of a container at index 0 when only row 1 has an error', () => {
      const state: State = {
        ...stateWithData(usersRepeater(), { users: [{ name: 'Ann' }, { name: '' }] }),
        validations: { users: ['min 2'], 'users.0.name': null, 'users.1.name': ['required'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toEqual({ users: ['min 2', { name: ['required'] }] });
    });
  });

  describe('isSameErrors', () => {
    /** A list of messages with one more key, as the message of a path below the path gives. */
    const messagesWithKey = (messages: string[], key: string, value: unknown): string[] =>
      Object.assign([...messages], { [key]: value });

    /** A value that `$errors` cannot have by its type. */
    const asErrors = (value: unknown) => value as $Errors;

    it('is true for the same object', () => {
      const errors: $Errors = { age: ['Too young'] };
      expect(isSameErrors(errors, errors)).toBe(true);
    });

    it('is true for two objects with the same keys in the same order and the same messages', () => {
      const build = (): $Errors => ({
        age: ['Too young', 'Not a number'],
        address: { zip: ['Invalid zip'], city: ['required'] },
        users: asErrors(['min 2', { name: ['required'] }]),
      });
      expect(isSameErrors(build(), build())).toBe(true);
    });

    it('is false when a message is another one', () => {
      expect(isSameErrors({ age: ['Too young'] }, { age: ['Too old'] })).toBe(false);
    });

    it('is false when a path has one more message', () => {
      expect(isSameErrors({ age: ['Too young'] }, { age: ['Too young', 'Not a number'] })).toBe(
        false,
      );
      expect(isSameErrors({ age: ['Too young', 'Not a number'] }, { age: ['Too young'] })).toBe(
        false,
      );
    });

    it('is false when one object has one more path', () => {
      expect(isSameErrors({ age: ['Too young'] }, { age: ['Too young'], name: ['required'] })).toBe(
        false,
      );
      expect(isSameErrors({ age: ['Too young'], name: ['required'] }, { age: ['Too young'] })).toBe(
        false,
      );
    });

    it('is false when two paths have the same messages in another order of the keys', () => {
      expect(
        isSameErrors({ a: ['required'], b: ['required'] }, { b: ['required'], a: ['required'] }),
      ).toBe(false);
    });

    it('is false when the keys of an object below have another order', () => {
      expect(
        isSameErrors(
          { address: { zip: ['required'], city: ['required'] } },
          { address: { city: ['required'], zip: ['required'] } },
        ),
      ).toBe(false);
    });

    it('is false when a path has another key with the same messages', () => {
      expect(isSameErrors({ a: ['required'] }, { b: ['required'] })).toBe(false);
    });

    it('is false when only one list of messages has the message of a path below', () => {
      const withKey = asErrors({ a: messagesWithKey(['wrong'], 'b', ['required']) });
      const withoutKey: $Errors = { a: ['wrong'] };
      expect(isSameErrors(withoutKey, withKey)).toBe(false);
      expect(isSameErrors(withKey, withoutKey)).toBe(false);
    });

    it('is false when the message of a path below is another one', () => {
      expect(
        isSameErrors(
          asErrors({ a: messagesWithKey(['wrong'], 'b', ['required']) }),
          asErrors({ a: messagesWithKey(['wrong'], 'b', ['too short']) }),
        ),
      ).toBe(false);
    });

    it('is true when two lists of messages have the same message of a path below', () => {
      expect(
        isSameErrors(
          asErrors({ a: messagesWithKey(['wrong'], 'b', ['required']) }),
          asErrors({ a: messagesWithKey(['wrong'], 'b', ['required']) }),
        ),
      ).toBe(true);
    });

    it('is false when the row of a message is another one', () => {
      const messageInRow = (rowIndex: number): $Errors => {
        const rows: unknown[] = [];
        rows[rowIndex] = { name: ['required'] };
        return { users: asErrors(rows) };
      };
      expect(isSameErrors(messageInRow(1), messageInRow(1))).toBe(true);
      expect(isSameErrors(messageInRow(1), messageInRow(2))).toBe(false);
    });

    it('is false for two lists with the same keys and another length', () => {
      const shortList = ['required'];
      const longList = ['required'];
      longList.length = 3;
      expect(Object.keys(longList)).toEqual(Object.keys(shortList));
      expect(isSameErrors({ a: shortList }, { a: longList })).toBe(false);
      expect(isSameErrors({ a: longList }, { a: shortList })).toBe(false);
    });

    it('is false for a list and a plain object with the same keys', () => {
      expect(isSameErrors({ a: ['required'] }, asErrors({ a: { 0: 'required' } }))).toBe(false);
      expect(isSameErrors(asErrors({ a: { 0: 'required' } }), { a: ['required'] })).toBe(false);
    });

    it('is false for a list and a plain object with the same keys and the same length', () => {
      const listLike = Object.defineProperty({ 0: 'required' }, 'length', { value: 1 });
      expect(Object.keys(listLike)).toEqual(Object.keys(['required']));
      expect(isSameErrors({ a: ['required'] }, asErrors({ a: listLike }))).toBe(false);
    });

    it('is false for a plain object and a value with the same keys that is no plain object', () => {
      expect(Object.keys('x')).toEqual(Object.keys({ 0: 'x' }));
      expect(isSameErrors(asErrors({ a: 'x' }), asErrors({ a: { 0: 'x' } }))).toBe(false);
      expect(isSameErrors(asErrors({ a: new Date(0) }), asErrors({ a: {} }))).toBe(false);
    });

    it('compares a value that is no list and no plain object by identity', () => {
      const day = new Date(0);
      expect(isSameErrors(asErrors({ a: [day] }), asErrors({ a: [day] }))).toBe(true);
      expect(isSameErrors(asErrors({ a: [new Date(0)] }), asErrors({ a: [new Date(0)] }))).toBe(
        false,
      );
    });

    it('is false for two messages that hold themselves, and does not throw', () => {
      // A validator written in JavaScript can give a message that is no text.
      const messageThatHoldsItself = () => {
        const message: Record<string, unknown> = { text: 'wrong' };
        message['self'] = message;
        return message;
      };
      const first = asErrors({ a: [messageThatHoldsItself()] });
      const second = asErrors({ a: [messageThatHoldsItself()] });

      expect(isSameErrors(first, second)).toBe(false);
    });

    it('is true for the $errors of two computations of one state', () => {
      const state: State = {
        ...stateWithData(
          [textInputJson('a', 'a'), textInputJson('below', 'a.b'), textInputJson('c', 'c')],
          {},
        ),
        validations: { a: ['wrong'], 'a.b': ['required'], c: ['required'] },
      };
      const first = calculateValidationVariables(state).$errors;
      const second = calculateValidationVariables(state).$errors;

      expect(first === second).toBe(false);
      expect(isSameErrors(first, second)).toBe(true);
    });

    it('is false for the $errors of two states whose validations have another order', () => {
      const state = stateWithData([textInputJson('a', 'a'), textInputJson('c', 'c')], {});
      const first = calculateValidationVariables({
        ...state,
        validations: { a: ['required'], c: ['required'] },
      }).$errors;
      const second = calculateValidationVariables({
        ...state,
        validations: { c: ['required'], a: ['required'] },
      }).$errors;

      expect(first).toEqual(second);
      expect(isSameErrors(first, second)).toBe(false);
    });
  });

  describe('pruneHiddenData', () => {
    it('returns data unchanged when no widgets are hidden', () => {
      const state = stateWithData([textInputJson('nameField', 'name')], { name: 'Alice' });
      expect(pruneHiddenData(state)).toEqual({ name: 'Alice' });
    });

    it('removes the path of a hidden input widget', () => {
      const state = stateWithData([textInputJson('extraField', 'extra', hidden)], {
        name: 'Alice',
        extra: 'hidden value',
      });
      expect(pruneHiddenData(state)).toEqual({ name: 'Alice' });
    });

    // SET_DATA stores a copy of the data, so the test checks the data of the state.
    it('does not mutate state.data', () => {
      const state = stateWithData([textInputJson('extraField', 'extra', hidden)], {
        name: 'Alice',
        extra: 'hidden value',
      });
      pruneHiddenData(state);
      expect(state.data).toEqual({ name: 'Alice', extra: 'hidden value' });
    });

    it('removes a nested dot-path for a hidden widget', () => {
      const state = stateWithData([textInputJson('ageField', 'user.age', hidden)], {
        user: { name: 'Alice', age: 30 },
      });
      expect(pruneHiddenData(state)).toEqual({ user: { name: 'Alice' } });
    });

    it('prunes empty ancestor objects after removing the only nested value', () => {
      const state = stateWithData([textInputJson('ageField', 'user.age', hidden)], {
        user: { age: 30 },
      });
      expect(pruneHiddenData(state)).toEqual({});
    });

    it('removes paths for all hidden widgets', () => {
      const state = stateWithData(
        [
          textInputJson('cityField', 'city', hidden),
          textInputJson('countryField', 'country', hidden),
        ],
        { name: 'Alice', city: 'BCN', country: 'ES' },
      );
      expect(pruneHiddenData(state)).toEqual({ name: 'Alice' });
    });

    it('keeps the value of a hidden input when a visible input has the same path', () => {
      const state = stateWithData(
        [textInputJson('euCountry', 'country', hidden), textInputJson('otherCountry', 'country')],
        { region: 'us', country: 'Canada' },
      );
      expect(pruneHiddenData(state)).toEqual({ region: 'us', country: 'Canada' });
    });

    it('keeps the value of a hidden input when a visible input has a path below it', () => {
      const state = stateWithData(
        [
          textInputJson('search', 'address', hidden),
          textInputJson('street', 'address.street'),
          textInputJson('city', 'address.city'),
        ],
        { address: { street: 'Main St', city: 'Oslo' } },
      );
      expect(pruneHiddenData(state)).toEqual({ address: { street: 'Main St', city: 'Oslo' } });
    });

    it('keeps the value of a hidden input when a visible input has a path above it', () => {
      const state = stateWithData(
        [textInputJson('search', 'address'), textInputJson('city', 'address.city', hidden)],
        { address: { street: 'Main St', city: 'Oslo' } },
      );
      expect(pruneHiddenData(state)).toEqual({ address: { street: 'Main St', city: 'Oslo' } });
    });

    it('removes a hidden row input of a visible repeater', () => {
      const state = stateWithData(
        [
          repeaterJson('users', [
            textInputJson('name', 'users.items.name', { include: { when: '$index !== 1' } }),
          ]),
        ],
        { users: [{ name: 'Alice' }, { name: 'Bob' }] },
      );
      expect(pruneHiddenData(state)).toEqual({ users: [{ name: 'Alice' }, {}] });
    });

    it('does not change an object that is not a plain object to remove a hidden value', () => {
      class Profile {
        constructor(
          public name: string,
          public nickname?: string,
        ) {}
      }
      const profile = new Profile('Ann', 'Annie');
      const state = stateWithData([textInputJson('nickname', 'profile.nickname', hidden)], {
        profile,
      });
      const pruned = pruneHiddenData(state);
      expect(pruned['profile']).toBe(profile);
      expect(profile.nickname).toBe('Annie');
    });

    it('removes the value of a hidden input when a visible path only starts with the same text', () => {
      const state = stateWithData(
        [textInputJson('search', 'address', hidden), textInputJson('note', 'addressNote')],
        { address: 'Main St', addressNote: 'Ring twice' },
      );
      expect(pruneHiddenData(state)).toEqual({ addressNote: 'Ring twice' });
    });

    // A widget with only a `disabled` condition has flags with no `hidden` key.
    it('skips entries with hidden not strictly true', () => {
      const state = stateWithData(
        [textInputJson('nameField', 'name', { disabled: { when: 'true' } })],
        { name: 'Alice' },
      );
      expect(pruneHiddenData(state)).toEqual({ name: 'Alice' });
    });

    it('skips hidden layout widgets (no path to prune)', () => {
      const state = stateWithData(
        [{ uid: 'section', kind: 'layout', type: 'flex', children: [], ...hidden }],
        { name: 'Alice' },
      );
      expect(pruneHiddenData(state)).toEqual({ name: 'Alice' });
    });

    it('skips a hidden row widget that owns no path', () => {
      const state = stateWithData(
        [repeaterJson('items', [{ uid: 'itemName', kind: 'display', type: 'heading', ...hidden }])],
        { items: [{ name: 'Alice' }] },
      );
      expect(pruneHiddenData(state)).toEqual({ items: [{ name: 'Alice' }] });
    });

    it('removes the path of a hidden repeater row input', () => {
      const state = stateWithData(
        [
          repeaterJson('users', [
            textInputJson('name', 'users.items.name', {
              include: { when: "$item.name !== 'Bob'" },
            }),
          ]),
        ],
        { users: [{ name: 'Alice' }, { name: 'Bob' }] },
      );
      expect(pruneHiddenData(state)).toEqual({ users: [{ name: 'Alice' }, {}] });
    });

    // A template input bound to the whole row has the row as its path: `tags.items` -> `tags.1`.
    const plainRowsRepeater = (includeWhen: string) => [
      repeaterJson('tags', [
        textInputJson('tag', 'tags.items', { include: { when: includeWhen } }),
      ]),
    ];

    // `toEqual` reads an empty slot as `undefined`. `Object.keys` lists the indexes with a value.
    it('leaves an empty slot for a hidden row of plain values and keeps the later rows', () => {
      const state = stateWithData(plainRowsRepeater('$index !== 1'), { tags: ['a', 'b', 'c'] });
      const pruned = pruneHiddenData(state);
      expect(pruned).toEqual({ tags: ['a', undefined, 'c'] });
      expect(Object.keys(pruned['tags'])).toEqual(['0', '2']);
    });

    it('keeps each visible row of plain values at its index when two rows are hidden', () => {
      const state = stateWithData(plainRowsRepeater('$index !== 1 && $index !== 2'), {
        tags: ['a', 'b', 'c', 'd'],
      });
      const pruned = pruneHiddenData(state);
      expect(pruned).toEqual({ tags: ['a', undefined, undefined, 'd'] });
      expect(Object.keys(pruned['tags'])).toEqual(['0', '3']);
    });

    it('keeps the data at paths no input owns', () => {
      const state = stateWithData([textInputJson('extraField', 'extra', hidden)], {
        extra: 'hidden value',
        notes: { draft: 'x' },
        tags: ['a'],
      });
      expect(pruneHiddenData(state)).toEqual({ notes: { draft: 'x' }, tags: ['a'] });
    });
  });
});
