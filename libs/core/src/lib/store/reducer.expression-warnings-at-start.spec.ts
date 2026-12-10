import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorCodes } from '../errors';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type WidgetFlags } from '../instances/widget-instance';
import { enableDevMode } from '../utils/dev-mode';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * When the dev mode warning of an expression of a form definition is printed: one time, when
 * the form starts. The expression can be a state, a condition, a slot of a text or a param of a
 * translation config. The warning is for an expression that only the `strict` policy rejects.
 *
 * Dev mode cannot be turned off, so the first test runs before it is turned on, and this file is
 * separate from the other reducer specs.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.expression-warnings-at-start.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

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
  expressionPolicy: 'warn',
});

const initialize = (formDef: unknown): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'test-form', formDef: formDef as Record<string, unknown> },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const drive = (actions: Action[]): State => actions.reduce(reduce, createInitialState('en-US'));

// `padEnd` is a method outside the allowed list: it runs with the `warn` policy.
const conditionWithWarning = (field: string): string => `$form.${field}.padEnd(4, '-') === 'ab--'`;

const warningStart = (expression: string): string =>
  `[GolemUI] Expression "${expression}" fails with expressionPolicy 'strict': The method "padEnd" is not in the list of allowed methods:`;

const heading = (uid: string, more: Record<string, unknown>) => ({
  uid,
  kind: 'display',
  type: 'heading',
  ...more,
});

// A helper of one widget has the type of an entry of a `Record`, without `undefined`, so a read
// of a field of a missing widget throws.

/** The instance of a uid, the hidden ones too. */
const instanceOf = (state: State, uid: string) => instancesByUid(state.instances).get(uid);

/** The computed widget of a uid. `undefined` while the widget is hidden. */
const calculatedOf = (state: State, uid: string) =>
  instanceOf(state, uid)?.calculated as DerivedWidget<FormWidget<string>>;

