import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type InputWidget, type LayoutWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { type Action } from '../store/actions';
import { createInitialState, type State } from '../store/model';
import { reducer } from '../store/reducer';
import { calculateValidationVariables, flattenForm, pruneHiddenData } from './form';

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
  describe('flattenForm', () => {
    const textWidget = (uid: string) =>
      ({ uid, kind: 'input', type: 'textinput', path: uid }) satisfies InputWidget<unknown>;

    const layoutWidget = (uid: string, children: LayoutWidget['children']) =>
      ({ uid, kind: 'layout', type: 'flex', children }) satisfies LayoutWidget;

    it('returns an empty array for an empty form', () => {
      expect(flattenForm([])).toEqual([]);
    });

    it('returns the same widgets when there are no layout widgets', () => {
      const widgets = [textWidget('a'), textWidget('b')];
      expect(flattenForm(widgets)).toEqual(widgets);
    });

    it('includes the layout widget itself followed by its children', () => {
      const child1 = textWidget('street');
      const child2 = textWidget('city');
      const layout = layoutWidget('address', [child1, child2]);
      expect(flattenForm([layout])).toEqual([layout, child1, child2]);
    });

    it('flattens nested layout widgets recursively', () => {
      const leaf = textWidget('zip');
      const inner = layoutWidget('inner', [leaf]);
      const outer = layoutWidget('outer', [inner]);
      expect(flattenForm([outer])).toEqual([outer, inner, leaf]);
    });

    it('preserves order of top-level and nested widgets', () => {
      const first = textWidget('first');
      const child = textWidget('child');
      const last = textWidget('last');
      const layout = layoutWidget('layout', [child]);
      expect(flattenForm([first, layout, last])).toEqual([first, layout, child, last]);
    });
  });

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
