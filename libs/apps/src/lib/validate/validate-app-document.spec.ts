import { describe, expect, it } from 'vitest';
import type { AppCatalog, AppPropShape } from '../catalog/app-catalog';
import { decodeAppDocument } from '../decode/decode-app-document';
import { readValidDocuments } from '../fixtures/fixtures.spec.utils';
import type { AppDocument } from '../format/app-document';
import type { AppWidgetKind } from '../format/app-widget';
import type { AppIssue, AppIssueCode } from '../issues/app-issue';
import { documentIssueCodes } from '../issues/app-issue';
import { widgetsOf } from './page-body';
import type { ValidateAppDocumentOptions } from './validate-app-document';
import { validateAppDocument } from './validate-app-document';
import { splitKeyInState } from './validation';

const CATALOG: AppCatalog = {
  textinput: { kind: 'input', events: ['load', 'change'], props: { hint: { type: 'string' } } },
  repeater: {
    kind: 'input',
    events: ['change'],
    props: { template: { type: 'object' } },
    required: ['template'],
  },
  button: { kind: 'action', events: ['load', 'click'], props: { variant: { type: 'string' } } },
  heading: { kind: 'display', events: [], props: { text: { type: 'string' } } },
  grid: { kind: 'layout', events: [], props: {} },
};

const OPTIONS: ValidateAppDocumentOptions = {
  catalog: CATALOG,
  hostEvents: { exportStarted: { events: ['click'] }, customerSaved: { events: [] } },
  validators: { string: { rules: ['required', 'minLength'] }, custom: { rules: ['vat'] } },
  requests: {
    'customers.list': { args: { type: 'object', properties: { category: { type: 'string' } } } },
    'customers.get': {
      args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    },
    'customers.update': {
      args: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          customer: { type: 'object', properties: { name: { type: 'string' } } },
          notify: { type: 'boolean' },
          channel: { enum: ['email', 'sms'] },
        },
        required: ['id', 'customer'],
      },
    },
    'customers.count': {},
  },
};

const HANDLERS =
  ' Handlers: "saveCustomer", "askDelete", "removePhone", "closeDialog", "showCustomers".';
const SOURCES = ' Sources: "customers", "customer".';
const PAGES = ' Pages: "customers", "customer".';
const REQUESTS =
  ' Requests of the host: customers.list, customers.get, customers.update, customers.count.';
const ID_CHARACTERS = 'letters, digits and "_" with a letter first';
const NO_MEMBER_NAME = 'a name that is not a member of every JavaScript object';
const NO_TEMPLATE = ' A {{ }} template cannot stand here.';
const PATH_EXPECTED = 'a path such as "/customers/:id"';
const DOT_PATH = 'keys joined by single dots, such as "address.city"';
const NO_FORBIDDEN_PART = 'a path with no part "__proto__", "constructor" or "prototype"';
const SET_RULE = ' A step writes only below a key that "app" declares.';

/** Builds a document that every rule allows. Each call gives new objects. */
function validDocument() {
  return {
    formatVersion: 1,
    start: 'pages.customers',
    app: { category: 'all', lastSaved: null },
    sources: {
      customers: {
        request: 'requests.customers.list',
        auto: true,
        ssr: true,
        pick: ['id', 'name'],
        args: { category: '{{ $app.category }}' },
      },
      customer: { request: 'requests.customers.get', args: { id: '{{ $route.params.id }}' } },
    },
    handlers: {
      saveCustomer: [
        { effect: 'validate' },
        {
          effect: 'request',
          id: 'saved',
          request: 'requests.customers.update',
          args: { id: '{{ $route.params.id }}', customer: '{{ $event.data }}', notify: true },
          onError: [
            { effect: 'formErrors', issues: { email: 'This email is taken' } },
            { effect: 'toast', level: 'error', text: 'Not saved' },
          ],
        },
        { effect: 'set', path: 'app.lastSaved', value: '{{ $results.saved.id }}' },
        { effect: 'formData', path: 'address.city', value: 'Girona' },
        { effect: 'formProp', uid: 'save', prop: 'variant', value: 'secondary' },
        { effect: 'reload', source: 'sources.customers' },
        { effect: 'emit', name: 'customerSaved' },
        { effect: 'navigate', page: 'pages.customer', params: { id: '{{ $results.saved.id }}' } },
      ],
      askDelete: [{ effect: 'openDialog', id: 'answer', dialog: 'dialogs.confirmDelete' }],
      removePhone: [{ effect: 'formData', path: 'phones', value: '{{ $form.phones }}' }],
      closeDialog: [{ effect: 'closeDialog', result: true }],
      showCustomers: [{ effect: 'navigate', page: 'pages.customers' }],
    },
    pages: {
      customers: {
        path: '/customers',
        uses: ['sources.customers'],
        body: [
          { kind: 'display', type: 'heading', props: { text: 'Customers' } },
          {
            kind: 'action',
            type: 'button',
            uid: 'refresh',
            on: { click: 'handlers.showCustomers' },
          },
        ],
      },
      customer: {
        path: '/customers/:id',
        uses: ['sources.customer'],
        draft: { from: 'sources.customer' },
        on: { submit: 'handlers.saveCustomer' },
        states: { business: "$form.type === 'business'" },
        body: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'name',
            validator: { type: 'string', required: true },
          },
          { kind: 'input', type: 'textinput', path: 'address.city' },
          {
            kind: 'input',
            type: 'textinput',
            path: 'vat',
            validator: { type: 'custom', vat: true },
            'validator.business': '{{ $fn.companyRules() }}',
          },
          {
            kind: 'input',
            type: 'repeater',
            path: 'phones',
            props: {
              template: {
                kind: 'layout',
                type: 'grid',
                children: [
                  { kind: 'input', type: 'textinput', path: 'phones.items.number' },
                  {
                    kind: 'action',
                    type: 'button',
                    uid: 'removePhone',
                    on: { click: 'handlers.removePhone' },
                  },
                ],
              },
            },
          },
          { kind: 'action', type: 'button', uid: 'save', actionType: 'submit' },
          { kind: 'action', type: 'button', uid: 'delete', on: { click: 'handlers.askDelete' } },
          { kind: 'action', type: 'button', uid: 'export', on: { click: 'exportStarted' } },
        ],
      },
    },
    dialogs: {
      confirmDelete: {
        title: 'Delete the customer?',
        uses: ['sources.customer'],
        body: [
          { kind: 'display', type: 'heading', props: { text: 'This cannot be undone.' } },
          { kind: 'action', type: 'button', uid: 'yes', on: { click: 'handlers.closeDialog' } },
        ],
      },
    },
  };
}

/** One change of a document: it writes a value at a JSON Pointer, or it removes the key. */
type Change = { pointer: string; value?: unknown; removes: boolean };

type WrongDocument = {
  name: string;
  changes: Change[];
  options?: Partial<ValidateAppDocumentOptions>;
  issues: AppIssue[];
};

function set(pointer: string, value: unknown): Change {
  return { pointer, value, removes: false };
}

function remove(pointer: string): Change {
  return { pointer, removes: true };
}

function keysOf(pointer: string): string[] {
  return pointer
    .split('/')
    .slice(1)
    .map((key) => key.replaceAll('~1', '/').replaceAll('~0', '~'));
}

/** Gives a valid document with the changes. A key that is all digits is the index of a list. */
function documentWith(changes: readonly Change[]): unknown {
  const document: unknown = validDocument();
  for (const change of changes) {
    const keys = keysOf(change.pointer);
    let parent = document as Record<string, unknown>;
    for (const key of keys.slice(0, -1)) {
      parent = parent[key] as Record<string, unknown>;
    }
    const lastKey = keys[keys.length - 1];
    if (change.removes) {
      delete parent[lastKey];
    } else {
      parent[lastKey] = change.value;
    }
  }
  return document;
}

