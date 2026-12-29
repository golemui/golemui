import { describe, expect, it, vi } from 'vitest';
import type { AppDocument } from '../format/app-document.js';
import { applyOperations } from '../operations/apply-operations.js';
import { validateAppDocument } from '../validate/validate-app-document.js';
import type { AppRequest } from './app-request.js';
import { createAppRuntime } from './create-app-runtime.js';
import { refusal, runApp, type TestApp } from './testing/run-app.js';
import { CATALOG } from './testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from './testing/widgets.js';

const TEXT = { type: 'string' };
const NUMBER = { type: 'number' };
const objectOf = (properties: Json, more: Json = {}): Json => ({
  type: 'object',
  properties,
  ...more,
});
const listOf = (items: Json): Json => ({ type: 'array', items });

const CUSTOMER = objectOf({
  id: TEXT,
  company: TEXT,
  city: { type: ['string', 'null'] },
  tags: listOf(TEXT),
  orders: listOf(objectOf({ number: TEXT, total: NUMBER })),
});
const ADA = {
  id: 'c1',
  company: 'Ada Ltd',
  city: null,
  tags: ['new', 'vip'],
  orders: [
    { number: 'A-1', total: 10 },
    { number: 'A-2', total: 32 },
  ],
};
const BOB = { id: 'c2', company: 'Bob Inc', city: 'Bilbao', tags: [], orders: [] };

/** An app whose expressions read answers in a form that an author writes only at times. */
type RightApp = {
  name: string;
  /** The declared and the real answer of each request. A source uses each one with no `step`. */
  requests: { [id: string]: { result: Json; answer: Json; step?: boolean } };
  /** The `pick` of each source. */
  pick?: { [sourceId: string]: string[] };
  app?: Json;
  /** The expressions of the texts of the page, each with the value that the app shows. */
  texts?: { [expression: string]: Json };
  page?: Json;
  dialogs?: Json;
  body?: Json[];
  /** The steps of the handler `go`, which a click on the button starts. */
  steps?: Json[];
  /** Does what the user does, and says what the app shows then. */
  use?: (app: TestApp) => Promise<void>;
};

async function clickGo(app: TestApp): Promise<void> {
  app.page.send('go', 'click');
  await app.runtime.idle();
}

const toastsOf = (app: TestApp) => app.toasts.map((toast) => toast.text);
const toast = (expression: string, more: Json = {}): Json => ({
  effect: 'toast',
  level: 'info',
  text: `{{ ${expression} }}`,
  ...more,
});