/** The flags of a uid. `undefined` for a widget without flags. */
const flagsOf = (state: State, uid: string) => instanceOf(state, uid)?.flags as WidgetFlags;

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('reducer: expression warnings when the form starts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints no warning while dev mode is off', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const state = drive([
      initialize({ form: [heading('hint', { include: { when: conditionWithWarning('off') } })] }),
      setData({ off: 'ab' }),
    ]);

    expect(flagsOf(state, 'hint')).toEqual({ hidden: false });
    expect(warn).not.toHaveBeenCalled();
  });

  it('prints the warning of a condition at INITIALIZE, before any data', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const condition = conditionWithWarning('code');

    drive([initialize({ form: [heading('hint', { include: { when: condition } })] })]);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(warningStart(condition));
  });

  it.each(['include', 'exclude', 'disabled', 'readonly'])(
    'prints the warning of a %s condition',
    (field) => {
      enableDevMode();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const condition = conditionWithWarning(field);

      drive([
        initialize({
          form: [
            {
              uid: 'name',
              kind: 'input',
              type: 'textinput',
              path: 'name',
              [field]: { when: condition },
            },
          ],
        }),
      ]);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain(warningStart(condition));
    },
  );

  it('prints the warning of a rule of a validator object that is exactly one template', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const expression = "$form.code.padEnd(4, '-')";

    drive([
      initialize({
        form: [
          {
            uid: 'name',
            kind: 'input',
            type: 'textinput',
            path: 'name',
            validator: { type: 'string', maxLength: 10, pattern: `{{ ${expression} }}` },
          },
        ],
      }),
    ]);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(warningStart(expression));
  });

  it('prints one warning for a condition that several widgets have', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const condition = conditionWithWarning('shared');

    drive([
      initialize({
        form: [
          heading('first', { include: { when: condition } }),
          heading('second', { exclude: { when: condition } }),
        ],
      }),
      setData({ shared: 'ab' }),
    ]);

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('prints one warning for a condition of a row layout, for all the rows', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const condition = "$form.users.items.name.padEnd(4, '-') === 'ab--'";

    const state = drive([
      initialize({
        form: [
          {
            uid: 'users',
            kind: 'input',
            type: 'repeater',
            path: 'users',
            props: {
              template: {
                uid: 'row',
                kind: 'layout',
                type: 'flex',
                children: [heading('badge', { include: { when: condition } })],
              },
            },
          },
        ],
      }),
      setData({ users: [{ name: 'ab' }, { name: 'abc' }, { name: 'ab' }] }),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(flagsOf(state, 'badge[0]')).toEqual({ hidden: false });
    expect(flagsOf(state, 'badge[1]')).toEqual({ hidden: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(warningStart(condition));
  });

  it('prints the warning of a state expression, with the conditions of its parent states', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const state = drive([
      initialize({
        states: {
          company: '$form.kind === "company"',
          'company:padded': conditionWithWarning('vat'),
        },
        form: [heading('hint', { include: { in: ['company:padded'] } })],
      }),
      setData({ kind: 'company', vat: 'ab' }),
    ]);

    expect(state.currentStates).toEqual(['company', 'company:padded']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(
      warningStart(`($form.kind === "company") && (${conditionWithWarning('vat')})`),
    );
  });

  it.each([
    ['the label of an input', (expression: string) => ({ label: `Code: {{ ${expression} }}` })],
    [
      'a prop',
      (expression: string) => ({ props: { text: `a {{ $form.code }} b {{${expression}}}` } }),
    ],
    [
      'a param of a translation config',
      (expression: string) => ({ label: { key: 'code', params: { value: expression } } }),
    ],
    [
      'a translation config inside a prop',
      (expression: string) => ({
        props: { options: [{ label: { key: 'code', params: { value: expression } } }] },
      }),
    ],
  ])('prints the warning of an expression in %s at INITIALIZE, before any data', (_place, more) => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const expression = "$form.code.padEnd(4, '-')";

    drive([
      initialize({
        form: [
          { uid: 'code', kind: 'input', type: 'textinput', path: 'code', ...more(expression) },
        ],
      }),
    ]);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(warningStart(expression));
  });

  it('prints no warning again when the widgets are computed', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const formDef = {
      form: [
        {
          uid: 'users',
          kind: 'input',
          type: 'repeater',
          path: 'users',
          props: {
            template: {
              uid: 'row',
              kind: 'layout',
              type: 'flex',
              children: [heading('code', { props: { text: "{{ $item.code.padEnd(4, '-') }}" } })],
            },
          },
        },
      ],
    };

    const state = drive([
      initialize(formDef),
      setData({ users: [{ code: 'a' }, { code: 'b' }] }),
      setData({ users: [{ code: 'a' }, { code: 'b' }, { code: 'c' }] }),
    ]);

    expect(calculatedOf(state, 'code[2]').current.props).toEqual({ text: 'c---' });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('prints one warning for an expression that a condition and a text have', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const expression = conditionWithWarning('both');

    drive([
      initialize({
        form: [
          heading('hint', {
            include: { when: expression },
            props: { text: `{{ ${expression} }}` },
          }),
        ],
      }),
    ]);

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('prints no warning for a text whose slot has no issue', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    drive([
      initialize({
        form: [heading('hint', { props: { text: 'Code: {{ $form.code }}', on: 'x' } })],
      }),
      setData({ code: 'ab' }),
    ]);

    expect(warn).not.toHaveBeenCalled();
  });

  it('prints no warning for a translation config without params, and for a param that is no expression', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const state = drive([
      initialize({
        form: [
          heading('hint', {
            props: {
              text: { key: 'hint' },
              title: { key: 'title', params: { count: 3, name: 'plain' } },
            },
          }),
        ],
      }),
      setData({}),
    ]);

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(calculatedOf(state, 'hint').current.props).toEqual({ text: 'hint', title: 'title' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('prints the warnings again when the form gets a definition again', () => {
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const formDef = {
      form: [heading('hint', { include: { when: conditionWithWarning('again') } })],
    };

    drive([initialize(formDef), initialize(formDef)]);

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('starts a form whose prop value has a cycle, and its first derive gives the widget an error', () => {
    enableDevMode();
    const root: Record<string, unknown> = { name: 'root' };
    root['children'] = [{ parent: root }];
    const formDef = { form: [heading('tree', { props: { nodes: [root] } })] };

    // The compile step stops the cycle where the call stack ends, and that depth is not the
    // same at each start. So the form starts three times.
    for (let start = 0; start < 3; start += 1) {
      expect(drive([initialize(formDef)]).formHealth).toEqual({ status: 'ok' });
    }
    const derived = drive([initialize(formDef), setData({})]);

    expect(derived.formHealth).toEqual({ status: 'ok' });
    expect(derived.instances.errors).toEqual({
      tree: {
        message: '[12] Maximum call stack size exceeded',
        code: errorCodes.calculateWidgetPropsError,
        field: 'props.nodes',
        hasGoodUpdate: false,
      },
    });
  });
});
