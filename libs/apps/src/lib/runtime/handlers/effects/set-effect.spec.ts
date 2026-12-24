import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../../../format/json-value.js';
import { button, type Json } from '../../testing/widgets.js';
import { appOf, runHandlers, stepsApp } from '../handlers.spec.utils.js';

const DEEP = { a: { b: 1 }, c: 2 };
const APP = { note: 'text', none: null, rows: [{ id: 1 }], digits: [1, 2, 3], deep: DEEP };

/** Runs one `set` step whose value is the detail of the click. */
async function runSet(path: string, detail: unknown, value: Json = '{{ $event.detail }}') {
  const app = runHandlers(stepsApp([{ effect: 'set', path, value }], { app: APP }), {
    options: { functions: { date: () => new Date(0) } },
  });
  app.page.send('go', 'click', detail);
  await app.runtime.idle();
  return app;
}

describe('the step `set`', () => {
  it.each<[string, unknown, JsonObject]>([
    ['app.note', 'new', { note: 'new' }],
    ['app.none', { a: 1 }, { none: { a: 1 } }],
    ['app.none.a.b', 1, { none: { a: { b: 1 } } }],
    ['app.none.0', 1, { none: [1] }],
    ['app.none.0.a', 1, { none: [{ a: 1 }] }],
    ['app.deep.a.b', 2, { deep: { a: { b: 2 }, c: 2 } }],
    ['app.deep.new', null, { deep: { ...DEEP, new: null } }],
    ['app.deep.new.0', 1, { deep: { ...DEEP, new: [1] } }],
    ['app.deep.toString.a', 1, { deep: { ...DEEP, toString: { a: 1 } } }],
    ['app.digits.1', 9, { digits: [1, 9, 3] }],
    ['app.rows.0.id', 2, { rows: [{ id: 2 }] }],
    ['app.rows.0', 2, { rows: [2] }],
    ['app.rows.1', { id: 2 }, { rows: [{ id: 1 }, { id: 2 }] }],
  ])('writes at `%s`', async (path, value, changed) => {
    const { runtime, issues } = await runSet(path, value);
    expect(runtime.getAppValues()).toEqual({ ...APP, ...changed });
    expect(issues).toEqual([]);
  });

  it.each([
    'app.rows.2',
    'app.rows.name',
    'app.rows.0.tags.1',
    'app.note.a',
    'app.deep.c.a',
    'app.none.1',
  ])('fails at `%s`, because a text, a number or a list has no such place', async (path) => {
    const { runtime, issues, texts } = await runSet(path, 1);
    expect(runtime.getAppValues()).toEqual(APP);
    expect(issues).toMatchObject([
      {
        code: 'STEP_FAILED',
        path: '/handlers/go/0',
        message:
          'The step "set" of the handler "go" failed. ' +
          `The app has no place for a value at "${path}".`,
      },
    ]);
    expect(texts()).toHaveLength(1);
  });

  it('fails for a key of `app` that a batch removed', async () => {
    const step = { effect: 'set', path: 'app.note', value: 1 };
    const { page, core, runtime, issues } = runHandlers(stepsApp([step], { app: APP }));
    core.update((state) => ({ ...state, app: { none: null } }));

    page.send('go', 'click');
    await runtime.idle();

    expect(core.getState().app).toEqual({ none: null });
    expect(issues).toHaveLength(1);
  });

  it.each<[string, Json, string]>([
    ['a function', '{{ $fn.date }}', 'it is a function'],
    ['a date', '{{ $fn.date() }}', 'it is an object of the class "Date"'],
    ['no value', '{{ $event.detail.missing }}', 'it is nothing'],
    ['a list with no value in it', { a: ['{{ $event.detail.missing }}'] }, 'it has nothing inside'],
  ])('fails for %s, because the state of the app is JSON', async (_name, value, reason) => {
    const { runtime, issues } = await runSet('app.note', {}, value);
    expect(runtime.getAppValues()).toEqual(APP);
    expect(issues[0].message).toContain(`The value must be JSON, and ${reason}`);
  });

  it('leaves out each key with no value, because an input that nobody used has none', async () => {
    const { runtime, issues } = await runSet(
      'app.none',
      { city: 'Berlin' },
      {
        city: '{{ $event.detail.city }}',
        zip: '{{ $event.detail.zip }}',
        more: { street: '{{ $event.detail.street }}', floor: null },
      },
    );
    expect(runtime.getAppValues()).toEqual({
      ...APP,
      none: { city: 'Berlin', more: { floor: null } },
    });
    expect(issues).toEqual([]);
  });

  it('writes a copy, so the state of the app shares no object with the event', async () => {
    const { core } = await runSet('app.none', { row: { id: 1 } }, '{{ $app.rows }}');
    const { none, rows } = core.getState().app;
    expect(none).toEqual(rows);
    expect(none).not.toBe(rows);
  });

  it('reads what another handler of the same moment wrote', async () => {
    const addDigit = (digit: number): Json[] => [
      { effect: 'set', path: 'app.digits', value: `{{ $app.digits * 10 + ${digit} }}` },
    ];
    const { page, runtime } = runHandlers(
      appOf(
        ['a', 'b', 'both'].map((uid) =>
          button(uid, { on: { click: uid === 'both' ? 'both' : `handlers.${uid}` } }),
        ),
        { a: addDigit(1), b: addDigit(2) },
        { app: { digits: 0 } },
      ),
      {
        options: {
          onEvent() {
            page.send('a', 'click');
            page.send('b', 'click');
          },
        },
      },
    );

    page.send('both', 'click');
    await runtime.idle();

    expect(runtime.getAppValues()).toEqual({ digits: 12 });
  });

  it('keeps the value of another handler that starts in the same moment', async () => {
    const setTo1 = (path: string): Json[] => [{ effect: 'set', path, value: 1 }];
    const { page, runtime } = runHandlers(
      appOf(
        ['a', 'b', 'both'].map((uid) =>
          button(uid, { on: { click: uid === 'both' ? 'both' : `handlers.${uid}` } }),
        ),
        { a: setTo1('app.a'), b: setTo1('app.b') },
        { app: { a: 0, b: 0 } },
      ),
      {
        options: {
          onEvent() {
            page.send('a', 'click');
            page.send('b', 'click');
          },
        },
      },
    );

    page.send('both', 'click');
    await runtime.idle();

    expect(runtime.getAppValues()).toEqual({ a: 1, b: 1 });
  });
});