const RIGHT_APPS: RightApp[] = [
  {
    name: 'optional reads with a fallback',
    requests: { one: { result: CUSTOMER, answer: ADA } },
    texts: {
      "$sources.one?.data?.city ?? 'No city'": 'No city',
      '$sources.one?.data?.orders?.[1]?.number': 'A-2',
      "($sources.one.data?.company || 'No name').toUpperCase()": 'ADA LTD',
      "$sources.one.data?.city?.length ?? 'none'": 'none',
    },
  },
  {
    name: 'the methods of a list',
    requests: { list: { result: listOf(CUSTOMER), answer: [ADA, BOB] } },
    texts: {
      "$sources.list.data.map(c => c.company).join(', ')": 'Ada Ltd, Bob Inc',
      "$sources.list.data.find(c => c.id === 'c2').company": 'Bob Inc',
      '$sources.list.data.filter(c => c.orders.length > 0).length': 1,
      '$sources.list.data.some(c => c.city === null)': true,
      '$sources.list.data.at(-1).company': 'Bob Inc',
      '$sources.list.data.slice(0, 1)[0].company': 'Ada Ltd',
      '$sources.list.data[0].orders.reduce((sum, order) => sum + order.total, 0).toFixed(2)':
        '42.00',
    },
  },
  {
    name: 'a choice between two sources with other answers',
    requests: {
      one: { result: CUSTOMER, answer: ADA },
      firm: { result: objectOf({ name: TEXT }), answer: { name: 'Firm' } },
    },
    app: { firm: true },
    texts: {
      '$app.firm ? $sources.firm.data.name : $sources.one.data.company': 'Firm',
      '($app.firm ? $sources.firm : $sources.one).data.name': 'Firm',
      '($sources.one.data.city ?? $sources.firm.data).name': 'Firm',
    },
  },
  {
    name: 'a row of a repeater beside an answer',
    requests: { units: { result: objectOf({ unit: TEXT }), answer: { unit: 'kg' } } },
    page: { data: { lines: [{ amount: 3 }, { amount: 5 }] } },
    body: [
      repeater('lines', [
        text('line', "{{ $item.amount + ' ' + $sources.units.data.unit + ' ' + $index }}"),
      ]),
    ],
    async use({ page }) {
      expect(page.widget('line[0]').props.value).toBe('3 kg 0');
      expect(page.widget('line[1]').props.value).toBe('5 kg 1');
    },
  },
  {
    name: 'a read of the detail of an event and an answer with a computed key',
    requests: {
      labels: { result: objectOf({ open: TEXT, closed: TEXT }), answer: { open: 'Is open' } },
    },
    body: [{ kind: 'display', type: 'table', uid: 'rows', on: { click: 'handlers.go' } }],
    steps: [toast('$sources.labels.data[$event.detail.row.status] + $event.detail.row.anything')],
    async use(app) {
      app.page.send('rows', 'click', { row: { status: 'open', anything: '!' } });
      await app.runtime.idle();
      expect(toastsOf(app)).toEqual(['Is open!']);
    },
  },
  {
    name: 'an answer that a step copied into the form',
    requests: { one: { result: CUSTOMER, answer: ADA, step: true } },
    body: [input('customer', { type: 'dropdown' }), text('copy', '{{ $form.customer.anything }}')],
    steps: [
      { effect: 'request', id: 'found', request: 'requests.one' },
      {
        effect: 'formData',
        path: 'customer',
        value: { company: '{{ $results.found.company }}', anything: '{{ $results.found.id }}' },
      },
    ],
    async use(app) {
      await clickGo(app);
      expect(app.page.widget('copy').props.value).toBe('c1');
    },
  },
  {
    name: 'an answer that is a list of texts',
    requests: { tags: { result: listOf(TEXT), answer: ['a', 'b'] } },
    texts: {
      '$sources.tags.data[1].toUpperCase()': 'B',
      "$sources.tags.data['0'].length": 1,
      "$sources.tags.data.includes('b') ? 'yes' : 'no'": 'yes',
      '$sources.tags.data.length': 2,
    },
  },
  {
    name: 'an answer that is one text, one number or one boolean',
    requests: {
      name: { result: TEXT, answer: 'ada' },
      total: { result: NUMBER, answer: 1.5 },
      open: { result: { type: 'boolean' }, answer: true },
    },
    texts: {
      '$sources.name.data.toUpperCase() + $sources.name.data[0]': 'ADAa',
      '$sources.total.data.toFixed(2)': '1.50',
      "$sources.open.data ? 'open' : 'closed'": 'open',
    },
  },
  {
    name: 'an answer with one of two forms',
    requests: {
      any: {
        result: { anyOf: [CUSTOMER, objectOf({ person: TEXT })] },
        answer: { person: 'Grace' },
      },
      one: {
        result: objectOf({
          owner: { oneOf: [objectOf({ firm: TEXT }), objectOf({ name: TEXT })] },
        }),
        answer: { owner: { name: 'Bob' } },
      },
    },
    texts: {
      '$sources.any.data.person ?? $sources.any.data.company': 'Grace',
      '$sources.one.data.owner.firm ?? $sources.one.data.owner.name': 'Bob',
    },
  },
  {
    name: 'an answer that can be null, in each form of a tool',
    requests: {
      both: {
        result: objectOf({
          one: { anyOf: [objectOf({ name: TEXT }), { type: 'null' }] },
          two: { oneOf: [{ type: 'null' }, objectOf({ name: TEXT })], title: 'Two' },
          three: { ...objectOf({ name: TEXT }), nullable: true },
        }),
        answer: { one: { name: 'x' }, two: null, three: { name: 'z' } },
      },
    },
    texts: {
      '$sources.both.data.one.name': 'x',
      "$sources.both.data.two?.name ?? 'none'": 'none',
      '$sources.both.data.three.name': 'z',
    },
  },
  {
    name: 'an answer with a reference to another schema',
    requests: {
      tree: {
        result: {
          ...objectOf({ root: { $ref: '#/$defs/node' }, title: TEXT }),
          $defs: { node: objectOf({ name: TEXT, child: { $ref: '#/$defs/node' } }) },
        },
        answer: { root: { name: 'a', child: { name: 'b' } }, title: 'Tree' },
      },
      all: { result: { $ref: '#/$defs/x' }, answer: { x: 1 } },
    },
    texts: {
      "$sources.tree.data.root.child.name + ' ' + $sources.tree.data.title": 'b Tree',
      '$sources.all.data.x': 1,
    },
  },
  {
    name: 'an answer with an empty schema and with open objects',
    requests: {
      empty: { result: {}, answer: { a: { b: 7 } } },
      open: {
        result: objectOf({ id: TEXT, extra: { type: 'object' } }, { additionalProperties: true }),
        answer: { id: '1', more: 'more', extra: { deep: { er: 'x' } } },
      },
    },
    texts: {
      '$sources.empty.data.a.b': 7,
      '$sources.open.data.more + $sources.open.data.extra.deep.er': 'morex',
    },
  },
  {
    name: 'an answer whose keys are ids',
    requests: {
      prices: {
        result: { type: 'object', additionalProperties: objectOf({ net: NUMBER }) },
        answer: { eur: { net: 3 }, 'us-dollar': { net: 4 }, 7: { net: 5 } },
      },
      grades: {
        result: { type: 'object', patternProperties: { '^g': TEXT }, additionalProperties: false },
        answer: { g1: 'A' },
      },
    },
    app: { currency: 'eur' },
    texts: {
      "$sources.prices.data['us-dollar'].net": 4,
      '$sources.prices.data[$app.currency].net': 3,
      '$sources.prices.data[7].net': 5,
      '$sources.grades.data.g1': 'A',
    },
  },
  {
    name: 'keys with the names of keywords, of methods and of numbers',
    requests: {
      odd: {
        result: objectOf({
          type: TEXT,
          properties: objectOf({ items: TEXT }),
          length: NUMBER,
          map: TEXT,
          0: TEXT,
          'first-name': TEXT,
          'a.b': TEXT,
        }),
        answer: {
          type: 't',
          properties: { items: 'i' },
          length: 9,
          map: 'm',
          0: 'zero',
          'first-name': 'Ada',
          'a.b': 'dot',
        },
      },
    },
    texts: {
      '$sources.odd.data.type + $sources.odd.data.properties.items': 'ti',
      '$sources.odd.data.length': 9,
      '$sources.odd.data.map': 'm',
      '$sources.odd.data[0]': 'zero',
      "$sources.odd.data['first-name'] + $sources.odd.data['a.b']": 'Adadot',
    },
  },
  {
    name: 'an answer with keywords of a newer JSON Schema',
    requests: {
      pair: {
        result: { type: 'array', prefixItems: [TEXT, objectOf({ name: TEXT })], items: false },
        answer: ['a', { name: 'Pair' }],
      },
      old: { result: { type: 'array', items: [TEXT, NUMBER] }, answer: ['a', 1] },
      more: {
        result: {
          ...objectOf({ kind: TEXT }),
          dependentSchemas: { kind: objectOf({ vat: TEXT }) },
          allOf: [objectOf({ note: TEXT })],
          unevaluatedProperties: false,
        },
        answer: { kind: 'firm', vat: 'ES1', note: 'n' },
      },
    },
    texts: {
      '$sources.pair.data[1].name': 'Pair',
      '$sources.old.data[1].toFixed(1)': '1.0',
      '$sources.more.data.vat + $sources.more.data.note': 'ES1n',
    },
  },
  {
    name: 'an answer with a key that only `required` names',
    requests: {
      one: { result: objectOf({ id: TEXT }, { required: ['id', 'vat'] }), answer: { vat: 'ES1' } },
    },
    texts: { '$sources.one.data.vat.length': 3 },
  },
  {
    name: 'an answer of written values',
    requests: {
      status: {
        result: objectOf({
          kind: { enum: ['a', 'b'] },
          level: { const: 'high' },
          size: { type: 'string', enum: ['s'] },
          whole: { type: 'object', properties: { a: {} }, const: { a: 1, b: 2 } },
        }),
        answer: { kind: 'a', level: 'high', size: 's', whole: { a: 1, b: 2 } },
      },
    },
    texts: {
      '$sources.status.data.kind.toUpperCase() + $sources.status.data.level.length': 'A4',
      '$sources.status.data.size.length + $sources.status.data.whole.b': 3,
    },
  },
  {
    name: 'a source that keeps some keys of a list and of an object',
    requests: {
      list: { result: listOf(CUSTOMER), answer: [ADA, BOB] },
      one: { result: CUSTOMER, answer: ADA },
      word: { result: TEXT, answer: 'word' },
    },
    pick: { list: ['id', 'orders'], one: ['tags', 'company'], word: ['id'] },
    texts: {
      '$sources.list.data[0].orders[1].total': 32,
      '$sources.list.data.length + $sources.one.data.tags.length': 4,
      "$sources.one.data.company + $sources.list.data.map(c => c.id).join('')": 'Ada Ltdc1c2',
      '$sources.word.data.length': 4,
    },
  },
  {
    name: 'the results of two steps, with one id in two lists for errors',
    requests: {
      first: { result: objectOf({ number: TEXT }), answer: { number: 'N1' }, step: true },
      wrong: { result: objectOf({ a: TEXT }), answer: refusal({ message: 'No' }), step: true },
      other: { result: objectOf({ code: TEXT }), answer: { code: 'C1' }, step: true },
    },
    steps: [
      {
        effect: 'request',
        request: 'requests.first',
        id: 'saved',
        onError: [
          { effect: 'request', id: 'more', request: 'requests.wrong' },
          toast('$results.more.a'),
        ],
      },
      toast('$results.saved.number'),
      {
        effect: 'request',
        request: 'requests.wrong',
        onError: [
          { effect: 'request', id: 'more', request: 'requests.other' },
          toast('$results.more.code + $results.saved.number'),
        ],
      },
    ],
    async use(app) {
      await clickGo(app);
      expect(toastsOf(app)).toEqual(['N1', 'C1N1']);
    },
  },
  {
    name: 'one id for two steps, of which a condition chooses one',
    requests: {
      firm: { result: objectOf({ company: TEXT }), answer: { company: 'Firm' }, step: true },
      person: { result: objectOf({ name: TEXT }), answer: { name: 'Ada' }, step: true },
    },
    app: { isFirm: false },
    steps: [
      { effect: 'request', id: 'who', request: 'requests.firm', when: '$app.isFirm === true' },
      { effect: 'request', id: 'who', request: 'requests.person', when: '$app.isFirm !== true' },
      toast('$results.who.company ?? $results.who.name'),
    ],
    async use(app) {
      await clickGo(app);
      expect(toastsOf(app)).toEqual(['Ada']);
    },
  },
  {
    name: 'an answer in a dialog and the result of the dialog',
    requests: { one: { result: CUSTOMER, answer: ADA } },
    steps: [
      {
        effect: 'openDialog',
        id: 'answer',
        dialog: 'dialogs.sure',
        context: { customer: '{{ $sources.one.data }}' },
      },
      toast('$results.answer.anything'),
    ],
    dialogs: {
      sure: {
        uses: ['sources.one'],
        title: '{{ $dialog.customer.anything ?? $sources.one.data.company }}',
        body: [button('yes', { on: { click: 'handlers.yes' } })],
      },
    },
    async use(app) {
      await clickGo(app);
      expect(app.dialog.view().title).toBe('Ada Ltd');
      app.dialog.send('yes', 'click');
      await app.runtime.idle();
      expect(toastsOf(app)).toEqual(['Yes']);
    },
  },
  {
    name: 'an answer in `app`, in the args of a request and in a condition',
    requests: {
      one: { result: CUSTOMER, answer: ADA },
      sent: { result: { type: 'null' }, answer: null, step: true },
    },
    app: { copy: null },
    steps: [
      { effect: 'set', path: 'app.copy', value: '{{ $sources.one.data }}' },
      {
        effect: 'request',
        id: 'sent',
        request: 'requests.sent',
        args: { tag: '{{ $sources.one.data.tags[1] }}', whole: '{{ $sources.one.data }}' },
        when: '$sources.one.data.orders.every(order => order.total > 1)',
      },
      toast("$results.sent === null ? $app.copy.company : 'no'"),
    ],
    async use(app) {
      await clickGo(app);
      expect(toastsOf(app)).toEqual(['Ada Ltd']);
      expect(app.calls.at(-1)?.args).toEqual({ tag: 'vip', whole: ADA });
    },
  },
  {
    name: 'a parameter of a function with the name of a key that no answer has',
    requests: { list: { result: listOf(CUSTOMER), answer: [ADA] } },
    texts: {
      '$sources.list.data.map(companyName => companyName.company)[0]': 'Ada Ltd',
      "$sources.list.data.map(data => ({ nothing: data.id }).nothing).join('')": 'c1',
      '({ companyName: $sources.list.data[0].company }).companyName': 'Ada Ltd',
    },
  },
];

