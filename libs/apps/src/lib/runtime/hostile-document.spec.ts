import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDocumentError } from './app-document-error.js';
import { createMemoryRouter } from './routes/routers.js';
import { openPage } from './testing/open-page.js';
import { refusal, runApp, type RunAppSetup } from './testing/run-app.js';
import { button, input, type Json, repeater, text } from './testing/widgets.js';

/** The codes and the places of the issues with which the app refuses a document. */
function refusedPlaces(create: () => unknown): string[] {
  try {
    create();
  } catch (error) {
    if (error instanceof AppDocumentError) {
      return error.issues.map(({ code, path }) => `${code} ${path}`);
    }
    throw error;
  }
  return [];
}

function oneApp(body: Json[], more: Json = {}): Json {
  const { page = {}, ...rest } = more;
  return {
    formatVersion: 1,
    start: 'pages.home',
    pages: { home: { path: '/', body, ...page } },
    ...rest,
  };
}

/** The names that every object has now. A changed prototype has one more. */
const prototypeKeys = () => Reflect.ownKeys(Object.prototype).length;

// Each document here is one that a person with bad intent can make a model write.
describe('a hostile app document', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('with an expression that reads more than the app', () => {
    const PAYLOADS = [
      'window.location.href',
      'globalThis',
      'document.cookie',
      'fetch("https://evil.example")',
      '"".constructor.constructor("return 1")()',
      '$app.name["constructor"]',
      '$app.name["__proto__"]',
      '$fn.constructor("return 1")()',
      '(() => 1).constructor("return 1")()',
      'this',
      'new Date()',
      'import("https://evil.example")',
      '$app.name = 1',
    ];
    const PLACES: [string, (code: string) => Json][] = [
      ['a prop', (code) => oneApp([text('x', `{{ ${code} }}`)])],
      ['a text with more words', (code) => oneApp([text('x', `Hi {{ ${code} }}`)])],
      ['a condition', (code) => oneApp([input('x', { include: { when: code } })])],
      ['a row', (code) => oneApp([repeater('rows', [text('x', `{{ ${code} }}`)])])],
      ['a state', (code) => oneApp([], { page: { states: { on: code } } })],
      ['a title', (code) => oneApp([], { page: { title: `{{ ${code} }}` } })],
      ['the `data` of a page', (code) => oneApp([], { page: { data: { a: `{{ ${code} }}` } } })],
      [
        'the title of a dialog',
        (code) => oneApp([], { dialogs: { ask: { title: `{{ ${code} }}`, body: [] } } }),
      ],
      [
        'the args of a source',
        (code) =>
          oneApp([], {
            sources: { list: { request: 'requests.list', args: { q: `{{ ${code} }}` } } },
          }),
      ],
      [
        'a step',
        (code) =>
          oneApp([], {
            handlers: { go: [{ effect: 'set', path: 'app.name', value: `{{ ${code} }}` }] },
          }),
      ],
      [
        'the `when` of a step',
        (code) =>
          oneApp([], {
            handlers: { go: [{ effect: 'toast', level: 'info', text: 'a', when: code }] },
          }),
      ],
      [
        'the args of a request',
        (code) =>
          oneApp([], {
            handlers: {
              go: [{ effect: 'request', request: 'requests.list', args: { q: `{{ ${code} }}` } }],
            },
          }),
      ],
    ];
    const setup: RunAppSetup = { requests: { list: { readOnly: true, run: () => [] } } };
    const document = (place: (code: string) => Json, code: string) => ({
      app: { name: 'Ada' },
      ...place(code),
    });

    it.each(PLACES)('does not start for %s', (_name, place) => {
      // First the same document with an expression that is allowed.
      expect(refusedPlaces(() => runApp(document(place, '$app.name'), setup))).toEqual([]);

      const accepted = PAYLOADS.filter(
        (code) => refusedPlaces(() => runApp(document(place, code), setup)).length === 0,
      );

      expect(accepted).toEqual([]);
    });

    it.each(['constructor', '__proto__'])(
      'gives nothing for the name "%s" that comes while the app runs',
      async (name) => {
        const read = '{{ $app.record[$form.name] }}';
        const app = runApp(
          oneApp([input('name'), text('x', read), button('go', { on: { click: 'handlers.go' } })], {
            app: { copy: null, record: { id: 7 } },
            handlers: {
              go: [
                {
                  effect: 'set',
                  path: 'app.copy',
                  value: '{{ $app.record[$event.data.name] }}',
                },
              ],
            },
          }),
        );
        app.page.type('name', 'id');
        expect(app.page.widget('x').props.value).toBe(7);

        app.page.type('name', name);
        app.page.send('go', 'click');
        await app.runtime.idle();

        expect(app.page.widget('x').props.value).toBeUndefined();
        expect(app.runtime.getAppValues()['copy'] ?? null).toBeNull();
      },
    );

    it('does not start for a page body either', () => {
      const accepted = PAYLOADS.filter(
        (code) => refusedPlaces(() => openPage([text('x', `{{ ${code} }}`)])).length === 0,
      );

      expect(accepted).toEqual([]);
    });
  });

  // The work of these tests goes up to the limits, so a slow computer needs some seconds.
  describe('with too much work', { timeout: 60_000 }, () => {
    const ROWS = Array.from({ length: 2_000 }, (_, index) => index);
    const NEST = '$app.rows.reduce((all, row) => row < 28 ? [all, all] : all, 1)';
    const COUNT = '$app.rows.filter(a => $app.rows.map(b => b - a).length > a).length';
    const setup: RunAppSetup = { answers: { list: [[]] } };

    it('gives an error to a widget whose expression nests a list in itself', () => {
      const app = runApp(
        oneApp([input('name'), text('x', `{{ ${NEST} }}`)], { app: { rows: ROWS } }),
      );
      app.page.type('name', 'Ada');

      expect(app.issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
      expect(app.runtime.getData()).toEqual({ name: 'Ada' });
    });

    it('stops 500 expressions together, and the page works', () => {
      const texts = Array.from({ length: 500 }, (_, index) => text(`x${index}`, `{{ ${COUNT} }}`));
      // Each one alone is far below the limit.
      const rows = ROWS.slice(0, 100);
      const app = runApp(oneApp([input('name'), ...texts], { app: { rows } }));
      app.page.type('name', 'Ada');

      expect(app.issues.map(({ code }) => code)).toEqual(['COMPUTATION_TOO_LARGE']);
      expect(app.runtime.getData()).toEqual({ name: 'Ada' });
    });

    it.each([
      ['nests a list in itself', NEST, 'VALUE_TOO_LARGE'],
      ['has too many steps', COUNT, 'COMPUTATION_TOO_LARGE'],
    ])('fails a step whose expression %s, and calls no request', async (_name, code, issue) => {
      const app = runApp(
        oneApp([button('go', { on: { click: 'handlers.go' } })], {
          app: { rows: ROWS },
          handlers: {
            go: [{ effect: 'request', request: 'requests.list', args: { q: `{{ ${code} }}` } }],
          },
        }),
        setup,
      );

      app.page.send('go', 'click');
      await app.runtime.idle();

      expect(app.calls).toEqual([]);
      expect(app.issues).toMatchObject([{ code: issue, severity: 'error' }]);
    });
  });

  describe('with a request', () => {
    const go = [button('go', { on: { click: 'handlers.go' } })];

    it('does not start when the host does not have it', () => {
      const document = oneApp(go, {
        handlers: { go: [{ effect: 'request', request: 'requests.https://evil.example/' }] },
        sources: { list: { request: 'requests.other' } },
      });

      const places = refusedPlaces(() => runApp(document, { requests: { list: {} } }));

      expect(places.filter((place) => place.includes('/handlers/go/0/request'))).toHaveLength(1);
      expect(places).toContain('UNKNOWN_REQUEST /sources/list/request');
    });

    it('does not start for a source that would change data, or for a handler on `load`', () => {
      const document = oneApp([input('name', { on: { load: 'handlers.go' } })], {
        handlers: { go: [{ effect: 'request', request: 'requests.delete' }] },
        sources: { list: { request: 'requests.delete', auto: true } },
        page: { uses: ['sources.list'] },
      });
      const run = vi.fn(() => null);

      const places = refusedPlaces(() => runApp(document, { requests: { delete: { run } } }));

      expect(places).toEqual([
        expect.stringContaining('/pages/home/body/0/on/load'),
        'REQUEST_NOT_READ_ONLY /sources/list/request',
      ]);
      expect(run).not.toHaveBeenCalled();
    });

    it('gives the page only the three keys of a rejection, and no issue has their text', async () => {
      const app = runApp(
        oneApp([...go, button('other', { on: { click: 'handlers.other' } })], {
          app: { copy: null },
          handlers: {
            go: [
              {
                effect: 'request',
                request: 'requests.list',
                onError: [{ effect: 'set', path: 'app.copy', value: '{{ $error }}' }],
              },
            ],
            other: [{ effect: 'request', request: 'requests.list' }],
          },
        }),
        {
          answers: {
            list: [1, 2].map(() =>
              refusal({
                message: 'Not allowed for Ada',
                code: 'E7',
                token: 'server-token',
                config: { headers: { Authorization: 'server-token' } },
              } as Parameters<typeof refusal>[0]),
            ),
          },
        },
      );

      app.page.send('go', 'click');
      app.page.send('other', 'click');
      await app.runtime.idle();

      const error = { message: 'Not allowed for Ada', code: 'E7' };
      expect(app.runtime.getAppValues()).toEqual({ copy: error });
      expect(app.issues.length).toBeGreaterThan(0);
      const forHost = JSON.stringify([app.issues, app.widgetErrors, app.health, app.events]);
      expect(forHost).not.toContain('Ada');
      expect(JSON.stringify([forHost, app.core.getState()])).not.toContain('server-token');
    });
  });

  describe('with a name of the prototype', () => {
    const NAMES = ['__proto__', 'constructor', 'prototype'];
    // `JSON.parse` keeps `__proto__` as an own key. An object literal does not.
    const map = (name: string, value: unknown) =>
      JSON.parse(`{ "${name}": ${JSON.stringify(value)} }`);
    const PARTS: [string, (name: string) => Json][] = [
      [
        'a page',
        (name) => ({
          pages: { home: { path: '/', body: [] }, ...map(name, { path: '/x', body: [] }) },
        }),
      ],
      [
        'a param',
        (name) => ({
          pages: { home: { path: '/', body: [] }, other: { path: `/other/:${name}`, body: [] } },
        }),
      ],
      ['a source', (name) => ({ sources: map(name, { request: 'requests.list' }) })],
      ['a handler', (name) => ({ handlers: map(name, []) })],
      ['a dialog', (name) => ({ dialogs: map(name, { body: [] }) })],
      [
        'an input',
        (name) => ({ pages: { home: { path: '/', body: [input(`${name}.isAdmin`)] } } }),
      ],
      [
        'a step `set`',
        (name) => ({ handlers: { go: [{ effect: 'set', path: `app.a.${name}`, value: 1 }] } }),
      ],
    ];

    it.each(PARTS)('does not start for %s', (_name, partOf) => {
      const keysBefore = prototypeKeys();
      const isAccepted = (name: string) => {
        const document = oneApp([], { app: { a: {} }, ...partOf(name) });
        // A spread copies the own key `__proto__` as an own key too.
        const setup = { requests: { list: { readOnly: true, run: () => [] } } };
        return refusedPlaces(() => runApp(document, setup)).length === 0;
      };
      // First the same document with a name that is allowed.
      expect(isAccepted('other')).toBe(true);

      expect(NAMES.filter(isAccepted)).toEqual([]);
      expect(prototypeKeys()).toBe(keysBefore);
    });

    // No plain object has the name `prototype`, so a state can have it.
    it.each(['__proto__', 'constructor', 'toString'])(
      'does not start for the state "%s"',
      (name) => {
        const document = oneApp([], { page: { states: map(name, 'true') } });

        expect(refusedPlaces(() => runApp(document))).toHaveLength(1);
      },
    );

    it('reads the names of an address as plain names', () => {
      const keysBefore = prototypeKeys();
      const document = oneApp([], {
        pages: {
          home: { path: '/', body: [] },
          customer: { path: '/customers/:id', body: [text('id', '{{ $route.params.id }}')] },
        },
      });
      const router = createMemoryRouter('/customers/__proto__?__proto__=1&constructor=2&a=3');
      const app = runApp(document, { options: { router } });

      expect(app.page.widget('id').props.value).toBe('__proto__');
      const { query } = app.core.getState().route;
      expect(Object.entries(query)).toEqual([
        ['__proto__', '1'],
        ['constructor', '2'],
        ['a', '3'],
      ]);
      expect(prototypeKeys()).toBe(keysBefore);
    });
  });

  it.each(['..', '.', ''])('does not open another address with the param "%s"', async (id) => {
    const router = createMemoryRouter('/');
    const app = runApp(
      oneApp([], {
        app: { id },
        pages: {
          home: { path: '/', body: [button('go', { on: { click: 'handlers.go' } })] },
          customer: { path: '/customers/:id/delete', body: [] },
        },
        handlers: {
          go: [{ effect: 'navigate', page: 'pages.customer', params: { id: '{{ $app.id }}' } }],
        },
      }),
      { options: { router } },
    );

    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('home');
    expect(app.issues.map(({ code }) => code)).toEqual(['STEP_FAILED']);
  });
});