function issue(code: AppIssueCode, path: string, message: string): AppIssue {
  return { code, severity: 'error', message, path };
}

function validate(document: unknown, options: Partial<ValidateAppDocumentOptions> = {}) {
  return validateAppDocument(document, { ...OPTIONS, ...options });
}

function issuesOf(changes: readonly Change[], options?: Partial<ValidateAppDocumentOptions>) {
  return validate(documentWith(changes), options).issues;
}

const wrongIds: WrongDocument[] = [
  {
    name: 'the id of a page with a character that an id cannot have',
    changes: [set('/pages/my-page', { path: '/my-page', body: [] })],
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/my-page',
        `Invalid id of a page: expected ${ID_CHARACTERS}, got the string "my-page". For example "my_page".`,
      ),
    ],
  },
  {
    name: 'the id of a dialog that is a member of every object',
    changes: [set('/dialogs/toString', { body: [] })],
    issues: [
      issue(
        'INVALID_VALUE',
        '/dialogs/toString',
        `Invalid id of a dialog: expected ${NO_MEMBER_NAME}, got the string "toString".`,
      ),
    ],
  },
  {
    name: 'the id of a source that starts with a digit',
    changes: [set('/sources/1st', { request: 'requests.customers.count' })],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/1st',
        `Invalid id of a source: expected ${ID_CHARACTERS}, got the string "1st".`,
      ),
    ],
  },
  {
    name: 'the id of a handler with a dot',
    changes: [set('/handlers/save.customer', [])],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/save.customer',
        `Invalid id of a handler: expected ${ID_CHARACTERS}, got the string "save.customer". For example "save_customer".`,
      ),
    ],
  },
  {
    name: 'a key of `app` with a character that an id cannot have',
    changes: [set('/app/last saved', null)],
    issues: [
      issue(
        'INVALID_VALUE',
        '/app/last saved',
        `Invalid key of "app": expected ${ID_CHARACTERS}, got the string "last saved". For example "last_saved".`,
      ),
    ],
  },
  {
    name: 'the id of a step, also in a list `onError`',
    changes: [
      set('/handlers/askDelete/0/id', 'the-answer'),
      set('/handlers/saveCustomer/1/onError/1/id', 'valueOf'),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/onError/1/id',
        `Invalid value of "id" on step "toast": expected ${NO_MEMBER_NAME}, got the string "valueOf".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/askDelete/0/id',
        `Invalid value of "id" on step "openDialog": expected ${ID_CHARACTERS}, got the string "the-answer". For example "the_answer".`,
      ),
    ],
  },
];

const wrongReferences: WrongDocument[] = [
  {
    name: 'a start page that the document does not have',
    changes: [set('/start', 'pages.custmers')],
    issues: [
      issue(
        'UNKNOWN_PAGE',
        '/start',
        `Unknown page "custmers" in "start" of the app document.${PAGES} Did you mean "pages.customers"?`,
      ),
    ],
  },
  {
    name: 'a start page with a template',
    changes: [set('/start', 'pages.{{ $app.category }}')],
    issues: [
      issue(
        'INVALID_REFERENCE',
        '/start',
        `Invalid value of "start" on the app document: expected a reference such as "pages.<id>", got the string "pages.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a start page whose path has a param',
    changes: [set('/start', 'pages.customer')],
    issues: [
      issue(
        'INVALID_VALUE',
        '/start',
        'Invalid value of "start" on the app document: expected a page whose path has no param, got "pages.customer" with the path "/customers/:id". The app shows the start page when the address matches no page, so it has no value for a param.',
      ),
    ],
  },
  {
    name: 'a source in `uses` of a dialog that the document does not have',
    changes: [set('/dialogs/confirmDelete/uses/0', 'sources.custmer')],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/dialogs/confirmDelete/uses/0',
        `Unknown source "custmer" in "uses" of dialog "confirmDelete".${SOURCES} Did you mean "sources.customer"?`,
      ),
    ],
  },
  {
    name: 'an item of `uses` of a page with a template',
    changes: [set('/pages/customers/uses/1', 'sources.{{ $app.category }}')],
    issues: [
      issue(
        'INVALID_REFERENCE',
        '/pages/customers/uses/1',
        `Invalid value at index 1 of "uses" on page "customers": expected a reference such as "sources.<id>", got the string "sources.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a source of a draft that the document does not have',
    changes: [set('/pages/customer/draft/from', 'sources.client')],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customer/draft/from',
        `Unknown source "client" in "draft.from" of page "customer".${SOURCES}`,
      ),
    ],
  },
  {
    name: 'a handler of `on.submit` that the document does not have',
    changes: [set('/pages/customer/on/submit', 'handlers.saveCustmer')],
    issues: [
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customer/on/submit',
        `Unknown handler "saveCustmer" in "on.submit" of page "customer".${HANDLERS} Did you mean "handlers.saveCustomer"?`,
      ),
    ],
  },
  {
    name: 'a request of a source that the host does not have',
    changes: [set('/sources/customer/request', 'requests.customers.gett')],
    issues: [
      issue(
        'UNKNOWN_REQUEST',
        '/sources/customer/request',
        `Unknown request "customers.gett" in source "customer".${REQUESTS} Did you mean "requests.customers.get"?`,
      ),
    ],
  },
  {
    name: 'a request of a source with a template',
    changes: [set('/sources/customer/request', 'requests.{{ $app.category }}')],
    issues: [
      issue(
        'INVALID_REFERENCE',
        '/sources/customer/request',
        `Invalid value of "request" on source "customer": expected a reference such as "requests.<id>", got the string "requests.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a request when the host has no requests',
    changes: [remove('/sources/customers'), remove('/pages/customers/uses'), remove('/handlers')],
    options: { requests: {} },
    issues: [
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customers/body/1/on/click',
        'Unknown handler "showCustomers" in the event "click" of widget "refresh". The document has no handlers.',
      ),
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customer/body/3/props/template/children/1/on/click',
        'Unknown handler "removePhone" in the event "click" of widget "removePhone". The document has no handlers.',
      ),
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customer/body/5/on/click',
        'Unknown handler "askDelete" in the event "click" of widget "delete". The document has no handlers.',
      ),
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customer/on/submit',
        'Unknown handler "saveCustomer" in "on.submit" of page "customer". The document has no handlers.',
      ),
      issue(
        'UNKNOWN_HANDLER',
        '/dialogs/confirmDelete/body/1/on/click',
        'Unknown handler "closeDialog" in the event "click" of widget "yes". The document has no handlers.',
      ),
      issue(
        'UNKNOWN_REQUEST',
        '/sources/customer/request',
        'Unknown request "customers.get" in source "customer". The host has no requests.',
      ),
    ],
  },
  {
    name: 'a reference of a step to an entry that the document does not have',
    changes: [
      set('/handlers/saveCustomer/5/source', 'sources.customrs'),
      set('/handlers/saveCustomer/7/page', 'pages.client'),
      set('/handlers/askDelete/0/dialog', 'dialogs.confirm'),
      set('/handlers/saveCustomer/1/onError/2', { effect: 'reload', source: 'sources.all' }),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/saveCustomer/1/onError/2/source',
        `Unknown source "all" in step "reload".${SOURCES}`,
      ),
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/saveCustomer/5/source',
        `Unknown source "customrs" in step "reload".${SOURCES} Did you mean "sources.customers"?`,
      ),
      issue(
        'UNKNOWN_PAGE',
        '/handlers/saveCustomer/7/page',
        `Unknown page "client" in step "navigate".${PAGES}`,
      ),
      issue(
        'UNKNOWN_DIALOG',
        '/handlers/askDelete/0/dialog',
        'Unknown dialog "confirm" in step "openDialog". Dialogs: "confirmDelete".',
      ),
    ],
  },
  {
    name: 'a reference of a step with a template',
    changes: [
      set('/handlers/showCustomers/0/page', 'pages.{{ $app.category }}'),
      set('/handlers/askDelete/0/dialog', 'dialogs.{{ $app.category }}'),
    ],
    issues: [
      issue(
        'INVALID_REFERENCE',
        '/handlers/askDelete/0/dialog',
        `Invalid value of "dialog" on step "openDialog": expected a reference such as "dialogs.<id>", got the string "dialogs.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
      issue(
        'INVALID_REFERENCE',
        '/handlers/showCustomers/0/page',
        `Invalid value of "page" on step "navigate": expected a reference such as "pages.<id>", got the string "pages.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a request of a step that the host does not have',
    changes: [set('/handlers/saveCustomer/1/request', 'requests.customers.updat')],
    issues: [
      issue(
        'UNKNOWN_REQUEST',
        '/handlers/saveCustomer/1/request',
        `Unknown request "customers.updat" in step "request".${REQUESTS} Did you mean "requests.customers.update"?`,
      ),
    ],
  },
  {
    name: 'a handler of a widget that the document does not have',
    changes: [set('/pages/customer/body/5/on/click', 'handlers.askDelet')],
    issues: [
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customer/body/5/on/click',
        `Unknown handler "askDelet" in the event "click" of widget "delete".${HANDLERS} Did you mean "handlers.askDelete"?`,
      ),
    ],
  },
  {
    name: 'a handler of a widget with a template',
    changes: [set('/dialogs/confirmDelete/body/1/on/click', 'handlers.{{ $app.category }}')],
    issues: [
      issue(
        'INVALID_REFERENCE',
        '/dialogs/confirmDelete/body/1/on/click',
        `Invalid value of "click" on the events of widget "yes": expected a reference such as "handlers.<id>", got the string "handlers.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a handler on the widget event `load`',
    // The page does not run the handler, so its `formProp` step gets no check.
    changes: [
      set('/handlers/atLoad', [{ effect: 'formProp', uid: 'nothing', prop: 'a', value: 1 }]),
      set('/pages/customer/body/0/on', { load: 'handlers.atLoad' }),
    ],
    issues: [
      issue(
        'HANDLER_NOT_ALLOWED',
        '/pages/customer/body/0/on/load',
        'A handler cannot handle the event "load" of widget "name". A widget sends "load" with no action of the user. Only a host event that lists "load" can handle it.',
      ),
    ],
  },
];

const wrongRoutes: WrongDocument[] = [
  {
    name: 'two pages whose paths match the same addresses',
    changes: [
      set('/pages/client', { path: '/customers/:key', body: [] }),
      set('/pages/all', { path: '/customers', body: [] }),
    ],
    issues: [
      issue(
        'DUPLICATE_ROUTE',
        '/pages/client/path',
        'Duplicate route "/customers/:key": page "customer" has the path "/customers/:id", and both paths match the same addresses. Change one of the two paths.',
      ),
      issue(
        'DUPLICATE_ROUTE',
        '/pages/all/path',
        'Duplicate route "/customers": page "customers" has the path "/customers", and both paths match the same addresses. Change one of the two paths.',
      ),
    ],
  },
  {
    name: 'the params of a step `navigate` that the path of the page does not have',
    changes: [
      set('/handlers/saveCustomer/7/params', { idd: 7 }),
      set('/handlers/showCustomers/0/params', { id: 7 }),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/7/params/idd',
        'Unknown key "idd" on the params of step "navigate". The path "/customers/:id" of page "customer" has the params: "id". Did you mean "id"?',
      ),
      issue(
        'MISSING_KEY',
        '/handlers/saveCustomer/7/params/id',
        'Missing required key "id" on the params of step "navigate". The path "/customers/:id" of page "customer" needs it.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/showCustomers/0/params/id',
        'Unknown key "id" on the params of step "navigate". The path "/customers" of page "customers" has no param.',
      ),
    ],
  },
  {
    name: 'a step `navigate` with no `params` to a page whose path has a param',
    changes: [remove('/handlers/saveCustomer/7/params')],
    issues: [
      issue(
        'MISSING_KEY',
        '/handlers/saveCustomer/7/params/id',
        'Missing required key "id" on the params of step "navigate". The path "/customers/:id" of page "customer" needs it.',
      ),
    ],
  },
];

const wrongSources: WrongDocument[] = [
  {
    name: 'an empty list `pick`',
    changes: [set('/sources/customers/pick', [])],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick',
        'Invalid value of "pick" on source "customers": expected one key or more, got an empty list. A source with an empty list keeps no data. Remove "pick" to keep every key.',
      ),
    ],
  },
  {
    name: 'an item of `pick` that is no key of the response',
    changes: [set('/sources/customers/pick', ['id', 'address.city', '', '.name'])],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/1',
        'Invalid value at index 1 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string "address.city". Write "address".',
      ),
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/2',
        'Invalid value at index 2 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string "".',
      ),
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/3',
        'Invalid value at index 3 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string ".name".',
      ),
    ],
  },
  {
    name: 'a source with `ssr` that no page loads when it opens',
    changes: [
      remove('/sources/customers/auto'),
      set('/sources/orders', { request: 'requests.customers.count', auto: true, ssr: true }),
      set('/dialogs/confirmDelete/uses/1', 'sources.orders'),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/customers/ssr',
        'Invalid value of "ssr" on source "customers": no page loads this source when it opens, so the server never loads it. Set "auto" to true and write "sources.customers" into "uses" of a page, or remove "ssr".',
      ),
      issue(
        'INVALID_VALUE',
        '/sources/orders/ssr',
        'Invalid value of "ssr" on source "orders": no page loads this source when it opens, so the server never loads it. Set "auto" to true and write "sources.orders" into "uses" of a page, or remove "ssr".',
      ),
    ],
  },
];

const wrongArgs: WrongDocument[] = [
  {
    name: 'an arg of a source that the request does not have',
    changes: [set('/sources/customers/args', { categry: 'all' })],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/sources/customers/args/categry',
        'Unknown key "categry" on the args of source "customers". Allowed keys: category. Did you mean "category"?',
      ),
    ],
  },
  {
    name: 'a source with no arg that the request needs',
    changes: [remove('/sources/customer/args')],
    issues: [
      issue(
        'MISSING_KEY',
        '/sources/customer/args/id',
        'Missing required key "id" on the args of source "customer".',
      ),
    ],
  },
  {
    name: 'an arg of a step with a value of a wrong type',
    changes: [
      set('/handlers/saveCustomer/1/args/notify', 'yes'),
      set('/handlers/saveCustomer/1/args/id', 7),
      set('/handlers/saveCustomer/1/args/channel', 'fax'),
    ],
    issues: [
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/id',
        'Invalid arg "id" of step "request": expected a string, got the number 7.',
      ),
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/notify',
        'Invalid arg "notify" of step "request": expected a boolean, got the string "yes".',
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/args/channel',
        'Invalid arg "channel" of step "request": expected one of "email", "sms", got the string "fax".',
      ),
    ],
  },
  {
    name: 'a text with a template and other characters for an arg of another type',
    changes: [set('/handlers/saveCustomer/1/args/notify', '{{ $form.a }} and {{ $form.b }}')],
    issues: [
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/notify',
        'Invalid arg "notify" of step "request": expected a boolean, got the string "{{ $form.a }} and {{ $form.b }}". A text passes for an arg of another type only when it is exactly one {{ }}.',
      ),
    ],
  },
  {
    name: 'a value inside an arg with a wrong type',
    changes: [set('/handlers/saveCustomer/1/args/customer', { name: 7 })],
    issues: [
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/customer/name',
        'Invalid value at "/name" in arg "customer" of step "request": expected a string, got the number 7.',
      ),
    ],
  },
];

const wrongSteps: WrongDocument[] = [
  {
    name: 'a step `set` that writes below a key that `app` does not have',
    changes: [set('/handlers/saveCustomer/2/path', 'app.lastSave.id')],
    issues: [
      issue(
        'UNKNOWN_APP_KEY',
        '/handlers/saveCustomer/2/path',
        `Unknown key "lastSave" of "app" in step "set".${SET_RULE} Keys of "app": "category", "lastSaved". Did you mean "app.lastSaved"?`,
      ),
    ],
  },
  {
    name: 'a step `set` in a document with no `app`',
    changes: [remove('/app')],
    issues: [
      issue(
        'UNKNOWN_APP_KEY',
        '/handlers/saveCustomer/2/path',
        `Unknown key "lastSaved" of "app" in step "set".${SET_RULE} The document declares no key of "app".`,
      ),
    ],
  },
  {
    name: 'a step `set` with a path that has a fault',
    changes: [
      set('/handlers/saveCustomer/2/path', 'app.lastSave..id'),
      set('/handlers/closeDialog/1', { effect: 'set', path: 'app.category.__proto__', value: 1 }),
      set('/handlers/closeDialog/2', { effect: 'set', path: 'app.{{ $form.key }}', value: 1 }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/2/path',
        'Invalid value of "path" on step "set": expected "app." and keys joined by single dots, such as "app.filters.city", got the string "app.lastSave..id".',
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/closeDialog/1/path',
        `Invalid value of "path" on step "set": expected ${NO_FORBIDDEN_PART}, got the string "app.category.__proto__".`,
      ),
      issue(
        'INVALID_REFERENCE',
        '/handlers/closeDialog/2/path',
        `Invalid value of "path" on step "set": expected a reference such as "app.<key>", got the string "app.{{ $form.key }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a step `formData` with a path that has a fault',
    changes: [
      set('/handlers/saveCustomer/3/path', 'address..city'),
      set('/handlers/removePhone/0/path', 'phones.constructor'),
      set('/handlers/removePhone/1', { effect: 'formData', path: '', value: 1 }),
      set('/handlers/removePhone/2', { effect: 'formData', path: '{{ $form.key }}', value: 1 }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/3/path',
        `Invalid value of "path" on step "formData": expected ${DOT_PATH}, got the string "address..city".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/removePhone/0/path',
        `Invalid value of "path" on step "formData": expected ${NO_FORBIDDEN_PART}, got the string "phones.constructor".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/removePhone/1/path',
        `Invalid value of "path" on step "formData": expected ${DOT_PATH}, got the string "".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/removePhone/2/path',
        `Invalid value of "path" on step "formData": expected ${DOT_PATH}, got the string "{{ $form.key }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a key of the issues of a step `formErrors` that reaches the prototype of an object',
    changes: [
      set('/handlers/saveCustomer/1/onError/0/issues', { 'user.constructor': 'Wrong', '': null }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/onError/0/issues/user.constructor',
        `Invalid key of "issues" on step "formErrors": expected ${NO_FORBIDDEN_PART}, got the string "user.constructor".`,
      ),
    ],
  },
  {
    name: 'a step `formProp` that names no widget of the page that runs its handler',
    changes: [set('/handlers/saveCustomer/4/uid', 'sav')],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/saveCustomer/4/uid',
        'Unknown widget "sav" in step "formProp". The page "customer" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path. Did you mean "save"?',
      ),
    ],
  },
  {
    name: 'a step `formProp` that names a widget of the dialog, in a handler that a page runs too',
    changes: [
      set('/handlers/closeDialog/1', {
        effect: 'formProp',
        uid: 'yes',
        prop: 'variant',
        value: 'x',
      }),
      set('/pages/customers/body/1/on/click', 'handlers.closeDialog'),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/closeDialog/1/uid',
        'Unknown widget "yes" in step "formProp". The page "customers" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path.',
      ),
    ],
  },
  {
    name: 'a step `formProp` whose uid has a template',
    changes: [set('/handlers/saveCustomer/4/uid', 'row{{ 1 }}')],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/4/uid',
        `Invalid value of "uid" on step "formProp": expected the name of a widget, got the string "row{{ 1 }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a step `formProp` in a handler of two pages, when only the second page lacks the widget',
    changes: [
      set('/handlers/showCustomers/1', { effect: 'formProp', uid: 'refresh', prop: 'a', value: 1 }),
      set('/pages/customer/body/5/on/click', 'handlers.showCustomers'),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/showCustomers/1/uid',
        'Unknown widget "refresh" in step "formProp". The page "customer" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path.',
      ),
    ],
  },
  {
    name: 'a step `formProp` that names no widget of the dialog that runs its handler',
    changes: [
      set('/handlers/closeDialog/1', { effect: 'formProp', uid: 'yess', prop: 'a', value: 1 }),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/closeDialog/1/uid',
        'Unknown widget "yess" in step "formProp". The dialog "confirmDelete" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path. Did you mean "yes"?',
      ),
    ],
  },
  {
    name: 'a step `emit` with a name that the host does not have',
    changes: [set('/handlers/saveCustomer/6/name', 'customerSavd')],
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/handlers/saveCustomer/6/name',
        'Unknown host event "customerSavd" in step "emit". Host events: exportStarted, customerSaved. Did you mean "customerSaved"?',
      ),
    ],
  },
];

const wrongPageBodies: WrongDocument[] = [
  {
    name: 'a widget of a page and of a dialog that breaks a rule of a page body',
    changes: [
      set('/pages/customers/body/0/type', 'headin'),
      set('/pages/customer/body/1/uid', 'name'),
      set('/pages/customer/states/1st', 'true'),
      set('/dialogs/confirmDelete/body/0/size.business', 6),
      set('/dialogs/confirmDelete/body/2', { kind: 'action', type: 'button', uid: 'yes' }),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET_TYPE',
        '/pages/customers/body/0/type',
        'Unknown widget type "headin" on a widget. Allowed types: textinput, repeater, button, heading, grid. Did you mean "heading"?',
      ),
      issue(
        'INVALID_VALUE',
        '/pages/customer/states/1st',
        'Invalid name of a state: expected names of letters, digits, "_" and "-" with a letter first, joined by ":", got the string "1st".',
      ),
      issue(
        'DUPLICATE_NAME',
        '/pages/customer/body/1/uid',
        'Duplicate name "name": the input at "/pages/customer/body/0" has no uid, so its path is its name, and that path is the same text. A name is unique in a page. Change this uid, or write a "uid" on that input.',
      ),
      issue(
        'UNKNOWN_STATE',
        '/dialogs/confirmDelete/body/0/size.business',
        'Unknown state "business" in the key "size.business" on a widget. The dialog declares no state.',
      ),
      issue(
        'DUPLICATE_NAME',
        '/dialogs/confirmDelete/body/2/uid',
        'Duplicate name "yes": the widget at "/dialogs/confirmDelete/body/1" has the same uid. A name is unique in a dialog. Change one of the two uids.',
      ),
    ],
  },
  {
    name: 'a validator and a path of an input of a page',
    changes: [
      set('/pages/customer/body/0/validator/type', 'strin'),
      set('/pages/customer/body/3/props/template/children/0/path', 'number'),
    ],
    issues: [
      issue(
        'UNKNOWN_VALIDATOR',
        '/pages/customer/body/0/validator/type',
        'Unknown validator type "strin" on widget "name". Validator types of the host: string, custom. Did you mean "string"?',
      ),
      issue(
        'INVALID_VALUE',
        '/pages/customer/body/3/props/template/children/0/path',
        'Invalid value of "path" on widget "number": expected a path that starts with "phones.items.", got the string "number". An input in the row of a repeater has a path below the path of the repeater. For example "phones.items.number".',
      ),
    ],
  },
  {
    name: 'a host event of a widget that the host does not have',
    changes: [set('/pages/customer/body/6/on/click', 'exportStartd')],
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/pages/customer/body/6/on/click',
        'Unknown host event "exportStartd" in the event "click" of widget "export". Host events: exportStarted, customerSaved. Did you mean "exportStarted"?',
      ),
    ],
  },
];

const wrongDocuments: WrongDocument[] = [
  ...wrongIds,
  ...wrongReferences,
  ...wrongRoutes,
  ...wrongSources,
  ...wrongArgs,
  ...wrongSteps,
  ...wrongPageBodies,
];

describe('validateAppDocument, for a document that the rules allow', () => {
  it('gives a copy of the document and no issue', () => {
    const document = validDocument();

    const result = validate(document);

    expect(result).toStrictEqual({ ok: true, value: validDocument(), issues: [] });
    expect(result.ok && result.value).not.toBe(document);
  });

  it('checks no request, no host event and no validator when the host gave no list', () => {
    const document = documentWith([
      set('/sources/customer/request', 'requests.clients.get'),
      set('/handlers/saveCustomer/6/name', 'anything'),
      set('/pages/customer/body/6/on/click', 'anything'),
      set('/pages/customer/body/0/validator/type', 'anything'),
    ]);

    expect(validateAppDocument(document, { catalog: CATALOG }).issues).toEqual([]);
  });

  it('does not check the args of a request that the host declared with no `args`', () => {
    const changes = [
      set('/sources/customer/request', 'requests.customers.count'),
      set('/sources/customer/args', { anything: [1, 2] }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts one template for an arg of every type, also inside an arg', () => {
    const changes = [
      set('/handlers/saveCustomer/1/args', {
        id: '{{ $route.params.id }}',
        customer: { name: '{{ $form.name }}', other: 1 },
        notify: '{{ $form.notify }}',
        channel: '{{ $form.channel }}',
      }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a text with a template and other characters for an arg that is a string', () => {
    const changes = [
      set('/handlers/saveCustomer/1/args/id', 'c-{{ $route.params.id }}'),
      set('/handlers/saveCustomer/1/args/channel', '{{ $form.kind }}-{{ $form.way }}'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a source of a draft that `uses` does not list, also with `ssr`', () => {
    const changes = [remove('/pages/customer/uses'), set('/sources/customer/ssr', true)];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a path with a param next to a path with a text at the same place', () => {
    const changes = [set('/pages/newCustomer', { path: '/customers/new', body: [] })];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a page and a dialog with one id, and two steps of a handler with one id', () => {
    const changes = [
      set('/dialogs/customers', { body: [] }),
      set('/handlers/saveCustomer/0/id', 'saved'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a step `formProp` that names an input by its path, and a widget in a row', () => {
    const changes = [
      set('/handlers/saveCustomer/4/uid', 'address.city'),
      set('/handlers/saveCustomer/8', {
        effect: 'formProp',
        uid: 'removePhone',
        prop: 'a',
        value: 1,
      }),
      set('/handlers/saveCustomer/9', {
        effect: 'formProp',
        uid: 'phones.items.number',
        prop: 'a',
        value: 1,
      }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('does not check a step `formProp` of a handler that no page and no dialog runs', () => {
    const changes = [
      set('/handlers/unused', [{ effect: 'formProp', uid: 'nothing', prop: 'a', value: 1 }]),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('does not check the issues of a step `formErrors` that are one template', () => {
    const changes = [set('/handlers/saveCustomer/1/onError/0/issues', '{{ $error.fields }}')];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('ends for pages, dialogs and handlers that refer to each other', () => {
    const changes = [
      set('/handlers/showCustomers/0/page', 'pages.customer'),
      set('/handlers/showCustomers/0/params', { id: '1' }),
      set('/pages/customer/body/5/on/click', 'handlers.showCustomers'),
      set('/handlers/closeDialog/1', { effect: 'openDialog', dialog: 'dialogs.confirmDelete' }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('reads a value of `on` that does not start with `handlers.` as a host event', () => {
    const changes = [
      set('/pages/customer/body/6/on/click', 'customerSaved'),
      set('/pages/customer/body/5/on/click', 'handlersaskDelete'),
    ];

    expect(issuesOf(changes).map((found) => found.code)).toEqual([
      'UNKNOWN_HOST_EVENT',
      'HOST_EVENT_NOT_ALLOWED',
    ]);
  });
});

describe('validateAppDocument, for the valid documents of the fixtures', () => {
  type CatalogEntryOfDocument = {
    kind: AppWidgetKind;
    events: string[];
    props: { [name: string]: AppPropShape };
  };

  /** Builds a catalog with each widget type, each prop and each event that a document uses. */
  function catalogOfDocument(document: AppDocument): AppCatalog {
    const catalog: { [type: string]: CatalogEntryOfDocument } = {};
    const surfaces = [...Object.values(document.pages), ...Object.values(document.dialogs ?? {})];
    const widgets = surfaces.flatMap((surface) => widgetsOf(surface));
    for (const { widget } of widgets) {
      catalog[widget.type] ??= { kind: widget.kind, events: [], props: {} };
      const entry = catalog[widget.type];
      for (const key of Object.keys(widget.props ?? {})) {
        // The empty shape takes every value.
        entry.props[splitKeyInState(key).name] = {};
      }
      for (const key of Object.keys(widget.on ?? {})) {
        const event = splitKeyInState(key).name;
        if (!entry.events.includes(event)) {
          entry.events.push(event);
        }
      }
    }
    return catalog;
  }

  // The ids of this fixture are names of members of every object. The decoder takes them.
  const FIXTURE_WITH_MEMBER_NAMES = 'object-method-names-as-ids';
  const fixtures = readValidDocuments();

  it.each(fixtures.filter((fixture) => fixture.name !== FIXTURE_WITH_MEMBER_NAMES))(
    'gives no issue for the fixture $name',
    ({ document }) => {
      const decoded = decodeAppDocument(document);
      const catalog = decoded.ok ? catalogOfDocument(decoded.value) : {};

      expect(validateAppDocument(document, { catalog }).issues).toEqual([]);
    },
  );

  it('refuses each id of the fixture whose ids are names of members of every object', () => {
    const fixture = fixtures.find((candidate) => candidate.name === FIXTURE_WITH_MEMBER_NAMES);
    const decoded = decodeAppDocument(fixture?.document);
    const catalog = decoded.ok ? catalogOfDocument(decoded.value) : {};

    const result = validateAppDocument(fixture?.document, { catalog });

    expect(decoded.ok).toBe(true);
    expect(result.issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /app/toString',
      'INVALID_VALUE /app/hasOwnProperty',
      'INVALID_VALUE /app/valueOf',
      'INVALID_VALUE /pages/constructor',
      'INVALID_VALUE /pages/constructor/states/valueOf',
      'INVALID_VALUE /dialogs/hasOwnProperty',
      'INVALID_VALUE /sources/constructor',
      'INVALID_VALUE /handlers/toString',
    ]);
  });
});

describe('validateAppDocument, for a document that a rule does not allow', () => {
  it.each(wrongDocuments)('gives every issue of $name', ({ changes, options, issues }) => {
    expect(validate(documentWith(changes), options)).toStrictEqual({ ok: false, issues });
  });

  it('gives exactly these codes only for a whole document', () => {
    expect([...documentIssueCodes]).toEqual([
      'UNKNOWN_PAGE',
      'UNKNOWN_DIALOG',
      'UNKNOWN_SOURCE',
      'UNKNOWN_HANDLER',
      'UNKNOWN_REQUEST',
      'UNKNOWN_APP_KEY',
      'UNKNOWN_WIDGET',
      'DUPLICATE_ROUTE',
      'HANDLER_NOT_ALLOWED',
      'SUBMIT_NOT_HANDLED',
    ]);
  });

  it('has a case for each code that only the validator of a document gives', () => {
    const codesOfCases = new Set(
      wrongDocuments.flatMap((wrongDocument) => wrongDocument.issues.map((found) => found.code)),
    );
    const codesWithNoCase = documentIssueCodes.filter((code) => !codesOfCases.has(code));

    // The warning for a submit button has its own cases below.
    expect(codesWithNoCase).toEqual(['SUBMIT_NOT_HANDLED']);
  });

  it.each([
    { path: '', fault: ' A path starts with "/".' },
    { path: 'customers', fault: ' A path starts with "/".' },
    { path: '/customers?page=2', fault: ' A path has no "?" and no "#".' },
    { path: '/?page=2', fault: ' A path has no "?" and no "#".' },
    { path: '/customers#top', fault: ' A path has no "?" and no "#".' },
    { path: '/customers/', fault: ' A path has no empty part and no "/" at the end.' },
    { path: '/customers//new', fault: ' A path has no empty part and no "/" at the end.' },
    { path: '/files/*', fault: ' A path has no wildcard.' },
    { path: '/a/../b', fault: ' A path has no part "." and no part "..".' },
    { path: '/a/./b', fault: ' A path has no part "." and no part "..".' },
    {
      path: '/customers/{{ $app.category }}',
      fault: ' A {{ }} template cannot stand here.',
    },
    {
      path: '/all customers',
      fault:
        ' The part "all customers" has a character that a path does not allow. A part has letters, digits, "-", "_", "." and "~".',
    },
    {
      path: '/customers/:id?',
      fault:
        ' The part ":id?" is no param. A param is ":" and a name of letters, digits and "_" with a letter first, and the name is not a member of every JavaScript object. A path has no optional param.',
    },
    {
      path: '/customers/:valueOf',
      fault:
        ' The part ":valueOf" is no param. A param is ":" and a name of letters, digits and "_" with a letter first, and the name is not a member of every JavaScript object. A path has no optional param.',
    },
    { path: '/a/:id/b/:id', fault: ' The param ":id" stands two times.' },
  ])('refuses the path $path of a page', ({ path, fault }) => {
    const quotedPath = JSON.stringify(path);

    expect(issuesOf([set('/pages/customers/path', path)])).toEqual([
      issue(
        'INVALID_VALUE',
        '/pages/customers/path',
        `Invalid value of "path" on page "customers": expected ${PATH_EXPECTED}, got the string ${quotedPath}.${fault}`,
      ),
    ]);
  });

  it.each(['/', '/a-b/c_d/e.f/g~h', '/clientes/a\u00f1o', '/:a/:b', '/x/:a1/y'])(
    'accepts the path %s of a page',
    (path) => {
      expect(issuesOf([set('/pages/other', { path, body: [] })])).toEqual([]);
    },
  );

  it('checks no param of a step that shows a page whose path has a fault', () => {
    const changes = [
      set('/pages/customer/path', 'customers/:id'),
      set('/handlers/saveCustomer/7/params', { other: 1 }),
    ];

    expect(issuesOf(changes).map((found) => found.path)).toEqual(['/pages/customer/path']);
  });

  it('lists at most 100 requests of the host in a message, and reads all of them for a hint', () => {
    const ids = Array.from({ length: 120 }, (_unused, index) => `orders.read${index}`);
    const requests = Object.fromEntries(ids.map((id) => [id, {}]));
    const changes = [
      remove('/sources/customers'),
      remove('/pages/customers/uses'),
      set('/handlers/saveCustomer', []),
      set('/sources/customer/request', 'requests.orders.red119'),
    ];

    const issues = issuesOf(changes, { requests });

    expect(issues).toHaveLength(1);
    expect(issues[0].message).toBe(
      `Unknown request "orders.red119" in source "customer". Requests of the host: ${ids.slice(0, 100).join(', ')}, and 20 more. Did you mean "requests.orders.read119"?`,
    );
  });

  /**
   * Builds pages that each run the handler `change` with a button. The handler has one
   * `formProp` step for the widget `target`, and only the pages of `pagesWithTarget` have it.
   */
  function pagesThatRunOneHandler(pageCount: number, hasTarget: (index: number) => boolean) {
    const button = { kind: 'action', type: 'button', on: { click: 'handlers.change' } };
    const target = { kind: 'display', type: 'heading', uid: 'target' };
    const pages = Object.fromEntries(
      Array.from({ length: pageCount }, (_unused, index) => {
        // The first page runs the handler two times, and it counts as one page.
        const body = index === 0 ? [button, button] : [button];
        return [
          `page${index}`,
          { path: `/page${index}`, body: hasTarget(index) ? [...body, target] : body },
        ];
      }),
    );
    return [
      set('/handlers/change', [{ effect: 'formProp', uid: 'target', prop: 'text', value: 'x' }]),
      set('/pages', { ...validDocument().pages, ...pages }),
    ];
  }

  it('compares a step `formProp` with the page 100 of the pages that run its handler', () => {
    const issues = issuesOf(pagesThatRunOneHandler(101, (index) => index !== 99));

    expect(issues.map((found) => found.code)).toEqual(['UNKNOWN_WIDGET']);
    expect(issues[0].message).toContain('The page "page99" runs this handler');
  });

  it('does not compare a step `formProp` with the page 101 of the pages that run its handler', () => {
    expect(issuesOf(pagesThatRunOneHandler(101, (index) => index !== 100))).toEqual([]);
  });

  it('lists at most 100 ids in a message', () => {
    const changes = Array.from({ length: 101 }, (_unused, index) => {
      return set(`/handlers/handler${index}`, []);
    });

    const issues = issuesOf([...changes, set('/pages/customer/on/submit', 'handlers.other')]);

    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain('"handler94", and 6 more.');
  });
});

describe('validateAppDocument, for a submit button on a page with no `on.submit`', () => {
  const warning: AppIssue = {
    code: 'SUBMIT_NOT_HANDLED',
    severity: 'warning',
    message:
      'The submit of widget "save" runs no handler, because page "customer" has no "on.submit". Write "on": { "submit": "handlers.<id>" } on the page, or set "actionType" to "button".',
    path: '/pages/customer/body/4',
  };

  it('gives a warning at the button, and the document with `ok: true`', () => {
    const changes = [remove('/pages/customer/on')];

    const result = validate(documentWith(changes));

    expect(result).toStrictEqual({ ok: true, value: documentWith(changes), issues: [warning] });
  });

  it('gives the warning for a submit button in a row and in a layout', () => {
    const submit = { kind: 'action', type: 'button', actionType: 'submit' };
    const changes = [
      remove('/pages/customer/on'),
      remove('/pages/customer/body/4/actionType'),
      set('/pages/customer/body/3/props/template/children/1', submit),
      set('/pages/customer/body/7', { kind: 'layout', type: 'grid', children: [submit] }),
    ];

    expect(issuesOf(changes).map((found) => `${found.severity} ${found.path}`)).toEqual([
      'warning /pages/customer/body/3/props/template/children/1',
      'warning /pages/customer/body/7/children/0',
    ]);
  });

  it('gives no warning for a submit button of a dialog', () => {
    const changes = [set('/dialogs/confirmDelete/body/1/actionType', 'submit')];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('gives the warning next to an error, with `ok: false`', () => {
    const changes = [remove('/pages/customer/on'), set('/start', 'pages.home')];

    const result = validate(documentWith(changes));

    expect(result.ok).toBe(false);
    expect(result.issues.map((found) => found.severity)).toEqual(['warning', 'error']);
  });
});

describe('validateAppDocument, for more issues than a list holds', () => {
  /** A document with a number of submit buttons on a page with no `on.submit`. */
  function documentWithSubmitButtons(buttonCount: number, otherChanges: Change[] = []) {
    const buttons = Array.from({ length: buttonCount }, () => {
      return { kind: 'action', type: 'button', actionType: 'submit' };
    });
    return documentWith([set('/pages/customers/body', buttons), ...otherChanges]);
  }

  it('ends a list of more than 100 errors with an error that has the number of all issues', () => {
    const steps = Array.from({ length: 150 }, () => ({ effect: 'reload', source: 'sources.x' }));

    const result = validate(documentWith([set('/handlers/showCustomers', steps)]));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(101);
    expect(result.issues[100]).toEqual({
      code: 'TOO_MANY_ISSUES',
      severity: 'error',
      message:
        'The validator found 150 issues, and this list has the first 100. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      path: '',
    });
  });

  it('ends a list of more than 100 warnings with a warning, and the document with `ok: true`', () => {
    const result = validate(documentWithSubmitButtons(150));

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(101);
    expect(result.issues.every((found) => found.severity === 'warning')).toBe(true);
    expect(result.issues[100].code).toBe('TOO_MANY_ISSUES');
    expect(result.issues[100].message).toContain('found 150 issues');
  });

  it('gives `ok: false` for an error that the full list of warnings does not hold', () => {
    const lateError = set('/handlers/showCustomers/0/page', 'pages.nowhere');

    const result = validate(documentWithSubmitButtons(150, [lateError]));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(101);
    expect(result.issues.slice(0, 100).every((found) => found.severity === 'warning')).toBe(true);
    expect(result.issues[100]).toMatchObject({ code: 'TOO_MANY_ISSUES', severity: 'error' });
    expect(result.issues[100].message).toContain('found 151 issues');
  });
});

describe('validateAppDocument, for a document with a wrong form', () => {
  it('gives the issues of the decoder, and runs no other rule', () => {
    const document = documentWith([
      set('/start', 'customers'),
      set('/pages/customers/path', 'customers'),
    ]);

    expect(validate(document)).toStrictEqual({
      ok: false,
      issues: [
        issue(
          'INVALID_REFERENCE',
          '/start',
          'Invalid value of "start" on the app document: expected a reference such as "pages.<id>", got the string "customers". Write "pages.customers".',
        ),
      ],
    });
  });

  it('gives the issue of the form for a value that is no object', () => {
    expect(validate('a text').issues).toEqual([
      issue('INVALID_TYPE', '', 'Expected an app document object, got the string "a text".'),
    ]);
  });
});

describe('validateAppDocument, for an option with a fault', () => {
  function messageOfThrown(options: object): string {
    let thrown: unknown;
    try {
      validateAppDocument(validDocument(), options as ValidateAppDocumentOptions);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TypeError);
    return (thrown as TypeError).message;
  }

  it('throws with its own name for an unknown key of the options', () => {
    expect(messageOfThrown({ catalog: CATALOG, request: {} })).toBe(
      'Invalid options of validateAppDocument.\n' +
        '- at "/request": Unknown key "request" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, requests. Did you mean "requests"?',
    );
  });

  it('throws for a catalog with a fault', () => {
    expect(messageOfThrown({ catalog: undefined })).toContain(
      'Invalid option "catalog" of validateAppDocument.',
    );
  });

  it.each([
    {
      name: 'requests that are a list',
      requests: [],
      fault: '- at "": Invalid option "requests": expected an object, got an array of 0 items.',
    },
    {
      name: 'a request that is no object',
      requests: { 'customers.get': true },
      fault:
        '- at "/customers.get": Invalid request "customers.get": expected an object, got the boolean true.',
    },
    {
      name: 'a request with an unknown key',
      requests: { 'customers.get': { arg: {} } },
      fault:
        '- at "/customers.get/arg": Unknown key "arg" on a request. Allowed keys: args. Did you mean "args"?',
    },
    {
      name: 'args that are no object',
      requests: { 'customers.get': { args: ['id'] } },
      fault:
        '- at "/customers.get/args": Invalid value of "args" on a request: expected a JSON Schema object, got an array of 1 item.',
    },
  ])('throws for $name', ({ requests, fault }) => {
    expect(messageOfThrown({ catalog: CATALOG, requests })).toBe(
      `Invalid option "requests" of validateAppDocument.\n${fault}`,
    );
  });

  it.each([
    {
      name: 'validators that are a list',
      validators: ['string'],
      fault: '- at "": Invalid option "validators": expected an object, got an array of 1 item.',
    },
    {
      name: 'a validator type with an unknown key',
      validators: { custom: { rule: ['vat'] } },
      fault:
        '- at "/custom/rule": Unknown key "rule" on a validator type. Allowed keys: rules. Did you mean "rules"?',
    },
    {
      name: 'a rule that is no text',
      validators: { custom: { rules: ['vat', 3] } },
      fault:
        '- at "/custom/rules/1": Invalid rule at index 1: expected a string, got the number 3.',
    },
  ])('throws for $name', ({ validators, fault }) => {
    expect(messageOfThrown({ catalog: CATALOG, validators })).toBe(
      `Invalid option "validators" of validateAppDocument.\n${fault}`,
    );
  });

  it('checks the options before the document', () => {
    expect(() => validateAppDocument('a text', { catalog: {}, requests: 3 } as never)).toThrow(
      'Invalid option "requests" of validateAppDocument.',
    );
  });
});

describe('validateAppDocument, for a schema of args from another tool', () => {
  /** Checks the args of one step against a schema, and gives the issues. */
  function issuesOfArgs(schema: object, args: object) {
    const changes = [set('/handlers/saveCustomer/1/args', args)];
    return issuesOf(changes, {
      requests: { ...OPTIONS.requests, 'customers.update': { args: schema } },
    });
  }

  it('reads no keyword beside the six that it knows', () => {
    const schema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        email: { type: 'string', format: 'email', minLength: 99, pattern: '^never$' },
        age: { anyOf: [{ type: 'integer' }, { type: 'null' }], minimum: 99 },
      },
      additionalProperties: false,
    };

    expect(issuesOfArgs(schema, { email: 'a', age: 'old' })).toEqual([]);
  });

  it('skips a keyword whose value has a form that it does not know', () => {
    const schema = {
      type: 'object',
      properties: {
        file: { type: 'file' },
        kind: { type: ['string', 7] },
        point: { enum: [{ x: 1 }] },
        mixed: { enum: ['a', { x: 1 }] },
        list: { type: 'array', items: [{ type: 'string' }] },
        flag: true,
      },
      required: 'file',
    };

    const args = { file: 1, kind: 2, point: 3, mixed: 'b', list: [4], flag: 5 };

    expect(issuesOfArgs(schema, args)).toEqual([]);
  });

  it('accepts a type that is a list of names, and an integer', () => {
    const schema = {
      properties: { note: { type: ['string', 'null'] }, count: { type: 'integer' } },
    };

    expect(issuesOfArgs(schema, { note: null, count: 2 })).toEqual([]);
    expect(issuesOfArgs(schema, { note: 3, count: 2.5 })).toEqual([
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/note',
        'Invalid arg "note" of step "request": expected a string or null, got the number 3.',
      ),
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/count',
        'Invalid arg "count" of step "request": expected an integer, got the number 2.5.',
      ),
    ]);
  });

  it('names the type of a list and of an object in a message', () => {
    const schema = { properties: { tags: { type: 'array' }, filter: { type: 'object' } } };

    expect(issuesOfArgs(schema, { tags: 'new', filter: 'all' })).toEqual([
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/tags',
        'Invalid arg "tags" of step "request": expected an array, got the string "new".',
      ),
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/filter',
        'Invalid arg "filter" of step "request": expected an object, got the string "all".',
      ),
    ]);
  });

  it('compares a value with an `enum` of booleans and null', () => {
    const schema = { properties: { active: { enum: [true, null] } } };

    expect(issuesOfArgs(schema, { active: true })).toEqual([]);
    expect(issuesOfArgs(schema, { active: null })).toEqual([]);
    expect(issuesOfArgs(schema, { active: false })).toEqual([
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/args/active',
        'Invalid arg "active" of step "request": expected one of true, null, got the boolean false.',
      ),
    ]);
  });

  it('gives one issue for a value with a wrong type that is also outside the `enum`', () => {
    const schema = { properties: { level: { type: 'string', enum: ['low', 'high'] } } };

    const issues = issuesOfArgs(schema, { level: 5 });

    expect(issues.map((found) => found.code)).toEqual(['INVALID_TYPE']);
  });

  it('does not read the keys of an object that is outside the `enum`', () => {
    const schema = { properties: { size: { enum: ['small'], required: ['width'] } } };

    const issues = issuesOfArgs(schema, { size: {} });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      'INVALID_VALUE /handlers/saveCustomer/1/args/size',
    ]);
  });

  it('checks the name of an arg only against a schema with `properties`', () => {
    expect(issuesOfArgs({ type: 'object' }, { anything: 1 })).toEqual([]);
    expect(issuesOfArgs({ properties: {} }, { anything: 1 })).toEqual([
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/1/args/anything',
        'Unknown key "anything" on the args of step "request". It allows no key.',
      ),
    ]);
  });

  it('accepts another arg for a schema with `additionalProperties` that is `true` or a schema', () => {
    const open = { properties: { id: { type: 'string' } }, additionalProperties: true };
    const typed = { properties: {}, additionalProperties: { type: 'number' } };

    expect(issuesOfArgs(open, { other: 1 })).toEqual([]);
    expect(issuesOfArgs(typed, { size: 1, weight: 'heavy' })).toEqual([
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/weight',
        'Invalid arg "weight" of step "request": expected a number, got the string "heavy".',
      ),
    ]);
  });

  it('checks an object and a list inside an arg as JSON Schema does', () => {
    const schema = {
      properties: {
        customer: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            phones: { type: 'array', items: { type: 'object', additionalProperties: false } },
          },
          required: ['name'],
        },
      },
    };

    const issues = issuesOfArgs(schema, { customer: { other: true, phones: [{}, { area: 34 }] } });

    expect(issues).toEqual([
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/1/args/customer/phones/1/area',
        'Unknown key "area" on the value at "/phones/1" in arg "customer" of step "request". It allows no key.',
      ),
      issue(
        'MISSING_KEY',
        '/handlers/saveCustomer/1/args/customer/name',
        'Missing required key "name" on arg "customer" of step "request".',
      ),
    ]);
  });

  it('lists at most 20 allowed values in a message', () => {
    const allowedValues = Array.from({ length: 25 }, (_unused, index) => index);

    const issues = issuesOfArgs({ properties: { level: { enum: allowedValues } } }, { level: 99 });

    expect(issues[0].message).toBe(
      'Invalid arg "level" of step "request": expected one of 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, and 5 more, got the number 99.',
    );
  });
});

describe('validateAppDocument, for a large document', () => {
  /** Runs the function, and checks that it needs less than two seconds. */
  function validateInTime(document: unknown) {
    const start = performance.now();
    const result = validate(document);
    expect(performance.now() - start).toBeLessThan(2000);
    return result;
  }

  const COUNT = 20_000;

  it('compares a step `formProp` with at most 100 of the pages that run its handler', () => {
    const steps = Array.from({ length: COUNT }, (_unused, index) => {
      return { effect: 'formProp', uid: `widget${index}`, prop: 'variant', value: 'x' };
    });
    const pages = Object.fromEntries(
      Array.from({ length: COUNT }, (_unused, index) => {
        const button = { kind: 'action', type: 'button', on: { click: 'handlers.change' } };
        return [`page${index}`, { path: `/page${index}`, body: [button] }];
      }),
    );
    const document = documentWith([
      set('/handlers/change', steps),
      set('/pages', { ...pages, ...validDocument().pages }),
    ]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[100].message).toContain(`found ${COUNT} issues`);
  });

  it('finds the pages with one route in one pass', () => {
    const pages = Object.fromEntries(
      Array.from({ length: COUNT }, (_unused, index) => {
        return [`page${index}`, { path: `/items/:id${index}`, body: [] }];
      }),
    );
    const document = documentWith([set('/pages', { ...validDocument().pages, ...pages })]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[0].code).toBe('DUPLICATE_ROUTE');
    expect(issues[100].message).toContain(`found ${COUNT - 1} issues`);
  });

  it('builds no list of ids for a reference after the list of issues is full', () => {
    const sources = Object.fromEntries(
      Array.from({ length: COUNT }, (_unused, index) => {
        return [`source${index}`, { request: 'requests.customers.count' }];
      }),
    );
    const steps = Array.from({ length: COUNT }, (_unused, index) => {
      return { effect: 'reload', source: `sources.sourc${index}` };
    });
    const document = documentWith([
      set('/sources', { ...validDocument().sources, ...sources }),
      set('/handlers/showCustomers', steps),
    ]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[99].message).toContain('and 19902 more.');
    expect(issues[100].message).toContain(`found ${COUNT} issues`);
  });

  it('checks the params of a step against a path with many params in one pass', () => {
    const names = Array.from({ length: COUNT }, (_unused, index) => `p${index}`);
    const path = `/${names.map((name) => `:${name}`).join('/')}`;
    const params = Object.fromEntries(names.map((name) => [`x${name}`, 1]));
    const document = documentWith([
      set('/pages/wide', { path, body: [] }),
      set('/handlers/showCustomers/0', { effect: 'navigate', page: 'pages.wide', params }),
    ]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[100].message).toContain(`found ${COUNT * 2} issues`);
  });

  it('checks the path of each input in the row of a repeater with a long path in one pass', () => {
    const repeaterPath = 'a'.repeat(200_000);
    const inputs = Array.from({ length: COUNT }, (_unused, index) => {
      return { kind: 'input', type: 'textinput', path: `field${index}`, uid: `field${index}` };
    });
    const repeater = {
      kind: 'input',
      type: 'repeater',
      path: repeaterPath,
      props: { template: { kind: 'layout', type: 'grid', children: inputs } },
    };
    const document = documentWith([set('/pages/customers/body/2', repeater)]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[100].message).toContain(`found ${COUNT} issues`);
  });

  it('checks the args of many steps against one schema in one pass', () => {
    const steps = Array.from({ length: COUNT }, () => {
      return { effect: 'request', request: 'requests.customers.get', args: { idd: 1 } };
    });
    const document = documentWith([set('/handlers/showCustomers', steps)]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[100].message).toContain(`found ${COUNT * 2} issues`);
  });
});
