import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFormStore } from './form-store';
import { SYNCHRONOUS_VALIDATION_MESSAGE, type ValidatorFn } from './form-validator';
import { type I18nTranslator, identityTranslator } from './i18n';
import { CAUSE_LEFT_OUT, FailedField, failureOfValues } from './instances/widget-error';
import { ComputationTooLargeError } from './utils/computation-budget';
import { ValueTooLargeError } from './utils/value-places';

/**
 * The store option `writesNoValues`: no value of the form in the console or in an error.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/form-store.writes-no-values.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const TYPED = 'Confidential';

const functions = {
  fail: (value: unknown) => {
    if (value) {
      throw new Error(`Wrong value ${String(value)}`);
    }
    return '';
  },
  failWithCode: (value: unknown) => {
    if (value) {
      throw Object.assign(new Error(`Wrong value ${String(value)}`), { code: 4111 });
    }
    return '';
  },
};

const acceptEveryValue: ValidatorFn<any> = () => ({
  '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
});

/** A validator whose errors have the value of the input. */
const failingValidator =
  (fail: (error: Error) => any): ValidatorFn<any> =>
  () => ({
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) => (value ? fail(new Error(`Wrong value ${value}`)) : { value }),
    },
  });
const throwError = (error: Error): never => {
  throw error;
};

