import { type StandardSchemaV1 } from '@standard-schema/spec';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { type WidgetFlags } from '../instances/widget-instance';
import { ALLOWED_EXPRESSION_METHODS } from '../utils/check-expression';
import { enableDevMode } from '../utils/dev-mode';
import { type Action } from './actions';
import { createInitialState, type DerivedWidget, type State } from './model';
import { reducer } from './reducer';

/**
 * The dev mode warning for an expression that only the `strict` policy rejects, checked through
 * the reducer: the test sends `INITIALIZE` and `SET_DATA`, and reads the `console.warn` calls and
 * the state that results.
 *
 * Dev mode cannot be turned off, so this file is separate from the other reducer specs.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.expression-warnings.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** The test does not validate an input, so the validator accepts every value. */
const validators: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-spec',
    validate: (value: unknown) => ({ value }),
  },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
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

describe('reducer: expression warnings in dev mode', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints one warning for a condition that calls a method outside the allowed list, and runs it', () => {
    // A text that was compiled before prints no warning, so no other test uses this text.
    const condition = "$form.code.padEnd(4, '-') === 'ab--'";
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const reduce = reducer({
      validators,
      validateOn: 'eager',
      localization: identityTranslator('en-US'),
      functions: {},
      expressionPolicy: 'warn',
    });
    const initialize: Action = {
      type: 'INITIALIZE',
      payload: {
        formName: 'test-form',
        formDef: {
          form: [
            {
              kind: 'display',
              uid: 'codeHint',
              type: 'heading',
              include: { when: condition },
            },
          ],
        },
      },
    };

    const initialized = reduce(createInitialState('en-US'), initialize);
    const afterFirstData = reduce(initialized, setData({ code: 'ab' }));
    const afterSecondData = reduce(afterFirstData, setData({ code: 'abc' }));

    expect(afterSecondData.formHealth).toEqual({ status: 'ok' });
    // 'ab' gives 'ab--' and 'abc' gives 'abc-', so the condition ran on each data.
    expect(flagsOf(afterFirstData, 'codeHint')).toEqual({ hidden: false });
    expect(flagsOf(afterSecondData, 'codeHint')).toEqual({ hidden: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `[GolemUI] Expression "${condition}" fails with expressionPolicy 'strict': The method "padEnd" is not in the list of allowed methods: ${ALLOWED_EXPRESSION_METHODS.join(', ')}.`,
    );
  });

  it('prints the dev mode warning of a param inside a translator result one time for many derives', () => {
    // The definition has only the key of the translation config. The translator gives the
    // configs with the param, so the form compiles the param while a derive runs.
    const param = "$form.who.padEnd(4, '-')";
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const localization = identityTranslator('en-US');
    localization.translate = (key, params) => {
      if (key === 'options') {
        const options = [{ value: 'a', label: { key: 'greeting', params: { who: param } } }];
        return options as unknown as string;
      }
      return `${key} ${String(params?.['who'])}`;
    };
    const reduce = reducer({
      validators,
      validateOn: 'eager',
      localization,
      functions: {},
      expressionPolicy: 'warn',
    });
    const initialize: Action = {
      type: 'INITIALIZE',
      payload: {
        formName: 'test-form',
        formDef: {
          form: [
            {
              kind: 'input',
              uid: 'choice',
              type: 'select',
              path: 'choice',
              props: { options: { key: 'options' } },
            },
          ],
        },
      },
    };

    const state = [setData({ who: 'a' }), setData({ who: 'b' }), setData({ who: 'c' })].reduce(
      reduce,
      reduce(createInitialState('en-US'), initialize),
    );

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(calculatedOf(state, 'choice').current.props).toEqual({
      options: [{ value: 'a', label: 'greeting c---' }],
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `[GolemUI] Expression "${param}" fails with expressionPolicy 'strict': The method "padEnd" is not in the list of allowed methods: ${ALLOWED_EXPRESSION_METHODS.join(', ')}.`,
    );
  });

  it('prints one warning for a text whose list result needs too many steps to write, and writes it', () => {
    // A list in a list, 16 times. Each list holds the list below it two times, so the text of
    // the result has 65535 commas, and its count passes the limit of the steps.
    const zeros = Array.from({ length: 16 }, () => 0).join(',');
    const expression = `[${zeros}].reduce((acc, row) => [acc, acc], [])`;
    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const reduce = reducer({
      validators,
      validateOn: 'eager',
      localization: identityTranslator('en-US'),
      functions: {},
      expressionPolicy: 'warn',
    });
    const initialize: Action = {
      type: 'INITIALIZE',
      payload: {
        formName: 'test-form',
        formDef: {
          form: [
            {
              kind: 'display',
              uid: 'title',
              type: 'heading',
              props: { text: `Rows: {{ ${expression} }}` },
            },
          ],
        },
      },
    };

    const state = [setData({ other: 1 }), setData({ other: 2 })].reduce(
      reduce,
      reduce(createInitialState('en-US'), initialize),
    );

    expect(state.formHealth).toEqual({ status: 'ok' });
    expect(calculatedOf(state, 'title').current.props).toEqual({
      text: `Rows: ${','.repeat(65_535)}`,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(`[GolemUI] Expression "${expression}"`);
    expect(warn.mock.calls[0][0]).toContain('more than 1000000 steps');
  });
});