/** Builds the complete document of an app of the list. */
function documentOf({ requests, pick = {}, texts = {}, ...app }: RightApp): Json {
  const sourceIds = Object.keys(requests).filter((id) => requests[id].step !== true);
  return {
    formatVersion: 1,
    start: 'pages.home',
    app: app.app ?? {},
    sources: Object.fromEntries(
      sourceIds.map((id) => [
        id,
        { request: `requests.${id}`, auto: true, ...(pick[id] && { pick: pick[id] }) },
      ]),
    ),
    handlers: {
      go: app.steps ?? [],
      yes: [{ effect: 'closeDialog', result: { anything: 'Yes' } }],
    },
    pages: {
      home: {
        path: '/',
        uses: sourceIds.map((id) => `sources.${id}`),
        body: [
          button('go', { on: { click: 'handlers.go' } }),
          ...Object.keys(texts).map((expression, index) =>
            text(`text${index}`, `{{ ${expression} }}`),
          ),
          ...(app.body ?? []),
        ],
        ...app.page,
      },
    },
    dialogs: app.dialogs ?? {},
  };
}

describe('an app that reads only what its declared answers have', () => {
  it.each(RIGHT_APPS)('has no issue and shows the values: $name', async (rightApp) => {
    const document = documentOf(rightApp);
    const entries = Object.entries(rightApp.requests);
    const requests = Object.fromEntries(
      entries.map(([id, { result, step }]) => [id, { result, ...(!step && { readOnly: true }) }]),
    );

    expect(validateAppDocument(document, { catalog: CATALOG, requests }).issues).toEqual([]);

    const app = runApp(document, {
      requests,
      answers: Object.fromEntries(entries.map(([id, { answer }]) => [id, [answer]])),
    });
    await app.runtime.idle();
    const texts = Object.entries(rightApp.texts ?? {});
    expect(
      texts.map(([expression], index) => [expression, app.page.widget(`text${index}`).props.value]),
    ).toEqual(texts);
    await rightApp.use?.(app);
    expect(app.issues.filter(({ code }) => code !== 'STEP_FAILED')).toEqual([]);
  });
});

