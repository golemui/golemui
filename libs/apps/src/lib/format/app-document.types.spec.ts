import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppDialog,
  AppDocument,
  AppDraftLeave,
  AppFormatVersion,
  AppPage,
  AppPageDraft,
  AppPageEvents,
  AppSource,
  AppStates,
} from './app-document';
import type { AppWidget } from './app-widget';
import type { AppFirstValues } from './first-values';
import type { AppHandler, OpenDialogStep } from './handler-steps';
import type { JsonValue } from './json-value';

/** Checks an object literal against the type, with the check for keys that the type does not have. */
function accept<Expected>(_value: Expected): void {
  return undefined;
}

describe('the app document', () => {
  it('accepts a document with every part', () => {
    accept<AppDocument>({
      $schema: 'https://golemui.com/schemas/app.schema.json',
      formatVersion: 1,
      start: 'pages.customers',
      app: { lastSaved: '', filters: { active: true } },
      sources: {
        customers: { request: 'requests.customers.list', auto: true },
        customer: {
          request: 'requests.customers.get',
          auto: true,
          ssr: true,
          pick: ['id', 'name', 'type'],
          args: { id: '{{ $route.params.id }}' },
        },
      },
      handlers: {
        saveCustomer: [
          {
            effect: 'request',
            id: 'saved',
            request: 'requests.customers.update',
            args: { customer: '{{ $event.data }}' },
          },
          { effect: 'navigate', page: 'pages.customers' },
        ],
        askDelete: [{ effect: 'openDialog', dialog: 'dialogs.confirmDelete' }],
      },
      pages: {
        customers: {
          path: '/customers',
          title: 'Customers',
          uses: ['sources.customers'],
          body: [{ kind: 'display', type: 'typography', props: { text: 'Customers' } }],
        },
        customer: {
          path: '/customers/:id',
          uses: ['sources.customer'],
          draft: { from: 'sources.customer', leave: 'confirm' },
          on: { submit: 'handlers.saveCustomer' },
          states: { business: "$form.type === 'business'" },
          body: [
            { kind: 'input', type: 'textinput', path: 'name', label: 'Name' },
            { kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
          ],
        },
      },
      dialogs: {
        confirmDelete: {
          title: 'Delete customer',
          uses: ['sources.customer'],
          states: { last: '$dialog.count === 1' },
          body: [{ kind: 'action', type: 'button', label: 'Cancel' }],
        },
      },
    });
  });

  it('accepts the smallest document: the format version, a start page and one page', () => {
    accept<AppDocument>({
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: { path: '/', body: [] } },
    });
  });

  it('holds the version of its format, which is the number 1', () => {
    expectTypeOf<AppFormatVersion>().toEqualTypeOf<1>();
    expectTypeOf<AppDocument['formatVersion']>().toEqualTypeOf<1>();
    accept<AppDocument>({
      // @ts-expect-error the type describes the format version 1 only
      formatVersion: 2,
      start: 'pages.home',
      pages: {},
    });
    accept<AppDocument>({
      // @ts-expect-error the format version is a number
      formatVersion: '1',
      start: 'pages.home',
      pages: {},
    });
  });

  it('rejects a document that misses one of its required keys', () => {
    // @ts-expect-error a document needs the key `formatVersion`
    accept<AppDocument>({ start: 'pages.home', pages: { home: { path: '/', body: [] } } });
    // @ts-expect-error a document needs the key `start`
    accept<AppDocument>({ formatVersion: 1, pages: { home: { path: '/', body: [] } } });
    // @ts-expect-error a document needs the key `pages`
    accept<AppDocument>({ formatVersion: 1, start: 'pages.home' });
  });

  it('rejects a start page that is not a reference to a page', () => {
    accept<AppDocument>({
      formatVersion: 1,
      // @ts-expect-error `start` starts with "pages."
      start: 'home',
      pages: {},
    });
    accept<AppDocument>({
      formatVersion: 1,
      // @ts-expect-error `start` names a page, not a dialog
      start: 'dialogs.home',
      pages: {},
    });
  });

  it('rejects a key that the document does not have', () => {
    accept<AppDocument>({
      formatVersion: 1,
      start: 'pages.home',
      pages: {},
      // @ts-expect-error the state of the app is in the key `app`
      state: {},
    });
    accept<AppDocument>({
      formatVersion: 1,
      start: 'pages.home',
      pages: {},
      // @ts-expect-error a document has no key `requests`: the host has the requests
      requests: {},
    });
    accept<AppDocument>({
      formatVersion: 1,
      start: 'pages.home',
      pages: {},
      // @ts-expect-error the key of the format version is `formatVersion`
      version: 1,
    });
  });

  it('rejects a value of a wrong type', () => {
    accept<AppDocument>({
      // @ts-expect-error `$schema` is the address of a schema, a text
      $schema: 1,
      formatVersion: 1,
      start: 'pages.home',
      pages: {},
    });
  });

  it('has the key `$schema` only at its root', () => {
    accept<AppDocument>({
      $schema: 'https://golemui.com/schemas/app.schema.json',
      formatVersion: 1,
      start: 'pages.home',
      pages: {
        home: {
          path: '/',
          body: [
            {
              // @ts-expect-error a widget has no `$schema`: only the root of the document has one
              $schema: 'https://golemui.com/schemas/gui/layout-widget.schema.json',
              kind: 'layout',
              type: 'grid',
              children: [],
            },
          ],
        },
      },
    });
    // @ts-expect-error an input has no `$schema`
    accept<AppWidget>({ $schema: './input.json', kind: 'input', type: 'textinput', path: 'name' });
    // @ts-expect-error an action has no `$schema`
    accept<AppWidget>({ $schema: './button.json', kind: 'action', type: 'button' });
    // @ts-expect-error a display has no `$schema`
    accept<AppWidget>({ $schema: './alert.json', kind: 'display', type: 'alert' });
    // @ts-expect-error a page has no `$schema`
    accept<AppPage>({ $schema: './page.json', path: '/', body: [] });
    // @ts-expect-error a dialog has no `$schema`
    accept<AppDialog>({ $schema: './dialog.json', body: [] });
  });

  it('holds only JSON in the key `app`', () => {
    expectTypeOf<NonNullable<AppDocument['app']>>().toEqualTypeOf<{ [key: string]: JsonValue }>();
    accept<AppDocument>({
      formatVersion: 1,
      start: 'pages.home',
      pages: {},
      // @ts-expect-error a function is not JSON
      app: { now: () => Date.now() },
    });
  });

  it('holds its sources, handlers, pages and dialogs as maps from an id', () => {
    expectTypeOf<AppDocument['pages']>().toEqualTypeOf<{ [id: string]: AppPage }>();
    expectTypeOf<NonNullable<AppDocument['dialogs']>>().toEqualTypeOf<{
      [id: string]: AppDialog;
    }>();
    expectTypeOf<NonNullable<AppDocument['sources']>>().toEqualTypeOf<{
      [id: string]: AppSource;
    }>();
    expectTypeOf<NonNullable<AppDocument['handlers']>>().toEqualTypeOf<{
      [id: string]: AppHandler;
    }>();
  });
});

