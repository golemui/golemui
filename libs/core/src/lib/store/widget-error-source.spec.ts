import { type StandardSchemaV1 } from '@standard-schema/spec';
import { type Subscription } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { createFormStore } from '../form-store';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { type Action } from './actions';
import { createWidgetErrorSource, noWidgetErrorSource } from './widget-error-source';

/**
 * The error of one widget, read by its uid from a form store.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/widget-error-source.spec.ts
 */

const acceptEverything: ValidatorFn<unknown> = (): StandardSchemaV1 => ({
  '~standard': { version: 1, vendor: 'source-spec', validate: (value) => ({ value }) },
});

const heading = (uid: string, text: string) => ({
  uid,
  kind: 'display',
  type: 'heading',
  props: { text },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

/** A store with two headings. `title` reads `$form.user.name`, and `note` reads `$form.note.text`. */
const makeStore = () => {
  const store = createFormStore([], acceptEverything, 'eager', identityTranslator('en-US'));
  store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'source-form',
      formDef: {
        form: [
          heading('title', 'Hello {{ $form.user.name }}'),
          heading('note', 'Note: {{ $form.note.text }}'),
        ],
      },
    },
  });
  store.dispatch(setData({ user: { name: 'Ada' }, note: { text: 'none' } }));
  return store;
};

describe('createWidgetErrorSource', () => {
  it('gives the error of a uid in the current state, without a subscription', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    expect(source.get('title')).toBeUndefined();

    store.dispatch(setData({ note: { text: 'none' } }));

    expect(source.get('title')).toMatchObject({ code: 40, hasGoodUpdate: true });
    expect(source.get('title')).toBe(store.getState().instances.errors['title']);
    expect(source.get('note')).toBeUndefined();
    expect(source.get('constructor')).toBeUndefined();
  });

  it('calls the listener of a uid when the error of that widget appears, changes or is gone', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const onTitle = vi.fn();
    const onNote = vi.fn();
    source.subscribe('title', onTitle);
    source.subscribe('note', onNote);
    expect(onTitle).not.toHaveBeenCalled();

    store.dispatch(setData({ note: { text: 'none' } }));
    expect(onTitle).toHaveBeenCalledTimes(1);

    // The same error is the same object, so it is no change.
    store.dispatch(setData({ note: { text: 'other' } }));
    expect(onTitle).toHaveBeenCalledTimes(1);

    store.dispatch(setData({ user: { name: 'Ada' }, note: { text: 'other' } }));
    expect(onTitle).toHaveBeenCalledTimes(2);
    expect(onNote).not.toHaveBeenCalled();
  });

  it('calls the listener again when the message of the error is another one', () => {
    const store = createFormStore([], acceptEverything, 'eager', identityTranslator('en-US'));
    store.dispatch({
      type: 'INITIALIZE',
      payload: {
        formName: 'source-form',
        formDef: { form: [heading('title', 'Hello {{ $form.a.b.c }}')] },
      },
    });
    store.dispatch(setData({}));
    const source = createWidgetErrorSource(store);
    const onTitle = vi.fn();
    source.subscribe('title', onTitle);

    store.dispatch(setData({ a: {} }));

    expect(onTitle).toHaveBeenCalledTimes(1);
    expect(source.get('title')?.message).toContain("(reading 'c')");
  });

  it('calls every listener of a uid', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const first = vi.fn();
    const second = vi.fn();
    source.subscribe('title', first);
    source.subscribe('title', second);

    store.dispatch(setData({}));

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('listens to the store one time, and only while it has a listener', () => {
    const store = makeStore();
    const subscribeToStore = vi.spyOn(store.state$, 'subscribe');
    const source = createWidgetErrorSource(store);
    expect(subscribeToStore).not.toHaveBeenCalled();

    const stopTitle = source.subscribe('title', vi.fn());
    const stopNote = source.subscribe('note', vi.fn());
    expect(subscribeToStore).toHaveBeenCalledTimes(1);
    const subscription = subscribeToStore.mock.results[0].value as Subscription;

    stopTitle();
    expect(subscription.closed).toBe(false);
    stopNote();
    expect(subscription.closed).toBe(true);

    source.subscribe('title', vi.fn());
    expect(subscribeToStore).toHaveBeenCalledTimes(2);
  });

  it('stops the calls of a listener that ended its subscription', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = source.subscribe('title', first);
    source.subscribe('title', second);

    stopFirst();
    store.dispatch(setData({}));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the function that ends a subscription is called a second time', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const onTitle = vi.fn();
    const onNote = vi.fn();
    const stopTitle = source.subscribe('title', onTitle);
    const stopNote = source.subscribe('note', onNote);

    stopTitle();
    expect(() => stopTitle()).not.toThrow();
    store.dispatch(setData({}));

    expect(onTitle).not.toHaveBeenCalled();
    expect(onNote).toHaveBeenCalledTimes(1);

    stopNote();
    expect(() => stopNote()).not.toThrow();
  });

  it('leaves a new subscription active when an old cleanup is called again', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const listener = vi.fn();
    const stop = source.subscribe('title', listener);
    const stopDuplicate = source.subscribe('title', listener);
    stop();
    store.dispatch(setData({ note: { text: 'still here' } }));
    expect(listener).not.toHaveBeenCalled();

    const stopNew = source.subscribe('title', listener);
    stop();
    stopDuplicate();
    store.dispatch(setData({ user: { name: 'Ada' }, note: { text: 'still here' } }));

    expect(listener).toHaveBeenCalledTimes(1);
    stopNew();
  });

  it('does not report a change that came while it had no listener', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const stop = source.subscribe('title', vi.fn());
    stop();
    store.dispatch(setData({}));

    const listener = vi.fn();
    source.subscribe('title', listener);
    expect(listener).not.toHaveBeenCalled();
    expect(source.get('title')).toMatchObject({ code: 40 });

    store.dispatch(setData({ user: { name: 'Ada' }, note: { text: 'none' } }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('lets a listener end its own subscription while the source calls it', () => {
    const store = makeStore();
    const source = createWidgetErrorSource(store);
    const other = vi.fn();
    const stopSelf = source.subscribe('title', () => stopSelf());
    source.subscribe('title', other);

    store.dispatch(setData({}));

    expect(other).toHaveBeenCalledTimes(1);
  });
});

describe('noWidgetErrorSource', () => {
  it('has no error and calls no listener', () => {
    const listener = vi.fn();

    const stop = noWidgetErrorSource.subscribe('title', listener);
    stop();

    expect(noWidgetErrorSource.get('title')).toBeUndefined();
    expect(listener).not.toHaveBeenCalled();
  });
});