describe('an app that reads a key that its answer does not have any more', () => {
  it('starts, and shows no value for the key', async () => {
    const steps = [
      {
        effect: 'request',
        request: 'requests.rename',
        args: { id: '{{ $sources.one.data.id }}', name: '{{ $sources.one.data.companyName }}' },
      },
    ];
    const joined = "'Company: ' + $sources.one.data.companyName";
    const texts = { '$sources.one.data.companyName': '', [joined]: '' };
    const document = documentOf({
      name: '',
      requests: { one: { result: {}, answer: ADA } },
      texts,
      steps,
    });
    const app = runApp(document, {
      requests: { one: { result: CUSTOMER, readOnly: true }, rename: {} },
      answers: { one: [ADA], rename: [{}] },
    });
    await app.runtime.idle();
    await clickGo(app);

    expect(app.page.widget('text0').props.value).toBeUndefined();
    expect(app.page.widget('text1').props.value).toBe('Company: undefined');
    expect(app.calls.at(-1)?.args).toEqual({ id: 'c1' });
    expect(app.issues.map(({ code, severity }) => `${severity} ${code}`)).toEqual(
      Array(3).fill('warning UNKNOWN_ANSWER_KEY'),
    );
  });
});

describe('an app with more than 100 wrong reads', () => {
  it('gives the host the other issues of its start too', () => {
    const wrongReads = Array.from({ length: 120 }, (_item, index) =>
      text(`wrong${index}`, '{{ $sources.one.data.companyName }}'),
    );
    const document = documentOf({
      name: '',
      requests: { one: { result: {}, answer: ADA } },
      body: [...wrongReads, text('broken', '{{ $fn.broken() }}')],
    });
    const broken = () => {
      throw new Error('The function of the spec is broken.');
    };
    const app = runApp(document, {
      requests: { one: { result: CUSTOMER, readOnly: true } },
      answers: { one: [ADA] },
      options: { functions: { broken } },
    });
    const codes = app.issues.map(({ code }) => code);

    expect(codes.filter((code) => code === 'UNKNOWN_ANSWER_KEY')).toHaveLength(100);
    expect(codes).toContain('TOO_MANY_ISSUES');
    expect(codes).toContain('WIDGET_ERROR');
  });
});

