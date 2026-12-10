import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { createFormStore } from '../form-store';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { type Action } from './actions';
import { type FormHealth } from './model';
import { formHealth, widgetErrors } from './selectors';

const acceptEverything: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': { version: 1, vendor: 'selectors-spec', validate: (value) => ({ value }) },
});

const setHealth = (health: FormHealth): Action => ({
  type: 'SET_FORM_HEALTH',
  payload: { formHealth: health },
});

describe('formHealth', () => {
  it('emits the health only when its status, code or message changes', () => {
    const store = createFormStore([], acceptEverything, 'eager', identityTranslator('en-US'));
    const emitted: FormHealth[] = [];
    const subscription = formHealth(store.state$).subscribe((health) => emitted.push(health));

    const ok: FormHealth = { status: 'ok' };
    const noWidget: FormHealth = { status: 'errored', code: 30, message: '[30] no widget a' };
    const otherMessage: FormHealth = { status: 'errored', code: 30, message: '[30] no widget b' };
    const otherCode: FormHealth = { status: 'errored', code: 40, message: '[40] no widget b' };

    store.dispatch({
      type: 'INITIALIZE',
      payload: {
        formName: 'health-form',
        formDef: { form: [{ uid: 'name', kind: 'input', type: 'textinput', path: 'name' }] },
      },
    });
    store.dispatch({ type: 'SET_DATA', payload: { data: { name: 'Joan' } } });
    store.dispatch(setHealth(noWidget));
    store.dispatch({ type: 'SET_DATA', payload: { data: { name: 'Ada' } } });
    store.dispatch(setHealth({ ...noWidget }));
    store.dispatch(setHealth(otherMessage));
    store.dispatch(setHealth(otherCode));
    store.dispatch(setHealth({ status: 'ok' }));
    subscription.unsubscribe();

    expect(emitted).toEqual([ok, noWidget, otherMessage, otherCode, ok]);
  });
});

describe('widgetErrors', () => {
  const heading = { uid: 'title', kind: 'display', type: 'heading' };
  const formDef = {
    form: [
      { ...heading, props: { text: 'Hello {{ $form.user.name }}' } },
      { uid: 'city', kind: 'input', type: 'textinput', path: 'city' },
    ],
  };
  const setData = (data: Record<string, unknown>): Action => ({
    type: 'SET_DATA',
    payload: { data },
  });

  it('emits the errors of the current state first, also when no widget has an error', () => {
    const store = createFormStore([], acceptEverything, 'eager', identityTranslator('en-US'));
    const emitted: unknown[] = [];

    const subscription = widgetErrors(store.state$).subscribe((errors) => emitted.push(errors));
    subscription.unsubscribe();

    expect(emitted).toEqual([{}]);
  });

  it('emits the errors again only when an entry changed', () => {
    const store = createFormStore([], acceptEverything, 'eager', identityTranslator('en-US'));
    const emitted: unknown[] = [];
    const subscription = widgetErrors(store.state$).subscribe((errors) => emitted.push(errors));

    store.dispatch({ type: 'INITIALIZE', payload: { formName: 'errors-form', formDef } });
    store.dispatch(setData({ user: { name: 'Ada' } }));
    store.dispatch(setData({ user: { name: 'Bo' } }));
    store.dispatch(setData({}));
    store.dispatch(setData({ city: 'Girona' }));
    store.dispatch(setData({ user: { name: 'Ada' } }));
    subscription.unsubscribe();

    const failed = {
      title: {
        code: 40,
        message:
          "[40] Failed to evaluate '{{$form.user.name}}': Cannot read properties of undefined (reading 'name')",
        field: 'props.text',
        hasGoodUpdate: true,
      },
    };
    expect(emitted).toEqual([{}, failed, {}]);
  });
});