describe('a page', () => {
  it('needs a path and a body', () => {
    // @ts-expect-error a page needs the key `path`
    accept<AppPage>({ body: [] });
    // @ts-expect-error a page needs the key `body`
    accept<AppPage>({ path: '/' });
  });

  it('has its widgets in the key `body`, and no key `form`', () => {
    expectTypeOf<AppPage['body']>().toEqualTypeOf<AppWidget[]>();
    // @ts-expect-error the widgets of a page are in `body`
    accept<AppPage>({ path: '/', body: [], form: [] });
  });

  it('names its sources with references', () => {
    accept<AppPage>({ path: '/', uses: ['sources.customers', 'sources.customer'], body: [] });
    // @ts-expect-error an entry of `uses` starts with "sources."
    accept<AppPage>({ path: '/', uses: ['customers'], body: [] });
  });

  it('has one event, `submit`, that names a handler', () => {
    expectTypeOf<AppPageEvents>().toEqualTypeOf<{ submit?: `handlers.${string}` }>();
    // @ts-expect-error `submit` starts with "handlers."
    accept<AppPage>({ path: '/', on: { submit: 'saveCustomer' }, body: [] });
    // @ts-expect-error a page has no event `load`
    accept<AppPage>({ path: '/', on: { load: 'handlers.start' }, body: [] });
  });

  it('takes the first data of its form from a source, with a rule for changes that are not saved', () => {
    expectTypeOf<AppDraftLeave>().toEqualTypeOf<'confirm' | 'keep' | 'discard'>();
    accept<AppPageDraft>({ from: 'sources.customer' });
    accept<AppPageDraft>({ from: 'sources.customer', leave: 'keep' });
    // @ts-expect-error a draft needs the key `from`
    accept<AppPageDraft>({ leave: 'keep' });
    // @ts-expect-error `from` starts with "sources."
    accept<AppPageDraft>({ from: 'customer' });
    // @ts-expect-error `leave` is `confirm`, `keep` or `discard`
    accept<AppPageDraft>({ from: 'sources.customer', leave: 'ask' });
  });

  it('takes the first values of its inputs as an object or as one `{{ }}`', () => {
    accept<AppPage>({
      path: '/customers/:id',
      data: { id: '{{ $route.params.id }}', tags: ['new'], address: { city: 'Girona' } },
      body: [],
    });
    accept<AppPage>({ path: '/', data: {}, body: [] });
    accept<AppPage>({ path: '/', data: '{{ $app.filters }}', body: [] });
    // @ts-expect-error the first values as a text are exactly one `{{ }}`
    accept<AppPage>({ path: '/', data: 'all', body: [] });
    // @ts-expect-error the first values are an object, not a number
    accept<AppPage>({ path: '/', data: 7, body: [] });
    // @ts-expect-error the first values are an object, not a list
    accept<AppPage>({ path: '/', data: [1], body: [] });
    // @ts-expect-error the first values are an object, not `null`
    accept<AppPage>({ path: '/', data: null, body: [] });
  });

  it('accepts `draft` and `data` together, which only the decoder refuses', () => {
    accept<AppPage>({ path: '/', draft: { from: 'sources.customer' }, data: {}, body: [] });
  });

  it('has the same type for its first values as a step `openDialog`', () => {
    expectTypeOf<AppPage['data']>().toEqualTypeOf<AppFirstValues | undefined>();
    expectTypeOf<OpenDialogStep['data']>().toEqualTypeOf<AppPage['data']>();
  });

  it('holds its states as a map from a name to the text of an expression', () => {
    expectTypeOf<AppStates>().toEqualTypeOf<{ [state: string]: string }>();
    // @ts-expect-error the value of a state is the text of an expression
    accept<AppPage>({ path: '/', states: { business: true }, body: [] });
  });

  it('rejects a value of a wrong type', () => {
    // @ts-expect-error `path` is a text
    accept<AppPage>({ path: 7, body: [] });
    // @ts-expect-error `title` is a text
    accept<AppPage>({ path: '/', title: 7, body: [] });
    // @ts-expect-error `draft` is an object with the key `from`
    accept<AppPage>({ path: '/', draft: 'sources.customer', body: [] });
  });
});

