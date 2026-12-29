import { describe, expect, it } from 'vitest';
import { createFormStore } from '../form-store';
import type { ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { endErrorOfLostText } from './end-error-of-lost-text';

/**
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/end-error-of-lost-text.spec.ts
 */

const anyValue: ValidatorFn<any> = () => ({
  '~standard': { version: 1, vendor: 'test', validate: (value: unknown) => ({ value }) },
});

const dateInput = (uid: string, hiddenWhen?: string) => ({
  uid,
  kind: 'input',
  type: 'dateInput',
  path: 'start',
  ...(hiddenWhen === undefined ? {} : { exclude: { when: hiddenWhen } }),
});

const startForm = (data: Record<string, unknown>, form = [dateInput('start')]) => {
  const store = createFormStore([], anyValue, 'eager', identityTranslator(), {}, 'strict');
  store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef: { form } } });
  store.dispatch({ type: 'SET_DATA', payload: { data } });
  return {
    store,
    inject: (message: string, reportedByWidget?: boolean) =>
      store.dispatch({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: 'start', issues: [message], reportedByWidget },
      }),
    issues: () => store.getState().injectedValidations['start'],
    /** Starts a new component for the input, as a binding does it. */
    startInput(beforeEnd: () => void = () => undefined) {
      const issuesAtStart = store.getState().injectedValidations['start'];
      beforeEnd();
      endErrorOfLostText(store, 'start', issuesAtStart);
    },
  };
};

describe('endErrorOfLostText', () => {
  it.each([undefined, null, '', []])(
    'ends the error of the input when the form has the value %j',
    (value) => {
      const { store, inject, issues, startInput } = startForm({ start: value });
      inject('Incomplete date', true);
      expect(store.getState().isFormValid).toBe(false);

      startInput();

      expect(issues()).toBeNull();
      expect(store.getState().isFormValid).toBe(true);
    },
  );

  it('keeps the error of a value that the form has', () => {
    const { inject, issues, startInput } = startForm({ start: '2021-01-01' });
    inject('Too late', true);

    startInput();

    expect(issues()).toEqual(['Too late']);
  });

  it('keeps the error while another visible input of the same path can show the text', () => {
    const { store, inject, issues, startInput } = startForm({ start: null }, [
      dateInput('start'),
      dateInput('startAgain', '$form.isShort'),
    ]);
    inject('Incomplete date', true);

    startInput();
    expect(issues()).toEqual(['Incomplete date']);

    store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'isShort', data: true } });
    startInput();
    expect(issues()).toBeNull();
  });

  it.each([[[]], [['Incomplete date']]])(
    'keeps an error that the new component reports during its start, after the issues %j',
    (issuesBefore) => {
      const { inject, issues, startInput } = startForm({ start: null });
      issuesBefore.forEach((issue) => inject(issue, true));

      startInput(() => inject('Incomplete date', true));

      expect(issues()).toEqual(['Incomplete date']);
    },
  );

  it('keeps a message of the app', () => {
    const { inject, issues, startInput } = startForm({ start: null });
    inject('The server needs a date');

    startInput();

    expect(issues()).toEqual(['The server needs a date']);
  });

  it('changes nothing for an input with no error', () => {
    const { store, startInput } = startForm({ start: null });
    const before = store.getState();

    startInput();

    expect(store.getState() === before).toBe(true);
  });
});
