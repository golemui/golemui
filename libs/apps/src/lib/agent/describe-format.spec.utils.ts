import type { AppCatalog, AppCatalogEntry, AppPropShape } from '../catalog/app-catalog.js';
import type { AppDocument } from '../format/app-document.js';
import type { AppFormatTexts } from './format-texts.js';

const TEXT: AppPropShape = { type: 'string' };
/** A text or its translation. Widget sets write this shape for each text of a user. */
export const LABEL: AppPropShape = {
  anyOf: [
    TEXT,
    {
      type: 'object',
      properties: { key: TEXT, default: TEXT, params: { type: 'object' } },
      required: ['key'],
      additionalProperties: false,
    },
  ],
};
const INPUT = { kind: 'input', events: ['load', 'change', 'blur'] } as const;

/** The props of a calendar with more than 100 characters, so another type can name them. */
const CALENDAR_PROPS: AppCatalogEntry['props'] = {
  hint: LABEL,
  weekdayFormat: { enum: ['short', 'long', 'narrow'] },
  monthFormat: { enum: ['numeric', 'long', 'short'] },
  minDate: TEXT,
  maxDate: TEXT,
  nextIcon: TEXT,
};

/** A small widget set with each form of an entry. The names are the ones of no widget package. */
export const WIDGET_SET: AppCatalog = {
  line: { ...INPUT, props: { hint: LABEL, icon: TEXT }, defaultValue: TEXT },
  secretCode: { ...INPUT, props: {}, defaultValue: TEXT, sensitive: true },
  search: { ...INPUT, events: ['change', 'filter', 'blur'], defaultValue: TEXT },
  month: { ...INPUT, props: CALENDAR_PROPS, defaultValue: TEXT },
  monthRange: {
    ...INPUT,
    props: { ...CALENDAR_PROPS, separator: LABEL, startIcon: TEXT, endIcon: TEXT },
    defaultValue: { type: 'object', properties: { start: TEXT, end: TEXT }, required: ['start'] },
  },
  meeting: { ...INPUT, props: { ...CALENDAR_PROPS }, dateTime: 'value' },
  repeater: {
    ...INPUT,
    props: { template: { type: 'object' } },
    required: ['template'],
    defaultValue: { type: 'array', items: { type: 'object' } },
  },
  press: { kind: 'action', events: ['load', 'click'], props: { tone: { enum: ['calm', 'loud'] } } },
  grid2: {
    kind: 'display',
    events: ['click'],
    props: {
      title: LABEL,
      columns: {
        type: 'array',
        items: {
          type: 'object',
          properties: { key: { type: 'string', minLength: 1 }, label: LABEL },
          required: ['key'],
        },
        minItems: 1,
      },
      rows: {
        type: 'array',
        items: { type: 'object', additionalProperties: { type: ['string', 'number', 'null'] } },
      },
    },
    required: ['title', 'columns'],
  },
  words: { kind: 'display', events: [], props: { text: LABEL, level: { type: 'integer' } } },
  tree: {
    kind: 'display',
    events: [],
    props: { root: { $ref: '#/$defs/node' } },
    $defs: {
      node: {
        type: 'object',
        properties: { name: TEXT, nodes: { type: 'array', items: { $ref: '#/$defs/node' } } },
        required: ['name'],
      },
    },
  },
  numbers: {
    kind: 'display',
    events: [],
    props: {
      columns: { anyOf: [{ type: 'integer', minimum: 1, maximum: 12 }, { const: 'auto' }] },
      step: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 10 },
      least: { type: 'number', minimum: 2 },
      most: { type: 'number', maximum: 5 },
      code: { type: 'string', minLength: 4, maxLength: 4 },
      pair: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 3 },
      free: {},
      list: { type: 'array' },
      'a b': { type: 'boolean' },
      off: { const: false },
    },
  },
  box: {
    kind: 'layout',
    events: [],
    props: { title: LABEL, subtitle: LABEL },
    dependentRequired: { subtitle: ['title'] },
    maxChildren: 3,
  },
  twoSides: { kind: 'layout', events: ['change'], minChildren: 2, maxChildren: 2 },
  stack: { kind: 'layout', events: [] },
};

/** A small app that uses each part of a document. */
export const EXAMPLE_APP: AppDocument = {
  formatVersion: 1,
  start: 'pages.orders',
  app: { status: 'open' },
  sources: {
    orders: {
      request: 'requests.orders.list',
      auto: true,
      args: { status: '{{ $app.status }}' },
    },
  },
  handlers: {
    filter: [{ effect: 'set', path: 'app.status', value: '{{ $event.data.status }}' }],
    open: [{ effect: 'openDialog', dialog: 'dialogs.about' }],
  },
  pages: {
    orders: {
      path: '/orders',
      uses: ['sources.orders'],
      body: [
        {
          kind: 'input',
          type: 'line',
          path: 'status',
          label: 'Status',
          on: { change: 'handlers.filter' },
        },
        {
          kind: 'layout',
          type: 'stack',
          uid: 'content',
          children: [
            {
              kind: 'display',
              type: 'grid2',
              uid: 'orders',
              props: {
                title: 'Orders',
                columns: [{ key: 'id', label: 'Number' }],
                rows: '{{ $sources.orders.data ?? [] }}',
              },
            },
          ],
        },
        {
          kind: 'action',
          type: 'press',
          uid: 'about',
          label: 'About',
          on: { click: 'handlers.open' },
        },
      ],
    },
  },
  dialogs: {
    about: {
      body: [{ kind: 'display', type: 'words', uid: 'text', props: { text: 'About the orders' } }],
    },
  },
};

/** The texts of the small widget set. */
export const TEXTS: AppFormatTexts = {
  widgets: {
    month: { description: 'One date in months.', minorProps: ['nextIcon'] },
    monthRange: { minorProps: ['nextIcon', 'startIcon', 'endIcon'] },
    grid2: {
      description: 'Records, one in each row.',
      events: { click: '`$event.detail.row` is the data of the row.' },
    },
    repeater: {
      example: {
        kind: 'input',
        type: 'repeater',
        path: 'lines',
        props: { template: { kind: 'layout', type: 'stack', uid: 'row', children: [] } },
      },
    },
  },
  validators: { string: 'For a text. Rules: `required`, `minLength`.' },
  exampleApp: EXAMPLE_APP,
  examplePage: {
    states: { long: "$form.note === 'x'" },
    body: [{ kind: 'input', type: 'line', path: 'note', label: 'Note' }],
  },
};

/** The options with the small widget set and its texts. */
export const FORMAT_OPTIONS = { catalog: WIDGET_SET, texts: TEXTS };

/**
 * Gives one part of a format text.
 *
 * @param text - The complete text.
 * @param title - The title of the part.
 * @returns The lines after the title. The list is empty for a text with no such part.
 */
export function partOf(text: string, title: string): string[] {
  const part = text.split('\n\n').find((candidate) => candidate.startsWith(`## ${title}\n`));
  return part?.split('\n').slice(1) ?? [];
}
