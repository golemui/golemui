import { describe, expect, it } from 'vitest';
import { openSurface } from '../testing/open-surface.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { localTimeOf } from './local-time.js';

const NINE = '2026-01-01T09:00:00+05:00';
const LOCAL_NOON = '2026-03-03T12:00:00';
const NOON_IN_UTC = new Date(2026, 2, 3, 12).toISOString();

const picker = (path: string) => input(path, { type: 'dateTimePicker' });
const tags = (path: string) => input(path, { type: 'tags' });

/** Opens a page, writes one value as a widget does, and gives the page. */
function changed(body: Json[], data: Json, path: string, value: Json) {
  const { surface } = openSurface(body, { data });
  surface.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path, data: value } });
  return surface;
}

describe('the path of an input', () => {
  it('can end in the index of a list with no repeater', () => {
    const { surface } = openSurface([picker('slots.0')], { data: { slots: [NINE] } });

    expect(surface.store.getState().data).toEqual({ slots: [localTimeOf(NINE)] });
    expect(surface.data()).toEqual({ slots: [NINE] });
  });
});

describe('an unsaved change', () => {
  it.each<[string, Json, Json]>([
    ['one more item', ['a'], ['a', 'b']],
    ['one item less', ['a', 'b'], ['a']],
    ['another item', ['a'], ['b']],
    ['a list in place of nothing', undefined, ['a']],
    ['a text in place of a list', ['a'], 'a'],
    ['a list in place of a text', 'a', ['a']],
    ['one more key', { a: 1 }, { a: 1, b: 2 }],
    ['one key less', { a: 1, b: 2 }, { a: 1 }],
    ['another value below a key', { a: { b: [1] } }, { a: { b: [2] } }],
    ['a text in place of an object', { a: 1 }, 'a'],
    ['a text with the form of a time', '2026-01-01T10:00', '2026-01-01 10:00'],
  ])('is %s in the value of an input', (_name, start, next) => {
    const data = start === undefined ? {} : { value: start };

    expect(changed([tags('value')], data, 'value', next).hasUnsavedChanges()).toBe(true);
  });

  it.each<[string, Json]>([
    ['a list', ['a', 'b']],
    ['an object', { a: 1, list: [1], deep: { b: 2 } }],
  ])('is gone when the user takes the change of %s back', (_name, value) => {
    const surface = changed([tags('value')], { value }, 'value', []);
    expect(surface.hasUnsavedChanges()).toBe(true);

    // The widget writes another object with the same content.
    const data = structuredClone(value);
    surface.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'value', data } });

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it.each<[string, Json, Json]>([
    ['another id', { id: 2 }, { id: 3 }],
    ['one more key of an object', { meta: { x: 1 } }, { meta: { x: 1, y: 2 } }],
    ['one key less of an object', { meta: { x: 1, y: 2 } }, { meta: { x: 1 } }],
    ['an empty text in place of `null`', { id: null }, { id: '' }],
    ['the same time in another form', { id: '2026-01-01 10:00' }, { id: '2026-01-01T10:00' }],
  ])('is %s in a row, also with no input for it', (_name, fixed, nextFixed) => {
    const first = { id: 1, name: 'Ada' };
    const lines = [first, { ...fixed, name: 'Linus' }];
    const next = [first, { ...nextFixed, name: 'Linus' }];
    const body = [repeater('lines', [input('lines.items.name')])];

    expect(changed(body, { lines }, 'lines', next).hasUnsavedChanges()).toBe(true);
  });
});

describe('the typed text', () => {
  it('has the time zone of the browser, also in a row, and keeps each other value', () => {
    const body = [picker('at'), repeater('lines', [picker('lines.items.at')])];
    const surface = changed(body, { lines: [] }, 'at', LOCAL_NOON);
    const lines = [{ at: LOCAL_NOON, note: '' }];

    surface.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'lines', data: lines } });

    expect(surface.typedText()).toMatchObject({
      at: { value: NOON_IN_UTC },
      lines: { value: [{ at: NOON_IN_UTC, note: '' }] },
    });
  });

  it('is JSON for a list with an empty place', () => {
    const surface = changed([tags('tags')], {}, 'tags', [undefined, 'a']);

    expect(surface.typedText()).toStrictEqual({ tags: { value: [null, 'a'] } });
  });

  it('names the outer list for a change in a repeater in a repeater', () => {
    const parts = repeater('lines.items.parts', [input('lines.items.parts.items.size')]);
    const body = [repeater('lines', [input('lines.items.name'), parts])];
    const lines = [{ name: 'Ada', parts: [{ size: 1 }] }];

    const surface = changed(body, { lines }, 'lines.0.parts.0.size', 2);

    expect(Object.keys(surface.typedText())).toEqual(['lines']);
  });
});
