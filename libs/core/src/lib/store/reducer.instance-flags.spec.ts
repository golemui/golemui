import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorCodes } from '../errors';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import {
  forEachInstance,
  type WidgetFlags,
  type WidgetInstance,
} from '../instances/widget-instance';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * The flags of the widget instances, checked through the reducer: each derive computes them on
 * the instances.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.instance-flags.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The flags of a uid. `undefined` for a widget without flags. */
const flagsOf = (state: State, uid: string) => instanceOf(state, uid)?.flags as WidgetFlags;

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

/** The flags of every instance that has flags, by uid. */
const flagsByUid = (state: State) => {
  const flags: Record<string, WidgetFlags> = {};
  for (const [uid, instance] of instancesByUid(state.instances)) {
    if (instance.flags !== undefined) {
      flags[uid] = instance.flags;
    }
  }
  return flags;
};

/** The tests validate no input, so the validator accepts every value. */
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

const initialize = (formDef: unknown): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef: formDef as Record<string, unknown> },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const drive = (actions: Action[], from: State = createInitialState('en-US')): State =>
  actions.reduce(reduce, from);

const instancesOf = (state: State): WidgetInstance[] => {
  const instances: WidgetInstance[] = [];
  forEachInstance(state.instances.root, (instance) => instances.push(instance));
  return instances;
};

const heading = (uid: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'display',
  type: 'heading',
  ...more,
});

const textInput = (uid: string, path: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...more,
});

const layout = (uid: string, children: unknown[], more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'layout',
  type: 'flex',
  children,
  ...more,
});

const repeater = (
  uid: string,
  path: string,
  rowWidgets: unknown[],
  more: Record<string, unknown> = {},
) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: layout(`${uid}Row`, rowWidgets) },
  ...more,
});

