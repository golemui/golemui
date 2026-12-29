import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCatalogEntry } from '../../catalog/app-catalog.js';
import type { RuntimeCore } from '../runtime-core.js';
import { WHERE_CAUSE_IS, WHERE_PLACES_ARE } from '../secrets/cause-of-expression.js';
import { runApp, type RunAppSetup, type TestApp } from '../testing/run-app.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json, repeater, text } from '../testing/widgets.js';
import { firstValuesOfPage } from './first-values.js';

const BODY = [
  input('name', { defaultValue: 'Default name' }),
  input('city', { defaultValue: 'Default city' }),
  input('note'),
];

const DEFAULTS = { name: 'Default name', city: 'Default city', note: null };

/** An app with the pages `orders` and `order`, which have first values, and the page `other`. */
function appWith(data: Json, more: Json = {}): Json {
  const { body = BODY, app = {}, page = {} } = more;
  return {
    formatVersion: 1,
    start: 'pages.orders',
    app,
    pages: {
      orders: { path: '/orders', data, body, ...page },
      order: { path: '/orders/:id', data: { note: '{{ $route.params.id }}' }, body: BODY },
      other: { path: '/other', body: [text('a', 'a')] },
    },
  };
}

/** Opens a page of the document, as the step `navigate` does. */
function openPageOf(core: RuntimeCore, id: string, params: { [name: string]: string } = {}): void {
  core.update((state) => ({
    ...state,
    page: { key: core.newSurfaceKey(id), id },
    route: { page: id, params, query: {} },
  }));
}

function setApp({ core }: TestApp, app: Json): void {
  core.update((state) => ({ ...state, app }));
}

function runWith(data: Json, more: Json = {}, setup: RunAppSetup = {}): TestApp {
  return runApp(appWith(data, more), setup);
}

