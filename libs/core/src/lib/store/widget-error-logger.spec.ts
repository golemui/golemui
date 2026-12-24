import { afterEach, describe, expect, it, vi } from 'vitest';
import { FormContext } from '../context/form.context';
import { type WidgetError } from '../instances/widget-error';
import { createWidgetErrorLogger } from './widget-error-logger';

/**
 * The console line that a binding writes for an error of a widget.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/widget-error-logger.spec.ts
 */

const errorWith = (message: string, hasGoodUpdate = true): WidgetError => ({
  code: 40,
  message,
  field: 'props.text',
  hasGoodUpdate,
});

const createStore = () => {
  const context = new FormContext<unknown>();
  context.initialize({}, [], () => ({}) as never, 'eager', {}, undefined, {});
  return context.store;
};

describe('createWidgetErrorLogger', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes one line for each widget with an error, with the uid and the message', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const log = createWidgetErrorLogger();

    log({ title: errorWith('[40] no name'), 'greeting[1]': errorWith('[40] no row') });

    expect(consoleError.mock.calls).toEqual([
      ['[GolemUI] The widget "title" failed: [40] no name'],
      ['[GolemUI] The widget "greeting[1]" failed: [40] no row'],
    ]);
  });

  it('writes nothing for an entry that is the object of the call before', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const log = createWidgetErrorLogger();
    const title = errorWith('[40] no name');
    log({ title });
    consoleError.mockClear();

    log({ title });
    log({ title, note: errorWith('[40] no note') });

    expect(consoleError.mock.calls).toEqual([['[GolemUI] The widget "note" failed: [40] no note']]);
  });

  it('writes a line again for an entry that is another object', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const log = createWidgetErrorLogger();
    log({ title: errorWith('[40] no name', false) });
    consoleError.mockClear();

    log({ title: errorWith('[40] no name', true) });

    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when an error is gone, and writes it again when it comes back', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const log = createWidgetErrorLogger();
    const title = errorWith('[40] no name');
    log({ title });
    consoleError.mockClear();

    log({});
    expect(consoleError).not.toHaveBeenCalled();

    log({ title });
    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('keeps the entries of each logger apart', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const title = errorWith('[40] no name');
    createWidgetErrorLogger()({ title });

    createWidgetErrorLogger()({ title });

    expect(consoleError).toHaveBeenCalledTimes(2);
  });

  it('gives the same function for the same store, and another function for another store', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const [store, otherStore] = [createStore(), createStore()];
    const title = errorWith('[40] no name');

    createWidgetErrorLogger(store)({ title });
    createWidgetErrorLogger(store)({ title });
    expect(consoleError).toHaveBeenCalledTimes(1);

    createWidgetErrorLogger(otherStore)({ title });
    expect(consoleError).toHaveBeenCalledTimes(2);
    expect(createWidgetErrorLogger(store)).toBe(createWidgetErrorLogger(store));
  });
});
