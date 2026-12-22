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

    it('gives $errors one key for each invalid field: its whole path', () => {
      const state: State = {
        ...stateWithData(inputsAt('age', 'address.zip'), {}),
        validations: { age: ['Too young'], 'address.zip': ['Invalid zip'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toEqual({ age: ['Too young'], 'address.zip': ['Invalid zip'] });
    });

    it('ignores null entries in $errors', () => {
      const state: State = {
        ...stateWithData(inputsAt('age', 'name'), {}),
        validations: { age: ['Too young'], name: null },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toEqual({ age: ['Too young'] });
    });

    it('ignores an empty list of messages, as isFormValid does', () => {
      const state: State = {
        ...stateWithData(inputsAt('age', 'name'), {}),
        validations: { age: [] },
        injectedValidations: { name: [] },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: false, $errors: {} });
    });

    it('keeps the messages of a repeater next to the messages of its rows', () => {
      const state: State = {
        ...stateWithData(usersRepeater(), { users: [{ name: '' }, { name: 'B' }] }),
        validations: {
          users: ['min 3'],
          'users.0.name': ['required'],
          'users.1.name': ['too short'],
        },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({
        $formIsInvalid: true,
        $errors: {
          users: ['min 3'],
          'users.0.name': ['required'],
          'users.1.name': ['too short'],
        },
      });
    });

    it('gives a repeater no message for an error of its rows', () => {
      const state: State = {
        ...stateWithData(usersRepeater(), { users: [{ name: 'Ann' }, { name: '' }] }),
        validations: { users: null, 'users.0.name': null, 'users.1.name': ['required'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toEqual({ 'users.1.name': ['required'] });
    });

    it('keeps the messages of an input next to the messages of an input below its path', () => {
      const state: State = {
        ...stateWithData([...inputsAt('address'), ...inputsAt('address.street')], {}),
        validations: { address: ['wrong'], 'address.street': ['required'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toEqual({ address: ['wrong'], 'address.street': ['required'] });
    });

    it('has the keys in the order of the inputs in the form', () => {
      const state: State = {
        ...stateWithData([...inputsAt('b.c'), ...usersRepeater(), ...inputsAt('a')], {
          users: [{}, {}],
        }),
        validations: { a: ['1'], 'users.1.name': ['2'], 'b.c': ['3'], users: ['4'] },
        injectedValidations: { 'users.0.name': ['5'] },
      };
      const result = calculateValidationVariables(state);
      expect(Object.keys(result.$errors)).toEqual([
        'b.c',
        'users',
        'users.0.name',
        'users.1.name',
        'a',
      ]);
    });

    it('counts an injected issue', () => {
      const state: State = {
        ...stateWithData(inputsAt('email', 'name'), {}),
        injectedValidations: { email: ['taken'], name: null },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: true, $errors: { email: ['taken'] } });
    });

    it('gives the messages of the validator first, then the injected issues', () => {
      const state: State = {
        ...stateWithData(inputsAt('email'), {}),
        validations: { email: ['too short', 'no @'] },
        injectedValidations: { email: ['taken'] },
      };
      const result = calculateValidationVariables(state);
      expect(result.$errors).toEqual({ email: ['too short', 'no @', 'taken'] });
    });

    it('skips the injected issue of a hidden input and of a path that no input owns', () => {
      const state: State = {
        ...stateWithData([textInputJson('vat', 'vat', hidden), ...inputsAt('name')], {}),
        injectedValidations: { vat: ['rejected'], ghost: ['bad'] },
      };
      const result = calculateValidationVariables(state);
      expect(result).toEqual({ $formIsInvalid: false, $errors: {} });
    });

    it('gives copies of the lists, so a host function cannot change the state', () => {
      const validations = { email: ['too short'] };
      const injectedValidations = { name: ['taken'] };
      const state: State = {
        ...stateWithData(inputsAt('email', 'name'), {}),
        validations,
        injectedValidations,
      };
      const { $errors } = calculateValidationVariables(state);
      $errors['email'].push('added');
      $errors['name'].push('added');
      expect(validations).toEqual({ email: ['too short'] });
      expect(injectedValidations).toEqual({ name: ['taken'] });
    });

    it.each(['toString', 'hasOwnProperty'])(
      'reads only the messages of an input with the path %s, which every object has',
      (path) => {
        // A uid cannot have such a name.
        const state = stateWithData([textInputJson('field', path), ...inputsAt('name')], {});
        const withError = (entry: Record<string, string[]>): State => ({
          ...state,
          validations: entry,
        });
        expect(calculateValidationVariables(withError({ name: ['required'] })).$errors).toEqual({
          name: ['required'],
        });

        const { $errors } = calculateValidationVariables(withError({ [path]: ['wrong'] }));
        expect(Object.entries($errors)).toEqual([[path, ['wrong']]]);
      },
    );
  });

  describe('isSameErrors', () => {
    it('is true for the same object', () => {
      const errors: $Errors = { age: ['Too young'] };
      expect(isSameErrors(errors, errors)).toBe(true);
    });

    it('is true for two objects with the same keys in the same order and the same messages', () => {
      const build = (): $Errors => ({
        age: ['Too young', 'Not a number'],
        users: ['min 2'],
        'users.0.name': ['required'],
      });
      expect(isSameErrors(build(), build())).toBe(true);
    });

    it('is false when a message is another one', () => {
      expect(isSameErrors({ age: ['Too young'] }, { age: ['Too old'] })).toBe(false);
    });

    it('is false when a path has the same messages in another order', () => {
      expect(isSameErrors({ a: ['one', 'two'] }, { a: ['two', 'one'] })).toBe(false);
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

    it('is false when a path has another key with the same messages', () => {
      expect(isSameErrors({ a: ['required'] }, { b: ['required'] })).toBe(false);
    });

    it('compares by identity a message that is no text, and does not throw', () => {
      // A validator written in JavaScript can give a message that holds itself.
      const messageThatHoldsItself = (): string => {
        const message: Record<string, unknown> = { text: 'wrong' };
        message['self'] = message;
        return message as unknown as string;
      };
      const message = messageThatHoldsItself();

      expect(isSameErrors({ a: [message] }, { a: [message] })).toBe(true);
      expect(isSameErrors({ a: [message] }, { a: [messageThatHoldsItself()] })).toBe(false);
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

    it('is true for the $errors of two states whose validations have another order', () => {
      const state = stateWithData([textInputJson('a', 'a'), textInputJson('c', 'c')], {});
      const first = calculateValidationVariables({
        ...state,
        validations: { a: ['required'], c: ['required'] },
      }).$errors;
      const second = calculateValidationVariables({
        ...state,
        validations: { c: ['required'], a: ['required'] },
      }).$errors;

      expect(isSameErrors(first, second)).toBe(true);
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