describe('the first values of a page', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('are the values of its key `data`, with `$app`, `$route` and `$fn`', () => {
    const app = runWith(
      { name: '{{ $app.name }}', city: 'In {{ $route.page }}', note: '{{ $fn.today() }}' },
      { app: { name: 'Ada' } },
      { options: { functions: { today: () => '2026-12-24' } } },
    );

    expect(app.runtime.getData()).toEqual({
      name: 'Ada',
      city: 'In orders',
      note: '2026-12-24',
    });
    expect(app.issues).toEqual([]);
  });

  it('are the object that one `{{ }}` gives', () => {
    const app = runWith('{{ $app.filters }}', { app: { filters: { name: 'Ada', note: 'x' } } });

    expect(app.runtime.getData()).toEqual({ name: 'Ada', city: 'Default city', note: 'x' });
  });

  it('are read one time, so a later value of `$app` changes nothing in the page', () => {
    const count = vi.fn((value: string) => value);
    const app = runWith(
      { name: '{{ $fn.count($app.name) }}' },
      { app: { name: 'Ada' } },
      { options: { functions: { count } } },
    );

    setApp(app, { name: 'Linus' });
    app.page.type('note', 'typed');

    expect(app.runtime.getData()).toEqual({ name: 'Ada', city: 'Default city', note: 'typed' });
    expect(count).toHaveBeenCalledTimes(1);
  });

  it('are read again at the next visit of the page', () => {
    const app = runWith({ name: '{{ $app.name }}' }, { app: { name: 'Ada' } });
    app.page.type('name', 'typed');

    setApp(app, { name: 'Linus' });
    openPageOf(app.core, 'other');
    openPageOf(app.core, 'orders');

    expect(app.runtime.getData()).toMatchObject({ name: 'Linus' });
  });

  it('are read again for another param of the address', () => {
    const app = runWith({});

    openPageOf(app.core, 'order', { id: '1' });
    expect(app.runtime.getData()).toMatchObject({ note: '1' });
    openPageOf(app.core, 'order', { id: '2' });
    expect(app.runtime.getData()).toMatchObject({ note: '2' });
  });

  it('are read again when the user goes to the same page with another param', async () => {
    const app = runWith({ note: '{{ $app.note }}' }, { app: { note: 'x' } });
    const { routes } = app.core.parts;

    await routes.navigate('order', { params: { id: '1' }, query: {} });
    expect(app.runtime.getData()).toMatchObject({ note: '1' });
    await routes.navigate('order', { params: { id: '2' }, query: {} });
    expect(app.runtime.getData()).toMatchObject({ note: '2' });
    await routes.navigate('orders', { params: {}, query: {} });
    expect(app.runtime.getData()).toMatchObject({ note: 'x' });
    expect(app.issues).toEqual([]);
  });

  it('are not read again for another query, which keeps the page and its typed text', async () => {
    const app = runWith({ name: '{{ $route.query.name }}' });
    const { routes } = app.core.parts;

    await routes.navigate('orders', { params: {}, query: { name: 'Ada' } });
    app.page.type('note', 'typed');
    await routes.navigate('orders', { params: {}, query: { name: 'Linus' } });

    expect(app.core.getState().route.query).toEqual({ name: 'Linus' });
    expect(app.runtime.getData()).toEqual({ ...DEFAULTS, note: 'typed' });
  });

  it('leave the `defaultValue` of an input whose value is `undefined`', () => {
    const app = runWith(
      { name: '{{ $route.query.name }}', city: '{{ $app.city }}' },
      {
        app: { city: 'Girona' },
      },
    );

    expect(app.runtime.getData()).toEqual({ name: 'Default name', city: 'Girona', note: null });
  });

  it('leave the `defaultValue` for `undefined` also inside an object and with one `{{ }}`', () => {
    const body = [input('address.city', { defaultValue: 'Default city' }), input('address.zip')];
    const inObject = runWith(
      { address: { city: '{{ $route.query.city }}', zip: '17001' } },
      { body },
    );
    const inTemplate = runWith('{{ { address: { city: $route.query.city, zip: "17001" } } }}', {
      body,
    });

    const expected = { address: { city: 'Default city', zip: '17001' } };
    expect(inObject.runtime.getData()).toEqual(expected);
    expect(inTemplate.runtime.getData()).toEqual(expected);
  });

  it('make an input empty and untouched for `null`, also with a `defaultValue`', () => {
    const rule = { validator: { type: 'string', required: true } };
    const app = runWith(
      { name: null, note: '{{ $app.note }}' },
      { app: { note: null }, body: [BODY[0], input('note', rule)] },
    );

    expect(app.runtime.getData()).toEqual({ name: null, note: null });
    expect(app.page.view().store.getState().data).toEqual({ name: undefined, note: undefined });
    expect(app.page.messages('note')).toEqual([]);
  });

  it('are no change of the user', () => {
    const app = runWith({ name: 'Ada' });
    const isChanged = () => app.core.surface(app.page.view().key)?.hasUnsavedChanges();

    expect(isChanged()).toBe(false);
    app.page.type('name', 'Linus');
    expect(isChanged()).toBe(true);
  });

  it('give the rows of a repeater, and a time with a zone keeps its zone', () => {
    const body = [
      repeater('lines', [input('lines.items.title')]),
      input('start', { type: 'dateTimePicker' }),
    ];
    const app = runWith(
      { lines: '{{ $app.lines }}', start: '2026-12-24T10:00:00+01:00' },
      { app: { lines: [{ title: 'Pens' }, { title: 'Ink' }] }, body },
    );

    expect(app.page.widget('lines.items.title[1]')).toBeDefined();
    expect(app.page.view().store.getState().data['start']).not.toContain('+');
    expect(app.runtime.getData()).toEqual({
      lines: [{ title: 'Pens' }, { title: 'Ink' }],
      start: '2026-12-24T10:00:00+01:00',
    });
  });

  it('are a copy, so the page shares no object with `$app`', () => {
    const { core } = runWith(
      { lines: '{{ $app.lines }}' },
      {
        app: { lines: [{ title: 'Pens' }] },
        body: [repeater('lines', [input('lines.items.title')])],
      },
    );
    const { lines } = core.getState().app as Json;

    // The form copies its data again, so only the function itself shows this copy.
    const values = firstValuesOfPage(core.getState(), core) as Json;

    expect(values).toEqual({ lines });
    expect(values.lines).not.toBe(lines);
    expect(values.lines[0]).not.toBe(lines[0]);
  });

  it.each([
    ['undefined', '{{ $route.query.none }}'],
    ['null', '{{ $app.none }}'],
  ])('are none, with no issue, when one `{{ }}` gives %s', (_name, data) => {
    const app = runWith(data, { app: { none: null } });

    expect(app.runtime.getData()).toEqual({
      name: 'Default name',
      city: 'Default city',
      note: null,
    });
    expect(app.issues).toEqual([]);
  });

  describe('that have a fault', () => {
    const PLACE = { severity: 'error', path: '/pages/orders/data', page: 'pages.orders' };

    it('open the page without them, and give one issue at the key', () => {
      const secret = () => {
        throw new Error('secret text');
      };
      const app = runWith(
        { name: 'Ada', city: '{{ $fn.secret() }}' },
        { app: { a: 1 } },
        { options: { functions: { secret }, devTools: true } },
      );
      setApp(app, { a: 2 });

      expect(app.runtime.getData()).toEqual(DEFAULTS);
      expect(app.issues).toEqual([
        {
          ...PLACE,
          code: 'WIDGET_ERROR',
          message:
            'The "data" of the page "orders" cannot be computed. The page opens without ' +
            `it. ${WHERE_CAUSE_IS}`,
        },
      ]);
      expect(console.error).toHaveBeenCalledTimes(1);
      expect(app.health).toEqual([{ status: 'ok' }]);
    });

    it('open the page when a getter throws in the object of a function of the host', () => {
      const record = {
        get name() {
          throw new Error('secret text');
        },
      };
      const app = runApp(
        {
          ...appWith('{{ $fn.record() }}'),
          start: 'pages.other',
        },
        { options: { functions: { record: () => record }, devTools: true } },
      );

      openPageOf(app.core, 'orders');

      expect(app.page.view().id).toBe('orders');
      expect(app.runtime.getData()).toEqual(DEFAULTS);
      expect(app.issues).toMatchObject([{ ...PLACE, code: 'WIDGET_ERROR' }]);
      expect(JSON.stringify(app.issues)).not.toContain('secret text');
      expect(console.error).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a text', 'secret text', 'a string'],
      ['a number', 7, 'a number'],
      ['a list', [{ name: 'secret text' }], 'an array of 1 item'],
      ['a date', new Date(0), 'an object of the class "Date"'],
    ])('open the page without them when one `{{ }}` gives %s', (_name, value, words) => {
      const app = runWith(
        '{{ $fn.value() }}',
        {},
        { options: { functions: { value: () => value } } },
      );

      expect(app.runtime.getData()).toEqual(DEFAULTS);
      expect(app.issues).toEqual([
        {
          ...PLACE,
          code: 'INVALID_TYPE',
          message:
            `The "data" of the page "orders" must be an object, and the expression gave ${words}. ` +
            'The page opens without it.',
        },
      ]);
    });

    it.each([
      [
        'a date',
        '{{ $fn.now() }}',
        'an object of the class "Date", write an ISO text such as "2026-12-23"',
      ],
      [
        'a list with an `undefined` item',
        ['{{ $route.query.none }}'],
        'a list with an undefined item',
      ],
    ])('open the page without them when a value inside is %s', (_name, note, words) => {
      const app = runWith(
        { name: 'Ada', note },
        {},
        { options: { functions: { now: () => new Date(0) } } },
      );

      expect(app.runtime.getData()).toEqual(DEFAULTS);
      expect(app.issues).toEqual([
        {
          ...PLACE,
          code: 'INVALID_TYPE',
          message:
            `The "data" of the page "orders" must be JSON, and it holds ${words}. The page opens ` +
            `without it. ${WHERE_PLACES_ARE}`,
        },
      ]);
    });

    it.each([
      ['VALUE_TOO_LARGE', { valuePlaces: 5 }, '{{ $app.rows }}'],
      ['COMPUTATION_TOO_LARGE', { steps: 20 }, '{{ $app.rows.filter(row => row > 1).length }}'],
    ])('have the code %s above that limit', (code, limits, note) => {
      const rows = Array.from({ length: 30 }, (_item, index) => index);
      const app = runWith({ note }, { app: { rows } }, { options: { limits } });

      expect(app.runtime.getData()).toEqual(DEFAULTS);
      expect(app.issues).toMatchObject([{ ...PLACE, code }]);
    });

    it('open the page without them when a secret input would get "[redacted]"', () => {
      const password: AppCatalogEntry = {
        kind: 'input',
        events: ['load', 'change'],
        props: {},
        sensitive: true,
      };
      const options = { catalog: { ...CATALOG, password } };
      const body = [input('name'), input('login.password', { type: 'password' })];
      const dataOf = (login: Json) => {
        const app = runWith(
          { name: '[redacted]', login: '{{ $app.login }}' },
          { app: { login }, body },
          { options },
        );
        return { data: app.runtime.getData(), issues: app.issues };
      };

      expect(dataOf({ password: '[redacted]' })).toEqual({
        data: { name: null, login: { password: null } },
        issues: [
          {
            ...PLACE,
            code: 'INVALID_VALUE',
            message:
              'The "data" of the page "orders" has "[redacted]" in the place of a secret value. ' +
              'The page opens without it.',
          },
        ],
      });
      expect(dataOf({ password: 'x' })).toEqual({
        data: { name: '[redacted]', login: { password: 'x' } },
        issues: [],
      });
    });

    it('have the code of the size limit also for a value that a getter gives', () => {
      const record = {
        get name() {
          return 'x'.repeat(100_000);
        },
      };
      const app = runWith(
        '{{ $fn.record() }}',
        {},
        { options: { functions: { record: () => record }, limits: { valuePlaces: 50 } } },
      );

      expect(app.runtime.getData()).toEqual(DEFAULTS);
      expect(app.issues).toMatchObject([{ ...PLACE, code: 'VALUE_TOO_LARGE' }]);
    });

    it.each([
      {
        devTools: true,
        lines: [['The "data" of the page "orders" is no JSON:\n- /tags/1: nothing']],
      },
      { devTools: false, lines: [] },
    ])(
      'write the place of a value that is no JSON to the console, with devTools $devTools',
      ({ devTools, lines }) => {
        const app = runWith(
          { name: 'Ada', tags: ['a', '{{ $route.query.none }}'] },
          {},
          { options: { devTools } },
        );

        expect(app.issues).toMatchObject([{ ...PLACE, code: 'INVALID_TYPE' }]);
        expect(vi.mocked(console.error).mock.calls).toEqual(lines);
      },
    );

    it('show the error view of the page when they make too many widgets', () => {
      const rows = Array.from({ length: 10_001 }, () => ({}));
      const app = runWith(
        { rows: '{{ $app.rows }}' },
        { app: { rows }, body: [repeater('rows', [input('rows.items.name')])] },
      );

      expect(app.page.view().health).toMatchObject({ status: 'errored' });
      expect(app.issues).toMatchObject([{ code: 'VALUE_TOO_LARGE', page: 'pages.orders' }]);
      expect(app.issues[0]).not.toHaveProperty('path');
    });

    it('have one issue for each visit', () => {
      const app = runWith('{{ $app.name }}', { app: { name: 'Ada' } });

      openPageOf(app.core, 'other');
      openPageOf(app.core, 'orders');

      expect(app.issues.map(({ code }) => code)).toEqual(['INVALID_TYPE', 'INVALID_TYPE']);
    });
  });
});
