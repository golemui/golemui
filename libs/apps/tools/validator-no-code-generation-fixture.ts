/**
 * Checks two page bodies and two app documents with the exports of `@golemui/apps/validator`,
 * and prints the inputs and the results as JSON. `validate/no-code-generation.spec.ts` runs it
 * in a child process with `--disallow-code-generation-from-strings`. With that V8 setting,
 * `eval` and `new Function` throw an EvalError, as in a runtime that forbids them. The inputs
 * hold expressions, so the run also proves that the check of an expression generates no code.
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
    defaultValue: { $ref: '#/$defs/time' },
  },
  repeater: {
    kind: 'input',
    events: ['change'],
    props: { template: { type: 'object' } },
    required: ['template'],
  },
  grid: { kind: 'layout', events: [], props: {} },
  split: { kind: 'layout', events: [], minChildren: 2, maxChildren: 2 },
  photo: { kind: 'display', events: [], props: { src: { type: 'string', format: 'image-url' } } },
};

/**
 * A repeater whose row has one input. The rule of that input runs the code for the index of a row,
 * and the param of its label runs the code for a param of a translation.
 */
function breaksRepeater(rule: string, count: string) {
  return {
    kind: 'input',
    type: 'repeater',
    path: 'breaks',
    props: {
      template: {
        kind: 'layout',
        type: 'grid',
        children: [
          {
            kind: 'input',
            type: 'timeinput',
            path: 'breaks.items.start',
            label: { key: 'slots.break', params: { count } },
            include: { when: rule },
          },
        ],
      },
    },
  };
}

// A form writes the index of the row in the place of each `items`. Then this rule has more parts
// than a form accepts.
const RULE_TOO_LARGE_IN_A_ROW = Array.from(
  { length: 11 },
  (_item, index) => `$form.breaks.items.f${index}===1`,
).join('||');

const validPageBody = {
  states: { compact: "$form.size === 'small'" },
  body: [
    {
      kind: 'input',
      type: 'timeinput',
      path: 'start',
      label: 'Start on {{ $form.days.map((day) => day.name).join(", ") }}',
      props: {
        min: '08:00',
        size: 'small',
        'size.compact': 'medium',
        step: 'auto',
        presets: [{ label: 'Morning', time: '09:30' }],
      },
    },
    breaksRepeater("$form.breaks.items.start !== ''", '$form.breaks.length'),
  ],
};

const wrongPageBody = {
  states: { late: 'hour > 20' },
  body: [
    {
      kind: 'input',
      type: 'timeinput',
      path: 'start',
      label: 'Start on {{ $form.day. }}',
      props: {
        min: '8 am',
        size: 'huge',
        step: 0,
        presets: [{ label: 'Morning', time: '9:30' }],
      },
    },
    breaksRepeater(RULE_TOO_LARGE_IN_A_ROW, '$form.breaks.'),
  ],
};

const pageBodies = [validPageBody, wrongPageBody];

// The documents run the rules of a page path, of the args of a request, of the references, of the
// expressions, of a first value, of the number of children and of the address of an image.
const documentOptions: ValidateAppDocumentOptions = {
  catalog,
  validators: { time: { rules: ['after'] } },
  functions: { today: {} },
  imageOrigins: ['https://cdn.example.com'],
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
        args: { start: '{{ $event.data.start }}', seats: 2, room: 'north' },
      },
      { effect: 'set', path: 'app.lastBooked', value: '{{ $results.booked.id }}' },
      { effect: 'navigate', page: 'pages.slot', params: { id: '{{ $results.booked.id }}' } },
    ],
  },
  pages: {
    slots: {
      path: '/slots',
      title: 'Slots of {{ $fn.today() }}',
      on: { submit: 'handlers.book' },
      body: [
        {
          kind: 'input',
          type: 'timeinput',
          path: 'start',
          defaultValue: '09:30',
          validator: { type: 'time', after: '08:00' },
        },
        {
          kind: 'layout',
          type: 'split',
          uid: 'photos',
          children: [
            { kind: 'display', type: 'photo', uid: 'room', props: { src: '/room.png' } },
            {
              kind: 'display',
              type: 'photo',
              uid: 'map',
              props: { src: 'https://cdn.example.com/{{ $form.start }}.png' },
            },
          ],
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
      { effect: 'set', path: 'app.lastBook', value: '{{ $form.start }}' },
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
          defaultValue: '9 am',
          validator: { type: 'time', before: '08:00' },
        },
        {
          kind: 'layout',
          type: 'split',
          uid: 'photos',
          children: [
            {
              kind: 'display',
              type: 'photo',
              uid: 'map',
              props: { src: 'https://a.example.com/{{ $form.start }}.png' },
            },
          ],
        },
      ],
    },
    slot: { path: '/slots/:id', body: [] },
    otherSlot: { path: '/slots/:key', body: [] },
    week: { path: '/week of slots', title: 'Week {{ $fn.week() }}', body: [] },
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
