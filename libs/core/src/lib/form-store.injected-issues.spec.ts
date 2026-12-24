import { describe, expect, it, vi } from 'vitest';
import { type ValidatorFn } from './form-validator';
import { createFormStore } from './form-store';
import { identityTranslator } from './i18n';
import { instancesByUid } from './instances/instances-by-uid';
import { type ExpressionFunctions } from './shared';

/**
 * The store option `injectedIssuesDoNotBlock`: a message that the app injects shows at its input,
 * and it does not make the form invalid.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/form-store.injected-issues.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** Fails an empty value when the validator has `required: true`. */
const requiredValidators: ValidatorFn<{ required?: boolean }> = (validator) => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) =>
      validator?.required && !value ? { issues: [{ message: 'required' }] } : { value },
  },
});

const input = (path: string, fields: Record<string, unknown> = {}) => ({
  uid: path,
  kind: 'input',
  type: 'textinput',
  path,
  ...fields,
});

const saveButton = {
  uid: 'save',
  kind: 'action',
  type: 'button',
  label: 'Save',
  disabled: { when: '$formIsInvalid' },
};

const datesForm = {
  states: { hasStartError: '!!$errors.start' },
  form: [
    input('start'),
    input('end'),
    saveButton,
    { uid: 'alert', kind: 'display', type: 'alert', include: { when: '!!$errors.start' } },
  ],
};

