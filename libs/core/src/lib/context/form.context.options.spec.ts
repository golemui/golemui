import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FormStoreOptions } from '../form-store-options';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { instancesByUid } from '../instances/instances-by-uid';
import { FormContext } from './form.context';

/**
 * The store options that `FormContext.initialize` gets, and their effect on a submit.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/context/form.context.options.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const acceptEveryValue: ValidatorFn<any> = () => ({
  '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
});

const startForm = (
  options: FormStoreOptions | undefined,
  formDef: Record<string, any>,
  data: Record<string, any>,
) => {
  const context = new FormContext<unknown>();
  context.initialize(
    {},
    [],
    acceptEveryValue,
    'eager',
    {},
    identityTranslator(),
    {},
    {},
    'strict',
    undefined,
    options,
  );
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'test', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  const send = vi.fn();
  context.submit$.subscribe(send);
  return { context, store: context.store, send };
};

const rowsOf = (rowCount: number) => Array.from({ length: rowCount }, (_, index) => index);

const textInput = (path: string) => ({ uid: path, kind: 'input', type: 'textinput', path });

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a submit of a form with the limits of a computation', () => {
  const formDef = {
    form: [
      textInput('name'),
      {
        uid: 'count',
        kind: 'display',
        type: 'heading',
        props: { text: 'Rows: {{ $form.rows.map(row => row).length }}' },
      },
    ],
  };

  it('sends no submit event while the last computation passed a limit, and sends one after the next computation', () => {
    const { context, store, send } = startForm({ limits: { steps: 15 } }, formDef, {
      rows: rowsOf(20),
    });

    context.emitSubmitEvent();

    // The health and the validity do not say it: only the last computation stops the submit.
    expect(store.getState().formHealth).toEqual({ status: 'ok' });
    expect(store.getState().isFormValid).toBe(true);
    expect(send).not.toHaveBeenCalled();

    store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'rows', data: rowsOf(3) } });
    context.emitSubmitEvent();

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('gives the reason in the console in dev mode only, for each submit that the limit stops', async () => {
    const devMode = vi.spyOn(await import('../utils/dev-mode'), 'isDevMode').mockReturnValue(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { context, store } = startForm({ limits: { steps: 15 } }, formDef, { rows: rowsOf(20) });
    context.emitSubmitEvent();
    expect(warn).not.toHaveBeenCalled();

    devMode.mockReturnValue(true);
    context.emitSubmitEvent();
    expect(warn.mock.calls).toEqual([[expect.stringContaining('sends no submit event')]]);

    store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'rows', data: rowsOf(3) } });
    context.emitSubmitEvent();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('sends a submit event for a widget whose value is too large', () => {
    const { context, store, send } = startForm(
      { limits: { valuePlaces: 5 } },
      {
        form: [
          { uid: 'list', kind: 'display', type: 'list', props: { items: '{{ $form.rows }}' } },
        ],
      },
      { rows: rowsOf(20) },
    );

    context.emitSubmitEvent();

    expect(store.getState().instances.errors).toMatchObject({ list: { code: 52 } });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('a submit after the app injected a message', () => {
  const formDef = { form: [textInput('start'), textInput('end')] };

  const correctTheOtherInput = (options: FormStoreOptions | undefined) => {
    const form = startForm(options, formDef, { start: '5', end: '3' });
    form.store.dispatch({
      type: 'INJECT_VALIDATION_ISSUES',
      payload: { path: 'start', issues: ['After the end'] },
    });
    form.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'end', data: '9' } });
    form.context.emitSubmitEvent();
    return form;
  };

  it('is sent with the option injectedIssuesDoNotBlock, also when the user corrected another input', () => {
    const { send, store } = correctTheOtherInput({ injectedIssuesDoNotBlock: true });

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].data).toEqual({ start: '5', end: '9' });
    expect(store.getState().injectedValidations).toEqual({});
  });

  it('is not sent without the option', () => {
    const { send } = correctTheOtherInput(undefined);

    expect(send).not.toHaveBeenCalled();
  });
});

describe('a read through a missing value', () => {
  it('gives undefined with the option missingReadsGiveUndefined', () => {
    const { store } = startForm(
      { missingReadsGiveUndefined: true },
      {
        form: [
          { uid: 'title', kind: 'display', type: 'heading', props: { text: 'Hi {{ $form.a.b }}' } },
        ],
      },
      {},
    );

    const { instances } = store.getState();
    expect(instances.errors).toEqual({});
    expect(instancesByUid(instances).get('title')?.calculated?.current.props?.['text']).toBe('Hi ');
  });
});