const cardForm = {
  form: [
    layout('card', [textInput('note', 'note', { disabled: { when: '$form.locked === true' } })], {
      include: { when: '$form.showCard !== false' },
    }),
    heading('hint', { include: { when: '$form.showHint === true' } }),
    heading('plain'),
  ],
};

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: the flags of the widget instances', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has no flags after INITIALIZE', () => {
    const state = drive([initialize(cardForm)]);

    expect(instancesOf(state).map((instance) => instance.uid)).toEqual([
      '#0',
      'card',
      'note',
      'hint',
      'plain',
    ]);
    expect(instancesOf(state).every((instance) => instance.flags === undefined)).toBe(true);
  });

  it('writes the flags of a derive to the instances', () => {
    const state = drive([initialize(cardForm), setData({ locked: true })]);

    expect(flagsByUid(state)).toEqual({
      card: { hidden: false },
      note: { disabled: true },
      hint: { hidden: true },
    });
  });

  describe('references', () => {
    it('keeps the instances when an action changes no flag', () => {
      const before = drive([initialize(cardForm), setData({ locked: true })]);

      const after = drive([setData({ locked: true, other: 1 })], before);

      expect(after.instances).toBe(before.instances);
    });

    it('keeps the flags object of a widget whose flags did not change', () => {
      const before = drive([initialize(cardForm), setData({ locked: true })]);

      const after = drive([setData({ locked: true, showHint: true })], before);

      expect(after.instances).not.toBe(before.instances);
      expect(flagsOf(after, 'hint')).toEqual({ hidden: false });
      expect(flagsOf(after, 'card')).toBe(flagsOf(before, 'card'));
      expect(flagsOf(after, 'note')).toBe(flagsOf(before, 'note'));
    });

    it('keeps the previous flags when the derive fails', () => {
      const before = drive([
        initialize({
          form: [
            heading('title', { include: { when: '$form.user.name === "Ada"' } }),
            // Fails the whole derive with code 11 while `broken` has a row.
            repeater('broken', 'broken', [textInput('brokenName', 'other.items.name')]),
          ],
        }),
        setData({ user: { name: 'Ada' }, broken: [] }),
      ]);
      expect(before.formHealth).toEqual({ status: 'ok' });

      // A derive that succeeds would hide `title` for this name.
      const after = drive([setData({ user: { name: 'Bo' }, broken: [{}] })], before);

      expect(after.formHealth).toMatchObject({
        status: 'errored',
        code: errorCodes.calculateWidgetFlagsError,
        message: '[11] Path "other.items.name" is not inside the repeater row "broken.items".',
      });
      expect(after.instances).toBe(before.instances);
      expect(flagsOf(after, 'title')).toEqual({ hidden: false });
    });
  });

  describe('a row that is removed', () => {
    const usersForm = {
      form: [
        repeater('users', 'users', [textInput('name', 'users.items.name')], {
          include: { when: '$form.showUsers === true' },
        }),
      ],
    };

    it('removes the flags of its widgets, also when no flag of another widget changes', () => {
      const before = drive([initialize(usersForm), setData({ showUsers: false, users: [{}, {}] })]);
      expect(Object.keys(flagsByUid(before))).toEqual([
        'users',
        'usersRow[0]',
        'name[0]',
        'usersRow[1]',
        'name[1]',
      ]);

      const after = drive([setData({ showUsers: false, users: [{}] })], before);

      expect(Object.keys(flagsByUid(after))).toEqual(['users', 'usersRow[0]', 'name[0]']);
    });

    it('keeps only the flags of the repeater when it is shown again with two rows', () => {
      const hidden = drive([initialize(usersForm), setData({ showUsers: false, users: [{}, {}] })]);
      const oneRow = drive([setData({ showUsers: false, users: [{}] })], hidden);

      const shownWithTwoRows = drive([setData({ showUsers: true, users: [{}, {}] })], oneRow);

      expect(flagsByUid(shownWithTwoRows)).toEqual({ users: { hidden: false } });
      expect(Object.keys(calculatedByUid(shownWithTwoRows))).toEqual([
        '#0',
        'users',
        'usersRow[0]',
        'name[0]',
        'usersRow[1]',
        'name[1]',
      ]);
    });
  });

  describe('a widget below a hidden widget', () => {
    it('has the flag hidden alone, also when it has conditions of its own', () => {
      const state = drive([initialize(cardForm), setData({ showCard: false, locked: true })]);

      expect(flagsOf(state, 'card')).toEqual({ hidden: true });
      expect(flagsOf(state, 'note')).toEqual({ hidden: true });
      expect(Object.keys(flagsOf(state, 'note'))).toEqual(['hidden']);
    });

    it('reports no error for a condition that would fail, until the widget above it is shown', () => {
      const form = {
        form: [
          layout('card', [heading('title', { include: { when: '$form.user.name === "Ada"' } })], {
            include: { when: '$form.showCard === true' },
          }),
        ],
      };

      const hidden = drive([initialize(form), setData({ showCard: false })]);
      expect(hidden.formHealth).toEqual({ status: 'ok' });
      expect(hidden.instances.errors).toEqual({});
      expect(flagsOf(hidden, 'title')).toEqual({ hidden: true });

      const shown = drive([setData({ showCard: true })], hidden);
      expect(shown.formHealth).toEqual({ status: 'ok' });
      expect(shown.instances.errors).toEqual({
        title: {
          code: errorCodes.calculateWidgetFlagsError,
          message: "[11] Cannot read properties of undefined (reading 'name')",
          field: 'include.when',
          hasGoodUpdate: false,
        },
      });
    });

    it('reports no rejected condition below a hidden layout, until the layout is shown', () => {
      const form = {
        form: [
          layout('card', [heading('inner', { include: { when: '$form.tags.pop() === 1' } })], {
            include: { when: '$form.show === true' },
          }),
        ],
      };

      const hidden = drive([initialize(form), setData({ show: false, tags: [1] })]);
      expect(hidden.formHealth).toEqual({ status: 'ok' });
      expect(hidden.instances.errors).toEqual({});
      expect(flagsOf(hidden, 'inner')).toEqual({ hidden: true });

      const shown = drive([setData({ show: true, tags: [1] })], hidden);
      expect(shown.formHealth).toEqual({ status: 'ok' });
      expect(shown.instances.errors).toEqual({
        inner: {
          code: errorCodes.expressionRejectedError,
          message:
            '[50] Rejected expression "$form.tags.pop() === 1": [EXPRESSION_REJECTED] The method "pop" changes the array in place, so it writes into the data. Expressions can only read.',
          field: 'include.when',
          hasGoodUpdate: false,
        },
      });
    });
  });

  describe('two repeaters with one path', () => {
    it('hides only the rows of the repeater that is hidden', () => {
      const state = drive([
        initialize({
          form: [
            repeater('shown', 'users', [textInput('shownName', 'users.items.name')]),
            repeater('gone', 'users', [textInput('goneName', 'users.items.name')], {
              include: { when: 'false' },
            }),
          ],
        }),
        setData({ users: [{ name: 'Ada' }] }),
      ]);

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(flagsByUid(state)).toEqual({
        gone: { hidden: true },
        'goneRow[0]': { hidden: true },
        'goneName[0]': { hidden: true },
      });
      expect(Object.keys(calculatedByUid(state))).toEqual([
        '#0',
        'shown',
        'shownRow[0]',
        'shownName[0]',
      ]);
    });

    it('shows the rows of a repeater whose path starts with the path of a hidden repeater', () => {
      const state = drive([
        initialize({
          form: [
            repeater('gone', 'a', [textInput('goneName', 'a.items.name')], {
              include: { when: 'false' },
            }),
            repeater('shown', 'a.b', [textInput('shownName', 'a.b.items.name')]),
          ],
        }),
        setData({ a: { b: [{ name: 'Ada' }] } }),
      ]);

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(flagsByUid(state)).toEqual({ gone: { hidden: true } });
      expect(Object.keys(calculatedByUid(state))).toContain('shownName[0]');
    });
  });

  describe('a rejected condition of a row', () => {
    it('gives code 50 with the condition as it is written', () => {
      const state = drive([
        initialize({
          form: [
            repeater('users', 'users', [
              heading('badge', { include: { when: '$form.users.items.tags.pop() === 1' } }),
            ]),
          ],
        }),
        setData({ users: [{ tags: [1] }] }),
      ]);

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(state.instances.errors).toEqual({
        'badge[0]': {
          code: errorCodes.expressionRejectedError,
          message:
            '[50] Rejected expression "$form.users.items.tags.pop() === 1": [EXPRESSION_REJECTED] The method "pop" changes the array in place, so it writes into the data. Expressions can only read.',
          field: 'include.when',
          hasGoodUpdate: false,
        },
      });
      expect(state.data).toEqual({ users: [{ tags: [1] }] });
    });
  });

  describe('a state that is not declared', () => {
    it('prints the console error for a widget of a row layout too', () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const state = drive([
        initialize({
          states: { known: 'true' },
          form: [
            heading('outside', { include: { in: ['nope'] } }),
            repeater('users', 'users', [
              heading('inRow', { exclude: { from: ['nope', 'known'] } }),
            ]),
          ],
        }),
      ]);

      expect(state.formHealth).toEqual({ status: 'ok' });
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][0]).toContain(
        '[GolemUI] include/exclude references undefined state "nope" (on outside, inRow);',
      );
      expect(error.mock.calls[0][0]).toContain('Declared states: known.');
    });
  });
});