const startForm = (
  injectedIssuesDoNotBlock: boolean | undefined,
  formDef: Record<string, any> = datesForm,
  data: Record<string, any> = { start: '5', end: '3' },
  functions: ExpressionFunctions = {},
) => {
  const store = createFormStore(
    [],
    requiredValidators,
    'eager',
    identityTranslator(),
    functions,
    'strict',
    undefined,
    { injectedIssuesDoNotBlock },
  );
  store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
  store.dispatch({ type: 'SET_DATA', payload: { data } });
  return {
    store,
    inject: (path: string, issues: string[] | null, reportedByWidget?: boolean) =>
      store.dispatch({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path, issues, reportedByWidget },
      }),
    edit: (path: string, data: unknown) =>
      store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path, data } }),
    widget: (uid: string): any =>
      instancesByUid(store.getState().instances).get(uid)?.calculated?.current,
    /** What the expressions read as `$errors`. */
    $errors: () => store.getState().expressionScopeErrors,
    isFormValid: () => store.getState().isFormValid,
  };
};

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe('the option injectedIssuesDoNotBlock', () => {
  it('shows the message of the app and keeps the form valid', () => {
    const { store, inject, widget, $errors, isFormValid } = startForm(true);

    inject('start', ['After the end']);

    expect($errors()).toEqual({ start: ['After the end'] });
    expect(store.getState().injectedValidations).toEqual({ start: ['After the end'] });
    expect(store.getState().currentStates).toEqual(['hasStartError']);
    expect(widget('alert')).toBeDefined();
    expect(isFormValid()).toBe(true);
    // `$formIsInvalid` is false, so the user can press the button.
    expect(widget('save').disabled).toBe(false);
  });

  it('counts a message of a validator of the same form', () => {
    const { store, inject, widget, $errors, isFormValid } = startForm(
      true,
      { form: [input('start'), input('end', { validator: { required: true } }), saveButton] },
      { start: '5' },
    );
    inject('start', ['After the end']);
    store.dispatch({
      type: 'ATTEMPT_VALIDATION',
      payload: { reason: 'change', path: 'end', uid: 'end' },
    });

    expect($errors()).toEqual({ start: ['After the end'], end: ['required'] });
    expect(isFormValid()).toBe(false);
    expect(widget('save').disabled).toBe(true);
  });

  it('counts a message of a validator of the same input', () => {
    const { store, inject, $errors, isFormValid } = startForm(
      true,
      { form: [input('start', { validator: { required: true } })] },
      {},
    );
    store.dispatch({ type: 'VALIDATE_ALL' });
    inject('start', ['After the end']);

    expect($errors()).toEqual({ start: ['required', 'After the end'] });
    expect(isFormValid()).toBe(false);
  });

  describe('an edit', () => {
    it('removes the message of its input in the same computation, and no other message', () => {
      const reads = vi.fn();
      const { store, inject, edit, widget, $errors } = startForm(
        true,
        {
          form: [
            input('start'),
            input('end'),
            {
              uid: 'summary',
              kind: 'display',
              type: 'heading',
              props: { text: '{{ $fn.read($errors, $form.start) }}' },
            },
          ],
        },
        { start: '5', end: '3' },
        {
          read: ($errors: Record<string, string[]>, start: string) => {
            reads();
            return `${start}: ${Object.keys($errors).join(',')}`;
          },
        },
      );
      inject('start', ['After the end']);
      inject('end', ['Before the start']);
      expect(widget('summary').props.text).toBe('5: start,end');
      reads.mockClear();

      edit('start', '2');

      expect(reads).toHaveBeenCalledTimes(1);
      expect(widget('summary').props.text).toBe('2: end');
      expect($errors()).toEqual({ end: ['Before the start'] });
      expect(store.getState().injectedValidations).toEqual({ end: ['Before the start'] });
    });

    it('changes nothing in the messages when its input has none', () => {
      const { store, edit } = startForm(true);
      const messages = store.getState().injectedValidations;

      edit('start', '2');

      expect(store.getState().injectedValidations).toBe(messages);
    });

    it('keeps a message that the widget of the input reported', () => {
      const { inject, edit, $errors, isFormValid } = startForm(true);
      inject('start', ['Not a date'], true);

      edit('start', '2');

      expect($errors()).toEqual({ start: ['Not a date'] });
      expect(isFormValid()).toBe(false);
    });

    it('keeps the messages of the inputs in a row of the edited list, at the row where the user sees them', () => {
      const list = {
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
                children: [{ ...input('users.items.name'), uid: 'name' }],
              },
            },
          },
        ],
      };
      const users = [{ name: 'Ada' }, { name: 'Linus' }];
      const { store, inject, $errors, isFormValid } = startForm(true, list, { users });
      inject('users', ['Too many users']);
      inject('users.1.name', ['Unknown user']);

      store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: 'users', data: [users[1]], rowChange: { type: 'removed', index: 0 } },
      });

      expect($errors()).not.toHaveProperty('users');
      expect(Object.values($errors())).toEqual([['Unknown user']]);
      expect(isFormValid()).toBe(true);
    });
  });

  describe('a submit', () => {
    it('removes every message of the app before the validation', () => {
      const { store, inject, edit, $errors, isFormValid, widget } = startForm(true);
      inject('start', ['After the end']);
      inject('unknown', ['No input has this path']);
      edit('end', '9');
      expect($errors()).toEqual({ start: ['After the end'] });

      store.dispatch({ type: 'VALIDATE_ALL' });

      expect($errors()).toEqual({});
      expect(store.getState().injectedValidations).toEqual({});
      expect(isFormValid()).toBe(true);
      expect(widget('alert')).toBeUndefined();
    });

    it('keeps a message that a widget reported, which makes the form invalid', () => {
      const { store, inject, $errors, isFormValid, widget } = startForm(true);
      inject('end', ['Taken']);
      inject('start', ['Not a date'], true);
      expect(isFormValid()).toBe(false);
      expect(widget('save').disabled).toBe(true);

      store.dispatch({ type: 'VALIDATE_ALL' });

      expect($errors()).toEqual({ start: ['Not a date'] });
      expect(isFormValid()).toBe(false);
    });
  });

  it.each([true, undefined])(
    'computes nothing for an injection that changes no message when it is %s',
    (option) => {
      const condition = vi.fn(() => true);
      const { inject } = startForm(
        option,
        { form: [input('start', { include: { when: '$fn.condition()' } })] },
        {},
        { condition },
      );
      condition.mockClear();

      inject('start', null);

      expect(condition).not.toHaveBeenCalled();
    },
  );

  it('computes the form again when a widget reports the message that the app injected before', () => {
    const { inject, isFormValid, widget } = startForm(true);
    inject('start', ['Not a date']);
    expect(isFormValid()).toBe(true);

    inject('start', ['Not a date'], true);

    expect(isFormValid()).toBe(false);
    expect(widget('save').disabled).toBe(true);
  });

  it.each<[string, string[] | null]>([
    ['sends a message', ['After the end']],
    ['removes the messages', null],
  ])('keeps the issue of a widget when the app %s for the same input', (_, issues) => {
    const { store, inject, isFormValid } = startForm(true);
    inject('start', ['Not a date'], true);
    const before = store.getState();

    inject('start', issues);

    expect(store.getState()).toBe(before);
    expect(isFormValid()).toBe(false);

    // The widget removes its issue, and then the message of the app shows.
    inject('start', null, true);
    expect(isFormValid()).toBe(true);
    inject('start', ['After the end']);
    expect(store.getState().injectedValidations['start']).toEqual(['After the end']);
  });

  it('replaces the issue of a widget with the message of the app without the option', () => {
    const { store, inject } = startForm(undefined);
    inject('start', ['Not a date'], true);

    inject('start', ['After the end']);

    expect(store.getState().injectedValidations['start']).toEqual(['After the end']);
  });

  it('holds for a text that the form computes again after a language change', () => {
    const { store, inject, isFormValid, widget } = startForm(true, {
      form: [
        input('start'),
        {
          uid: 'summary',
          kind: 'display',
          type: 'heading',
          props: { text: 'Invalid: {{ $formIsInvalid }}' },
        },
      ],
    });
    inject('start', ['After the end']);
    expect(widget('summary').props.text).toBe('Invalid: false');

    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'es-ES' } });

    expect(isFormValid()).toBe(true);
    expect(widget('summary').props.text).toBe('Invalid: false');
  });

  it.each([undefined, false])('changes nothing when it is %s', (option) => {
    const { store, inject, edit, $errors, isFormValid, widget } = startForm(option);
    inject('start', ['After the end']);

    expect(isFormValid()).toBe(false);
    expect(widget('save').disabled).toBe(true);

    edit('start', '2');
    store.dispatch({ type: 'VALIDATE_ALL' });

    expect($errors()).toEqual({ start: ['After the end'] });
    expect(isFormValid()).toBe(false);
  });
});