function revokedProxy(): object {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

const startForm = (
  widget: Record<string, unknown>,
  {
    writesNoValues,
    validator = acceptEveryValue,
    translator = identityTranslator(),
  }: { writesNoValues?: boolean; validator?: ValidatorFn<any>; translator?: I18nTranslator },
) => {
  const store = createFormStore(
    [],
    validator,
    'eager',
    translator,
    functions,
    'strict',
    undefined,
    writesNoValues === undefined ? {} : { writesNoValues },
  );
  const target = { uid: 'target', kind: 'input', type: 'textinput', path: 'name', ...widget };
  store.dispatch({
    type: 'INITIALIZE',
    payload: { formName: 'test', formDef: { form: [target] } },
  });
  store.dispatch({ type: 'SET_DATA', payload: { data: { name: TYPED, list: [1] } } });
  store.dispatch({ type: 'VALIDATE_ALL' });
  const state = store.getState();
  return { state, error: state.instances.errors['target'] };
};

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe('the option writesNoValues', () => {
  let written: unknown[];
  beforeEach(() => {
    written = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...values) => void written.push(...values));
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  /** The text has also the cause of an error, and an error inside an object. */
  const consoleText = () => written.map((value) => inspect(value, { depth: null })).join('\n');

  const FAILING_WIDGETS: [string, Record<string, unknown>, string][] = [
    [
      'an expression',
      { label: '{{ $fn.fail($form.name) }}' },
      `Failed to evaluate '{{$fn.fail($form.name)}}'. ${CAUSE_LEFT_OUT}`,
    ],
    [
      'an expression in a text',
      { label: 'Hi {{ $fn.fail($form.name) }}' },
      `Failed to evaluate '{{$fn.fail($form.name)}}'. ${CAUSE_LEFT_OUT}`,
    ],
    [
      'a param of a translation',
      { label: { key: 'hi', params: { name: '$fn.fail($form.name)' } } },
      `Failed to evaluate i18n param '$fn.fail($form.name)'. ${CAUSE_LEFT_OUT}`,
    ],
    [
      'a condition',
      { disabled: { when: '$fn.fail($form.name)' } },
      `The computation of "disabled.when" failed. ${CAUSE_LEFT_OUT}`,
    ],
  ];

  it.each(FAILING_WIDGETS)(
    'names the place of the error of %s, and leaves its text out',
    (_name, widget, message) => {
      const { state, error } = startForm(widget, { writesNoValues: true });

      expect(error?.message).toContain(message);
      expect(JSON.stringify([state.formHealth, state.instances.errors])).not.toContain(TYPED);
      expect(consoleText()).not.toContain(TYPED);
    },
  );

  it.each(FAILING_WIDGETS)('has the text of the error of %s by default', (_name, widget) => {
    for (const writesNoValues of [undefined, false]) {
      expect(startForm(widget, { writesNoValues }).error?.message).toContain(TYPED);
    }
  });

  it('leaves the text and the code of an error of the translator out', () => {
    const translator: I18nTranslator = {
      ...identityTranslator(),
      translate: (_key, params) =>
        params?.['name'] ? functions.failWithCode(params['name']) : 'hi',
    };
    const widget = { label: { key: 'hi', params: { name: '$form.name' } } };

    const quiet = startForm(widget, { writesNoValues: true, translator }).error;
    const complete = startForm(widget, { translator }).error;

    expect(quiet).toMatchObject({ code: 12 });
    expect(quiet?.message).not.toContain(TYPED);
    expect(complete).toMatchObject({ code: 4111 });
    expect(complete?.message).toContain(TYPED);
  });

  it('keeps the text of an error of core, which has no value of the form', () => {
    const widget = { label: '{{ $form.list[$form.name + "constructor"].constructor }}' };

    const quiet = startForm(widget, { writesNoValues: true }).error;

    expect(quiet?.message).toBe(startForm(widget, {}).error?.message);
    expect(quiet?.code).toBe(50);
  });

  it('gives a `$log` that returns its value and writes nothing', () => {
    const widget = { label: '{{ $log($form.name) }}' };

    const { state, error } = startForm(widget, { writesNoValues: true });
    expect(error).toBeUndefined();
    expect(state.instances.root?.children[0].calculated?.current).toMatchObject({ label: TYPED });
    expect(written).toEqual([]);

    startForm(widget, {});
    expect(consoleText()).toContain(TYPED);
  });

  it('leaves the text of what a validator throws out of the console and of the error', () => {
    const widget = { validator: { type: 'string' } };
    const validator = failingValidator(throwError);

    const { error } = startForm(widget, { writesNoValues: true, validator });

    expect(error?.message).toContain(CAUSE_LEFT_OUT);
    expect(error?.message).not.toContain(TYPED);
    expect(consoleText()).toContain('The validator of input "name" failed');
    expect(consoleText()).not.toContain(TYPED);

    expect(startForm(widget, { validator }).error?.message).toContain(TYPED);
    expect(consoleText()).toContain(TYPED);
  });

  it('leaves the reason of a rejected validator out of the console', async () => {
    const widget = { validator: { type: 'string' } };
    const validator = failingValidator((error) => Promise.reject(error));

    const { error } = startForm(widget, { writesNoValues: true, validator });
    // Core itself writes this text, so a developer sees why the validator fails.
    expect(error?.message).toContain(SYNCHRONOUS_VALIDATION_MESSAGE);
    expect(consoleText()).toContain(SYNCHRONOUS_VALIDATION_MESSAGE);
    await vi.waitFor(() => expect(consoleText()).toContain('a Promise that was rejected'));
    expect(consoleText()).not.toContain(TYPED);

    startForm(widget, { validator });
    await vi.waitFor(() => expect(consoleText()).toContain(TYPED));
  });

  it.each([
    ['with no name of a value', new Error(TYPED), 'The computation failed.'],
    [
      'with the name of a value',
      new FailedField('props.text', new Error(TYPED)),
      'The computation of "props.text" failed.',
    ],
    [
      'whose type cannot be read',
      new FailedField('label', revokedProxy()),
      'The computation of "label" failed.',
    ],
  ])('names the place of an error %s', (_name, thrown, place) => {
    expect(failureOfValues(thrown, true)).toMatchObject({
      code: 12,
      message: `[12] ${place} The text of the error is left out, because it can have a value of the form.`,
    });
  });

  it.each([
    ['a computation that is too large', new ComputationTooLargeError('Too many steps.'), 51],
    ['a value that is too large', new ValueTooLargeError(3), 52],
  ])('keeps the text and the code of the error for %s', (_name, thrown, code) => {
    expect(failureOfValues(thrown, true)).toMatchObject({
      code,
      message: `[${code}] ${thrown.message}`,
    });
  });
});