describe('a dialog', () => {
  it('needs a body', () => {
    accept<AppDialog>({ body: [] });
    // @ts-expect-error a dialog needs the key `body`
    accept<AppDialog>({ title: 'Delete customer' });
  });

  it('has no path, no event, no draft and no first values', () => {
    // @ts-expect-error a dialog has no route
    accept<AppDialog>({ path: '/delete', body: [] });
    // @ts-expect-error a dialog has no key `on`
    accept<AppDialog>({ on: { submit: 'handlers.remove' }, body: [] });
    // @ts-expect-error a dialog has no key `draft`
    accept<AppDialog>({ draft: { from: 'sources.customer' }, body: [] });
    // @ts-expect-error the step `openDialog` has the first values of a dialog
    accept<AppDialog>({ data: { name: 'Ada' }, body: [] });
  });

  it('has its widgets in the key `body`', () => {
    expectTypeOf<AppDialog['body']>().toEqualTypeOf<AppWidget[]>();
  });

  it('rejects a value of a wrong type', () => {
    // @ts-expect-error `title` is a text
    accept<AppDialog>({ title: 7, body: [] });
    // @ts-expect-error an entry of `uses` starts with "sources."
    accept<AppDialog>({ uses: ['customer'], body: [] });
    // @ts-expect-error the value of a state is the text of an expression
    accept<AppDialog>({ states: { last: true }, body: [] });
  });
});

describe('a source', () => {
  it('needs a reference to a request of the host', () => {
    accept<AppSource>({ request: 'requests.customers.list' });
    // @ts-expect-error a source needs the key `request`
    accept<AppSource>({ auto: true });
    // @ts-expect-error `request` starts with "requests."
    accept<AppSource>({ request: 'customers.list' });
    // @ts-expect-error a source names a request and holds no address
    accept<AppSource>({ request: 'requests.customers.list', url: '/api/customers' });
  });

  it('rejects a value of a wrong type', () => {
    // @ts-expect-error `auto` is a boolean
    accept<AppSource>({ request: 'requests.customers.list', auto: 'yes' });
    // @ts-expect-error `ssr` is a boolean
    accept<AppSource>({ request: 'requests.customers.list', ssr: 1 });
    // @ts-expect-error `pick` is a list of key names
    accept<AppSource>({ request: 'requests.customers.list', pick: 'id' });
    // @ts-expect-error a key name in `pick` is a text
    accept<AppSource>({ request: 'requests.customers.list', pick: [7] });
    // @ts-expect-error an arg is JSON, so it is no function
    accept<AppSource>({ request: 'requests.customers.get', args: { id: () => 7 } });
  });
});
