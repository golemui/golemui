import { describe, expect, it, vi } from 'vitest';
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

/** The catalog with first values, numbers of children and addresses of images. */
const DETAILED_CATALOG: AppCatalog = {
  ...CATALOG,
  textinput: { ...CATALOG['textinput'], defaultValue: { type: 'string' } },
  split: { kind: 'layout', events: [], minChildren: 2, maxChildren: 2 },
  // The step of a handler can set the prop `variant` of a button and of an image.
  image: {
    kind: 'display',
    events: [],
    props: {
      variant: { type: 'string', minLength: 1, format: 'image-url' },
      photos: {
        type: 'array',
        items: {
          type: 'object',
          properties: { size: { type: 'number' }, src: { type: 'string', format: 'image-url' } },
        },
      },
      picture: {
        anyOf: [
          { type: 'array', items: { type: 'string', format: 'image-url' } },
          {
            type: 'object',
            properties: { alt: { type: 'string' }, src: { type: 'string', format: 'image-url' } },
            additionalProperties: false,
          },
        ],
      },
    },
  },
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
const ID_CHARACTERS = 'the characters A-Z, a-z, 0-9 and "_" with a letter first';
const NO_MEMBER_NAME = 'a name that is not a member of every JavaScript object';
const NO_TEMPLATE = ' A {{ }} template cannot stand here.';
const PATH_EXPECTED = 'a path such as "/customers/:id"';
const DOT_PATH = 'keys joined by single dots, such as "address.city"';
const NO_FORBIDDEN_PART = 'a path with no part "__proto__", "constructor" or "prototype"';
const NO_FORBIDDEN_NAME = 'a name that is not "__proto__", "constructor" or "prototype"';
const PROP_NAME = 'the name of a prop with no dot, such as "options"';
const SET_RULE = ' A step writes only to a key that "app" declares, or below one.';
const DATA_READS = ' The "data" of a page reads $route, $app and $fn.';
const NEVER_LOADED =
  'no page loads this source when it opens, so the server never loads it. To load it, ';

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
      removePhone: [{ effect: 'formData', path: 'phones', value: '{{ $event.data.phones }}' }],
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
    name: 'the id `prototype`, which no expression can read',
    changes: [
      set('/app/prototype', 1),
      set('/sources/prototype', { request: 'requests.customers.count' }),
      set('/handlers/saveCustomer/0/id', 'prototype'),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/app/prototype',
        `Invalid key of "app": expected ${NO_FORBIDDEN_NAME}, got the string "prototype".`,
      ),
      issue(
        'INVALID_VALUE',
        '/sources/prototype',
        `Invalid id of a source: expected ${NO_FORBIDDEN_NAME}, got the string "prototype".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/0/id',
        `Invalid value of "id" on step "validate": expected ${NO_FORBIDDEN_NAME}, got the string "prototype".`,
      ),
    ],
  },
  {
    name: 'the id of a dialog that is also the id of a page',
    changes: [set('/dialogs/customers', { body: [] })],
    issues: [
      issue(
        'INVALID_VALUE',
        '/dialogs/customers',
        'Invalid id of a dialog: expected an id that no page has, got the string "customers". The app names a page or a dialog by its id alone. Rename the dialog.',
      ),
    ],
  },
  {
    name: 'a page and a dialog with one wrong id: only the issues about the form of the id',
    changes: [
      set('/pages/my-entry', { path: '/my-entry', body: [] }),
      set('/dialogs/my-entry', { body: [] }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/my-entry',
        `Invalid id of a page: expected ${ID_CHARACTERS}, got the string "my-entry". For example "my_entry".`,
      ),
      issue(
        'INVALID_VALUE',
        '/dialogs/my-entry',
        `Invalid id of a dialog: expected ${ID_CHARACTERS}, got the string "my-entry".`,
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
    name: 'a start page that the document does not have, with a hint to a page with no param',
    changes: [set('/start', 'pages.custmer')],
    issues: [
      issue(
        'UNKNOWN_PAGE',
        '/start',
        `Unknown page "custmer" in "start" of the app document.${PAGES} Did you mean "pages.customers"?`,
      ),
    ],
  },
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
    name: 'a source of a draft and a handler of `on.submit` with a template',
    changes: [
      set('/pages/customer/draft/from', 'sources.{{ $app.category }}'),
      set('/pages/customer/on/submit', 'handlers.{{ $app.category }}'),
    ],
    issues: [
      issue(
        'INVALID_REFERENCE',
        '/pages/customer/draft/from',
        `Invalid value of "from" on the draft of page "customer": expected a reference such as "sources.<id>", got the string "sources.{{ $app.category }}".${NO_TEMPLATE}`,
      ),
      issue(
        'INVALID_REFERENCE',
        '/pages/customer/on/submit',
        `Invalid value of "submit" on the events of page "customer": expected a reference such as "handlers.<id>", got the string "handlers.{{ $app.category }}".${NO_TEMPLATE}`,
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
    name: 'a request of a source that only a click can start',
    changes: [set('/sources/customer/request', 'requests.customers.export')],
    options: {
      requests: {
        'customers.list': {},
        'customers.update': {},
        'customers.export': { userGesture: true },
      },
    },
    issues: [
      issue(
        'REQUEST_NOT_READ_ONLY',
        '/sources/customer/request',
        'The source "customer" uses the request "customers.export", which has "userGesture: true". A source loads with no action of the user, so it can never start this request. A source can use: "customers.list", "customers.update".',
      ),
    ],
  },
  {
    name: 'a read of a key that the answer of a request does not declare',
    changes: [set('/pages/customer/title', '{{ $sources.customer.data.compny }}')],
    options: {
      requests: {
        'customers.list': {},
        'customers.update': {},
        'customers.get': {
          result: { type: 'object', properties: { id: {}, company: {} } },
        },
      },
    },
    issues: [
      issue(
        'UNKNOWN_ANSWER_KEY',
        '/pages/customer/title',
        'Unknown key "compny" of the data of source "customer" in the expression "$sources.customer.data.compny" in "title" of page "customer": the result of request "customers.get" declares no such key. Declared keys: "id", "company". Did you mean "company"?',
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
  {
    name: 'a handler that the document does not have on `load`: no handler can correct it',
    changes: [
      set('/pages/customer/body/0/on', { load: 'handlers.askDelet' }),
      set('/pages/customer/body/1/on', { load: 'askDelete' }),
    ],
    issues: [
      issue(
        'HANDLER_NOT_ALLOWED',
        '/pages/customer/body/0/on/load',
        'A handler cannot handle the event "load" of widget "name". A widget sends "load" with no action of the user. Only a host event that lists "load" can handle it.',
      ),
      issue(
        'UNKNOWN_HOST_EVENT',
        '/pages/customer/body/1/on/load',
        'Unknown host event "askDelete" in the event "load" of widget "address.city". Host events: exportStarted, customerSaved.',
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
  {
    name: 'a step `navigate` with the first param of a path with two params',
    changes: [set('/pages/customer/path', '/customers/:id/:tab')],
    issues: [
      issue(
        'MISSING_KEY',
        '/handlers/saveCustomer/7/params/tab',
        'Missing required key "tab" on the params of step "navigate". The path "/customers/:id/:tab" of page "customer" needs it.',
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
    changes: [
      set('/sources/customers/pick', [
        'id',
        'address.city',
        '',
        '.name',
        '{{ $app.category }}',
        '{{ name }}',
      ]),
    ],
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
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/4',
        `Invalid value at index 4 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string "{{ $app.category }}".${NO_TEMPLATE}`,
      ),
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/5',
        `Invalid value at index 5 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string "{{ name }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'an item of `pick` that no expression can read',
    changes: [
      set('/sources/customers/pick', [
        'id',
        '__proto__',
        'constructor',
        'prototypes',
        'constructor.name',
      ]),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/1',
        `Invalid value at index 1 of "pick" on source "customers": expected ${NO_FORBIDDEN_NAME}, got the string "__proto__".`,
      ),
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/2',
        `Invalid value at index 2 of "pick" on source "customers": expected ${NO_FORBIDDEN_NAME}, got the string "constructor".`,
      ),
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/4',
        'Invalid value at index 4 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string "constructor.name".',
      ),
    ],
  },
  {
    name: 'a source with `ssr` that no page loads when it opens',
    changes: [
      remove('/sources/customers/auto'),
      set('/sources/orders', { request: 'requests.customers.count', auto: true, ssr: true }),
      set('/dialogs/confirmDelete/uses/1', 'sources.orders'),
      set('/sources/stock', { request: 'requests.customers.count', ssr: true }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/customers/ssr',
        `Invalid value of "ssr" on source "customers": ${NEVER_LOADED}set "auto" to true. Or remove "ssr".`,
      ),
      issue(
        'INVALID_VALUE',
        '/sources/orders/ssr',
        `Invalid value of "ssr" on source "orders": ${NEVER_LOADED}write "sources.orders" into "uses" of a page. Or remove "ssr".`,
      ),
      issue(
        'INVALID_VALUE',
        '/sources/stock/ssr',
        `Invalid value of "ssr" on source "stock": ${NEVER_LOADED}set "auto" to true and write "sources.stock" into "uses" of a page. Or remove "ssr".`,
      ),
    ],
  },
  {
    name: 'a wrong source in `uses` of a page: no issue for `ssr`, because the page can mean that source',
    changes: [set('/pages/customers/uses/0', 'sources.custmers')],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customers/uses/0',
        `Unknown source "custmers" in "uses" of page "customers".${SOURCES} Did you mean "sources.customers"?`,
      ),
    ],
  },
  {
    name: 'a wrong source in `draft` of a page: no issue for `ssr`, because the page can mean that source',
    changes: [
      set('/sources/customer/ssr', true),
      set('/pages/customer/draft/from', 'sources.custmer'),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customer/draft/from',
        `Unknown source "custmer" in "draft.from" of page "customer".${SOURCES} Did you mean "sources.customer"?`,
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
    changes: [
      set('/handlers/saveCustomer/1/args/notify', '{{ $event.data }} and {{ $event.row }}'),
    ],
    issues: [
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/notify',
        'Invalid arg "notify" of step "request": expected a boolean, got the string "{{ $event.data }} and {{ $event.row }}". A text passes for an arg of another type only when it is exactly one {{ }}.',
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
        `Unknown key "lastSave" of "app" in step "set".${SET_RULE} Keys of "app": "category", "lastSaved". Did you mean "app.lastSaved.id"?`,
      ),
    ],
  },
  {
    name: 'a step `set` in a document with no `app`',
    changes: [remove('/app')],
    issues: [
      issue(
        'UNKNOWN_APP_KEY',
        '/sources/customers/args/category',
        'Unknown key "category" of "app" in the expression "$app.category" in the text at "/category" in "args" of source "customers". The document declares no key of "app".',
      ),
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
    name: 'a key of the issues of a step `formErrors` that no input can have as its path',
    changes: [
      set('/handlers/saveCustomer/1/onError/0/issues', {
        'user.constructor': 'Wrong',
        'address.city': 'Wrong',
        '': null,
        'address..city': 'Wrong',
        '{{ $form.key }}': 'Wrong',
      }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/onError/0/issues/user.constructor',
        `Invalid key of "issues" on step "formErrors": expected ${NO_FORBIDDEN_PART}, got the string "user.constructor".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/onError/0/issues/',
        `Invalid key of "issues" on step "formErrors": expected ${DOT_PATH}, got the string "".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/onError/0/issues/address..city',
        `Invalid key of "issues" on step "formErrors": expected ${DOT_PATH}, got the string "address..city".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/onError/0/issues/{{ $form.key }}',
        `Invalid key of "issues" on step "formErrors": expected ${DOT_PATH}, got the string "{{ $form.key }}".${NO_TEMPLATE}`,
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
    name: 'a step `formProp` with a typing mistake in the path of an input with no uid',
    changes: [set('/handlers/saveCustomer/4/uid', 'adress.city')],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/saveCustomer/4/uid',
        'Unknown widget "adress.city" in step "formProp". The page "customer" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path. Did you mean "address.city"?',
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
      set('/handlers/showCustomers/1', {
        effect: 'formProp',
        uid: 'refresh',
        prop: 'variant',
        value: 'x',
      }),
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
    name: 'a step `formProp` with `when` that names a widget of no page and no dialog',
    changes: [
      set('/handlers/closeDialog', [
        { effect: 'formProp', uid: 'yess', prop: 'a', value: 1, when: '$app.category' },
      ]),
      set('/pages/customers/body/1/on/click', 'handlers.closeDialog'),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/closeDialog/0/uid',
        'Unknown widget "yess" in step "formProp". No page and no dialog that runs this handler has a widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path. Did you mean "yes"?',
      ),
    ],
  },
  {
    name: 'a step `formProp` with `when` in a handler that only one page runs',
    changes: [
      set('/handlers/saveCustomer/4', {
        effect: 'formProp',
        uid: 'sav',
        prop: 'variant',
        value: 'secondary',
        when: '$app.category',
      }),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/saveCustomer/4/uid',
        'Unknown widget "sav" in step "formProp". The page "customer" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path. Did you mean "save"?',
      ),
    ],
  },
  {
    name: 'a step `formProp` in `onError` of a step with no `when`, when one page lacks the widget',
    changes: [
      set('/handlers/closeDialog', [
        {
          effect: 'request',
          request: 'requests.customers.count',
          onError: [{ effect: 'formProp', uid: 'refresh', prop: 'variant', value: 'x' }],
        },
      ]),
      set('/pages/customers/body/1/on/click', 'handlers.closeDialog'),
    ],
    issues: [
      issue(
        'UNKNOWN_WIDGET',
        '/handlers/closeDialog/0/onError/0/uid',
        'Unknown widget "refresh" in step "formProp". The dialog "confirmDelete" runs this handler and has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path.',
      ),
    ],
  },
  {
    name: 'a step `formProp` whose prop has a template, and a step `emit` whose name has one',
    changes: [
      set('/handlers/saveCustomer/4/prop', '{{ $app.category }}'),
      set('/handlers/saveCustomer/6/name', 'saved{{ $app.category }}'),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/4/prop',
        `Invalid value of "prop" on step "formProp": expected ${PROP_NAME}, got the string "{{ $app.category }}".${NO_TEMPLATE}`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/6/name',
        `Invalid value of "name" on step "emit": expected the name of a host event, got the string "saved{{ $app.category }}".${NO_TEMPLATE}`,
      ),
    ],
  },
  {
    name: 'a step `formProp` whose prop is no name of a prop',
    changes: [
      set(
        '/handlers/closeDialog',
        ['', 'variant.busy', '__proto__', 'constructor', 'prototypes'].map((prop) => {
          return { effect: 'formProp', uid: 'yes', prop, value: 1 };
        }),
      ),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/closeDialog/0/prop',
        `Invalid value of "prop" on step "formProp": expected ${PROP_NAME}, got the string "".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/closeDialog/1/prop',
        `Invalid value of "prop" on step "formProp": expected ${PROP_NAME}, got the string "variant.busy".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/closeDialog/2/prop',
        `Invalid value of "prop" on step "formProp": expected ${NO_FORBIDDEN_NAME}, got the string "__proto__".`,
      ),
      issue(
        'INVALID_VALUE',
        '/handlers/closeDialog/3/prop',
        `Invalid value of "prop" on step "formProp": expected ${NO_FORBIDDEN_NAME}, got the string "constructor".`,
      ),
      // The last name has the form of a name, so the catalog is the next rule that reads it.
      issue(
        'UNKNOWN_KEY',
        '/handlers/closeDialog/4/prop',
        'Unknown prop "prototypes" in step "formProp": the widget "yes" of dialog "confirmDelete" has the type "button", which has no such prop. Props of that type: variant.',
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
        'Invalid name of a state: expected names of the characters A-Z, a-z, 0-9, "_" and "-" with a letter first, joined by ":", got the string "1st".',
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
        'Invalid value of "path" on widget "number": expected a path that starts with "phones.items.", got the string "number". An input in the row of a repeater has a path that starts with the path of the repeater and the key "items". For example "phones.items.number".',
      ),
    ],
  },
  {
    name: 'a value of `on` that is the id of a handler with no prefix',
    changes: [set('/pages/customer/body/5/on/click', 'askDelete')],
    issues: [
      issue(
        'UNKNOWN_HOST_EVENT',
        '/pages/customer/body/5/on/click',
        'Unknown host event "askDelete" in the event "click" of widget "delete". Host events: exportStarted, customerSaved. Write "handlers.askDelete".',
      ),
    ],
  },
  {
    name: 'a value of `on` that is a template',
    changes: [set('/pages/customer/body/6/on/click', '{{ $app.category }}')],
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/customer/body/6/on/click',
        `Invalid value of "click" on the events of widget "export": expected the name of a host event or a reference such as "handlers.<id>", got the string "{{ $app.category }}".${NO_TEMPLATE}`,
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

const TEXT_OF_CUSTOMERS = '/pages/customers/body/0/props/text';
const TEXT_OF_DIALOG = '/dialogs/confirmDelete/body/0/props/text';
const LABEL_OF_NAME = '/pages/customer/body/0/label';
const RESULT_OF_DIALOG = '/handlers/closeDialog/0/result';
const FUNCTIONS = {
  today: {},
  format: { args: [{ name: 'value', schema: { type: 'number' } }] },
};

const APP_IS_DATA =
  ' Nothing evaluates a {{ }} in "app", which is data. Write a computed value with a step "set".';

const wrongExpressions: WrongDocument[] = [
  {
    name: 'a name that the title of a page or dialog does not read',
    changes: [
      set('/pages/customers/title', 'Customers of {{ $form.name }} {{ $dialog.kind }}'),
      set('/dialogs/confirmDelete/title', 'Delete {{ $form.name }} of {{ $dialog.kind }}?'),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/title',
        'The expression "$form.name" in "title" of page "customers" reads "$form", and the title of a page cannot read it. The title of a page reads $sources, $route, $app, $handlers and $fn.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/title',
        'The expression "$dialog.kind" in "title" of page "customers" reads "$dialog", and the title of a page cannot read it. The title of a page reads $sources, $route, $app, $handlers and $fn. Only a dialog, and a handler that a dialog runs, reads $dialog.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/dialogs/confirmDelete/title',
        'The expression "$form.name" in "title" of dialog "confirmDelete" reads "$form", and the title of a dialog cannot read it. The title of a dialog reads $sources, $route, $app, $handlers, $fn and $dialog.',
      ),
    ],
  },
  {
    name: 'a name that a source does not read',
    changes: [
      set('/sources/customers/args/category', '{{ $sources.customer.data.kind }}'),
      set('/sources/customer/args/id', 'c-{{ $form.id }}'),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/sources/customers/args/category',
        'The expression "$sources.customer.data.kind" in the text at "/category" in "args" of source "customers" reads "$sources", and a source cannot read it. A source reads $route, $app and $fn.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/sources/customer/args/id',
        'The expression "$form.id" in the text at "/id" in "args" of source "customer" reads "$form", and a source cannot read it. A source reads $route, $app and $fn.',
      ),
    ],
  },
  {
    name: 'a name that the `data` of a page does not read',
    changes: [
      set('/pages/customers/data', {
        rows: '{{ $sources.customers.data }}',
        name: '{{ $form.name }}',
        filter: { of: ['{{ $dialog.context.name }}', '{{ $event.data.name }}'] },
        isBusy: '{{ $handlers.showCustomers.running }}',
        saved: '{{ $results.saved }}',
        reason: '{{ $error.message }}',
        index: '{{ $index }}',
        category: '{{ $ap.category }}',
        total: '{{ app.total }}',
      }),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/rows',
        `The expression "$sources.customers.data" in the text at "/rows" in "data" of page "customers" reads "$sources", and the "data" of a page cannot read it.${DATA_READS} The page reads "data" when it opens, and it waits for no source. For a page that starts with the data of a source, write "draft" in place of "data".`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/name',
        `The expression "$form.name" in the text at "/name" in "data" of page "customers" reads "$form", and the "data" of a page cannot read it.${DATA_READS}`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/filter/of/0',
        `The expression "$dialog.context.name" in the text at "/filter/of/0" in "data" of page "customers" reads "$dialog", and the "data" of a page cannot read it.${DATA_READS} Only a dialog, and a handler that a dialog runs, reads $dialog.`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/filter/of/1',
        `The expression "$event.data.name" in the text at "/filter/of/1" in "data" of page "customers" reads "$event", and the "data" of a page cannot read it.${DATA_READS} Only a handler reads $event.`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/isBusy',
        `The expression "$handlers.showCustomers.running" in the text at "/isBusy" in "data" of page "customers" reads "$handlers", and the "data" of a page cannot read it.${DATA_READS}`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/saved',
        `The expression "$results.saved" in the text at "/saved" in "data" of page "customers" reads "$results", and the "data" of a page cannot read it.${DATA_READS} Only a handler reads $results.`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/reason',
        `The expression "$error.message" in the text at "/reason" in "data" of page "customers" reads "$error", and the "data" of a page cannot read it.${DATA_READS} Only a handler reads $error.`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/index',
        `The expression "$index" in the text at "/index" in "data" of page "customers" reads "$index", and the "data" of a page cannot read it.${DATA_READS}`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/category',
        `The expression "$ap.category" in the text at "/category" in "data" of page "customers" reads "$ap", and the "data" of a page cannot read it.${DATA_READS} Did you mean "$app"?`,
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data/total',
        `The expression "app.total" in the text at "/total" in "data" of page "customers" reads the name "app", which does not exist.${DATA_READS} Did you mean "$app"?`,
      ),
    ],
  },
  {
    name: 'a `data` of a page that is one template with a name that it does not read',
    changes: [set('/pages/customers/data', '{{ $sources.customer.data }}')],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/data',
        `The expression "$sources.customer.data" in "data" of page "customers" reads "$sources", and the "data" of a page cannot read it.${DATA_READS} The page reads "data" when it opens, and it waits for no source. For a page that starts with the data of a source, write "draft" in place of "data".`,
      ),
    ],
  },
  {
    name: 'a read of a key that never exists in the `data` of a page',
    changes: [
      remove('/pages/customer/draft'),
      set('/pages/customer/data', {
        id: '{{ $route.params.idd }}',
        category: '{{ $app.categry }}',
      }),
      set('/pages/customers/data', '{{ $route.params.id }}'),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/data',
        'Unknown key "id" of $route.params in the expression "$route.params.id" in "data" of page "customers". The path "/customers" of page "customers" has no param.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/pages/customer/data/id',
        'Unknown key "idd" of $route.params in the expression "$route.params.idd" in the text at "/id" in "data" of page "customer". The path "/customers/:id" of page "customer" has the params: "id". Did you mean "id"?',
      ),
      issue(
        'UNKNOWN_APP_KEY',
        '/pages/customer/data/category',
        'Unknown key "categry" of "app" in the expression "$app.categry" in the text at "/category" in "data" of page "customer". Keys of "app": "category", "lastSaved". Did you mean "category"?',
      ),
    ],
  },
  {
    name: 'a wrong expression and an unknown function in the `data` of a page',
    changes: [
      set('/pages/customers/data', { a: '{{ $app.category', b: '{{ }}', c: '{{ $fn.now() }}' }),
    ],
    options: { functions: { companyRules: {} } },
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/pages/customers/data/a',
        'Invalid expression in the text at "/a" in "data" of page "customers": the "{{" at index 0 has no "}}" after it, so the app shows it as text.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/pages/customers/data/b',
        'Invalid expression in the text at "/b" in "data" of page "customers": the {{ }} at index 0 is empty.',
      ),
      issue(
        'UNKNOWN_FUNCTION',
        '/pages/customers/data/c',
        'Unknown function "now" in the expression "$fn.now()" in the text at "/c" in "data" of page "customers". Functions of the host: "companyRules".',
      ),
    ],
  },
  {
    name: 'a page with `draft` and `data`',
    changes: [set('/pages/customer/data', { name: 'Ada' })],
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/customer/data',
        'Invalid value of "data" on page "customer": expected no "data" on a page with a "draft", got an object. The source of the draft fills the page. Remove "data" or "draft".',
      ),
    ],
  },
  {
    name: 'a page with `draft` and a `data` with a wrong form: one issue, because `data` must go',
    changes: [set('/pages/customer/data', 7)],
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/customer/data',
        'Invalid value of "data" on page "customer": expected no "data" on a page with a "draft", got the number 7. The source of the draft fills the page. Remove "data" or "draft".',
      ),
    ],
  },
  {
    name: 'the key `data` on a dialog, whose first values stand in the step `openDialog`',
    changes: [set('/dialogs/confirmDelete/data', { name: 'Ada' })],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/dialogs/confirmDelete/data',
        'Unknown key "data" on dialog "confirmDelete". Allowed keys: title, uses, states, body.',
      ),
    ],
  },
  {
    name: 'a name that a handler does not read',
    changes: [
      set('/handlers/showCustomers/0/when', '$form.ready === true'),
      set('/handlers/closeDialog/0/result', {
        name: '{{ $item.name }}',
        errors: ['{{ $errors }}'],
        valid: '{{ !$formIsInvalid }}',
      }),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/closeDialog/0/result/name',
        'The expression "$item.name" in the text at "/name" in "result" of step "closeDialog" reads "$item", and a handler cannot read it. A handler reads $sources, $route, $app, $dialog, $handlers, $event, $results, $fn and $log.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/closeDialog/0/result/errors/0',
        'The expression "$errors" in the text at "/errors/0" in "result" of step "closeDialog" reads "$errors", and a handler cannot read it. A handler reads $sources, $route, $app, $dialog, $handlers, $event, $results, $fn and $log.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/closeDialog/0/result/valid',
        'The expression "!$formIsInvalid" in the text at "/valid" in "result" of step "closeDialog" reads "$formIsInvalid", and a handler cannot read it. A handler reads $sources, $route, $app, $dialog, $handlers, $event, $results, $fn and $log.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/showCustomers/0/when',
        'The expression "$form.ready === true" in "when" of step "navigate" reads "$form", and a handler cannot read it. A handler reads $sources, $route, $app, $handlers, $event, $results, $fn and $log. A handler reads the data of the form as $event.data.',
      ),
    ],
  },
  {
    name: 'a name that the body and the states of a page or dialog do not read',
    changes: [
      set(TEXT_OF_CUSTOMERS, '{{ $event.data }} {{ $results.saved }} {{ $meta.user }}'),
      set('/pages/customer/states/business', "$error.type === 'business'"),
      set(TEXT_OF_DIALOG, '{{ $apps.category }}'),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/body/0/props/text',
        'The expression "$event.data" in prop "text" of a widget reads "$event", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers. Only a handler reads $event.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/body/0/props/text',
        'The expression "$results.saved" in prop "text" of a widget reads "$results", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers. Only a handler reads $results.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/body/0/props/text',
        'The expression "$meta.user" in prop "text" of a widget reads "$meta", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customer/states/business',
        'The expression "$error.type === \'business\'" in state "business" of page "customer" reads "$error", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers. Only a handler reads $error.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/dialogs/confirmDelete/body/0/props/text',
        'The expression "$apps.category" in prop "text" of a widget reads "$apps", and a dialog cannot read it. A dialog reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app, $dialog and $handlers. Did you mean "$app"?',
      ),
    ],
  },
  {
    name: '`$error` in a step that stands in no list `onError`',
    changes: [
      set('/handlers/showCustomers/0/when', '$error !== undefined'),
      set('/handlers/saveCustomer/1/args/id', '{{ $error.id }}'),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/saveCustomer/1/args/id',
        'The expression "$error.id" in the text at "/id" in "args" of step "request" reads "$error", and only a step of a list "onError" reads it.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/showCustomers/0/when',
        'The expression "$error !== undefined" in "when" of step "navigate" reads "$error", and only a step of a list "onError" reads it.',
      ),
    ],
  },
  {
    name: '`$dialog` in a page and in a handler that only pages run',
    changes: [
      set(TEXT_OF_CUSTOMERS, '{{ $dialog.context.name }}'),
      set('/pages/customer/states/business', '$dialog === undefined'),
      set('/handlers/showCustomers/0/when', '$dialog.context.done === true'),
      set('/handlers/saveCustomer/1/onError/1/text', 'Not saved: {{ dialog.context.name }}'),
    ],
    issues: [
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customers/body/0/props/text',
        'The expression "$dialog.context.name" in prop "text" of a widget reads "$dialog", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers. Only a dialog, and a handler that a dialog runs, reads $dialog.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/pages/customer/states/business',
        'The expression "$dialog === undefined" in state "business" of page "customer" reads "$dialog", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers. Only a dialog, and a handler that a dialog runs, reads $dialog.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/saveCustomer/1/onError/1/text',
        'The expression "dialog.context.name" in "text" of step "toast" reads the name "dialog", which does not exist. A handler reads $sources, $route, $app, $handlers, $event, $results, $error, $fn and $log. Only a handler that a dialog runs reads $dialog.',
      ),
      issue(
        'ROOT_NOT_ALLOWED',
        '/handlers/showCustomers/0/when',
        'The expression "$dialog.context.done === true" in "when" of step "navigate" reads "$dialog", and only a handler that a dialog runs reads it.',
      ),
    ],
  },
  {
    name: 'an event of a dialog with a fault: no issue for `$dialog` in a handler of a page',
    changes: [
      set('/handlers/askDelete/0/data', { name: '{{ $dialog.context.name }}' }),
      set('/dialogs/confirmDelete/body/1/on/click', 'handlers.askDelet'),
    ],
    issues: [
      issue(
        'UNKNOWN_HANDLER',
        '/dialogs/confirmDelete/body/1/on/click',
        `Unknown handler "askDelet" in the event "click" of widget "yes".${HANDLERS} Did you mean "handlers.askDelete"?`,
      ),
    ],
  },
  {
    name: 'a `{{` in a first value of `app`, at each depth',
    changes: [
      set('/app', {
        category: '{{ $route.params.id }}',
        lastSaved: null,
        cart: { label: 'Cart of {{name', lines: [{ 'a/b': '{{}}' }, '}} { { $app }'], 'c {{': 1 },
        greeting: { key: 'greeting', default: 'Hello {{name}}' },
      }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/app/category',
        `Invalid text at "/category" in "app": expected a text with no "{{", got the string "{{ $route.params.id }}".${APP_IS_DATA}`,
      ),
      issue(
        'INVALID_VALUE',
        '/app/cart/label',
        `Invalid text at "/cart/label" in "app": expected a text with no "{{", got the string "Cart of {{name".${APP_IS_DATA}`,
      ),
      issue(
        'INVALID_VALUE',
        '/app/cart/lines/0/a~1b',
        `Invalid text at "/cart/lines/0/a~1b" in "app": expected a text with no "{{", got the string "{{}}".${APP_IS_DATA}`,
      ),
      issue(
        'INVALID_VALUE',
        '/app/greeting/default',
        `Invalid text at "/greeting/default" in "app": expected a text with no "{{", got the string "Hello {{name}}".${APP_IS_DATA}`,
      ),
    ],
  },
  {
    name: 'a key of `app` that an expression reads and the document does not declare',
    changes: [
      set(TEXT_OF_CUSTOMERS, "{{ $app.categry }} {{ $app['lastSave'] }} {{ $app?.toString }}"),
      set('/pages/customers/title', '{{ $app.title }}'),
      set('/handlers/showCustomers/0/when', '$app.ready === true'),
    ],
    issues: [
      issue(
        'UNKNOWN_APP_KEY',
        '/pages/customers/title',
        'Unknown key "title" of "app" in the expression "$app.title" in "title" of page "customers". Keys of "app": "category", "lastSaved".',
      ),
      issue(
        'UNKNOWN_APP_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "categry" of "app" in the expression "$app.categry" in prop "text" of a widget. Keys of "app": "category", "lastSaved". Did you mean "category"?',
      ),
      issue(
        'UNKNOWN_APP_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "lastSave" of "app" in the expression "$app[\'lastSave\']" in prop "text" of a widget. Keys of "app": "category", "lastSaved". Did you mean "lastSaved"?',
      ),
      issue(
        'UNKNOWN_APP_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "toString" of "app" in the expression "$app?.toString" in prop "text" of a widget. Keys of "app": "category", "lastSaved".',
      ),
      issue(
        'UNKNOWN_APP_KEY',
        '/handlers/showCustomers/0/when',
        'Unknown key "ready" of "app" in the expression "$app.ready === true" in "when" of step "navigate". Keys of "app": "category", "lastSaved".',
      ),
    ],
  },
  {
    name: 'a handler that an expression reads and the document does not have',
    changes: [
      set(TEXT_OF_CUSTOMERS, '{{ $handlers.saveCustomr.running }}'),
      set('/handlers/showCustomers/0/when', '$handlers.x.running !== true'),
    ],
    issues: [
      issue(
        'UNKNOWN_HANDLER',
        '/pages/customers/body/0/props/text',
        'Unknown handler "saveCustomr" in the expression "$handlers.saveCustomr.running" in prop "text" of a widget. Handlers: "saveCustomer", "askDelete", "removePhone", "closeDialog", "showCustomers". Did you mean "saveCustomer"?',
      ),
      issue(
        'UNKNOWN_HANDLER',
        '/handlers/showCustomers/0/when',
        'Unknown handler "x" in the expression "$handlers.x.running !== true" in "when" of step "navigate". Handlers: "saveCustomer", "askDelete", "removePhone", "closeDialog", "showCustomers".',
      ),
    ],
  },
  {
    name: 'a source that an expression reads and the document does not have',
    changes: [
      set(LABEL_OF_NAME, 'Name of {{ $sources.custmer.data.name }}'),
      set('/handlers/saveCustomer/3/value', '{{ $sources.other.data }}'),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customer/body/0/label',
        'Unknown source "custmer" in the expression "$sources.custmer.data.name" in "label" of widget "name". Sources: "customers", "customer". Did you mean "customer"?',
      ),
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/saveCustomer/3/value',
        'Unknown source "other" in the expression "$sources.other.data" in "value" of step "formData". Sources: "customers", "customer".',
      ),
    ],
  },
  {
    name: 'a source that the page or dialog of the expression does not list',
    changes: [
      set(TEXT_OF_CUSTOMERS, '{{ $sources.customer.data.name }}'),
      set('/pages/customers/title', 'Customers of {{ $sources.customer.data.name }}'),
      set('/pages/customers/states', { loaded: '$sources.customer.loading === false' }),
      set(TEXT_OF_DIALOG, '{{ $sources.customers.data.length }}'),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customers/title',
        'Unknown source "customer" in the expression "$sources.customer.data.name" in "title" of page "customers": page "customers" does not list it in "uses", so the value is always undefined. Write "sources.customer" into "uses" of the page.',
      ),
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customers/states/loaded',
        'Unknown source "customer" in the expression "$sources.customer.loading === false" in state "loaded" of page "customers": page "customers" does not list it in "uses", so the value is always undefined. Write "sources.customer" into "uses" of the page.',
      ),
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customers/body/0/props/text',
        'Unknown source "customer" in the expression "$sources.customer.data.name" in prop "text" of a widget: page "customers" does not list it in "uses", so the value is always undefined. Write "sources.customer" into "uses" of the page.',
      ),
      issue(
        'UNKNOWN_SOURCE',
        '/dialogs/confirmDelete/body/0/props/text',
        'Unknown source "customers" in the expression "$sources.customers.data.length" in prop "text" of a widget: dialog "confirmDelete" does not list it in "uses", so the value is always undefined. Write "sources.customers" into "uses" of the dialog.',
      ),
    ],
  },
  {
    name: 'a source of a step that the page of its handler does not list',
    changes: [
      set('/handlers/showCustomers/0/when', '$sources.customer.data !== undefined'),
      set('/handlers/showCustomers/1', {
        effect: 'toast',
        level: 'info',
        text: 'Hello {{ $sources.customer.data.name }}',
      }),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/showCustomers/0/when',
        'Unknown source "customer" in the expression "$sources.customer.data !== undefined" in "when" of step "navigate": the page "customers" runs this handler and does not list it in "uses". Write "sources.customer" into "uses" of the page.',
      ),
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/showCustomers/1/text',
        'Unknown source "customer" in the expression "$sources.customer.data.name" in "text" of step "toast": the page "customers" runs this handler and does not list it in "uses". Write "sources.customer" into "uses" of the page.',
      ),
    ],
  },
  {
    name: 'a source of a step with no `when`, when only the second page of its handler lists it',
    changes: [
      set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
      set('/handlers/askDelete/0/data', { name: '{{ $sources.customer.data.name }}' }),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/askDelete/0/data/name',
        'Unknown source "customer" in the expression "$sources.customer.data.name" in the text at "/name" in "data" of step "openDialog": the page "customers" runs this handler and does not list it in "uses". Write "sources.customer" into "uses" of the page.',
      ),
    ],
  },
  {
    name: 'a source of a step with `when` that no page of its handler lists',
    changes: [
      set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
      set('/handlers/askDelete/0/when', 'true'),
      set('/handlers/askDelete/0/data', { count: '{{ $sources.customers.data.length }}' }),
      set('/pages/customers/uses', []),
      remove('/sources/customers/ssr'),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/askDelete/0/data/count',
        'Unknown source "customers" in the expression "$sources.customers.data.length" in the text at "/count" in "data" of step "openDialog": no page and no dialog that runs this handler lists it in "uses".',
      ),
    ],
  },
  {
    name: 'a source of a step in `onError` of a step with no `when`',
    changes: [
      set('/handlers/showCustomers/0/onError', [
        { effect: 'toast', level: 'error', text: '{{ $sources.customer.error }}' },
      ]),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/handlers/showCustomers/0/onError/0/text',
        'Unknown source "customer" in the expression "$sources.customer.error" in "text" of step "toast": the page "customers" runs this handler and does not list it in "uses". Write "sources.customer" into "uses" of the page.',
      ),
    ],
  },
  {
    name: 'a key that the `pick` of a source does not keep',
    changes: [
      set(
        TEXT_OF_CUSTOMERS,
        '{{ $sources.customers.data.email }} {{ $sources.customers.data[0].nam }} {{ $sources.customers.data[0][1].total }}',
      ),
      set('/pages/customers/title', "{{ $sources.customers.data['count'] }}"),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/title',
        'Unknown key "count" of the data of source "customers" in the expression "$sources.customers.data[\'count\']" in "title" of page "customers": the "pick" of the source does not keep that key, so the value is always undefined. Keys of "pick": "id", "name".',
      ),
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "email" of the data of source "customers" in the expression "$sources.customers.data.email" in prop "text" of a widget: the "pick" of the source does not keep that key, so the value is always undefined. Keys of "pick": "id", "name".',
      ),
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "nam" of the data of source "customers" in the expression "$sources.customers.data[0].nam" in prop "text" of a widget: the "pick" of the source does not keep that key, so the value is always undefined. Keys of "pick": "id", "name". Did you mean "name"?',
      ),
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "total" of the data of source "customers" in the expression "$sources.customers.data[0][1].total" in prop "text" of a widget: the "pick" of the source does not keep that key, so the value is always undefined. Keys of "pick": "id", "name".',
      ),
    ],
  },
  {
    name: 'a fault in the `pick` of a source: no issue for a key that an expression reads',
    changes: [
      set('/sources/customers/pick', ['id', 'address.city']),
      set('/sources/customer/pick', []),
      set(TEXT_OF_CUSTOMERS, '{{ $sources.customers.data[0].address.city }}'),
      set(LABEL_OF_NAME, '{{ $sources.customer.data.name }}'),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/sources/customers/pick/1',
        'Invalid value at index 1 of "pick" on source "customers": expected a key of the response with no dot, such as "name", got the string "address.city". Write "address".',
      ),
      issue(
        'INVALID_VALUE',
        '/sources/customer/pick',
        'Invalid value of "pick" on source "customer": expected one key or more, got an empty list. A source with an empty list keeps no data. Remove "pick" to keep every key.',
      ),
    ],
  },
  {
    name: 'a result of a step of a list `onError`, in a step after the list',
    changes: [
      set('/handlers/saveCustomer/1/onError', [
        { effect: 'openDialog', id: 'asked', dialog: 'dialogs.confirmDelete' },
        { effect: 'toast', level: 'error', text: '{{ $results.asked }}' },
      ]),
      set('/handlers/saveCustomer/7/when', '$results.asked === true || $results.saved === 1'),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/7/when',
        'Unknown key "asked" of $results in the expression "$results.asked === true || $results.save..." in "when" of step "navigate": no step before this step has that id. Ids of the steps before it: "saved".',
      ),
    ],
  },
  {
    name: 'a result of a step that does not stand before the step',
    changes: [
      set('/handlers/saveCustomer/0/when', '$results.saved !== undefined'),
      set('/handlers/saveCustomer/1/args/id', '{{ $results.saved.id }}'),
      set('/handlers/saveCustomer/2/value', '{{ $results.savd.id }}'),
      set('/handlers/askDelete/0/data', { a: '{{ $results.answer }}' }),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/0/when',
        'Unknown key "saved" of $results in the expression "$results.saved !== undefined" in "when" of step "validate": no step before this step has that id. No step before it has an id.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/1/args/id',
        'Unknown key "saved" of $results in the expression "$results.saved.id" in the text at "/id" in "args" of step "request": no step before this step has that id. No step before it has an id.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/2/value',
        'Unknown key "savd" of $results in the expression "$results.savd.id" in "value" of step "set": no step before this step has that id. Ids of the steps before it: "saved". Did you mean "saved"?',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/askDelete/0/data/a',
        'Unknown key "answer" of $results in the expression "$results.answer" in the text at "/a" in "data" of step "openDialog": no step before this step has that id. No step before it has an id.',
      ),
    ],
  },
  {
    name: 'a param that an expression reads and the path of the page does not have',
    changes: [
      set(LABEL_OF_NAME, 'Name {{ $route.params.idd }}'),
      set(TEXT_OF_CUSTOMERS, '{{ $route.params.id }}'),
      set('/pages/customers/title', "{{ $route.params['id'] }}"),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/title',
        'Unknown key "id" of $route.params in the expression "$route.params[\'id\']" in "title" of page "customers". The path "/customers" of page "customers" has no param.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/pages/customers/body/0/props/text',
        'Unknown key "id" of $route.params in the expression "$route.params.id" in prop "text" of a widget. The path "/customers" of page "customers" has no param.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/pages/customer/body/0/label',
        'Unknown key "idd" of $route.params in the expression "$route.params.idd" in "label" of widget "name". The path "/customers/:id" of page "customer" has the params: "id". Did you mean "id"?',
      ),
    ],
  },
  {
    name: 'a key that an event does not have',
    changes: [
      set('/handlers/showCustomers/0/when', '$event.dat !== undefined'),
      set('/handlers/closeDialog/0/result', {
        a: '{{ $event.row.indx }}',
        b: '{{ $event.widget.name }}',
        c: '{{ $event.form }}',
      }),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/closeDialog/0/result/a',
        'Unknown key "indx" of $event.row in the expression "$event.row.indx" in the text at "/a" in "result" of step "closeDialog". Allowed keys: index, indexes, path. Did you mean "index"?',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/closeDialog/0/result/b',
        'Unknown key "name" of $event.widget in the expression "$event.widget.name" in the text at "/b" in "result" of step "closeDialog". Allowed keys: uid, type, path.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/closeDialog/0/result/c',
        'Unknown key "form" of $event in the expression "$event.form" in the text at "/c" in "result" of step "closeDialog". Allowed keys: data, detail, row, widget.',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/showCustomers/0/when',
        'Unknown key "dat" of $event in the expression "$event.dat !== undefined" in "when" of step "navigate". Allowed keys: data, detail, row, widget. Did you mean "data"?',
      ),
    ],
  },
  {
    name: 'two reads whose keys have the same words',
    changes: [
      set('/handlers/closeDialog/0/result', "{{ $event['row x'] + $event.row.x + $event.row.x }}"),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/closeDialog/0/result',
        'Unknown key "row x" of $event in the expression "$event[\'row x\'] + $event.row.x + $event...." in "result" of step "closeDialog". Allowed keys: data, detail, row, widget. Did you mean "row"?',
      ),
      issue(
        'UNKNOWN_KEY',
        '/handlers/closeDialog/0/result',
        'Unknown key "x" of $event.row in the expression "$event[\'row x\'] + $event.row.x + $event...." in "result" of step "closeDialog". Allowed keys: index, indexes, path.',
      ),
    ],
  },
  {
    name: 'a function that the host does not have, and a call with a wrong arg',
    changes: [
      set('/pages/customer/body/2/validator.business', '{{ $fn.today() }}'),
      set('/sources/customers/args/category', '{{ $fn.todai() }}'),
      set('/handlers/showCustomers/0/when', "$fn.format('a') === ''"),
      set('/pages/customers/title', '{{ $fn.format() }}'),
    ],
    options: { functions: FUNCTIONS },
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/customers/title',
        'Invalid call of the function "format" in the expression "$fn.format()" in "title" of page "customers": expected 1 arg, got no arg. Args of the function: value.',
      ),
      issue(
        'UNKNOWN_FUNCTION',
        '/sources/customers/args/category',
        'Unknown function "todai" in the expression "$fn.todai()" in the text at "/category" in "args" of source "customers". Functions of the host: "today", "format". Did you mean "today"?',
      ),
      issue(
        'INVALID_TYPE',
        '/handlers/showCustomers/0/when',
        'Invalid arg "value" of the function "format" in the expression "$fn.format(\'a\') === \'\'" in "when" of step "navigate": expected a number, got the string "a".',
      ),
    ],
  },
  {
    name: 'an expression with a fault in each place of a document',
    changes: [
      set('/pages/customers/title', 'Customers {{ $app. }}'),
      set('/dialogs/confirmDelete/title', 'Delete {{ $dialog.name'),
      set('/sources/customers/args/category', '{{ }}'),
      set('/handlers/showCustomers/0/when', "'yes'"),
      set('/handlers/closeDialog/0/when', '{{ $app.category }}'),
      set('/handlers/saveCustomer/1/onError/0/issues', {
        email: '{{ $error. }}',
        name: ['{{ $error.push(1) }}'],
      }),
      set('/handlers/saveCustomer/1/onError/1/text', 'Not saved: {{ () }}'),
      set('/handlers/saveCustomer/7/params/id', '{{ $results.saved.id'),
    ],
    issues: [
      issue(
        'INVALID_EXPRESSION',
        '/pages/customers/title',
        'Invalid expression "$app." in "title" of page "customers": The expression does not parse: Unexpected token at 1:5.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/dialogs/confirmDelete/title',
        'Invalid expression in "title" of dialog "confirmDelete": the "{{" at index 7 has no "}}" after it, so the app shows it as text.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/sources/customers/args/category',
        'Invalid expression in the text at "/category" in "args" of source "customers": the {{ }} at index 0 is empty.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/handlers/saveCustomer/1/onError/0/issues/email',
        'Invalid expression "$error." in the text at "/email" in "issues" of step "formErrors": The expression does not parse: Unexpected token at 1:7.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/handlers/saveCustomer/1/onError/0/issues/name/0',
        'Invalid expression "$error.push(1)" in the text at "/name/0" in "issues" of step "formErrors": The method "push" changes the array in place, so it writes into the data. Expressions can only read.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/handlers/saveCustomer/1/onError/1/text',
        'Invalid expression "()" in "text" of step "toast": it has parentheses with nothing between them.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/handlers/saveCustomer/7/params/id',
        'Invalid expression in the text at "/id" in "params" of step "navigate": the "{{" at index 0 has no "}}" after it, so the app shows it as text.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/handlers/closeDialog/0/when',
        'Invalid expression "{{ $app.category }}" in "when" of step "closeDialog": This object literal entry is not supported in expressions. Write this expression with no {{ }}.',
      ),
      issue(
        'INVALID_EXPRESSION',
        '/handlers/showCustomers/0/when',
        'Invalid expression "\'yes\'" in "when" of step "navigate": the result is never true or false, and only the result true counts. Compare a value, such as $event.data.name !== \'\'.',
      ),
    ],
  },
  {
    name: 'a step `formProp` with a prop that the type of its widget does not have',
    changes: [set('/handlers/saveCustomer/4/prop', 'varant')],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/saveCustomer/4/prop',
        'Unknown prop "varant" in step "formProp": the widget "save" of page "customer" has the type "button", which has no such prop. Props of that type: variant. Did you mean "variant"?',
      ),
    ],
  },
  {
    name: 'a step `formProp` with a value that does not fit the shape of the prop',
    changes: [
      set('/handlers/saveCustomer/4/value', 1),
      set('/handlers/saveCustomer/8', {
        effect: 'formProp',
        uid: 'name',
        prop: 'hint',
        value: { text: 'A hint' },
      }),
      set('/handlers/saveCustomer/9', {
        effect: 'formProp',
        uid: 'save',
        prop: 'variant',
        value: ['a'],
        when: 'true',
      }),
    ],
    issues: [
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/4/value',
        'Invalid "value" of step "formProp": expected a string, got the number 1. The step sets the prop "variant" of the widget "save" of page "customer".',
      ),
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/8/value',
        'Invalid "value" of step "formProp": expected a string, got an object. The step sets the prop "hint" of the widget "name" of page "customer".',
      ),
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/9/value',
        'Invalid "value" of step "formProp": expected a string, got an array of 1 item. The step sets the prop "variant" of the widget "save" of page "customer".',
      ),
    ],
  },
  {
    name: 'a step `formProp` with a `when` that sets the row template of a repeater, when a widget of another page takes the prop',
    changes: [
      set('/pages/customers/body/1/on/click', 'handlers.saveCustomer'),
      set('/pages/customers/body/2', { kind: 'action', type: 'button', uid: 'phones' }),
      set('/handlers/saveCustomer/4', {
        effect: 'formProp',
        uid: 'phones',
        prop: 'template',
        value: '{{ $app.category }}',
        when: 'true',
      }),
    ],
    options: { catalog: { ...CATALOG, button: { kind: 'action', events: ['load', 'click'] } } },
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/4/prop',
        'Invalid value of "prop" on step "formProp": expected a prop that a step can set, got the string "template". The widget "phones" of page "customer" is a repeater. Its row template is a widget, and a step cannot set it.',
      ),
    ],
  },
  {
    name: 'a step `formProp` that sets the row template of a repeater',
    changes: [
      set('/handlers/saveCustomer/4', {
        effect: 'formProp',
        uid: 'phones',
        prop: 'template',
        value: '{{ $event.data }}',
      }),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/4/prop',
        'Invalid value of "prop" on step "formProp": expected a prop that a step can set, got the string "template". The widget "phones" of page "customer" is a repeater. Its row template is a widget, and a step cannot set it.',
      ),
    ],
  },
  {
    name: 'a step `formProp` in a handler of two pages, when only the second widget lacks the prop',
    changes: [
      set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
      set('/pages/customers/body/0/uid', 'delete'),
      set('/handlers/askDelete/1', { effect: 'formProp', uid: 'delete', prop: 'text', value: 'x' }),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/askDelete/1/prop',
        'Unknown prop "text" in step "formProp": the widget "delete" of page "customer" has the type "button", which has no such prop. Props of that type: variant.',
      ),
    ],
  },
  {
    name: 'a step `formProp` with `when` whose prop no widget of its pages has',
    changes: [
      set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
      set('/pages/customers/body/0/uid', 'delete'),
      set('/handlers/askDelete/1', {
        effect: 'formProp',
        uid: 'delete',
        prop: 'hint',
        value: 'x',
        when: 'true',
      }),
    ],
    issues: [
      issue(
        'UNKNOWN_KEY',
        '/handlers/askDelete/1/prop',
        'Unknown prop "hint" in step "formProp": the widget "delete" of page "customers" has the type "heading", which has no such prop. Props of that type: text.',
      ),
    ],
  },
  {
    name: 'a wrong reference in `uses`: no issue for a source that an expression of the page reads',
    changes: [
      set('/pages/customers/uses', ['sources.custmers']),
      set(TEXT_OF_CUSTOMERS, '{{ $sources.customer.data.name }}'),
      set('/handlers/showCustomers/0/when', '$sources.customer.data !== undefined'),
    ],
    issues: [
      issue(
        'UNKNOWN_SOURCE',
        '/pages/customers/uses/0',
        'Unknown source "custmers" in "uses" of page "customers". Sources: "customers", "customer". Did you mean "sources.customers"?',
      ),
    ],
  },
  {
    name: 'a path of a page with a fault: no issue for a param that an expression reads',
    changes: [
      set('/pages/customer/path', '/customers/:id/'),
      set(LABEL_OF_NAME, 'Name {{ $route.params.idd }}'),
    ],
    issues: [
      issue(
        'INVALID_VALUE',
        '/pages/customer/path',
        'Invalid value of "path" on page "customer": expected a path such as "/customers/:id", got the string "/customers/:id/". A path has no empty part and no "/" at the end.',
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
  ...wrongExpressions,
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
        customer: { name: '{{ $event.data.name }}', other: 1 },
        notify: '{{ $event.data.notify }}',
        channel: '{{ $event.data.channel }}',
      }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a text with a template and other characters for an arg that is a string', () => {
    const changes = [
      set('/handlers/saveCustomer/1/args/id', 'c-{{ $route.params.id }}'),
      set('/handlers/saveCustomer/1/args/channel', '{{ $event.data.kind }}-{{ $event.data.way }}'),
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

  it('accepts two steps of a handler with one id, and a handler with the id of a page', () => {
    const changes = [
      set('/handlers/saveCustomer/0/id', 'saved'),
      set('/handlers/customers', []),
      set('/sources/confirmDelete', { request: 'requests.customers.count' }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a step `formProp` with `when` whose widget only one page has', () => {
    const conditional = { when: "$event.widget.uid === 'refresh'" };
    const formProp = { effect: 'formProp', uid: 'refresh', prop: 'variant', value: 'primary' };
    const request = { effect: 'request', request: 'requests.customers.count' };
    const runOnDialogAndPage = set('/pages/customers/body/1/on/click', 'handlers.closeDialog');
    const stepsThatPass = [
      { ...formProp, ...conditional },
      // The condition of a step holds for the steps of its list `onError` too.
      { ...request, ...conditional, onError: [formProp, { ...request, onError: [formProp] }] },
    ];

    expect(issuesOf([runOnDialogAndPage, set('/handlers/closeDialog', stepsThatPass)])).toEqual([]);
    expect(
      issuesOf([
        runOnDialogAndPage,
        set('/handlers/closeDialog', [...stepsThatPass, formProp]),
      ]).map((found) => found.path),
    ).toEqual(['/handlers/closeDialog/2/uid']);
  });

  it('accepts a step `formProp` that names an input by its path, and a widget in a row', () => {
    const changes = [
      set('/handlers/saveCustomer/4', {
        effect: 'formProp',
        uid: 'address.city',
        prop: 'hint',
        value: 'x',
      }),
      set('/handlers/saveCustomer/8', {
        effect: 'formProp',
        uid: 'removePhone',
        prop: 'variant',
        value: 'x',
      }),
      set('/handlers/saveCustomer/9', {
        effect: 'formProp',
        uid: 'phones.items.number',
        prop: 'hint',
        value: 'x',
      }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('checks the first values, the children and the images of each page and dialog', () => {
    const changes = [
      set('/pages/customer/body/0/defaultValue', 5),
      set('/pages/customers/body/2', {
        kind: 'layout',
        type: 'split',
        uid: 'box',
        children: [{ kind: 'display', type: 'heading' }],
      }),
      set('/dialogs/confirmDelete/body/2', {
        kind: 'display',
        type: 'image',
        uid: 'photo',
        props: { variant: 'https://a.example.com/1.png' },
      }),
    ];

    const issues = issuesOf(changes, { catalog: DETAILED_CATALOG, imageOrigins: [] });

    expect(issues.map((found) => `${found.code} ${found.path}`).sort()).toEqual([
      'INVALID_TYPE /pages/customer/body/0/defaultValue',
      'INVALID_VALUE /pages/customers/body/2/children',
      'ORIGIN_NOT_ALLOWED /dialogs/confirmDelete/body/2/props/variant',
    ]);
  });

  describe('a step `formProp` that sets the address of an image', () => {
    const ALLOWED =
      ' Allowed origins: https://cdn.example.com. An address with no origin, such as "/photo.png", and a data: address of an image pass too.';

    /** Runs one step on the page `customer`, which has an image with the uid `photo`. */
    function issuesOfStep(step: object, imageOrigins?: string[], otherChanges: Change[] = []) {
      const changes = [
        set('/pages/customer/body/7', { kind: 'display', type: 'image', uid: 'photo' }),
        set('/handlers/saveCustomer/4', { effect: 'formProp', uid: 'photo', ...step }),
        ...otherChanges,
      ];
      return issuesOf(changes, { catalog: DETAILED_CATALOG, imageOrigins });
    }

    it.each([
      ['a text', 'https://a.example.com/1.png'],
      ['a text with an expression after the server', 'https://a.example.com/{{ $app.category }}'],
    ])('gets an issue for %s', (_name, value) => {
      const step = { prop: 'variant', value };

      expect(issuesOfStep(step, ['https://cdn.example.com'])).toEqual([
        issue(
          'ORIGIN_NOT_ALLOWED',
          '/handlers/saveCustomer/4/value',
          `The image address in "value" of step "formProp" is not allowed: it has the origin "https://a.example.com".${ALLOWED} The step sets the prop "variant" of the widget "photo" of page "customer".`,
        ),
      ]);
      expect(issuesOfStep(step)).toEqual([]);
    });

    it.each([
      ['https://cdn.example.com/1.png'],
      ['/1.png'],
      ['{{ $app.category }}'],
      ['https://{{ $app.category }}/1.png'],
    ])('gets no issue for %s', (value) => {
      expect(issuesOfStep({ prop: 'variant', value }, ['https://cdn.example.com'])).toEqual([]);
    });

    it('gets an issue for each address in a list, also beside a `{{ }}`', () => {
      const value = [
        { size: '{{ $app.category }}', src: 'https://a.example.com/1.png' },
        { size: 5, src: 'blob:x' },
      ];

      const issues = issuesOfStep({ prop: 'photos', value }, ['https://cdn.example.com']);

      expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
        'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value/0/src',
        'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value/1/src',
      ]);
    });

    it('gets an issue for an address in a list with a `{{ }}`, which a browser reads as one text', () => {
      const valueWith = (address: string) => [address, '{{ $app.category }}'];
      const issuesFor = (value: unknown) => {
        return issuesOfStep({ prop: 'variant', value }, ['https://cdn.example.com']).map(
          (found) => `${found.code} ${found.path}`,
        );
      };
      const expected = ['ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value'];

      expect(issuesFor(valueWith('https://a.example.com/1.png'))).toEqual(expected);
      expect(issuesFor([valueWith('https://a.example.com/1.png')])).toEqual(expected);
      expect(issuesFor(['https://{{ $app.category }}', '/1.png'])).toEqual([]);
      expect(issuesFor(valueWith('https://cdn.example.com/1.png'))).toEqual([]);
      // JSON can give an object a key with the name of a method.
      const noText = { toString: '{{ $app.category }}', valueOf: null };
      expect(issuesFor([noText, null, 5])).toEqual([]);
      expect(issuesFor([[noText]])).toEqual([]);
      // The commas of the text make it a path of the page.
      expect(issuesFor(['/', '/a.example.com/1.png', '{{ $app.category }}'])).toEqual([]);
    });

    it('gets an issue for an address in a union when the value with a `{{ }}` fits no branch', () => {
      const src = 'https://a.example.com/1.png';
      const value = { src, alt: '{{ $app.category }}', title: 'a' };

      const issues = issuesOfStep({ prop: 'picture', value }, []);

      expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
        'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value/src',
      ]);
    });

    it('gets an issue for the type of a value and one for an address beside it', () => {
      const value = [{ size: 'big', src: 'https://a.example.com/1.png' }];

      const issues = issuesOfStep({ prop: 'photos', value }, []);

      expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
        'INVALID_TYPE /handlers/saveCustomer/4/value/0/size',
        'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value/0/src',
      ]);
    });

    describe('when only one of two widget types reads the text as an address', () => {
      const catalog: AppCatalog = {
        ...DETAILED_CATALOG,
        icon: {
          kind: 'display',
          events: [],
          props: {
            cover: {
              anyOf: [
                { type: 'string', pattern: '^mdi:' },
                { type: 'string', pattern: '^https:', format: 'image-url' },
              ],
            },
          },
        },
        photo: {
          kind: 'display',
          events: [],
          props: { cover: { type: 'string', format: 'image-url' } },
        },
      };
      const pathsFor = (firstType: string, secondType: string) => {
        const changes = [
          set('/pages/customer/body/7', { kind: 'display', type: firstType, uid: 'photo' }),
          set('/pages/customers/body/1/on/click', 'handlers.saveCustomer'),
          set('/pages/customers/body/2', { kind: 'display', type: secondType, uid: 'photo' }),
          set('/handlers/saveCustomer/4', {
            effect: 'formProp',
            uid: 'photo',
            prop: 'cover',
            value: 'mdi:home',
          }),
        ];
        return issuesOf(changes, { catalog, imageOrigins: [] })
          .filter((found) => found.path.startsWith('/handlers/saveCustomer/4'))
          .map((found) => `${found.code} ${found.path}`);
      };

      it('gets no issue when each widget takes the text as an icon', () => {
        expect(pathsFor('icon', 'icon')).toEqual([]);
      });

      it.each([
        ['icon', 'photo'],
        ['photo', 'icon'],
      ])('gets an issue for the types %s and %s', (firstType, secondType) => {
        expect(pathsFor(firstType, secondType)).toEqual([
          'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value',
        ]);
      });
    });

    describe('when another page has a button with the uid of the image', () => {
      const buttonOnOtherPage = [
        set('/pages/customers/body/1/on/click', 'handlers.saveCustomer'),
        set('/pages/customers/body/2', { kind: 'action', type: 'button', uid: 'photo' }),
      ];

      it.each([
        ['no `when`', {}],
        ['a `when`', { when: 'true' }],
      ])('gets one issue that names the page of the image, with %s', (_name, condition) => {
        const step = { prop: 'variant', value: 'https://a.example.com/1.png', ...condition };

        const issues = issuesOfStep(step, [], buttonOnOtherPage).filter((found) => {
          return found.path.startsWith('/handlers/saveCustomer/4');
        });

        expect(issues).toEqual([
          issue(
            'ORIGIN_NOT_ALLOWED',
            '/handlers/saveCustomer/4/value',
            'The image address in "value" of step "formProp" is not allowed: it has the origin "https://a.example.com". The host allows no origin. An address with no origin, such as "/photo.png", and a data: address of an image pass. The step sets the prop "variant" of the widget "photo" of page "customer".',
          ),
        ]);
      });

      it('gets an issue for an address in a union that no branch fits, when the button takes it', () => {
        const button = { kind: 'action' as const, events: ['load', 'click'] };
        const changes = [
          set('/pages/customer/body/7', { kind: 'display', type: 'image', uid: 'photo' }),
          set('/handlers/saveCustomer/4', {
            effect: 'formProp',
            uid: 'photo',
            prop: 'picture',
            value: { src: 'https://a.example.com/1.png', title: 'a' },
            when: 'true',
          }),
          ...buttonOnOtherPage,
        ];
        const catalog: AppCatalog = { ...DETAILED_CATALOG, button };

        const issues = issuesOf(changes, { catalog, imageOrigins: [] });

        expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
          'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value/src',
        ]);
      });

      it('gets an issue for a prop that the button does not have, and one for the address', () => {
        const value = [{ size: 5, src: 'https://a.example.com/1.png' }];

        const issues = issuesOfStep({ prop: 'photos', value }, [], buttonOnOtherPage);

        expect(
          issues
            .map((found) => `${found.code} ${found.path}`)
            .filter((text) => text.includes('/handlers/saveCustomer/4')),
        ).toEqual([
          'UNKNOWN_KEY /handlers/saveCustomer/4/prop',
          'ORIGIN_NOT_ALLOWED /handlers/saveCustomer/4/value/0/src',
        ]);
      });

      it('gets one issue when the button loads the address too', () => {
        const catalog: AppCatalog = {
          ...DETAILED_CATALOG,
          button: {
            kind: 'action',
            events: ['load', 'click'],
            props: { variant: { type: 'string', format: 'image-url' } },
          },
        };
        const changes = [
          set('/pages/customer/body/7', { kind: 'display', type: 'image', uid: 'photo' }),
          set('/handlers/saveCustomer/4', {
            effect: 'formProp',
            uid: 'photo',
            prop: 'variant',
            value: 'https://a.example.com/1.png',
          }),
          ...buttonOnOtherPage,
        ];

        const paths = issuesOf(changes, { catalog, imageOrigins: [] })
          .filter((found) => found.code === 'ORIGIN_NOT_ALLOWED')
          .map((found) => found.path);

        expect(paths).toEqual(['/handlers/saveCustomer/4/value']);
      });
    });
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

describe('validateAppDocument, for expressions that the rules allow', () => {
  it('accepts each name in a place that reads it', () => {
    const changes = [
      set(
        '/pages/customer/title',
        'Customer {{ $sources.customer.data.name }} of {{ $route.params.id }} in {{ $app.category }} {{ $handlers.saveCustomer.running ? $fn.busy() : $route.query.tab }}',
      ),
      set(
        '/dialogs/confirmDelete/title',
        'Delete {{ $dialog.context.name }} of {{ $sources.customer.data.name }} in {{ $app.category }}?',
      ),
      set('/sources/customers/args/category', '{{ $fn.categoryOf($app.category, $route.query) }}'),
      remove('/pages/customer/draft'),
      set('/pages/customer/data', {
        name: '{{ $route.query.name }}',
        address: { city: '{{ $fn.cityOf($app.category) }}' },
        phones: [{ number: '{{ $route.params.id }}-{{ $app.lastSaved }}' }, null, 7],
      }),
      set('/pages/customers/data', '{{ $app }}'),
      set(
        LABEL_OF_NAME,
        '{{ $form.name }} {{ $errors.name }} {{ $formIsInvalid }} {{ $sources.customer.loading }} {{ $log($route.params.id) }}',
      ),
      set(
        TEXT_OF_DIALOG,
        '{{ $dialog.context.name }} {{ $form.a }} {{ $app.lastSaved }} {{ $handlers.closeDialog.running }}',
      ),
      set('/pages/customer/states/business', '$app.category === $sources.customer.data.kind'),
      set(
        '/handlers/saveCustomer/0/when',
        "$event.data.name !== '' && !$handlers.askDelete.running",
      ),
      set('/handlers/saveCustomer/2/value', {
        id: '{{ $results.saved.id }}',
        from: [
          '{{ $sources.customer.data.name }}',
          '{{ $route.params.id }}',
          '{{ $app.category }}',
        ],
        event:
          '{{ $event.row.index }} {{ $event.widget.uid }} {{ $event.detail.any }} {{ $log(1) }}',
        today: '{{ $fn.today() }}',
      }),
      // The dialog runs this handler.
      set('/handlers/closeDialog/0/result', '{{ $dialog.context.name }}'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('does not compare a key of the `data` of a page or of a dialog with the inputs', () => {
    const changes = [
      set('/pages/customers/data', { noInput: 'a', 'address.city': 'Girona' }),
      set('/handlers/askDelete/0/data', { noInput: 'a', 'address.city': 'Girona' }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts `$error` and the result of the failed step in a list `onError`, at each depth', () => {
    const changes = [
      set('/handlers/saveCustomer/1/onError', [
        {
          effect: 'toast',
          level: 'error',
          text: 'Not saved: {{ $error.message }} {{ $results.saved }}',
          when: '$error.status !== 404',
          onError: [{ effect: 'emit', name: 'customerSaved', context: { cause: '{{ $error }}' } }],
        },
      ]),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts the result of a step in each later step of its list, and in the lists inside it', () => {
    const changes = [
      set('/handlers/saveCustomer/1/onError', [
        { effect: 'openDialog', id: 'asked', dialog: 'dialogs.confirmDelete' },
        {
          effect: 'request',
          request: 'requests.customers.count',
          when: '$results.asked === true && $results.saved === undefined',
          onError: [{ effect: 'toast', level: 'error', text: '{{ $results.asked }}' }],
        },
      ]),
      set('/handlers/saveCustomer/7/when', '$results.saved !== undefined'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts the id of a step of a list `onError` that a step before the list has too', () => {
    const changes = [
      set('/handlers/saveCustomer/0/id', 'checked'),
      set('/handlers/saveCustomer/1/onError/1/id', 'checked'),
      set('/handlers/saveCustomer/7/when', '$results.checked !== undefined'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts `$dialog` in a handler that a page and a dialog run, and in one that nothing runs', () => {
    const text = '{{ $dialog.context.name }}';
    const changes = [
      set('/handlers/askDelete/0/data', { name: text }),
      set('/dialogs/confirmDelete/body/1/on/click', 'handlers.askDelete'),
      set('/handlers/closeDialog/0/result', text),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a text with no `{{` in a first value of `app`', () => {
    const changes = [set('/app/texts', ['a } }', '}}', '{ {', { $form: '$form.name' }])];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('checks no key of the data of a source with no `pick`', () => {
    const changes = [set(LABEL_OF_NAME, '{{ $sources.customer.data.anything.at.all }}')];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('checks no index, no length and no call on the data of a source with `pick`', () => {
    const changes = [
      set(
        TEXT_OF_CUSTOMERS,
        '{{ $sources.customers.data[0].name }} {{ $sources.customers.data.length }} {{ $sources.customers.data.map((row) => row.email) }} {{ $sources.customers.data[$app.category] }} {{ $sources.customers.error.message }}',
      ),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('reads an index that the expression writes as a text as an index', () => {
    const changes = [
      set('/sources/customers/pick', ['id', 'name', '7']),
      set(
        TEXT_OF_CUSTOMERS,
        "{{ $sources.customers.data['0'].name }} {{ $sources.customers.data['0']['12'].id }} {{ $sources.customers.data['0'] }} {{ $sources.customers.data['7'].any }} {{ $sources.customers.data[7].any }}",
      ),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('checks no param of the route in a dialog, in a source and in a handler', () => {
    const changes = [
      set(TEXT_OF_DIALOG, '{{ $route.params.other }}'),
      set('/dialogs/confirmDelete/title', '{{ $route.params.other }}'),
      set('/sources/customers/args/category', '{{ $route.params.other }}'),
      set('/handlers/showCustomers/0/when', '$route.params.other === undefined'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a source of a step with `when` that one page of its handler lists', () => {
    const changes = [
      set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
      set('/handlers/askDelete/0/when', '$sources.customer.data !== undefined'),
      set('/handlers/askDelete/0/data', { name: '{{ $sources.customer.data.name }}' }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a source of a step in a handler that no page and no dialog runs', () => {
    const changes = [
      set('/handlers/unused', [
        { effect: 'toast', level: 'info', text: '{{ $sources.customer.data.name }}' },
      ]),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a source that a page names only in `draft.from`', () => {
    const changes = [set('/pages/customer/uses', [])];

    expect(issuesOf([...changes, set(LABEL_OF_NAME, '{{ $sources.customer.loading }}')])).toEqual(
      [],
    );
  });

  it('checks no shape of a value of a step `formProp` that the app computes', () => {
    const changes = [
      set('/handlers/saveCustomer/4/value', '{{ $event.data.count }}'),
      set('/handlers/saveCustomer/8', {
        effect: 'formProp',
        uid: 'name',
        prop: 'hint',
        value: { text: '{{ $event.data.hint }}' },
      }),
      set('/handlers/saveCustomer/9', {
        effect: 'formProp',
        uid: 'name',
        prop: 'hint',
        value: 'Hint for {{ $event.data.name }}',
      }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('accepts a step `formProp` with `when` whose prop one widget of its pages has', () => {
    const changes = [
      set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
      set('/pages/customers/body/0/uid', 'delete'),
      set('/handlers/askDelete/1', {
        effect: 'formProp',
        uid: 'delete',
        prop: 'text',
        value: 'Deleted',
        when: 'true',
      }),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it('checks no prop of a step `formProp` for a widget type that the catalog does not have', () => {
    const changes = [
      set('/pages/customer/body/7', { kind: 'display', type: 'headin', uid: 'title' }),
      set('/handlers/saveCustomer/4', {
        effect: 'formProp',
        uid: 'title',
        prop: 'text',
        value: 'a',
      }),
    ];

    expect(issuesOf(changes).map((found) => `${found.code} ${found.path}`)).toEqual([
      'UNKNOWN_WIDGET_TYPE /pages/customer/body/7/type',
    ]);
  });

  it('checks no prop of a step `formProp` for a widget type with no `props` in the catalog', () => {
    const catalog = { ...CATALOG, button: { kind: 'action', events: ['load', 'click'] } };
    const changes = [set('/handlers/saveCustomer/4/prop', 'anything')];

    expect(issuesOf(changes, { catalog } as Partial<ValidateAppDocumentOptions>)).toEqual([]);
  });

  it('accepts a description of a host event and of a function', () => {
    const options = {
      hostEvents: {
        exportStarted: { events: ['click'], description: 'It writes a file.' },
        customerSaved: { description: 'A customer has new values.' },
      },
      functions: { companyRules: { description: 'The rules of the VAT number.' } },
    };

    expect(issuesOf([], options)).toEqual([]);
  });

  it('checks no function when the host gave no `functions`, and each one with the list', () => {
    const changes = [set('/pages/customers/title', '{{ $fn.anything(1) }}')];

    expect(issuesOf(changes)).toEqual([]);
    expect(issuesOf(changes, { functions: { anything: {}, companyRules: {} } })).toEqual([]);
  });
});

describe('validateAppDocument, for the limits of the rules about an expression', () => {
  function placesOf(changes: readonly Change[], options?: Partial<ValidateAppDocumentOptions>) {
    return issuesOf(changes, options).map((found) => `${found.code} ${found.path}`);
  }

  it('checks no read of a source in a dialog whose `uses` has a wrong reference', () => {
    const changes = [
      set('/dialogs/confirmDelete/uses', ['sources.nope']),
      set(TEXT_OF_DIALOG, '{{ $sources.customer.data.name }}'),
    ];

    expect(placesOf(changes)).toEqual(['UNKNOWN_SOURCE /dialogs/confirmDelete/uses/0']);
  });

  it('checks no key for a read of a whole root', () => {
    const changes = [
      set(TEXT_OF_CUSTOMERS, '{{ $app }} {{ $sources }} {{ $handlers }} {{ $route.params }}'),
      set('/handlers/closeDialog/0/result', '{{ $event }} {{ $results }}'),
    ];

    expect(issuesOf(changes)).toEqual([]);
  });

  it.each([
    ['a step with no condition, then a step with `when`', 1, 2],
    ['a step with `when`, then a step with no condition', 2, 1],
  ])(
    'answers for %s when only one page of the handler lists the source',
    (_name, indexOfPlain, indexOfConditional) => {
      const toast = { effect: 'toast', level: 'info', text: '{{ $sources.customer.data.name }}' };
      const changes = [
        // The page `customers` runs the handler too, and it does not list the source `customer`.
        set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
        set(`/handlers/askDelete/${Math.min(indexOfPlain, indexOfConditional)}`, {}),
        set(`/handlers/askDelete/${Math.max(indexOfPlain, indexOfConditional)}`, {}),
        set(`/handlers/askDelete/${indexOfPlain}`, toast),
        set(`/handlers/askDelete/${indexOfConditional}`, { ...toast, when: '$app.category === 1' }),
      ];

      expect(placesOf(changes)).toEqual([
        `UNKNOWN_SOURCE /handlers/askDelete/${indexOfPlain}/text`,
      ]);
    },
  );

  it('gives an issue for a key that a `pick` drops after an index written as a text', () => {
    const changes = [set(TEXT_OF_CUSTOMERS, "{{ $sources.customers.data['0'].nme }}")];

    const issues = issuesOf(changes);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `UNKNOWN_KEY ${TEXT_OF_CUSTOMERS}`,
    ]);
    expect(issues[0].message).toContain('Unknown key "nme" of the data of source "customers"');
  });

  it.each([
    ['$sources.customers.data.a + $sources.customers.data.b', TEXT_OF_CUSTOMERS, 'UNKNOWN_KEY'],
    ['$results.a + $results.b', RESULT_OF_DIALOG, 'UNKNOWN_KEY'],
    ['$route.params.a + $route.params.b', '/pages/customers/title', 'UNKNOWN_KEY'],
    ['$event.a + $event.b', RESULT_OF_DIALOG, 'UNKNOWN_KEY'],
    ['$event.row.a + $event.row.b', RESULT_OF_DIALOG, 'UNKNOWN_KEY'],
    ['$event.row.a + $event.widget.b', RESULT_OF_DIALOG, 'UNKNOWN_KEY'],
    ['$app.a + $app.b', TEXT_OF_CUSTOMERS, 'UNKNOWN_APP_KEY'],
    ['$handlers.a + $handlers.b', TEXT_OF_CUSTOMERS, 'UNKNOWN_HANDLER'],
    ['$sources.a + $sources.b', TEXT_OF_CUSTOMERS, 'UNKNOWN_SOURCE'],
    ['$fn.a() + $fn.b()', TEXT_OF_CUSTOMERS, 'UNKNOWN_FUNCTION'],
  ])('gives an issue for each of the two unknown names of %s', (expression, pointer, code) => {
    const functions = { companyRules: {} };

    const issues = issuesOf([set(pointer, `{{ ${expression} }}`)], { functions });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `${code} ${pointer}`,
      `${code} ${pointer}`,
    ]);
    expect(issues[0].message).toContain('"a"');
    expect(issues[1].message).toContain('"b"');
  });

  it.each([
    ['$event.row.a + $event.widget.a', RESULT_OF_DIALOG, 'UNKNOWN_KEY'],
    ['$sources.customers.data.a + $sources.other.data.a', TEXT_OF_CUSTOMERS, 'UNKNOWN_KEY'],
    ['$sources.customer.data + $sources.third.data', TEXT_OF_CUSTOMERS, 'UNKNOWN_SOURCE'],
    ['$sources.other.data + $sources.third.data', RESULT_OF_DIALOG, 'UNKNOWN_SOURCE'],
    ['$fn.format() + $fn.other()', TEXT_OF_CUSTOMERS, 'INVALID_VALUE'],
    ["$fn.format('a') + $fn.other('a')", TEXT_OF_CUSTOMERS, 'INVALID_TYPE'],
    ["$fn.pair('a', 'a')", TEXT_OF_CUSTOMERS, 'INVALID_TYPE'],
  ])('gives an issue for each of the two equal mistakes of %s', (expression, pointer, code) => {
    const { args } = FUNCTIONS.format;
    const pair = { args: [...args, { name: 'second', schema: { type: 'number' } }] };
    const functions = { ...FUNCTIONS, other: { args }, pair, companyRules: {} };
    const changes = [
      set('/sources/other', { request: 'requests.customers.list', pick: ['id'] }),
      set('/sources/third', { request: 'requests.customers.list' }),
      set('/pages/customers/uses', ['sources.customers', 'sources.other']),
      set(pointer, `{{ ${expression} }}`),
    ];

    const issues = issuesOf(changes, { functions });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `${code} ${pointer}`,
      `${code} ${pointer}`,
    ]);
  });

  it('gives an issue for an unknown key and for an unknown handler with one name', () => {
    const issues = issuesOf([set(TEXT_OF_CUSTOMERS, '{{ $app.a + $handlers.a }}')]);

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `UNKNOWN_APP_KEY ${TEXT_OF_CUSTOMERS}`,
      `UNKNOWN_HANDLER ${TEXT_OF_CUSTOMERS}`,
    ]);
  });

  it.each([
    ['a page', TEXT_OF_CUSTOMERS],
    ['a dialog', TEXT_OF_DIALOG],
  ])('says who reads `$item`, for a widget of %s outside a row template', (_name, pointer) => {
    const issues = issuesOf([set(pointer, '{{ $item.name }}')]);

    expect(issues.map((found) => found.message)).toEqual([
      'The expression "$item.name" in prop "text" of a widget reads "$item", and only a widget in the row template of a repeater reads it.',
    ]);
  });

  it('does not say who reads `$item` for a title, which has no rows', () => {
    const issues = issuesOf([set('/pages/customers/title', '{{ $item.name }}')]);

    expect(issues.map((found) => found.message)).toEqual([
      'The expression "$item.name" in "title" of page "customers" reads "$item", and the title of a page cannot read it. The title of a page reads $sources, $route, $app, $handlers and $fn.',
    ]);
  });

  it('gives an issue for each wrong call of a function in one expression', () => {
    const functions = { ...FUNCTIONS, none: { args: [] }, companyRules: {} };
    const changes = [set(TEXT_OF_CUSTOMERS, '{{ $fn.format() + $fn.format(1, 2) + $fn.none(3) }}')];

    const issues = issuesOf(changes, { functions });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `INVALID_VALUE ${TEXT_OF_CUSTOMERS}`,
      `INVALID_VALUE ${TEXT_OF_CUSTOMERS}`,
      `INVALID_VALUE ${TEXT_OF_CUSTOMERS}`,
    ]);
  });

  it('says that a function takes no arg', () => {
    const functions = { none: { args: [] }, companyRules: {} };

    const issues = issuesOf([set(TEXT_OF_CUSTOMERS, '{{ $fn.none(3) }}')], { functions });

    expect(issues.map((found) => found.message)).toEqual([
      'Invalid call of the function "none" in the expression "$fn.none(3)" in prop "text" of a widget: expected no arg, got 1 arg. The function takes no arg.',
    ]);
  });

  it('gives one issue for two equal calls of a function with a wrong arg', () => {
    const functions = { ...FUNCTIONS, companyRules: {} };
    const changes = [
      set(TEXT_OF_CUSTOMERS, "{{ $fn.format('a') + $fn.format('a') + $fn.format('b') }}"),
    ];

    const issues = issuesOf(changes, { functions });

    expect(issues.map((found) => `${found.code} ${found.path}`)).toEqual([
      `INVALID_TYPE ${TEXT_OF_CUSTOMERS}`,
      `INVALID_TYPE ${TEXT_OF_CUSTOMERS}`,
    ]);
    expect(issues[0].message).toContain('got the string "a"');
    expect(issues[1].message).toContain('got the string "b"');
  });

  it('gives no hint with an id of a step that has a wrong form', () => {
    const { issues } = validate(
      documentWith([
        set('/handlers/saveCustomer', [
          { effect: 'openDialog', id: 'my-step', dialog: 'dialogs.confirmDelete' },
          { effect: 'toast', level: 'info', text: "{{ $results['my-stepp'] }}" },
        ]),
      ]),
    );

    expect(issues.map(({ code }) => code)).toEqual(['INVALID_VALUE', 'UNKNOWN_KEY']);
    expect(issues[1].message).toContain('Ids of the steps before it: "my-step".');
    expect(issues[1].message).not.toContain('Did you mean');
  });

  it('gives the name with "$" as the hint for a name of a handler that has none', () => {
    const issues = issuesOf([set('/handlers/closeDialog/0/result', '{{ app.category }}')]);

    expect(issues.map((found) => found.message)).toEqual([
      'The expression "app.category" in "result" of step "closeDialog" reads the name "app", which does not exist. A handler reads $sources, $route, $app, $dialog, $handlers, $event, $results, $fn and $log. Did you mean "$app"?',
    ]);
  });

  it('gives the hint about the data of the form for the name `form` in a handler', () => {
    const issues = issuesOf([set('/handlers/closeDialog/0/result', '{{ form.name }}')]);

    expect(issues.map((found) => found.message)).toEqual([
      'The expression "form.name" in "result" of step "closeDialog" reads the name "form", which does not exist. A handler reads $sources, $route, $app, $dialog, $handlers, $event, $results, $fn and $log. A handler reads the data of the form as $event.data.',
    ]);
  });

  it('says that only a handler reads `$error`, and gives no near name', () => {
    const issues = issuesOf([set(TEXT_OF_CUSTOMERS, '{{ $error.message }}')]);

    expect(issues.map((found) => found.message)).toEqual([
      'The expression "$error.message" in prop "text" of a widget reads "$error", and a page cannot read it. A page reads $form, $errors, $formIsInvalid, $fn, $log, $sources, $route, $app and $handlers. Only a handler reads $error.',
    ]);
  });

  it('lists the props that a step can set in the message of an unknown prop', () => {
    const catalog = {
      ...CATALOG,
      button: {
        kind: 'action',
        events: ['load', 'click'],
        props: { variant: { type: 'string' }, count: { type: 'number' } },
      },
    } as AppCatalog;
    const start = 'Unknown prop "hint" in step "formProp": the widget';
    const ofRepeater = set('/handlers/saveCustomer/4/uid', 'phones');
    const ofButton = set('/handlers/saveCustomer/4/prop', 'hint');

    const messagesOf = (changes: Change[]) => {
      return issuesOf(changes, { catalog }).map((found) => found.message);
    };

    // A step cannot set the row template, which is the only prop of this repeater.
    expect(messagesOf([ofRepeater, ofButton])).toEqual([
      `${start} "phones" of page "customer" has the type "repeater", which has no such prop. That type has no props that a step can set.`,
    ]);
    expect(messagesOf([ofButton])).toEqual([
      `${start} "save" of page "customer" has the type "button", which has no such prop. Props of that type: variant, count.`,
    ]);
  });

  const BROKEN = '{{ $app. }}';

  it.each([
    [{ effect: 'navigate', page: 'pages.customer', params: { id: BROKEN } }, 'params/id'],
    [{ effect: 'navigate', page: 'pages.customers', query: { tab: BROKEN } }, 'query/tab'],
    [
      { effect: 'request', request: 'requests.customers.list', args: { category: BROKEN } },
      'args/category',
    ],
    [{ effect: 'set', path: 'app.lastSaved', value: [BROKEN] }, 'value/0'],
    [{ effect: 'formData', path: 'name', value: BROKEN }, 'value'],
    [{ effect: 'formProp', uid: 'save', prop: 'variant', value: BROKEN }, 'value'],
    [{ effect: 'formErrors', issues: { email: BROKEN } }, 'issues/email'],
    [{ effect: 'toast', level: 'info', text: BROKEN }, 'text'],
    [
      { effect: 'openDialog', dialog: 'dialogs.confirmDelete', context: { name: BROKEN } },
      'context/name',
    ],
    [
      { effect: 'openDialog', dialog: 'dialogs.confirmDelete', data: { name: BROKEN } },
      'data/name',
    ],
    [{ effect: 'closeDialog', result: { answer: BROKEN } }, 'result/answer'],
    [{ effect: 'emit', name: 'customerSaved', context: { name: BROKEN } }, 'context/name'],
  ])('checks an expression in the step %j', (step, pointerInStep) => {
    const changes = [set('/handlers/saveCustomer/8', step)];

    expect(placesOf(changes)).toEqual([
      `INVALID_EXPRESSION /handlers/saveCustomer/8/${pointerInStep}`,
    ]);
  });

  describe('for the value of a step `formProp`', () => {
    const catalog = {
      ...CATALOG,
      textinput: {
        kind: 'input',
        events: ['load', 'change'],
        props: { hint: { type: 'string' }, template: { type: 'string' } },
      },
      repeater: {
        kind: 'input',
        events: ['change'],
        props: { template: { type: 'object' }, hint: { type: 'string' } },
        required: ['template'],
      },
      button: {
        kind: 'action',
        events: ['load', 'click'],
        props: {
          variant: { type: 'string' },
          count: { type: 'number' },
          counts: { type: 'array', items: { type: 'number' } },
          sizes: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } },
          limit: { $ref: '#/$defs/amount' },
          hour: { type: 'string', pattern: '^[0-9]{2}:[0-9]{2}$' },
          size: { enum: ['small', 'large'] },
          note: { type: 'string', minLength: 40, maxLength: 60 },
          steps: { type: 'array', items: { type: 'string', pattern: '^[a-z]+$' } },
          level: { enum: [1, 2] },
        },
        $defs: { amount: { type: 'number' } },
      },
    } as AppCatalog;
    const VALUE = '/handlers/saveCustomer/4/value';

    function placesOfStep(step: object) {
      const changes = [set('/handlers/saveCustomer/4', { effect: 'formProp', ...step })];
      return placesOf(changes, { catalog });
    }

    it.each([
      ['a list with an item that the app computes', 'counts', ['{{ $event.data.count }}']],
      ['a list with a written item and a computed item', 'counts', [1, '{{ $event.data.count }}']],
      [
        'an object with a written and a computed value',
        'sizes',
        { a: 1, b: '{{ $event.data.b }}' },
      ],
      ['a text that is one template', 'count', '{{ $event.data.count }}'],
      [
        'a text with a template and other characters, for a pattern',
        'hour',
        '{{ $event.data.a }}:00',
      ],
      [
        'a text with a template and other characters, for an `enum`',
        'size',
        '{{ $event.data.a }}l',
      ],
      [
        'a text with a template and other characters, for a length',
        'note',
        'A {{ $event.data.a }}',
      ],
      [
        'an item with a template and other characters, for a pattern',
        'steps',
        ['a', 'b{{ $app.category }}'],
      ],
      ['a number, for a shape of `$defs` that takes it', 'limit', 5],
    ])('gives no issue for %s', (_name, prop, value) => {
      expect(placesOfStep({ uid: 'save', prop, value })).toEqual([]);
    });

    it.each([
      [
        'a text with a template and other characters, for a number',
        'count',
        'Total {{ $event.data.count }}',
      ],
      [
        'a text with a template and other characters, for an `enum` of numbers',
        'level',
        'Level {{ $event.data.level }}',
      ],
      ['a plain text, for a number', 'count', 'many'],
      ['a boolean, for a shape of `$defs`', 'limit', true],
    ])('gives an issue for %s', (_name, prop, value) => {
      expect(placesOfStep({ uid: 'save', prop, value })).toEqual([`INVALID_TYPE ${VALUE}`]);
    });

    it('accepts another prop than the row template on a repeater', () => {
      expect(placesOfStep({ uid: 'phones', prop: 'hint', value: 'Phones' })).toEqual([]);
    });

    it('accepts a prop with the name `template` on a widget that is no repeater', () => {
      expect(placesOfStep({ uid: 'name', prop: 'template', value: 'Name' })).toEqual([]);
    });

    it('accepts a step with `when` whose prop only the widget of a later page has', () => {
      const changes = [
        // The page `customers` is the first one. Its widget `delete` is a button with no `text`.
        set('/pages/customers/body/1/uid', 'delete'),
        set('/pages/customers/body/1/on/click', 'handlers.askDelete'),
        set('/pages/customer/body/5', { kind: 'display', type: 'heading', uid: 'delete' }),
        set('/pages/customer/body/6/on/click', 'handlers.askDelete'),
        set('/handlers/askDelete/1', {
          effect: 'formProp',
          uid: 'delete',
          prop: 'text',
          value: 'Deleted',
          when: 'true',
        }),
      ];

      expect(placesOf(changes)).toEqual([]);
      // With no condition, the step runs on both pages.
      expect(placesOf([...changes, remove('/handlers/askDelete/1/when')])).toEqual([
        'UNKNOWN_KEY /handlers/askDelete/1/prop',
      ]);
    });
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
      'REQUEST_NOT_READ_ONLY',
      'UNKNOWN_ANSWER_KEY',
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
        ' The part ":id?" is no param. A param is ":" and a name of the characters A-Z, a-z, 0-9 and "_" with a letter first, and the name is not "prototype" and not a member of every JavaScript object. A path has no optional param.',
    },
    {
      path: '/customers/:valueOf',
      fault:
        ' The part ":valueOf" is no param. A param is ":" and a name of the characters A-Z, a-z, 0-9 and "_" with a letter first, and the name is not "prototype" and not a member of every JavaScript object. A path has no optional param.',
    },
    {
      path: '/customers/:prototype',
      fault:
        ' The part ":prototype" is no param. A param is ":" and a name of the characters A-Z, a-z, 0-9 and "_" with a letter first, and the name is not "prototype" and not a member of every JavaScript object. A path has no optional param.',
    },
    { path: '/a/:id/b/:id', fault: ' The param ":id" stands two times.' },
    {
      path: '/clients\u3164',
      fault: ' The part "clients\u3164" has the character U+3164, which has no visible form.',
    },
    {
      path: '/a/b\ufe0fc/d',
      fault: ' The part "b\ufe0fc" has the character U+FE0F, which has no visible form.',
    },
    {
      path: '/a\u{e0100}',
      fault: ' The part "a\u{e0100}" has the character U+E0100, which has no visible form.',
    },
    {
      path: '/a\u00ad',
      fault: ' The part "a\u00ad" has the character U+00AD, which has no visible form.',
    },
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

  describe('a hint for a name that is longer than the text that a message quotes', () => {
    const HANDLER_ID = 'updateTheBillingAddressOfCustomers';
    const APP_KEY = 'lastSavedBillingAddressOfTheCustomer_1';
    const WIDGET_UID = 'billingAddressOfTheCustomerInTheContract';

    it.each([
      {
        name: 'the id of a handler',
        changes: [
          set(`/handlers/${HANDLER_ID}`, []),
          set('/pages/customer/on/submit', `handlers.${HANDLER_ID}s`),
        ],
        hint: ` Did you mean "handlers.${HANDLER_ID}"?`,
      },
      {
        name: 'a key of `app`',
        changes: [
          set(`/app/${APP_KEY}`, null),
          set('/handlers/showCustomers', [{ effect: 'set', path: `app.${APP_KEY}2`, value: 'x' }]),
        ],
        hint: ` Did you mean "app.${APP_KEY}"?`,
      },
      {
        name: 'the uid of a widget',
        changes: [
          set('/pages/customer/body/0/uid', `${WIDGET_UID}s`),
          set('/handlers/saveCustomer', [
            { effect: 'formProp', uid: WIDGET_UID, prop: 'variant', value: 'x' },
          ]),
        ],
        hint: ` Did you mean "${WIDGET_UID}s"?`,
      },
    ])('gives all of $name', ({ changes, hint }) => {
      const issues = issuesOf(changes);

      expect(issues).toHaveLength(1);
      expect(issues[0].message.endsWith(hint)).toBe(true);
    });

    it('gives all of the id of a handler that stands in `on` with no prefix', () => {
      const changes = [
        set(`/handlers/${HANDLER_ID}`, []),
        set('/pages/customer/body/6/on/click', HANDLER_ID),
      ];

      const issues = issuesOf(changes, { hostEvents: { customerSaved: {}, exportStarted: {} } });

      expect(issues.map((found) => found.code)).toEqual(['UNKNOWN_HOST_EVENT']);
      expect(issues[0].message.endsWith(` Write "handlers.${HANDLER_ID}".`)).toBe(true);
    });

    it('does not write a part of a name that is longer than 40 characters', () => {
      const longId = 'a'.repeat(41);
      const changes = [
        set(`/handlers/${longId}`, []),
        set('/pages/customer/body/6/on/click', longId),
        set('/sources/customer/pick', [`${longId}.name`]),
        set(`/sources/${longId}`, { request: 'requests.customers.count', ssr: true }),
      ];

      const issues = issuesOf(changes, { hostEvents: { customerSaved: {}, exportStarted: {} } });

      expect(issues.map((found) => found.code)).toEqual([
        'UNKNOWN_HOST_EVENT',
        'INVALID_VALUE',
        'INVALID_VALUE',
      ]);
      expect(issues[0].message).not.toContain('Write');
      expect(issues[1].message).not.toContain('Write');
      expect(issues[2].message).toContain('and write its reference into "uses" of a page');
    });

    it('gives no path for a step `set` whose path below the key has more than 40 characters', () => {
      const messageOf = (pathBelowKey: string) => {
        const path = `app.categry${pathBelowKey}`;
        const steps = [{ effect: 'set', path, value: 'x' }];
        return issuesOf([set('/handlers/showCustomers', steps)])[0].message;
      };
      const longest = `.${'a'.repeat(39)}`;

      expect(messageOf(longest)).toContain(` Did you mean "app.category${longest}"?`);
      expect(messageOf(`${longest}a`)).not.toContain('Did you mean');
    });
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
   * `formProp` step for the widget `target`. Only the pages for which `hasTarget` gives `true`
   * have that widget.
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

  it('gives no hint about a step `formProp` with `when` that more than 100 pages run', () => {
    const documentOf = (count: number) => {
      return [
        ...pagesThatRunOneHandler(count, () => false),
        set('/handlers/change', [
          { effect: 'formProp', uid: 'target', prop: 'text', value: 'x', when: 'true' },
        ]),
      ];
    };

    expect(issuesOf(documentOf(100)).map((found) => found.code)).toEqual(['UNKNOWN_WIDGET']);
    // The page 101 can have the widget, and the rule does not read that page.
    expect(issuesOf(documentOf(101))).toEqual([]);
  });

  it('gives no issue about the prop of a step `formProp` with `when` that more than 100 pages run', () => {
    const documentOf = (count: number) => {
      return [
        ...pagesThatRunOneHandler(count, () => true),
        set('/handlers/change', [
          { effect: 'formProp', uid: 'target', prop: 'nope', value: 'x', when: 'true' },
        ]),
      ];
    };

    expect(issuesOf(documentOf(100)).map((found) => found.code)).toEqual(['UNKNOWN_KEY']);
    // The widget of the page 101 can have the prop, and the rule does not read that page.
    expect(issuesOf(documentOf(101))).toEqual([]);
  });

  /**
   * Builds pages that each run the handler `change` with a button. The handler has one step that
   * reads the source `customers`. Only the pages for which `hasSource` gives `true` list it.
   */
  function pagesOfOneReader(pageCount: number, hasSource: (index: number) => boolean) {
    const button = { kind: 'action', type: 'button', on: { click: 'handlers.change' } };
    const pages = Object.fromEntries(
      Array.from({ length: pageCount }, (_unused, index) => {
        const uses = hasSource(index) ? ['sources.customers'] : [];
        return [`page${index}`, { path: `/page${index}`, uses, body: [button] }];
      }),
    );
    const text = '{{ $sources.customers.loading }}';
    return [
      set('/handlers/change', [{ effect: 'toast', level: 'info', text }]),
      set('/pages', { ...validDocument().pages, ...pages }),
    ];
  }

  it('compares a step that reads a source with the first 100 pages that run its handler', () => {
    const issues = issuesOf(pagesOfOneReader(101, (index) => index !== 99));

    expect(issues.map((found) => found.code)).toEqual(['UNKNOWN_SOURCE']);
    expect(issues[0].message).toContain('the page "page99" runs this handler');
    expect(issuesOf(pagesOfOneReader(101, (index) => index !== 100))).toEqual([]);
  });

  it('gives no issue about the source of a step with `when` that more than 100 pages run', () => {
    const documentOf = (count: number) => {
      return [...pagesOfOneReader(count, () => false), set('/handlers/change/0/when', 'true')];
    };

    expect(issuesOf(documentOf(100)).map((found) => found.code)).toEqual(['UNKNOWN_SOURCE']);
    // The page 101 can list the source, and the rule does not read that page.
    expect(issuesOf(documentOf(101))).toEqual([]);
  });

  it('counts a name of many pages one time for the hint about a step `formProp` with `when`', () => {
    const heading = (uid: string) => ({ kind: 'display', type: 'heading', uid });
    const manyNames = Array.from({ length: 499 }, (_unused, index) => `title${index}`);
    const manyHeadings = { kind: 'layout', type: 'grid', children: manyNames.map(heading) };
    const step = { effect: 'formProp', uid: 'targt', prop: 'text', value: 'x', when: 'true' };
    // 99 pages have the widget `target`, and two of them have the 499 other names.
    const changes = [
      ...pagesThatRunOneHandler(100, (index) => index !== 99),
      set('/handlers/change', [step]),
      set('/pages/page1/body/2', manyHeadings),
      set('/pages/page2/body/2', manyHeadings),
    ];
    const hint = ' Did you mean "target"?';

    const messagesOf = (otherChanges: Change[]) => {
      return issuesOf([...changes, ...otherChanges]).map((found) => found.message);
    };

    expect(messagesOf([])).toEqual([expect.stringContaining(hint)]);
    expect(messagesOf([set('/pages/page99/body/1', heading('oneMore'))])).toEqual([
      expect.not.stringContaining(hint),
    ]);
  });

  it('gives no example for the id of a page or dialog that is the id of the other one', () => {
    const changes = [
      set('/pages/new-customer', { path: '/new', body: [] }),
      set('/dialogs/new_customer', { body: [] }),
      set('/pages/old_customer', { path: '/old', body: [] }),
      set('/dialogs/old-customer', { body: [] }),
      set('/pages/other.customer', { path: '/other', body: [] }),
      set('/dialogs/other-customer', { body: [] }),
    ];

    const hints = issuesOf(changes).map((found) => {
      return `${found.path}${found.message.split('".')[1]}`;
    });

    expect(hints).toEqual([
      '/pages/new-customer',
      '/pages/other.customer For example "other_customer',
      '/dialogs/old-customer',
      '/dialogs/other-customer',
    ]);
  });

  it.each([
    { name: 'a page', collection: '/pages', entry: { path: '/new', body: [] } },
    { name: 'a dialog', collection: '/dialogs', entry: { body: [] } },
    { name: 'a source', collection: '/sources', entry: { request: 'requests.customers.count' } },
    { name: 'a handler', collection: '/handlers', entry: [] },
    { name: 'a key of `app`', collection: '/app', entry: 1 },
  ])('gives each example for the id of $name one time', ({ collection, entry }) => {
    const ids = ['new-entry', 'taken', 'ta-ken', 'new.entry', 'ta_ken'];
    const changes = ids.map((id, index) => {
      const value = collection === '/pages' ? { path: `/new${index}`, body: [] } : entry;
      return set(`${collection}/${id}`, value);
    });

    const hints = issuesOf(changes).map((found) => {
      return `${found.path}${found.message.split('".')[1]}`;
    });

    // With the example of another id, or with the id of another entry, one entry would be lost.
    expect(hints).toEqual([
      `${collection}/new-entry For example "new_entry`,
      `${collection}/ta-ken`,
      `${collection}/new.entry`,
    ]);
  });

  it('gives an example for the id of a page in a document with no dialogs', () => {
    const { issues } = validate({
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: { path: '/', body: [] }, 'new-customer': { path: '/new', body: [] } },
    });

    expect(issues.map((found) => found.message)).toEqual([
      `Invalid id of a page: expected ${ID_CHARACTERS}, got the string "new-customer". For example "new_customer".`,
    ]);
  });

  it('gives an example only for an id of at most 40 characters', () => {
    const longestId = `my-${'a'.repeat(37)}`;
    const changes = [set(`/handlers/${longestId}`, []), set(`/handlers/${longestId}a`, [])];

    const ends = issuesOf(changes).map((found) => found.message.split('".')[1]);

    expect(ends).toEqual([` For example "my_${'a'.repeat(37)}`, '']);
  });

  it.each([
    {
      name: 'pages',
      document: { start: 'pages.home', pages: {} },
      message: 'Unknown page "home" in "start" of the app document. The document has no pages.',
    },
    {
      name: 'dialogs',
      document: { handlers: { ask: [{ effect: 'openDialog', id: 'a', dialog: 'dialogs.sure' }] } },
      message: 'Unknown dialog "sure" in step "openDialog". The document has no dialogs.',
    },
    {
      name: 'sources',
      document: { handlers: { ask: [{ effect: 'reload', source: 'sources.list' }] } },
      message: 'Unknown source "list" in step "reload". The document has no sources.',
    },
    {
      name: 'handlers',
      document: { pages: { home: { path: '/', body: [], on: { submit: 'handlers.save' } } } },
      message:
        'Unknown handler "save" in "on.submit" of page "home". The document has no handlers.',
    },
  ])('says that the document has no $name', ({ document, message }) => {
    const smallDocument = {
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: { path: '/', body: [] } },
    };

    const { issues } = validate({ ...smallDocument, ...document });

    expect(issues.map((found) => found.message)).toEqual([message]);
  });

  it('says that the host has no events, for a step `emit`', () => {
    const document = {
      formatVersion: 1,
      start: 'pages.home',
      handlers: { tell: [{ effect: 'emit', name: 'saved' }] },
      pages: { home: { path: '/', body: [] } },
    };

    const { issues } = validate(document, { hostEvents: {} });

    expect(issues.map((found) => found.message)).toEqual([
      'Unknown host event "saved" in step "emit". The host has no events.',
    ]);
  });

  it('suggests no id that another issue refuses', () => {
    const changes = [
      set('/pages/my-page', { path: '/my-page', body: [] }),
      set('/start', 'pages.my_page'),
      set('/handlers/my-handler', []),
      set('/pages/customer/on/submit', 'handlers.my_handler'),
      set('/app/my-key', 1),
      set('/handlers/showCustomers', [{ effect: 'set', path: 'app.my_key', value: 1 }]),
    ];

    const messages = issuesOf(changes).map((found) => `${found.code} ${found.message}`);

    expect(messages).toHaveLength(6);
    expect(messages.filter((message) => message.includes('Did you mean'))).toEqual([]);
  });

  it('suggests no reference to a handler whose id another issue refuses', () => {
    const changes = [
      set('/handlers/my-handler', []),
      set('/pages/customer/body/6/on/click', 'my-handler'),
    ];

    const messages = issuesOf(changes).map((found) => `${found.code} ${found.message}`);

    expect(messages).toHaveLength(2);
    expect(messages.filter((message) => message.includes('Write '))).toEqual([]);
  });

  it('suggests no name of a widget that another issue refuses', () => {
    const steps = ['my_title', 'my_name'].map((uid) => {
      return { effect: 'formProp', uid, prop: 'text', value: 'x' };
    });
    const changes = [
      set('/pages/customers/body', [
        { kind: 'action', type: 'button', on: { click: 'handlers.change' } },
        { kind: 'display', type: 'heading', uid: 'my title' },
        { kind: 'input', type: 'textinput', path: 'my_name.' },
      ]),
      set('/handlers/change', steps),
    ];

    const messages = issuesOf(changes).map((found) => `${found.code} ${found.message}`);

    expect(messages.map((message) => message.split(' ')[0])).toEqual([
      'INVALID_VALUE',
      'INVALID_VALUE',
      'UNKNOWN_WIDGET',
      'UNKNOWN_WIDGET',
    ]);
    expect(messages.filter((message) => message.includes('Did you mean'))).toEqual([]);
  });

  describe('a hint for a name of a document with many names', () => {
    const namesOf = (count: number) => {
      return Array.from({ length: count }, (_unused, index) => `name${index}`);
    };
    const objectOf = (names: readonly string[], valueOf: (name: string) => unknown) => {
      return Object.fromEntries(names.map((name) => [name, valueOf(name)]));
    };

    const namesInDocuments: { name: string; changesOf: (names: readonly string[]) => Change[] }[] =
      [
        {
          name: 'a start page',
          changesOf: (names) => [
            set('/handlers', {}),
            set('/dialogs', {}),
            set(
              '/pages',
              objectOf(names, (name) => ({ path: `/${name}`, body: [] })),
            ),
            set('/start', 'pages.xname499'),
            set('/sources', {}),
          ],
        },
        {
          name: 'a source',
          changesOf: (names) => [
            set('/sources', {
              ...validDocument().sources,
              ...objectOf(names.slice(2), () => ({ request: 'requests.customers.count' })),
            }),
            set('/handlers/showCustomers', [{ effect: 'reload', source: 'sources.xname499' }]),
          ],
        },
        {
          name: 'a key of `app`',
          changesOf: (names) => [
            set('/app', {
              ...validDocument().app,
              ...objectOf(names.slice(2), () => 1),
            }),
            set('/handlers/showCustomers', [{ effect: 'set', path: 'app.xname499', value: 1 }]),
          ],
        },
        {
          name: 'a param',
          changesOf: (names) => [
            set('/pages/wide', { path: `/${names.map((name) => `:${name}`).join('/')}`, body: [] }),
            set('/handlers/showCustomers', [
              {
                effect: 'navigate',
                page: 'pages.wide',
                params: { ...objectOf(names, () => 1), xname499: 1 },
              },
            ]),
          ],
        },
        {
          name: 'a widget',
          changesOf: (names) => [
            set('/pages/customers/body', [
              { kind: 'action', type: 'button', uid: 'name0', on: { click: 'handlers.change' } },
              ...names.slice(1).map((uid) => ({ kind: 'display', type: 'heading', uid })),
            ]),
            set('/handlers/change', [
              { effect: 'formProp', uid: 'xname499', prop: 'text', value: 'x' },
            ]),
          ],
        },
      ];

    it.each(namesInDocuments)('compares $name with all of 500 names', ({ changesOf }) => {
      const issues = issuesOf(changesOf(namesOf(500)));

      expect(issues).toHaveLength(1);
      expect(issues[0].message).toMatch(/ Did you mean "(pages\.|sources\.|app\.)?name499"\?$/);
    });

    it.each(namesInDocuments)('gives no hint for $name with 501 names', ({ changesOf }) => {
      const issues = issuesOf(changesOf(namesOf(501)));

      expect(issues).toHaveLength(1);
      expect(issues[0].message).not.toContain('Did you mean');
    });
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

  it('gives a warning for a submit button of a dialog that handles no action of the user', () => {
    const submit = { kind: 'action', type: 'button', actionType: 'submit' };
    const hostEvents = { ...OPTIONS.hostEvents, opened: { events: ['load'] } };
    const changes = [
      set('/dialogs/confirmDelete/states', { busy: '$app.category' }),
      set('/dialogs/confirmDelete/body', [
        { ...submit, uid: 'withNoEvent' },
        { ...submit, uid: 'withNoKey', on: {} },
        { ...submit, uid: 'withLoad', on: { load: 'opened', 'load.busy': 'opened' } },
        { ...submit, uid: 'withClick', on: { click: 'handlers.closeDialog' } },
        { ...submit, uid: 'withClickInState', on: { 'click.busy': 'handlers.closeDialog' } },
        { ...submit, uid: 'withHostEvent', on: { load: 'opened', click: 'exportStarted' } },
        { kind: 'action', type: 'button', uid: 'withNoSubmit' },
      ]),
    ];
    const warningAt = (index: number, uid: string): AppIssue => ({
      code: 'SUBMIT_NOT_HANDLED',
      severity: 'warning',
      message: `The submit of widget "${uid}" runs no handler, because a dialog has no "on.submit". Write "on": { "click": "handlers.<id>" } on the button.`,
      path: `/dialogs/confirmDelete/body/${index}`,
    });

    const result = validate(documentWith(changes), { hostEvents });

    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([
      warningAt(0, 'withNoEvent'),
      warningAt(1, 'withNoKey'),
      warningAt(2, 'withLoad'),
    ]);
  });

  it('gives one error and no warning for a submit button of a dialog with a wrong event', () => {
    const changes = [
      set('/dialogs/confirmDelete/body/1', {
        kind: 'action',
        type: 'button',
        actionType: 'submit',
        on: { clic: 'handlers.closeDialog' },
      }),
    ];

    expect(issuesOf(changes).map((found) => `${found.severity} ${found.code}`)).toEqual([
      'error UNKNOWN_EVENT',
    ]);
  });

  it('gives the warning after an error of a later rule, with `ok: false`', () => {
    const changes = [remove('/pages/customer/on'), set('/start', 'pages.home')];

    const result = validate(documentWith(changes));

    expect(result.ok).toBe(false);
    expect(result.issues.map((found) => `${found.severity} ${found.path}`)).toEqual([
      'error /start',
      'warning /pages/customer/body/4',
    ]);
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
        'The validator found 150 issues, and this list has 100 of them. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      path: '',
    });
  });

  /** Builds 150 values of one kind of mistake. */
  function manyOf<Value>(valueOf: (index: number) => Value): Value[] {
    return Array.from({ length: 150 }, (_unused, index) => valueOf(index));
  }

  function manyKeys(keyOf: (index: number) => string, value: unknown) {
    return Object.fromEntries(manyOf((index) => [keyOf(index), value]));
  }

  const ANY_REQUEST = '/sources/customers/request';
  const ARGS = '/sources/customers/args';
  const STEPS = '/handlers/showCustomers';
  // The valid document calls `companyRules`.
  const HOST_FUNCTIONS = { ...FUNCTIONS, companyRules: {} };

  it.each([
    {
      name: 'an arg with a wrong type',
      args: { type: 'object', additionalProperties: { type: 'string' } },
      changes: [
        set(
          ARGS,
          manyKeys((index) => `arg${index}`, 1),
        ),
      ],
    },
    {
      name: 'an arg that the schema does not have',
      args: { type: 'object', properties: {} },
      changes: [
        set(
          ARGS,
          manyKeys((index) => `arg${index}`, 1),
        ),
      ],
    },
    {
      name: 'a missing arg',
      args: { type: 'object', required: manyOf((index) => `arg${index}`) },
      changes: [set(ARGS, {})],
    },
    {
      name: 'a missing param of a step',
      changes: [
        set('/pages/many', {
          path: `/${manyOf((index) => `:param${index}`).join('/')}`,
          body: [],
        }),
        set(STEPS, [{ effect: 'navigate', page: 'pages.many' }]),
      ],
    },
    {
      name: 'a param of a step that the path does not have',
      changes: [
        set(STEPS, [
          {
            effect: 'navigate',
            page: 'pages.customers',
            params: manyKeys((index) => `param${index}`, 1),
          },
        ]),
      ],
    },
    {
      name: 'an id with a wrong form',
      changes: manyOf((index) => set(`/handlers/my-handler${index}`, [])),
    },
    {
      name: 'an item of `pick` that is no key',
      changes: [
        set(
          '/sources/customers/pick',
          manyOf((index) => `address.${index}`),
        ),
      ],
    },
    {
      name: 'a key of the issues of a step `formErrors` that is no path',
      changes: [
        set(STEPS, [{ effect: 'formErrors', issues: manyKeys((index) => `a..${index}`, 'Wrong') }]),
      ],
    },
    {
      name: 'a page with the route of another page',
      changes: manyOf((index) => set(`/pages/page${index}`, { path: '/customers', body: [] })),
    },
    {
      name: 'a step `set` with a key that `app` does not have',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'set', path: 'app.missing', value: 1 })),
        ),
      ],
    },
    {
      name: 'the path of an input outside its row',
      changes: [
        set('/pages/customer/body/3/props/template', {
          kind: 'layout',
          type: 'grid',
          children: manyOf((index) => ({
            kind: 'input',
            type: 'textinput',
            path: `number${index}`,
          })),
        }),
      ],
    },
    {
      name: 'an expression that does not parse',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'toast', level: 'info', text: '{{ $app. }}' })),
        ),
      ],
    },
    {
      name: 'a `when` of a step that never gives `true` or `false`',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: "'yes'" })),
        ),
      ],
    },
    {
      name: 'a name that a handler does not read',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'toast', level: 'info', text: '{{ $form.a }}' })),
        ),
      ],
    },
    {
      name: 'a key of `app` that an expression reads',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'toast', level: 'info', text: '{{ $app.a }}' })),
        ),
      ],
    },
    {
      name: 'a source that an expression reads and the document does not have',
      changes: [
        set(
          STEPS,
          manyOf(() => ({
            effect: 'emit',
            name: 'customerSaved',
            context: { a: '{{ $sources.a.data }}' },
          })),
        ),
      ],
    },
    {
      name: 'a source that the page of a step does not list',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', result: '{{ $sources.customer.data }}' })),
        ),
      ],
    },
    {
      name: 'a key that the `pick` of a source does not keep',
      changes: [
        set(
          STEPS,
          manyOf(() => ({
            effect: 'formData',
            path: 'a',
            value: '{{ $sources.customers.data.b }}',
          })),
        ),
      ],
    },
    {
      name: 'a handler that an expression reads and the document does not have',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: '$handlers.a.running === true' })),
        ),
      ],
    },
    {
      name: 'a result of no step before the step',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: '$results.a === true' })),
        ),
      ],
    },
    {
      name: 'a key that an event does not have',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: '$event.a === true' })),
        ),
      ],
    },
    {
      name: '`$error` in a step that stands in no list `onError`',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: '$error === undefined' })),
        ),
      ],
    },
    {
      name: 'a param that an expression reads and the path of the page does not have',
      changes: [
        set(
          '/pages/customers/body',
          manyOf(() => ({
            kind: 'display',
            type: 'heading',
            props: { text: '{{ $route.params.a }}' },
          })),
        ),
      ],
    },
    {
      name: 'a `{{` in a text that a form does not evaluate',
      changes: [
        set(
          '/pages/customers/body',
          manyOf((index) => ({
            kind: 'input',
            type: 'textinput',
            path: `a${index}`,
            defaultValue: '{{ 1 }}',
          })),
        ),
      ],
    },
    {
      name: 'a function that the host does not have',
      functions: HOST_FUNCTIONS,
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: '$fn.a() === true' })),
        ),
      ],
    },
    {
      name: 'a call with a wrong number of args',
      functions: HOST_FUNCTIONS,
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: '$fn.format() === true' })),
        ),
      ],
    },
    {
      name: 'a written arg of a call with a wrong type',
      functions: HOST_FUNCTIONS,
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'closeDialog', when: "$fn.format('a') === true" })),
        ),
      ],
    },
    {
      name: 'a prop of a step `formProp` that the type of its widget does not have',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'formProp', uid: 'refresh', prop: 'a', value: 1 })),
        ),
      ],
    },
    {
      name: 'a value of a step `formProp` that does not fit the shape of the prop',
      changes: [
        set(
          STEPS,
          manyOf(() => ({ effect: 'formProp', uid: 'refresh', prop: 'variant', value: 1 })),
        ),
      ],
    },
  ])(
    'counts each issue one time after the list is full, for $name',
    ({ args, functions, changes }) => {
      const requests =
        args === undefined ? OPTIONS.requests : { ...OPTIONS.requests, many: { args } };
      const request = args === undefined ? [] : [set(ANY_REQUEST, 'requests.many')];

      const issues = issuesOf([...request, ...changes], { requests, functions });

      expect(issues).toHaveLength(101);
      expect(issues[100].message).toContain(
        'The validator found 150 issues, and this list has 100',
      );
    },
  );

  it('ends a list of more than 100 warnings with a warning, and the document with `ok: true`', () => {
    const result = validate(documentWithSubmitButtons(150));

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(101);
    expect(result.issues.every((found) => found.severity === 'warning')).toBe(true);
    expect(result.issues[100].code).toBe('TOO_MANY_ISSUES');
    expect(result.issues[100].message).toContain('found 150 issues');
  });

  it('lists an error of a later rule before more than 100 warnings', () => {
    const lateError = set('/handlers/showCustomers/0/page', 'pages.nowhere');

    const result = validate(documentWithSubmitButtons(150, [lateError]));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(101);
    expect(result.issues[0]).toMatchObject({ code: 'UNKNOWN_PAGE', severity: 'error' });
    expect(result.issues.slice(1, 100).every((found) => found.severity === 'warning')).toBe(true);
    expect(result.issues[99].path).toBe('/pages/customers/body/98');
    expect(result.issues[100]).toMatchObject({ code: 'TOO_MANY_ISSUES', severity: 'error' });
    expect(result.issues[100].message).toContain('found 151 issues');
  });

  it('lists no warning after 100 errors, and counts it', () => {
    const steps = Array.from({ length: 100 }, () => ({ effect: 'reload', source: 'sources.x' }));
    const manyErrors = set('/handlers/showCustomers', steps);

    const result = validate(documentWithSubmitButtons(1, [manyErrors]));

    expect(result.issues).toHaveLength(101);
    expect(result.issues.every((found) => found.severity === 'error')).toBe(true);
    expect(result.issues[100].message).toContain('found 101 issues');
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
        '- at "/request": Unknown key "request" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, requests. Did you mean "requests"?',
    );
  });

  it('throws with its own name for functions with a fault', () => {
    expect(messageOfThrown({ catalog: CATALOG, functions: { today: { arg: [] } } })).toBe(
      'Invalid option "functions" of validateAppDocument.\n' +
        '- at "/today/arg": Unknown key "arg" on a function. Allowed keys: args, description. Did you mean "args"?',
    );
  });

  it('throws with its own name for image origins with a fault', () => {
    expect(messageOfThrown({ catalog: CATALOG, imageOrigins: ['https://a.example.com/'] })).toBe(
      'Invalid option "imageOrigins" of validateAppDocument.\n' +
        '- at "/0": Invalid image origin at index 0: expected an origin such as "https://cdn.example.com", got the string "https://a.example.com/". Write "https://a.example.com".',
    );
  });

  it('throws for the option `scopeRoots`, which only one page body has', () => {
    expect(messageOfThrown({ catalog: CATALOG, scopeRoots: ['meta'] })).toBe(
      'Invalid options of validateAppDocument.\n' +
        '- at "/scopeRoots": Unknown key "scopeRoots" on the options. Allowed keys: catalog, allowedWidgets, hostEvents, validators, functions, imageOrigins, requests.',
    );
  });

  it('accepts the option `scopeRoots` with the value `undefined`', () => {
    // TypeScript accepts this value for a key whose type is `never`.
    expect(issuesOf([], { scopeRoots: undefined })).toEqual([]);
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
      fault: '- at "": "requests" must be a plain object, and it is an array of 0 items.',
    },
    {
      name: 'a request that is no object',
      requests: { 'customers.get': true },
      fault:
        '- at "/customers.get": The request "customers.get" must be an object, and it is the boolean true.',
    },
    {
      name: 'a request with an unknown key',
      requests: { 'customers.get': { arg: {} } },
      fault:
        '- at "/customers.get/arg": The request "customers.get" has the unknown key "arg". Did you mean "args"?',
    },
    {
      name: 'args that are no object',
      requests: { 'customers.get': { args: ['id'] } },
      fault:
        '- at "/customers.get/args": "args" of the request "customers.get" must be a JSON Schema object, and it is an array of 1 item.',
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
      name: 'a validator type whose value is a list of rules',
      validators: { custom: ['vat'] },
      fault:
        '- at "/custom": Invalid validator type "custom": expected an object, got an array of 1 item.',
    },
    {
      name: 'a validator type with an unknown key',
      validators: { custom: { rule: ['vat'] } },
      fault:
        '- at "/custom/rule": Unknown key "rule" on a validator type. Allowed keys: rules, regularExpressions. Did you mean "rules"?',
    },
    {
      name: 'a regular expression that is no rule of the type',
      validators: { string: { rules: ['required', 'pattern'], regularExpressions: ['patern'] } },
      fault:
        '- at "/string/regularExpressions/0": Invalid rule at index 0: expected a name of the list "rules", got the string "patern". Did you mean "pattern"?',
    },
    {
      name: 'a regular expression for a type with no rules',
      validators: { string: { rules: [], regularExpressions: ['pattern'] } },
      fault:
        '- at "/string/regularExpressions/0": Invalid rule at index 0: expected a name of the list "rules", got the string "pattern".',
    },
    {
      name: 'a list of regular expressions with a value that is no text',
      validators: { string: { regularExpressions: [/a/] } },
      fault:
        '- at "/string/regularExpressions/0": Invalid rule at index 0: expected a string, got an object of the class "RegExp".',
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

  it('checks no rule of a keyword that it does not know', () => {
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

  it.each<{ schema: object; value: unknown }>([
    { schema: { type: null }, value: 1 },
    { schema: { enum: 'small' }, value: 'big' },
    { schema: { items: null }, value: [1] },
    { schema: { items: { type: 'number' }, prefixItems: null }, value: [1] },
    { schema: { properties: null }, value: { a: 1 } },
    { schema: { properties: { a: null } }, value: { a: 1 } },
    { schema: { additionalProperties: null }, value: { a: 1 } },
    { schema: { patternProperties: null }, value: { a: 1 } },
    { schema: { required: null }, value: { a: 1 } },
  ])('accepts the arg $value for the schema $schema', ({ schema, value }) => {
    expect(issuesOfArgs({ properties: { size: schema } }, { size: value })).toEqual([]);
  });

  it('checks a keyword for objects only on an object, as JSON Schema does', () => {
    const size = { properties: {}, required: ['width'], additionalProperties: false };

    expect(issuesOfArgs({ properties: { size } }, { size: 'small' })).toEqual([]);
    expect(issuesOfArgs({ properties: { size } }, { size: {} }).map((one) => one.path)).toEqual([
      '/handlers/saveCustomer/1/args/size/width',
    ]);
  });

  it('accepts a number with a fraction for the type `number`', () => {
    expect(issuesOfArgs({ properties: { price: { type: 'number' } } }, { price: 2.5 })).toEqual([]);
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

  it.each([
    { name: 'allOf', keyword: { allOf: [{ $ref: '#/$defs/paging' }] } },
    { name: 'anyOf', keyword: { anyOf: [{ required: ['page'] }, { required: ['cursor'] }] } },
    { name: 'oneOf', keyword: { oneOf: [{ properties: { page: { type: 'integer' } } }] } },
    { name: '$ref', keyword: { $ref: '#/$defs/paging' } },
    { name: '$dynamicRef', keyword: { $dynamicRef: '#paging' } },
    { name: 'if', keyword: { if: { required: ['page'] }, then: { properties: { page: {} } } } },
    { name: 'dependentSchemas', keyword: { dependentSchemas: { id: { properties: {} } } } },
    { name: 'dependencies', keyword: { dependencies: { id: { properties: {} } } } },
    { name: 'patternProperties', keyword: { patternProperties: { '^p': {} } } },
    { name: 'unevaluatedProperties', keyword: { unevaluatedProperties: { type: 'integer' } } },
  ])(
    'accepts another arg for a schema with `$name`, which can declare more args',
    ({ keyword }) => {
      const schema = { properties: { id: { type: 'string' } }, required: ['id'], ...keyword };

      expect(issuesOfArgs(schema, { id: 'a', page: 2 })).toEqual([]);
      expect(issuesOfArgs(schema, { page: 2 }).map((found) => found.code)).toEqual(['MISSING_KEY']);
    },
  );

  it.each([
    { name: '`unevaluatedProperties: false`', keyword: { unevaluatedProperties: false } },
    { name: 'an empty `patternProperties`', keyword: { patternProperties: {} } },
    { name: 'a list as `patternProperties`', keyword: { patternProperties: ['^p'] } },
    { name: 'a key `allOf` with no value', keyword: { allOf: undefined } },
  ])('refuses another arg for a schema with $name, which declares no arg', ({ keyword }) => {
    const schema = { properties: { id: { type: 'string' } }, ...keyword };

    expect(issuesOfArgs(schema, { id: 'a' })).toEqual([]);
    expect(issuesOfArgs(schema, { id: 'a', idd: 'b' }).map((found) => found.code)).toEqual([
      'UNKNOWN_KEY',
    ]);
  });

  it('checks an arg with `additionalProperties` for an empty `patternProperties`', () => {
    const schema = { patternProperties: {}, additionalProperties: { type: 'integer' } };

    expect(issuesOfArgs(schema, { page: 2 })).toEqual([]);
    expect(issuesOfArgs(schema, { page: 'a' }).map((found) => found.code)).toEqual([
      'INVALID_TYPE',
    ]);
  });

  it('refuses another arg for a schema with `allOf` and `additionalProperties: false`', () => {
    const schema = {
      properties: { id: { type: 'string' } },
      allOf: [{ properties: { page: { type: 'integer' } } }],
      additionalProperties: false,
    };

    expect(issuesOfArgs(schema, { id: 'a', page: 2 }).map((found) => found.code)).toEqual([
      'UNKNOWN_KEY',
    ]);
  });

  it.each([false, { type: 'number' }])(
    'checks no other key for a schema with `patternProperties` and `additionalProperties: %j`',
    (additionalProperties) => {
      const prices = {
        type: 'object',
        properties: { currency: { type: 'string' } },
        patternProperties: { '^note_': { type: 'string' } },
        additionalProperties,
      };

      expect(issuesOfArgs({ properties: { prices } }, { prices: { note_1: 'a' } })).toEqual([]);
      expect(issuesOfArgs(prices, { note_1: 'a' })).toEqual([]);
      expect(issuesOfArgs(prices, { currency: 1 }).map((found) => found.code)).toEqual([
        'INVALID_TYPE',
      ]);
    },
  );

  it('checks with `items` only the items after the ones of `prefixItems`', () => {
    const row = {
      type: 'array',
      prefixItems: [{ type: 'string' }, { type: 'boolean' }],
      items: { type: 'number' },
    };

    expect(issuesOfArgs({ properties: { row } }, { row: ['a', true, 1, 2] })).toEqual([]);
    expect(issuesOfArgs({ properties: { row } }, { row: ['a', true, 1, 'b'] })).toEqual([
      issue(
        'INVALID_TYPE',
        '/handlers/saveCustomer/1/args/row/3',
        'Invalid value at "/3" in arg "row" of step "request": expected a number, got the string "b".',
      ),
    ]);
  });

  it('accepts null for a schema with `nullable: true`, the form of OpenAPI 3.0', () => {
    const properties = {
      note: { type: 'string', nullable: true },
      level: { type: 'string', enum: ['low', 'high'], nullable: true },
      size: { type: 'number', nullable: false },
    };

    expect(issuesOfArgs({ properties }, { note: null, level: null })).toEqual([]);
    expect(issuesOfArgs({ properties }, { note: 3, size: null }).map((one) => one.path)).toEqual([
      '/handlers/saveCustomer/1/args/note',
      '/handlers/saveCustomer/1/args/size',
    ]);
  });

  it('accepts an arg that only the list `required` names', () => {
    const schema = { properties: { id: { type: 'string' } }, required: ['id', 'token'] };
    const closed = { ...schema, additionalProperties: false };

    expect(issuesOfArgs(schema, { id: 'a', token: 'b' })).toEqual([]);
    expect(issuesOfArgs(schema, { id: 'a', tokn: 'b' }).map((found) => found.message)).toEqual([
      'Unknown key "tokn" on the args of step "request". Allowed keys: id, token. Did you mean "token"?',
      'Missing required key "token" on the args of step "request".',
    ]);
    // No object fits this schema in JSON Schema.
    expect(issuesOfArgs(closed, { id: 'a', token: 'b' }).map((found) => found.message)).toEqual([
      'Unknown key "token" on the args of step "request". Allowed keys: id.',
    ]);
  });

  it('gives one issue for a missing arg whose name stands two times in `required`', () => {
    const schema = { properties: { id: {} }, required: ['id', 7, 'id', 'name'] };

    expect(issuesOfArgs(schema, {}).map((found) => found.path)).toEqual([
      '/handlers/saveCustomer/1/args/id',
      '/handlers/saveCustomer/1/args/name',
    ]);
  });

  it('says that an empty `enum` allows no value', () => {
    expect(issuesOfArgs({ properties: { level: { enum: [] } } }, { level: 'low' })).toEqual([
      issue(
        'INVALID_VALUE',
        '/handlers/saveCustomer/1/args/level',
        'Invalid arg "level" of step "request": expected no value, because the "enum" of its schema is empty, got the string "low".',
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
  function validateInTime(document: unknown, options?: Partial<ValidateAppDocumentOptions>) {
    const start = performance.now();
    const result = validate(document, options);
    expect(performance.now() - start).toBeLessThan(2000);
    return result;
  }

  const COUNT = 20_000;

  it('reads the keys of `app` as often for many unknown keys as for one', () => {
    const manyKeys = Array.from({ length: 1000 }, (_unused, index) => [`key${index}`, 1]);
    const app = { ...validDocument().app, ...Object.fromEntries(manyKeys) };
    const keyCount = Object.keys(app).length;
    /** Validates steps that each write to an unknown key, and counts the reads of all the keys. */
    const validateSteps = (stepCount: number) => {
      const steps = Array.from({ length: stepCount }, (_unused, index) => {
        return { effect: 'set', path: `app.unknown${index}`, value: 1 };
      });
      const document = documentWith([set('/app', app), set('/handlers/showCustomers', steps)]);
      const objectKeys = vi.spyOn(Object, 'keys');
      try {
        const { issues } = validate(document);
        const reads = objectKeys.mock.results.filter(({ value }) => value.length === keyCount);
        return { issues, readCount: reads.length };
      } finally {
        objectKeys.mockRestore();
      }
    };

    const oneStep = validateSteps(1);
    const manySteps = validateSteps(200);

    expect(oneStep.issues).toHaveLength(1);
    expect(manySteps.issues).toHaveLength(101);
    expect(manySteps.issues[0].message).toContain('"key97", and 902 more.');
    expect(oneStep.readCount).toBeGreaterThan(0);
    expect(manySteps.readCount).toBe(oneStep.readCount);
  });

  it('reads the long `pick` of a source one time for many reads of its data', () => {
    const pick = Array.from({ length: 10_000 }, (_unused, index) => `key${index}`);
    const body = Array.from({ length: 10_000 }, (_unused, index) => {
      const text = `{{ $sources.customers.data.ky${index} }}`;
      return { kind: 'display', type: 'heading', props: { text } };
    });
    const document = documentWith([
      set('/sources/customers/pick', pick),
      set('/pages/customers/body', body),
    ]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    expect(issues[0].message).toContain('"key99", and 9900 more.');
    expect(issues[100].message).toContain(`found 10000 issues`);
  });

  it('gives each step of a long handler the ids of the steps before it', () => {
    const steps = Array.from({ length: 1000 }, (_unused, index) => {
      return {
        effect: 'request',
        id: `step${index}`,
        request: 'requests.customers.count',
        // A step reads the result of the step before it, and not its own result.
        args: {
          before: index === 0 ? '' : `{{ $results.step${index - 1} }}`,
          own: `{{ $results.step${index} }}`,
        },
      };
    });
    const document = documentWith([set('/handlers/showCustomers', steps)]);

    const { issues } = validate(document);

    expect(issues).toHaveLength(101);
    expect(issues[0].message).toContain('No step before it has an id.');
    expect(issues[99].message).toContain('"step97", "step98". Did you mean "step9"?');
    expect(issues[100].message).toContain(`found 1000 issues`);
  });

  it('reads the keys of `app` as often for many expressions with an unknown key as for one', () => {
    const manyKeys = Array.from({ length: 1000 }, (_unused, index) => [`key${index}`, 1]);
    const app = { ...validDocument().app, ...Object.fromEntries(manyKeys) };
    const keyCount = Object.keys(app).length;
    /** Validates steps that each read an unknown key, and counts the reads of all the keys. */
    const validateSteps = (stepCount: number) => {
      const steps = Array.from({ length: stepCount }, (_unused, index) => {
        return { effect: 'toast', level: 'info', text: `{{ $app.unknown${index} }}` };
      });
      const document = documentWith([set('/app', app), set('/handlers/showCustomers', steps)]);
      const objectKeys = vi.spyOn(Object, 'keys');
      try {
        const { issues } = validate(document);
        const reads = objectKeys.mock.results.filter(({ value }) => value.length === keyCount);
        return { issues, readCount: reads.length };
      } finally {
        objectKeys.mockRestore();
      }
    };

    const oneStep = validateSteps(1);
    const manySteps = validateSteps(200);

    expect(oneStep.issues).toHaveLength(1);
    expect(manySteps.issues).toHaveLength(101);
    expect(manySteps.issues[0].message).toContain('"key97", and 902 more.');
    expect(oneStep.readCount).toBeGreaterThan(0);
    expect(manySteps.readCount).toBe(oneStep.readCount);
  });

  it('builds no list of ids for a read of an expression after the list of issues is full', () => {
    const handlers = Object.fromEntries(
      Array.from({ length: 200 }, (_unused, index) => [`handler${index}`, []]),
    );
    /** Validates expressions that each read an unknown handler, and counts the quoted ids. */
    const validateReads = (readCount: number) => {
      const body = Array.from({ length: readCount }, (_unused, index) => {
        const text = `{{ $handlers.handlr${index}.running }}`;
        return { kind: 'display', type: 'heading', props: { text } };
      });
      const document = documentWith([
        set('/handlers', { ...validDocument().handlers, ...handlers }),
        set('/pages/customers/body', body),
      ]);
      const stringify = vi.spyOn(JSON, 'stringify');
      try {
        const { issues } = validate(document);
        const quotedIds = stringify.mock.calls.filter(([name]) => /^handler\d/.test(String(name)));
        return { issues, quotedCount: quotedIds.length };
      } finally {
        stringify.mockRestore();
      }
    };

    const fullList = validateReads(101);
    const manyReads = validateReads(1000);

    expect(fullList.issues[99].message).toContain('and 105 more.');
    expect(fullList.quotedCount).toBeGreaterThan(9000);
    expect(manyReads.issues).toHaveLength(101);
    expect(manyReads.issues[100].message).toContain('found 1000 issues');
    expect(manyReads.quotedCount).toBe(fullList.quotedCount);
  });

  it('checks the value of a step `formProp` one time for each widget type of its pages', () => {
    const KEY_COUNT = 1000;
    const value = Object.fromEntries(
      Array.from({ length: KEY_COUNT }, (_unused, index) => [`key${index}`, 1]),
    );
    /** Validates one step for the pages, and counts how often the rules read the keys. */
    const readCountOf = (pageCount: number, typeCount: number) => {
      const shape = { type: 'object', additionalProperties: { type: 'number' } };
      const types = Array.from({ length: typeCount }, (_unused, index) => {
        return [`chart${index}`, { kind: 'display', events: [], props: { data: shape } }];
      });
      const button = { kind: 'action', type: 'button', on: { click: 'handlers.change' } };
      const pages = Object.fromEntries(
        Array.from({ length: pageCount }, (_unused, index) => {
          const target = { kind: 'display', type: `chart${index % typeCount}`, uid: 'target' };
          return [`page${index}`, { path: `/page${index}`, body: [button, target] }];
        }),
      );
      const document = documentWith([
        set('/handlers/change', [{ effect: 'formProp', uid: 'target', prop: 'data', value }]),
        set('/pages', { ...validDocument().pages, ...pages }),
      ]);
      const catalog = { ...CATALOG, ...Object.fromEntries(types) } as AppCatalog;
      const objectKeys = vi.spyOn(Object, 'keys');
      try {
        const { issues } = validate(document, { catalog });
        const reads = objectKeys.mock.results.filter(({ value: keys }) => {
          return keys.length === KEY_COUNT;
        });
        return issues.length === 0 ? reads.length : undefined;
      } finally {
        objectKeys.mockRestore();
      }
    };

    const onePage = readCountOf(1, 1);
    const manyPages = readCountOf(100, 1);
    const manyTypes = readCountOf(100, 50);

    expect(onePage).toBeGreaterThan(0);
    expect(manyPages).toBe(onePage);
    // Each other type has its own shape. The search for a `{{ }}` in the value runs one time.
    expect(manyTypes).toBe(Number(onePage) + 49);
  });

  it('does not read a long key again for each text of a step below it', () => {
    const longKey = 'a'.repeat(900_000);
    const textCount = 90_000;
    const texts = Array.from({ length: textCount }, () => '{{ 1 }}');
    const changes = [set('/handlers/closeDialog/0/result', { [longKey]: texts })];

    expect(validateInTime(documentWith(changes)).issues).toEqual([]);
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

  it('counts the missing params of many steps with no work for each param', () => {
    const names = Array.from({ length: COUNT }, (_unused, index) => `p${index}`);
    const path = `/${names.map((name) => `:${name}`).join('/')}`;
    const steps = Array.from({ length: COUNT }, () => {
      return { effect: 'navigate', page: 'pages.wide', params: { p0: 1, other: 1 } };
    });
    const document = documentWith([
      set('/pages/wide', { path, body: [] }),
      set('/handlers/showCustomers', steps),
    ]);

    const { issues } = validateInTime(document);

    expect(issues).toHaveLength(101);
    // Each step has one unknown param, and it lacks every param of the path except one.
    expect(issues[100].message).toContain(`found ${COUNT * COUNT} issues`);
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

  it('reads a long `enum` of the host one time for all the values', () => {
    const allowedValues = Array.from({ length: COUNT }, (_unused, index) => `country${index}`);
    const args = {
      properties: { countries: { type: 'array', items: { enum: allowedValues } } },
    };
    const step = {
      effect: 'request',
      request: 'requests.customers.find',
      args: { countries: [...allowedValues, 'country'] },
    };
    const document = documentWith([set('/handlers/showCustomers', [step])]);

    const { issues } = validateInTime(document, {
      requests: { ...OPTIONS.requests, 'customers.find': { args } },
    });

    expect(issues.map((found) => found.path)).toEqual([
      `/handlers/showCustomers/0/args/countries/${COUNT}`,
    ]);
    expect(issues[0].message).toContain('"country19", and 19980 more, got the string "country".');
  });

  it('counts the missing keys of many objects with no work for each key of `required`', () => {
    const names = Array.from({ length: COUNT }, (_unused, index) => `name${index}`);
    const args = {
      properties: { rows: { type: 'array', items: { type: 'object', required: names } } },
    };
    const rows = Array.from({ length: COUNT }, () => ({ name0: 1 }));
    const steps = [{ effect: 'request', request: 'requests.customers.find', args: { rows } }];
    const document = documentWith([set('/handlers/showCustomers', steps)]);

    const { issues } = validateInTime(document, {
      requests: { ...OPTIONS.requests, 'customers.find': { args } },
    });

    expect(issues).toHaveLength(101);
    expect(issues[100].message).toContain(`found ${COUNT * (COUNT - 1)} issues`);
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
