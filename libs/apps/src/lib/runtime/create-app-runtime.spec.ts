import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDocumentError } from './app-document-error.js';
import { createAppRuntime } from './create-app-runtime.js';
import { dialogsApp } from './fixtures/dialogs-app.js';
import { handlersApp } from './fixtures/handlers-app.js';
import { routesApp } from './fixtures/routes-app.js';
import { sourcesApp } from './fixtures/sources-app.js';
import { createRoutes } from './routes/create-routes.js';
import { createMemoryRouter } from './routes/routers.js';
import type { AppState, RuntimeCore } from './runtime-core.js';
import { WHERE_CAUSE_IS } from './secrets/cause-of-expression.js';
import { createSources } from './sources/create-sources.js';
import type { Surface } from './surface/surface.js';
import { fakeTranslator } from './testing/fake-translator.js';
import { runApp, type RunAppSetup } from './testing/run-app.js';
import { CATALOG, validator } from './testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from './testing/widgets.js';

const SOURCE_REQUESTS = {
  'orders.list': { readOnly: true },
  'orders.get': { readOnly: true },
  'stock.list': { readOnly: true },
  'orders.add': {},
};

const ROUTES_REQUESTS = { 'customers.get': { readOnly: true }, 'customers.update': {} };

/** The event that a binding sends for a click on the button `a` with the event name `clicked`. */
const CLICK = {
  name: 'click:clicked',
  data: {},
  widget: { uid: 'a', type: 'button' },
} as Json;

/** Opens a page of the document, as the step `navigate` does. */
function openPageOf(core: RuntimeCore, id: string, params: { [name: string]: string } = {}): void {
  core.update((state) => ({
    ...state,
    page: { key: core.newSurfaceKey(id), id },
    route: { page: id, params, query: {} },
  }));
}

/** Opens a dialog of the document, as the step `openDialog` does. */
function openDialogOf(core: RuntimeCore, id: string, values: Partial<AppState['dialog']> = {}) {
  core.update((state) => ({
    ...state,
    dialog: {
      key: core.newSurfaceKey(id),
      id,
      context: {},
      opener: state.page,
      ...(values as Json),
    },
  }));
}

/** A document with one page `home`. */
function oneApp(body: Json[], other: Json = {}) {
  const { page, ...parts } = other;
  return {
    formatVersion: 1,
    start: 'pages.home',
    pages: { home: { path: '/', body, ...page } },
    ...parts,
  };
}

