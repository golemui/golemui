import type { AppCatalog } from '../catalog/app-catalog.js';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';

/** A value that a spec changes freely. It has no type of the format. */
export type Json = any;

const CATALOG: AppCatalog = {
  textinput: {
    kind: 'input',
    events: ['load', 'change'],
    props: { hint: { type: 'string' }, size: { enum: ['small', 'large'] } },
  },
  repeater: {
    kind: 'input',
    events: ['change'],
    props: { template: { type: 'object' } },
    required: ['template'],
  },
  button: { kind: 'action', events: ['load', 'click'], props: { variant: { type: 'string' } } },
  heading: { kind: 'display', events: [], props: { text: { type: 'string' } } },
  photo: { kind: 'display', events: [], props: { src: { type: 'string', format: 'image-url' } } },
  grid: { kind: 'layout', events: [], props: { gap: { type: 'number' } } },
  split: { kind: 'layout', events: [], minChildren: 2, maxChildren: 2 },
};

/** The options of a host that lists everything it has. */
export const OPTIONS: ValidateAppDocumentOptions = {
  catalog: CATALOG,
  hostEvents: { exportStarted: { events: ['click'] } },
  validators: { string: { rules: ['required'] } },
  functions: { today: {} },
  imageOrigins: ['https://cdn.example.com'],
  requests: {
    'customers.list': {},
    'customers.get': {
      args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    },
    'customers.update': {},
  },
};

/**
 * Builds a document that every rule allows.
 *
 * @returns New objects for each call.
 */
export function newDocument(): Json {
  return {
    $schema: 'https://example.com/app.schema.json',
    formatVersion: 1,
    start: 'pages.customers',
    app: { filter: 'all', recent: ['a', 'b', 'c'], view: { size: 'small', columns: [1, 2] } },
    sources: {
      customers: { request: 'requests.customers.list', auto: true },
      customer: { request: 'requests.customers.get', args: { id: '{{ $route.params.id }}' } },
    },
    handlers: {
      save: [
        { effect: 'request', id: 'saved', request: 'requests.customers.update' },
        { effect: 'toast', level: 'success', text: 'Saved' },
      ],
      close: [{ effect: 'closeDialog' }],
    },
    pages: {
      customers: {
        path: '/customers',
        title: 'Customers',
        uses: ['sources.customers'],
        data: { search: '{{ $app.filter }}' },
        body: [
          { kind: 'display', type: 'heading', uid: 'title', props: { text: 'Customers' } },
          { kind: 'input', type: 'textinput', path: 'search', label: 'Search' },
        ],
      },
      customer: {
        path: '/customers/:id',
        title: 'Customer',
        uses: ['sources.customer'],
        on: { submit: 'handlers.save' },
        body: [
          { kind: 'input', type: 'textinput', path: 'name', props: { hint: 'Full name' } },
          {
            kind: 'layout',
            type: 'grid',
            uid: 'buttons',
            children: [
              { kind: 'display', type: 'heading', props: { text: 'No name' } },
              { kind: 'action', type: 'button', uid: 'save', actionType: 'submit', label: 'Save' },
            ],
          },
          {
            kind: 'input',
            type: 'repeater',
            path: 'phones',
            props: {
              template: {
                kind: 'layout',
                type: 'grid',
                uid: 'phoneRow',
                children: [{ kind: 'input', type: 'textinput', path: 'phones.items.number' }],
              },
            },
          },
        ],
      },
    },
    dialogs: {
      confirm: {
        title: 'Sure?',
        body: [
          {
            kind: 'layout',
            type: 'split',
            uid: 'answers',
            children: [
              {
                kind: 'action',
                type: 'button',
                uid: 'yes',
                label: 'Yes',
                on: { click: 'handlers.close' },
              },
              {
                kind: 'action',
                type: 'button',
                uid: 'no',
                label: 'No',
                on: { click: 'handlers.close' },
              },
            ],
          },
        ],
      },
    },
  };
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

/**
 * Freezes a value at every level, also a value that contains itself.
 *
 * @param value - Any value.
 * @returns The same value.
 */
export function deepFreeze<Value>(value: Value): Value {
  const waiting: unknown[] = [value];
  while (waiting.length > 0) {
    const next = waiting.pop();
    if (isObject(next) && !Object.isFrozen(next)) {
      Object.freeze(next);
      Object.values(next).forEach((child) => waiting.push(child));
    }
  }
  return value;
}

/**
 * Reads the value at a JSON Pointer.
 *
 * @param document - The value to read in.
 * @param pointer - A pointer with no escape.
 * @returns `undefined` when the pointer names nothing.
 */
export function valueAtPointer(document: Json, pointer: string): Json {
  return pointer
    .split('/')
    .slice(1)
    .reduce((value, key) => value?.[key], document);
}

/** One place of a value. */
export type PlaceOfValue = { pointer: string; value: Json };

/**
 * Lists each place of a JSON value, a value before the values inside it.
 *
 * @param value - The value.
 * @param pointer - The JSON Pointer of the value.
 * @returns The pointer and the value of each place.
 */
export function placesOf(value: Json, pointer = ''): PlaceOfValue[] {
  const inside = isObject(value)
    ? Object.entries(value).flatMap(([key, child]) =>
        placesOf(child, `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`),
      )
    : [];
  return [{ pointer, value }, ...inside];
}
