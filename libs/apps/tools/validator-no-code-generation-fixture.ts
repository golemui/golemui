/**
 * Checks two page bodies and two app documents with the exports of `@golemui/apps/validator`,
 * and prints the inputs and the results as JSON. `validate/no-code-generation.spec.ts` runs it
 * in a child process with `--disallow-code-generation-from-strings`. With that V8 setting,
 * `eval` and `new Function` throw an EvalError, as in a runtime that forbids them.
 */
import type { AppCatalog } from '../src/index';
import type { ValidateAppDocumentOptions } from '../src/validator';
import { validateAppDocument, validatePageBody } from '../src/validator';

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

// The shapes have a `pattern`, a `$ref` to a named shape, an `anyOf` and an `enum`, so the two
// page bodies run the code for each of these keywords.
const catalog: AppCatalog = {
  timeinput: {
    kind: 'input',
    events: ['load', 'change'],
    props: {
      min: { type: 'string', pattern: '^\\d{2}:\\d{2}$' },
      size: { enum: ['small', 'medium', 'large'] },
      step: { anyOf: [{ type: 'integer', minimum: 1 }, { const: 'auto' }] },
      presets: { type: 'array', items: { $ref: '#/$defs/preset' } },
    },
    $defs: {
      preset: {
        type: 'object',
        properties: { label: { type: 'string' }, time: { $ref: '#/$defs/time' } },
        required: ['label', 'time'],
        additionalProperties: false,
      },
      time: { type: 'string', pattern: '^\\d{2}:\\d{2}$' },
    },
  },
};

const validPageBody = {
  states: { compact: "$form.size === 'small'" },
  body: [
    {
      kind: 'input',
      type: 'timeinput',
      path: 'start',
      props: {
        min: '08:00',
        size: 'small',
        'size.compact': 'medium',
        step: 'auto',
        presets: [{ label: 'Morning', time: '09:30' }],
      },
    },
  ],
};

const wrongPageBody = {
  body: [
    {
      kind: 'input',
      type: 'timeinput',
      path: 'start',
      props: {
        min: '8 am',
        size: 'huge',
        step: 0,
        presets: [{ label: 'Morning', time: '9:30' }],
      },
    },
  ],
};

const pageBodies = [validPageBody, wrongPageBody];

// The documents run the rules of a page path, of the args of a request and of the references.
const documentOptions: ValidateAppDocumentOptions = {
  catalog,
  validators: { time: { rules: ['after'] } },
  requests: {
    'slots.book': {
      args: {
        type: 'object',
        properties: {
          start: { type: 'string' },
          seats: { type: 'integer' },
          room: { enum: ['north', 'south'] },
        },
        required: ['start'],
      },
    },
  },
};

const validDocument = {
  formatVersion: 1,
  start: 'pages.slots',
  app: { lastBooked: null },
  handlers: {
    book: [
      {
        effect: 'request',
        id: 'booked',
        request: 'requests.slots.book',
        args: { start: '{{ $form.start }}', seats: 2, room: 'north' },
      },
      { effect: 'set', path: 'app.lastBooked', value: '{{ $results.booked.id }}' },
      { effect: 'navigate', page: 'pages.slot', params: { id: '{{ $results.booked.id }}' } },
    ],
  },
  pages: {
    slots: {
      path: '/slots',
      on: { submit: 'handlers.book' },
      body: [
        {
          kind: 'input',
          type: 'timeinput',
          path: 'start',
          validator: { type: 'time', after: '08:00' },
        },
      ],
    },
    slot: { path: '/slots/:id', body: [] },
  },
};

const wrongDocument = {
  formatVersion: 1,
  start: 'pages.slots',
  app: { lastBooked: null },
  handlers: {
    book: [
      {
        effect: 'request',
        request: 'requests.slots.book',
        args: { seats: 'two', room: 'west' },
      },
      { effect: 'set', path: 'app.lastBook', value: 1 },
      { effect: 'navigate', page: 'pages.slot' },
    ],
  },
  pages: {
    slots: {
      path: '/slots',
      on: { submit: 'handlers.book' },
      body: [
        {
          kind: 'input',
          type: 'timeinput',
          path: 'start',
          validator: { type: 'time', before: '08:00' },
        },
      ],
    },
    slot: { path: '/slots/:id', body: [] },
    otherSlot: { path: '/slots/:key', body: [] },
    week: { path: '/week of slots', body: [] },
  },
};

const documents = [validDocument, wrongDocument];

console.log(
  JSON.stringify({
    codeGenerationBlocked: isCodeGenerationBlocked(),
    catalog,
    pageBodies,
    results: pageBodies.map((pageBody) => validatePageBody(pageBody, { catalog })),
    documentOptions,
    documents,
    documentResults: documents.map((document) => validateAppDocument(document, documentOptions)),
  }),
);