describe('createAppRuntime', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['sources', sourcesApp(), SOURCE_REQUESTS, 'orders'],
    [
      'handlers',
      handlersApp(),
      { 'orders.save': {}, 'prices.get': {}, 'customers.open': {} },
      'order',
    ],
    ['dialogs', dialogsApp(), {}, 'customer'],
    [
      'routes',
      routesApp(),
      { 'customers.get': { readOnly: true }, 'customers.update': {} },
      'customers',
    ],
  ])('opens the first page of the app for the %s', (_name, document, requests, id) => {
    const { page, issues, health } = runApp(document, { requests });

    expect(page.view()).toMatchObject({ id, kind: 'page', focusHeading: false });
    expect(issues).toEqual([]);
    expect(health).toEqual([{ status: 'ok' }]);
  });

  it('opens the page of the address', () => {
    const { page, runtime } = runApp(routesApp(), {
      requests: { 'customers.get': { readOnly: true }, 'customers.update': {} },
      options: { router: createMemoryRouter('/customers?sort=name') },
    });

    expect(page.widget('sort').props.value).toBe('name');
    expect(runtime.view.documentTitle()).toBe('Customers');
  });

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the document', () => {
    it('throws every issue of a wrong document', () => {
      const document = oneApp([input('a', { type: 'textinptu' })], { start: 'pages.hme' });

      const create = () => createAppRuntime(document, { catalog: CATALOG });

      expect(create).toThrow(AppDocumentError);
      expect(create).toThrow(/^The app document has 2 errors\. The first one: /);
      expect(() => createAppRuntime(JSON.stringify(document), { catalog: CATALOG })).toThrow(
        AppDocumentError,
      );
    });

    it('refuses a request and a function that the host did not give', () => {
      const body = [text('a', '{{ $fn.today() }}')];

      expect(() => createAppRuntime(oneApp(body), { catalog: CATALOG })).toThrow(/today/);
      expect(() => createAppRuntime(sourcesApp(), { catalog: CATALOG })).toThrow(/orders\.list/);
    });

    it('names the rule and the option for a rule with no validator, also in a dialog', () => {
      const rule = input('a', { validator: { type: 'string' } });
      const inPage = oneApp([input('b'), rule]);
      const inDialog = oneApp([input('b')], { dialogs: { more: { body: [rule] } } });
      const create = (document: Json) => () => createAppRuntime(document, { catalog: CATALOG });

      expect(create(inPage)).toThrow(
        /^The app document has a validation rule at \/pages\/home\/body\/1\/validator,/,
      );
      expect(create(inPage)).toThrow(/validator: initValidators\(\)/);
      expect(create(inPage)).toThrow(TypeError);
      expect(create(inDialog)).toThrow(/ at \/dialogs\/more\/body\/0\/validator,/);
      expect(() => createAppRuntime(inDialog, { catalog: CATALOG, validator })).not.toThrow();
    });

    it('names the function for a wrong option of the validator', () => {
      const options = { catalog: CATALOG, allowedWidgets: 'text' as Json };

      expect(() => createAppRuntime(oneApp([]), options)).toThrow(
        'Invalid option "allowedWidgets" of createAppRuntime.',
      );
    });

    it('is a copy with a name for each widget', () => {
      const document = oneApp([button(undefined as Json, { label: 'Send' }), input('name')]);
      const before = structuredClone(document);

      const { runtime, page } = runApp(document);
      document.pages.home.body[1].label = 'Changed';

      expect(document.pages.home.body[0]).toEqual(before.pages.home.body[0]);
      const [first, second] = (runtime.document as Json).pages.home.body;
      expect(first.uid).toEqual(expect.any(String));
      // An input has the name of its path.
      expect(second).toEqual(before.pages.home.body[1]);
      expect(page.widget('name').label).not.toBe('Changed');
    });

    it('opens the page `start` for an address with no page', () => {
      const { page } = runApp(routesApp(), {
        requests: ROUTES_REQUESTS,
        options: { router: createMemoryRouter('/nothing') },
      });

      expect(page.view().id).toBe('customers');
    });
  });

  describe('the values of a page', () => {
    it('are the records of its sources, the values of the app, the route and the handlers', () => {
      const body = [
        text('status', '{{ $sources.orders.status }}'),
        text('rows', '{{ $sources.orders.data }}'),
        text('filter', '{{ $app.filter }}'),
        text('page', '{{ $route.page }}'),
        text('state', '{{ $handlers.add.status }}'),
        button('add', { on: { click: 'handlers.add' } }),
      ];
      const { page, core } = runApp(
        oneApp(body, {
          page: { uses: ['sources.orders'] },
          app: { filter: 'open' },
          sources: { orders: { request: 'requests.orders.list' } },
          handlers: { add: [{ effect: 'set', path: 'app.filter', value: 'all' }] },
        }),
        { requests: { 'orders.list': { readOnly: true } } },
      );
      const values = () =>
        ['status', 'rows', 'filter', 'page', 'state'].map((uid) => page.widget(uid).props.value);
      expect(values()).toEqual(['idle', undefined, 'open', 'home', 'idle']);

      core.update((state) => ({
        ...state,
        app: { filter: 'all' },
        sources: { orders: { status: 'ready', data: [{ id: 1 }] } },
        handlers: { add: { status: 'running' } },
      }));

      expect(values()).toEqual(['ready', [{ id: 1 }], 'all', 'home', 'running']);
    });

    it('change nothing in a page that does not read them', () => {
      const count = vi.fn(() => 1);
      const { core } = runApp(oneApp([text('a', '{{ $fn.count($app) }}')], { app: { a: 1 } }), {
        options: { functions: { count } },
      });
      count.mockClear();

      core.update((state) => ({ ...state, sources: { other: { status: 'loading' } } }));
      core.update((state) => ({ ...state }));
      core.update((state) => state);
      expect(count).not.toHaveBeenCalled();
      core.update((state) => ({ ...state, app: { a: 2 } }));
      expect(count).toHaveBeenCalledTimes(1);
    });

    it('are not in the data that the page sends', () => {
      const { runtime } = runApp(oneApp([input('name')], { app: { secret: 1 } }));

      expect(runtime.getData()).toEqual({ name: null });
      expect(runtime.getAppValues()).toEqual({ secret: 1 });
    });

    it('have the source of the draft and the handler of the submit, with their first status', () => {
      const document = routesApp() as Json;
      document.pages.customer.body.push(
        text('state', '{{ $sources.customer.status }} {{ $handlers.save.status }}'),
      );
      const { core, page } = runApp(document, { requests: ROUTES_REQUESTS });

      openPageOf(core, 'customer', { id: '42' });
      expect(page.widget('state').props.value).toBe('loading idle');

      core.update((state) => ({ ...state, handlers: { save: { status: 'running' } as Json } }));
      expect(page.widget('state').props.value).toBe('loading running');
    });

    it('have the context of the dialog only in the dialog', () => {
      const document = dialogsApp() as Json;
      document.dialogs.rename.body.push(text('old', '{{ $dialog.oldName }}'));
      const { core, dialog, issues } = runApp(document);

      openDialogOf(core, 'rename', { context: { oldName: 'Ada' } });

      expect(dialog.widget('old').props.value).toBe('Ada');
      expect(issues).toEqual([]);
    });

    it('are a copy for the host', () => {
      const { runtime } = runApp(oneApp([input('name')], { app: { filter: { status: 'open' } } }));

      (runtime.getAppValues() as Json).filter.status = 'changed';

      expect(runtime.getAppValues()).toEqual({ filter: { status: 'open' } });
    });
  });

  describe('the order of the work after a change', () => {
    // A change of a page by the runtime starts one more round, which finds nothing to do.
    const once = (log: string[]) => [...new Set(log)];

    /** An app whose parts and callbacks write down each call. */
    function appWithLog(setup: RunAppSetup = {}) {
      const log: string[] = [];
      const app = runApp(oneApp([text('a', '{{ $fn.note($app.step) }}')], { app: { step: 0 } }), {
        ...setup,
        options: {
          functions: { note: (step) => log.push(`page reads ${step}`) },
          onHealth: () => log.push('onHealth'),
          onTitle: () => log.push('onTitle'),
          onWidgetErrors: () => log.push('onWidgetErrors'),
        },
        parts: {
          sources: () => ({
            recordsFor(state) {
              log.push(`records for ${state.app['step']}`);
              return state.sources;
            },
            loadWhatIsNeeded: () => log.push('load'),
            startedByAgent: () => undefined,
            reload: () => Promise.resolve(),
            request: () => Promise.resolve(undefined),
            refresh: () => undefined,
          }),
        },
      });
      const setStep = (step: number) => app.core.update((state) => ({ ...state, app: { step } }));
      return { ...app, log, setStep };
    }

    it('is the records, the page, the loads, then the host', () => {
      const { log, setStep, runtime } = appWithLog({ start: false });
      expect(once(log)).toEqual(['records for 0', 'page reads 0']);
      log.length = 0;
      runtime.view.subscribe(() => log.push('listener'));

      runtime.start();
      expect(log).toEqual(['records for 0', 'load', 'onHealth', 'onWidgetErrors', 'onTitle']);
      log.length = 0;
      setStep(1);

      expect(once(log)).toEqual(['records for 1', 'page reads 1', 'load']);
    });

    it('starts no load before `start()` and after `stop()`', () => {
      const { log, setStep, runtime } = appWithLog();
      runtime.stop();
      log.length = 0;

      setStep(1);

      expect(once(log)).toEqual(['records for 1', 'page reads 1']);
    });

    it('does a change of a listener after the open change', () => {
      const seen: unknown[] = [];
      const { core, runtime } = runApp(
        oneApp([text('a', '{{ $app.a }}')], { app: { a: 0 }, page: { title: '{{ $app.a }}' } }),
        {
          options: {
            onTitle(title) {
              if (title === '1') {
                core.update((state) => ({ ...state, app: { a: 2 } }));
                seen.push(core.getState().app);
              }
            },
          },
        },
      );

      core.update((state) => ({ ...state, app: { a: 1 } }));

      expect(seen).toEqual([{ a: 1 }]);
      expect(runtime.getAppValues()).toEqual({ a: 2 });
    });
  });

  describe('the title', () => {
    const titled = (title: string | undefined) =>
      oneApp([input('name')], { page: { title }, app: { count: 1 } });

    it('goes to `onTitle` at the first `start()` and after each change', () => {
      const onTitle = vi.fn();
      const { core, runtime } = runApp(titled('Orders ({{ $app.count }})'), {
        start: false,
        options: { onTitle },
      });
      expect(onTitle).not.toHaveBeenCalled();

      runtime.start();
      core.update((state) => ({ ...state, app: { count: 2 } }));
      core.update((state) => ({ ...state, app: { count: 2 } }));
      runtime.stop();
      runtime.start();

      expect(onTitle.mock.calls).toEqual([['Orders (1)'], ['Orders (2)']]);
      expect(runtime.view.documentTitle()).toBeUndefined();
      expect(runtime.view.surfaces()[0].title).toBe('Orders (2)');
    });

    it('is for the component when the host has no `onTitle`, and calls its listeners', () => {
      const { core, runtime } = runApp(titled('Orders ({{ $app.count }})'));
      const listener = vi.fn();
      runtime.view.subscribe(listener);

      core.update((state) => ({ ...state, app: { count: 2 } }));

      expect(runtime.view.documentTitle()).toBe('Orders (2)');
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('is empty for a page with none', () => {
      const onTitle = vi.fn();
      const { page } = runApp(titled(undefined), { options: { onTitle } });

      expect(onTitle.mock.calls).toEqual([['']]);
      expect(page.view()).not.toHaveProperty('title');
    });

    it('has the new language after a change of the language', () => {
      const { translator, setLanguage } = fakeTranslator('en');
      const onTitle = vi.fn();
      const { runtime } = runApp(titled("{{ $fn.t('title') }}"), {
        options: {
          onTitle,
          localization: translator,
          functions: { t: (key) => translator.translate(key as string) },
        },
      });

      setLanguage('es');

      expect(runtime.view.surfaces()[0].title).toBe('title in es');
      expect(onTitle.mock.calls).toEqual([['title in en'], ['title in es']]);
    });

    it.each([
      { devTools: true, lines: 1 },
      { devTools: false, lines: 0 },
    ])(
      'gives an issue with a code for a value that has no text, with devTools $devTools',
      ({ devTools, lines }) => {
        const { issues, runtime } = runApp(
          oneApp([input('name')], {
            page: { title: '{{ $app.record }}' },
            app: { record: { toString: 'x' } },
          }),
          { options: { devTools } },
        );

        expect(runtime.view.documentTitle()).toBeUndefined();
        expect(issues).toMatchObject([{ code: 'WIDGET_ERROR', path: '/pages/home/title' }]);
        expect(console.error).toHaveBeenCalledTimes(lines);
      },
    );

    it('names a title that is too large by its code', () => {
      const { issues } = runApp(titled('{{ $app.count }}'.repeat(20)), {
        options: { limits: { valuePlaces: 10 } },
      });

      expect(issues).toMatchObject([{ code: 'VALUE_TOO_LARGE', path: '/pages/home/title' }]);
    });

    it('stays, and gives one issue, while its expression throws', () => {
      const { core, runtime, issues } = runApp(titled('Total {{ $app.count.toFixed(1) }}'));

      for (const count of ['Confidential', 'Confidential 2']) {
        core.update((state) => ({ ...state, app: { count } }));
      }

      expect(runtime.view.documentTitle()).toBe('Total 1.0');
      expect(issues).toEqual([
        {
          code: 'WIDGET_ERROR',
          severity: 'error',
          message: `The title of the page "home" cannot be computed. ${WHERE_CAUSE_IS}`,
          path: '/pages/home/title',
          page: 'pages.home',
        },
      ]);
      expect(JSON.stringify(issues)).not.toContain('Confidential');

      core.update((state) => ({ ...state, app: { count: 2 } }));
      core.update((state) => ({ ...state, app: { count: 'Confidential' } }));
      expect(runtime.view.documentTitle()).toBe('Total 2.0');
      expect(issues).toHaveLength(2);
    });

    it('is an empty text for a value that is missing', () => {
      const { runtime } = runApp(titled('{{ $route.query.tab }}'));

      expect(runtime.view.documentTitle()).toBe('');
    });
  });

  describe('a page change', () => {
    it('opens a new form, moves the focus to the heading and closes the old form', () => {
      const { core, runtime, page } = runApp(routesApp(), { requests: ROUTES_REQUESTS });
      const first = page.view();
      const firstSurface = core.surface(first.key);
      const listener = vi.fn();
      runtime.view.subscribe(listener);

      openPageOf(core, 'newCustomer');

      expect(page.view()).toMatchObject({
        id: 'newCustomer',
        kind: 'page',
        title: 'New customer',
        focusHeading: true,
      });
      expect(page.view().key).not.toBe(first.key);
      expect(core.surface(first.key)).toBeUndefined();
      // A run that still has the old page sends nothing from it.
      expect(firstSurface?.validate()).toBe(false);
      expect(core.surface(core.getState().page.key)?.id).toBe('newCustomer');
      expect(listener).toHaveBeenCalledTimes(1);
      expect(runtime.view.documentTitle()).toBe('New customer');
    });

    it('opens the same page again with no text of the user', () => {
      const { core, page, runtime } = runApp(routesApp(), { requests: ROUTES_REQUESTS });
      openPageOf(core, 'newCustomer');
      page.type('name', 'Ada');

      openPageOf(core, 'newCustomer');

      expect(runtime.getData()).toEqual({ name: null });
    });

    it('drops an event of the old page', () => {
      const { core, page, runtime, events } = runApp(
        oneApp([button('a', { on: { click: 'clicked' } })], {
          pages: {
            home: { path: '/', body: [button('a', { on: { click: 'clicked' } })] },
            other: { path: '/other', body: [button('a', { on: { click: 'clicked' } })] },
          },
        }),
      );
      const { key } = page.view();
      openPageOf(core, 'other');

      runtime.view.handleFormEvent(key, CLICK);
      expect(events).toEqual([]);

      runtime.view.handleFormEvent(page.view().key, CLICK);
      expect(events).toMatchObject([{ name: 'clicked', page: 'pages.other' }]);
    });
  });

  describe('a dialog', () => {
    it('opens beside the page with its first values and its context', () => {
      const { core, page, dialog, runtime } = runApp(dialogsApp());
      page.type('name', 'Ada');

      openDialogOf(core, 'rename', { context: { oldName: 'Ada' }, data: { name: 'Linus' } });

      expect(runtime.view.surfaces()).toHaveLength(2);
      expect(dialog.view()).toMatchObject({
        id: 'rename',
        kind: 'dialog',
        title: 'Rename Ada',
        focusHeading: false,
      });
      expect(dialog.widget('hello').props.value).toBe('Linus');
      expect(page.widget('hello').props.value).toBe('Ada');
      expect(runtime.view.documentTitle()).toBe('Customer');
      expect(runtime.getData()).toMatchObject({ name: 'Ada' });

      core.update((state) => ({ ...state, dialog: null }));
      expect(runtime.view.surfaces()).toHaveLength(1);
      expect(page.view().store.getState().data['name']).toBe('Ada');
    });

    it('gets nothing of the text that the page kept, and closes before the next one opens', () => {
      const { core, dialog } = runApp(dialogsApp());
      core.update((state) => ({
        ...state,
        page: {
          key: core.newSurfaceKey('customer'),
          id: 'customer',
          typedText: { name: { value: 'Kept' } },
        },
      }));
      openDialogOf(core, 'rename');
      const first = core.surface(dialog.view().key);
      expect(dialog.widget('name').data ?? null).toBeNull();
      expect(first?.data()).toEqual({ name: null });

      openDialogOf(core, 'info');

      expect(first?.validate()).toBe(false);
      expect(dialog.view().id).toBe('info');
    });

    it('does nothing for a submit, because a dialog has no handler for it', () => {
      const { core, dialog, issues, events } = runApp(dialogsApp());
      openDialogOf(core, 'rename');

      dialog.submit();

      expect([issues, events]).toEqual([[], []]);
    });

    it('has other DOM ids than the page', () => {
      const { core, page, dialog } = runApp(dialogsApp(), { options: { name: 'crm' } });

      openDialogOf(core, 'rename');

      const names = [page, dialog].map((form) => form.view().store.getState().formName);
      expect(names).toEqual(['crm-customer', 'crm-rename']);
    });

    it('names the dialog in its issues', () => {
      const { core, dialog, issues } = runApp(dialogsApp());
      openDialogOf(core, 'rename');

      dialog.type('name', 'fail');

      expect(issues).toMatchObject([
        { code: 'WIDGET_ERROR', dialog: 'dialogs.rename', path: '/dialogs/rename/body/1' },
      ]);
      expect(issues[0]).not.toHaveProperty('page');
    });
  });

  describe('a page with a draft', () => {
    function draftPage() {
      const app = runApp(routesApp(), { requests: ROUTES_REQUESTS });
      openPageOf(app.core, 'customer', { id: '42' });
      const load = (data: Json) =>
        app.core.update((state) => ({
          ...state,
          sources: { customer: { status: 'ready', data } },
        }));
      return { ...app, load };
    }

    it('gets its values when the source has data, and can be changed from then on', () => {
      const { page, load, runtime } = draftPage();
      expect(page.widget('name').readonly).toBe(true);

      load({ id: 42, name: 'Ada', phone: null });

      expect(page.widget('name').readonly).not.toBe(true);
      expect(runtime.getData()).toMatchObject({ id: 42, name: 'Ada', phone: null });
      expect(runtime.view.documentTitle()).toBe('Customer 42');
    });

    it('takes the data of a reload and keeps the text of the user', () => {
      const { page, load, runtime } = draftPage();
      load({ name: 'Ada', phone: '1' });
      page.type('name', 'Ada L');

      load({ name: 'Ada B', phone: '2' });

      expect(runtime.getData()).toMatchObject({ name: 'Ada L', phone: '2' });
    });

    it('gets the text of an earlier visit after its first data, also in a row', () => {
      const { core, runtime, issues, page } = runApp(
        oneApp([input('name'), input('phone'), repeater('lines', [input('lines.items.price')])], {
          page: { draft: { from: 'sources.order' }, uses: ['sources.order'] },
          sources: { order: { request: 'requests.orders.get', auto: true } },
        }),
        { requests: { 'orders.get': { readOnly: true } } },
      );
      const load = (data: Json) =>
        core.update((state) => ({ ...state, sources: { order: { status: 'ready', data } } }));
      const data = { name: 'Ada', phone: '1', lines: [{ price: '1' }, { price: '2' }] };
      load(data);
      page.type('name', 'Typed');
      page.type('lines.items.price[1]', '9');
      const typedText = core.surface(core.getState().page.key)?.typedText();
      core.update((state) => ({
        ...state,
        sources: {},
        page: { key: core.newSurfaceKey('home'), id: 'home', typedText },
      }));
      const surface = core.surface(core.getState().page.key);
      // A page that is left before its source has data keeps the text.
      expect(surface?.typedText()).toEqual(typedText);

      load(data);

      const withText = { name: 'Typed', phone: '1', lines: [{ price: '1' }, { price: '9' }] };
      expect(runtime.getData()).toEqual(withText);
      expect(surface?.hasUnsavedChanges()).toBe(true);
      expect(surface?.typedText()).toEqual(typedText);
      expect(issues).toEqual([]);

      page.type('name', 'Later');
      load({ name: 'Ada', phone: '2', lines: [{ price: '1' }, { price: '2' }] });
      expect(runtime.getData()).toEqual({ ...withText, name: 'Later', phone: '2' });
    });

    it('waits again, with no text of the user, when its source loads another record', () => {
      const { core, page, load, runtime } = draftPage();
      load({ id: 1, name: 'Ada', phone: '111' });
      page.type('name', 'Ada typed');

      core.update((state) => ({ ...state, sources: { customer: { status: 'loading' } as Json } }));

      expect(page.widget('name').readonly).toBe(true);
      expect(core.surface(core.getState().page.key)?.validate()).toBe(false);

      load({ id: 2, name: 'Bob', phone: '222' });
      expect(page.widget('name').readonly).not.toBe(true);
      expect(runtime.getData()).toMatchObject({ id: 2, name: 'Bob', phone: '222' });
    });

    it.each([
      [[1, 2], 'an array of 2 items'],
      [null, 'null'],
      [true, 'a boolean'],
    ])('names the kind of %j in the issue', (data, words) => {
      const { load, issues } = draftPage();

      load(data);

      expect(issues.map(({ message }) => message)).toEqual([
        `The draft of the page "customer" needs an object, and the source "customer" gave ${words}.`,
      ]);
    });

    it('gives one issue for a source that gives no object', () => {
      const { page, load, issues, core } = draftPage();

      load('Confidential');
      core.update((state) => ({ ...state, app: { x: 1 } }));

      expect(issues).toEqual([
        {
          code: 'INVALID_REQUEST_RESULT',
          severity: 'error',
          message:
            'The draft of the page "customer" needs an object, and the source "customer" gave a string.',
          path: '/pages/customer/draft/from',
          page: 'pages.customer',
        },
      ]);
      expect(page.widget('name').readonly).toBe(true);
    });
  });

  describe('an event of a widget', () => {
    /** The app of the handlers with a part that writes down each start. */
    function appWithStarts(document: Json = handlersApp()) {
      const starts: unknown[] = [];
      const app = runApp(document, {
        requests: { 'orders.save': {}, 'prices.get': {}, 'customers.open': {} },
        parts: {
          handlers: () => ({
            startFromEvent: (surface: Surface, id, event, cause) =>
              starts.push({ surface: surface.id, id, event, cause }),
            startFromSubmit: (surface: Surface, id, cause) =>
              starts.push({ surface: surface.id, id, cause }),
            noteUserAction: () => undefined,
            openRuns: () => [],
          }),
        },
      });
      return { ...app, starts };
    }

    it('tells the handlers about each action of the user that starts no handler', () => {
      const noteUserAction = vi.fn();
      const document = { ...handlersApp(), dialogs: { ask: { body: [] } } };
      const { core, runtime, page } = runApp(document, {
        requests: { 'orders.save': {}, 'prices.get': {}, 'customers.open': {} },
        parts: {
          handlers: () => ({
            startFromEvent: () => undefined,
            startFromSubmit: () => undefined,
            noteUserAction,
            openRuns: () => [],
          }),
        },
      });
      const { view } = runtime;

      // A component can also call these after the app itself closed the dialog or the question.
      view.closeDialog();
      view.answerLeave('stay');
      expect(noteUserAction).not.toHaveBeenCalled();

      core.update((state) => ({
        ...state,
        dialog: { key: 'ask', id: 'ask', context: {}, opener: page.view() },
        leaveQuestion: { page: 'home' },
      }));
      view.closeDialog();
      expect(noteUserAction).toHaveBeenCalledTimes(1);
      view.answerLeave('stay');
      expect(noteUserAction).toHaveBeenCalledTimes(2);
      view.openAddress('/');
      expect(noteUserAction).toHaveBeenCalledTimes(3);

      runtime.dispose();
      expect(view.openAddress('/')).toBe(false);
      expect(noteUserAction).toHaveBeenCalledTimes(3);
    });

    it('starts its handler with the event and the cause', () => {
      const { page, runtime, starts, events } = appWithStarts();
      runtime.view.surfaces()[0].store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: 'lines', data: [{}, {}] },
      });

      page.type('lines.items.product[1]', 'pen');

      expect(starts).toEqual([
        {
          surface: 'order',
          id: 'findPrice',
          event: {
            name: 'handlers.findPrice',
            data: { title: null, lines: [{ product: null }, { product: 'pen' }] },
            widget: { uid: 'lines.items.product', type: 'textinput', path: 'lines.1.product' },
            row: { index: 1, indexes: [1], path: 'lines.1' },
            page: 'pages.order',
          },
          cause: { caller: 'user', by: 'change' },
        },
      ]);
      expect(events).toEqual([]);
    });

    it('starts the handler of the submit only for a valid form', () => {
      const { page, runtime, starts } = appWithStarts();

      page.submit();
      // A component can also call the runtime with no check of the form before.
      runtime.view.handleFormSubmit(page.view().key);
      expect(starts).toEqual([]);
      page.type('title', 'Pens');
      page.submit();

      expect(starts).toEqual([
        { surface: 'order', id: 'save', cause: { caller: 'user', by: 'submit' } },
      ]);
    });

    it('goes to the host when it names no handler, with the page or the dialog', () => {
      const body = [button('a', { on: { click: 'clicked' } })];
      const { page, dialog, core, events } = runApp(oneApp(body, { dialogs: { more: { body } } }));
      openDialogOf(core, 'more');

      page.send('a', 'click');
      dialog.send('a', 'click');

      expect(events).toEqual([
        { name: 'clicked', data: {}, widget: { uid: 'a', type: 'button' }, page: 'pages.home' },
        { name: 'clicked', data: {}, widget: { uid: 'a', type: 'button' }, dialog: 'dialogs.more' },
      ]);
    });
  });

  describe('the life of the app', () => {
    const withRoutes = (more: (core: RuntimeCore) => Json): RunAppSetup => ({
      start: false,
      parts: { routes: (core) => ({ ...createRoutes(core), ...more(core) }) },
    });

    it('loads nothing for the old page when the address is another one at `start()`', () => {
      const loads: string[] = [];
      const setup = withRoutes((core) => ({ start: () => openPageOf(core, 'newCustomer') }));
      const { runtime, page } = runApp(routesApp(), {
        ...setup,
        requests: ROUTES_REQUESTS,
        parts: {
          ...setup.parts,
          sources: (core) => ({
            ...createSources(core),
            loadWhatIsNeeded: () => loads.push(core.getState().page.id),
          }),
        },
      });

      runtime.start();

      expect(page.view().id).toBe('newCustomer');
      expect([...new Set(loads)]).toEqual(['newCustomer']);
    });

    it('answers an open question at `dispose()`, so that a run that waits for it ends', () => {
      const calls: string[] = [];
      const { runtime, core } = runApp(
        oneApp([input('name')]),
        withRoutes((part) => ({
          answerLeave: (answer: string) => calls.push(`${answer} ${part.disposed.aborted}`),
          stop: () => calls.push('stop'),
        })),
      );
      runtime.start();
      core.update((state) => ({ ...state, leaveQuestion: { text: 'Leave?' } as Json }));

      runtime.dispose();
      runtime.dispose();

      expect(calls).toEqual(['leave true', 'stop']);
    });
  });

  describe('the messages', () => {
    const app = (options: Json = {}) => runApp(oneApp([input('name')]), { options });
    const toast = (text: string) => ({ level: 'success' as const, text });

    it('go to `onToast`', () => {
      const { core, toasts, runtime } = app();

      core.showToast(toast('Saved'));
      core.showFailedStep();

      expect(toasts).toEqual([
        { level: 'success', text: 'Saved' },
        { level: 'error', text: 'This did not work. Please try again.', failed: true },
      ]);
      expect(runtime.view.messages()).toEqual([]);
    });

    it('wait for the component when the host has no `onToast`', () => {
      const { core, runtime } = app({ onToast: undefined });
      const listener = vi.fn();
      runtime.view.subscribe(listener);
      expect(runtime.view.messages()).toBe(runtime.view.messages());

      core.showToast(toast('First'));
      core.showToast(toast('Second'));
      const shown = runtime.view.messages();
      expect(shown.map(({ text: written }) => written)).toEqual(['First', 'Second']);
      expect(listener).toHaveBeenCalledTimes(2);

      core.showToast(toast('Third'));
      runtime.view.messagesTaken(shown.map(({ id }) => id));
      expect(runtime.view.messages()).toMatchObject([toast('Third')]);
      const left = runtime.view.messages();
      runtime.view.messagesTaken(['unknown']);
      expect(runtime.view.messages()).toBe(left);
    });

    it('keep the last 20 when no component takes them', () => {
      const { core, runtime } = app({ onToast: undefined });

      for (let count = 1; count <= 25; count += 1) {
        core.showToast(toast(`Message ${count}`));
      }

      const texts = runtime.view.messages().map(({ text: written }) => written);
      expect(texts).toHaveLength(20);
      expect([texts[0], texts[19]]).toEqual(['Message 6', 'Message 25']);
    });

    it('have the text of the translator for a failed step', () => {
      const { translator } = fakeTranslator('es');
      const { core, toasts } = app({ localization: translator });
      const same = { ...translator, translate: (key: string) => key };
      const other = app({ localization: same });

      core.showFailedStep();
      other.core.showFailedStep();
      const throws = { ...translator, translate: vi.fn(translator.translate) };
      const last = app({ localization: throws });
      throws.translate.mockImplementation(() => {
        throw new Error('Confidential');
      });
      last.core.showFailedStep();

      expect(toasts[0].text).toBe('golemui.app.stepFailed in es');
      expect(other.toasts[0].text).toBe('This did not work. Please try again.');
      expect(last.toasts[0].text).toBe('This did not work. Please try again.');
      expect(last.issues).toMatchObject([{ code: 'CALLBACK_FAILED' }]);
      expect(JSON.stringify(last.issues)).not.toContain('Confidential');
    });
  });

  describe('getData', () => {
    it('reads the page on the screen, and throws for another one', () => {
      const { runtime } = runApp(routesApp(), { requests: ROUTES_REQUESTS });

      expect(runtime.getData('pages.customers')).toEqual({});
      expect(() => runtime.getData('pages.customer')).toThrow(
        new RangeError('getData reads the page on the screen, and it is "pages.customers".'),
      );
    });
  });

  describe('the view', () => {
    it('calls its listeners for a question and for each change of the messages', () => {
      const { core, runtime } = runApp(oneApp([input('name')]), {
        options: { onToast: undefined },
      });
      const listener = vi.fn();
      runtime.view.subscribe(listener);

      core.update((state) => ({ ...state, leaveQuestion: { page: 'home' } }));
      expect(runtime.view.leaveQuestion()).toEqual({ page: 'home' });
      expect(listener).toHaveBeenCalledTimes(1);

      core.showToast({ level: 'info', text: 'Saved' });
      const messages = runtime.view.messages();
      expect(messages).toEqual([{ level: 'info', text: 'Saved', id: '1' }]);
      runtime.view.messagesTaken(['7']);
      expect(runtime.view.messages()).toBe(messages);
      expect(listener).toHaveBeenCalledTimes(2);
      runtime.view.messagesTaken(['1']);
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it('has the key of the first page and of each later one', () => {
      const { core, page } = runApp(routesApp(), { requests: ROUTES_REQUESTS });
      const { key } = page.view();

      openPageOf(core, 'newCustomer');

      expect([key, page.view().key]).toEqual(['customers:1', 'newCustomer:2']);
    });

    it('keeps the records that the part of the sources gives', () => {
      const orders = { status: 'ready', data: [1] } as Json;
      const { core } = runApp(oneApp([input('name')]), {
        parts: {
          sources: (part) => ({
            ...createSources(part),
            recordsFor: ({ sources }) => (sources['orders'] === undefined ? { orders } : sources),
          }),
        },
      });

      expect(core.getState().sources).toEqual({ orders });
    });
  });

  it('gives a warning of the document as an issue at the first `start()`', () => {
    const send = {
      kind: 'action',
      type: 'button',
      uid: 'send',
      label: 'Send',
      actionType: 'submit',
    };
    const { runtime, issues } = runApp(oneApp([input('name'), send]), { start: false });
    expect(issues).toEqual([]);

    runtime.start();

    expect(issues).toEqual([
      expect.objectContaining({ severity: 'warning', path: '/pages/home/body/1' }),
    ]);
  });

  describe('refresh', () => {
    it('gives the ids to the sources, and throws for an unknown one', () => {
      const refresh = vi.fn();
      const { runtime } = runApp(sourcesApp(), {
        requests: SOURCE_REQUESTS,
        parts: {
          sources: () => ({
            recordsFor: (state) => state.sources,
            loadWhatIsNeeded: () => undefined,
            startedByAgent: () => undefined,
            reload: () => Promise.resolve(),
            request: () => Promise.resolve(undefined),
            refresh,
          }),
        },
      });

      runtime.refresh(['orders.list']);

      expect(refresh.mock.calls).toEqual([[['orders.list'], { caller: 'user', by: 'source' }]]);
      expect(() => runtime.refresh(['orders.list', 'orders.lst', 7 as Json])).toThrow(
        new TypeError(
          'refresh needs ids of the option "requests", and it has no "orders.lst", the number 7.',
        ),
      );
      expect(() => runtime.refresh('orders.list' as Json)).toThrow(
        new TypeError(
          'refresh needs a list of ids of the option "requests", and it got the string "orders.list".',
        ),
      );
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  it('gives the calls of the component to the parts, and none after `dispose()`', async () => {
    const calls: unknown[] = [];
    const { runtime, core, events } = runApp(oneApp([button('a', { on: { click: 'clicked' } })]), {
      parts: {
        dialogs: () => ({
          open: () => Promise.resolve(null),
          close: () => calls.push('close'),
          drop: () => undefined,
        }),
        routes: (part) => ({
          ...createRoutes(part),
          answerLeave: (answer) => calls.push(answer),
          openAddress: (address) => calls.push(address) > 0,
          start: () => calls.push('start'),
          stop: () => calls.push('stop'),
        }),
      },
    });
    const { view } = runtime;
    const [{ key }] = view.surfaces();
    const act = () => {
      view.handleFormEvent(key, CLICK);
      view.closeDialog();
      view.answerLeave('stay');
      return view.openAddress('/a');
    };

    expect(act()).toBe(true);
    expect(calls).toEqual(['start', 'close', 'stay', '/a']);
    expect(events).toHaveLength(1);
    calls.length = 0;
    events.length = 0;
    runtime.dispose();
    expect(act()).toBe(false);
    runtime.refresh(['wrong']);
    core.update((state) => ({ ...state, app: { late: 1 } }));
    core.showToast({ level: 'info', text: 'late' });
    core.callHost(() => calls.push('late'));

    expect(calls).toEqual(['stop']);
    expect(events).toEqual([]);
    expect(runtime.getAppValues()).toEqual({});
    await expect(runtime.applyOperations([])).resolves.toEqual({
      ok: false,
      issues: [
        {
          code: 'RUNTIME_DISPOSED',
          severity: 'error',
          message: 'The batch came after dispose(), so nothing changed.',
          pathIn: 'operations',
          path: '',
        },
      ],
    });
  });

  it('changes nothing for a batch with no operation', async () => {
    const { runtime } = runApp(oneApp([input('name')]));
    const { document } = runtime;

    const result = await runtime.applyOperations([]);

    expect(result).toEqual({ ok: true, value: document, changes: [], issues: [], liveValues: [] });
    expect(runtime.document).toBe(document);
  });

  it('ends `idle()` at `dispose()`, also while work runs', async () => {
    const { core, runtime } = runApp(oneApp([input('name')]));
    const end = core.busy();
    const idle = runtime.idle();

    runtime.dispose();

    await expect(idle).resolves.toBeUndefined();
    await expect(runtime.idle()).resolves.toBeUndefined();
    end();
  });

  it('waits in `idle()` for the work that a part counts', async () => {
    const { runtime, core } = runApp(oneApp([input('name')]));
    const done = vi.fn();
    const ends = [core.busy(), core.busy()];
    const idle = runtime.idle().then(done);

    ends[0]();
    ends[0]();
    // `idle()` needs more than one microtask to end.
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).not.toHaveBeenCalled();
    ends[1]();
    const endNext = core.busy();
    await new Promise((resolve) => setTimeout(resolve));
    expect(done).not.toHaveBeenCalled();
    endNext();
    await idle;

    expect(done).toHaveBeenCalledTimes(1);
  });

  it('refuses a part that reads the state at its creation', () => {
    const create = () =>
      runApp(oneApp([input('name')]), {
        parts: {
          routes(core) {
            core.getState();
            return createRoutes(core);
          },
        },
      });

    expect(create).toThrow('A part of the app read the state at its creation.');
  });

  it('gives an issue of a part from its creation at the first `start()`', () => {
    const { runtime, issues } = runApp(oneApp([input('name')]), {
      start: false,
      parts: {
        routes(core) {
          core.report({ code: 'STEP_FAILED', severity: 'warning', message: 'Early.' });
          return createRoutes(core);
        },
      },
    });
    expect(issues).toEqual([]);

    runtime.start();

    expect(issues.map(({ message }) => message)).toEqual(['Early.']);
  });

  it('gives the host the error of a part that refuses the document', () => {
    const issue = {
      code: 'REQUEST_NOT_READ_ONLY',
      severity: 'error',
      message: 'The source "orders" needs a request with "readOnly: true".',
    } as const;
    const create = () =>
      runApp(oneApp([input('name')]), {
        parts: {
          sources: (core) => ({
            ...createSources(core),
            recordsFor() {
              throw new AppDocumentError('The app document', [issue]);
            },
          }),
        },
      });

    expect(create).toThrow(AppDocumentError);
    expect(create).toThrow(issue.message);
  });

  it('gives the faults of the document and of its source requests together', () => {
    const document = {
      ...oneApp([{ ...input('name'), type: 'nothing' }]),
      sources: { orders: { request: 'requests.save' }, other: { request: 'requests.nothing' } },
    };
    let issues: readonly { code: string; path?: string }[] = [];
    try {
      runApp(document, { requests: { save: {} } });
    } catch (error) {
      issues = (error as AppDocumentError).issues;
    }

    const places = issues.map(({ code, path }) => `${code} ${path}`);
    expect(places.filter((place) => place.includes('/sources/orders'))).toEqual([
      'REQUEST_NOT_READ_ONLY /sources/orders/request',
    ]);
    expect(places.filter((place) => place.includes('/body/0'))).toHaveLength(1);
    expect(places.filter((place) => place.includes('/sources/other'))).toHaveLength(1);
  });

  it('gives an issue for a callback that throws, and goes on', () => {
    const { page, issues, runtime } = runApp(
      oneApp([button('a', { on: { click: 'clicked' } }), input('name')]),
      {
        options: {
          onEvent: () => {
            throw new Error('Confidential');
          },
        },
      },
    );

    page.send('a', 'click');
    page.type('name', 'Ada');

    expect(issues).toMatchObject([{ code: 'CALLBACK_FAILED', severity: 'error' }]);
    expect(JSON.stringify(issues)).not.toContain('Confidential');
    expect(runtime.getData()).toEqual({ name: 'Ada' });
  });
});