describe('one list of requests with every key', () => {
  const document: AppDocument = {
    formatVersion: 1,
    start: 'pages.home',
    sources: { customer: { request: 'requests.customers.get' } },
    pages: {
      home: {
        path: '/',
        uses: ['sources.customer'],
        body: [text('company', '{{ $sources.customer.data?.company }}')],
      },
    },
  };
  const run = vi.fn((): unknown => {
    throw new Error('The check called the code of the host.');
  });
  const requests: { [id: string]: AppRequest } = {
    'customers.get': {
      description: 'One customer.',
      args: objectOf({ id: TEXT }),
      result: CUSTOMER,
      readOnly: true,
      callers: ['user', 'agent'],
      run,
    },
    'customers.update': { userGesture: true, invalidates: ['customers.get'], run },
  };
  const functions: [string, (requests: { [id: string]: AppRequest }) => unknown][] = [
    ['validateAppDocument', (list) => validateAppDocument(document, options(list)).issues],
    ['applyOperations', (list) => applyOperations(document, [], options(list)).issues],
    [
      'createAppRuntime',
      (list) => {
        const onIssue = vi.fn();
        const runtime = createAppRuntime(document, { ...options(list), onIssue });
        // The host gets the warnings after the start. The source has no `auto`, so it does not load.
        runtime.start();
        runtime.dispose();
        return onIssue.mock.calls;
      },
    ],
  ];
  const options = (list: { [id: string]: AppRequest }) => ({ catalog: CATALOG, requests: list });

  it.each(functions)('fits %s, which does not call `run`', (_name, check) => {
    expect(check(requests)).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });

  it.each(functions)('gives %s the declared answers', (_name, check) => {
    const get = { ...requests['customers.get'], result: objectOf({ id: TEXT }) };

    expect(JSON.stringify(check({ ...requests, 'customers.get': get }))).toMatch(
      /^\[+\{[^{]*"UNKNOWN_ANSWER_KEY"[^{]*\]$/,
    );
  });

  it.each(functions)('with an unknown key makes %s throw', (_name, check) => {
    const wrong = { ...requests['customers.get'], results: CUSTOMER };

    expect(() => check({ ...requests, 'customers.get': wrong })).toThrow(TypeError);
    expect(() => check({ ...requests, 'customers.get': wrong })).toThrow('Did you mean "result"?');
  });
});
