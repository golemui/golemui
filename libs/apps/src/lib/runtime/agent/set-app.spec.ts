import { describe, expect, it } from 'vitest';
import { agentDocument } from '../fixtures/agent-app.js';
import { button, input, type Json, text } from '../testing/widgets.js';
import {
  add,
  codesOf,
  ORDER_ANSWERS,
  remove,
  replace,
  runAgentApp,
  setApp,
} from './agent.spec.utils.js';

describe('the operation `setApp`', () => {
  it('writes a live value, and the document is the same object', async () => {
    const { send, runtime, page, questions } = runAgentApp();
    await runtime.idle();
    const { document } = runtime;

    const result = await send(setApp('app.filter', 'closed'));

    expect(result).toEqual({
      ok: true,
      value: document,
      changes: [],
      issues: [],
      liveValues: [{ path: 'app.filter', before: 'open', value: 'closed' }],
    });
    expect(runtime.document).toBe(document);
    expect(runtime.getAppValues()).toMatchObject({ filter: 'closed', region: 'spain' });
    expect(page.view()).toBeDefined();
    expect(questions).toEqual([]);
  });

  it('does not repeat the warnings of a document that it does not change', async () => {
    const document: Json = structuredClone(agentDocument);
    delete document.pages.order.on;
    const { send } = runAgentApp({ document });

    expect((await send(setApp('app.filter', 'closed'))).issues).toEqual([]);
    expect((await send(replace('/pages/help/title', 'More help'))).issues).toMatchObject([
      { code: 'SUBMIT_NOT_HANDLED', severity: 'warning' },
    ]);
  });

  it('refuses a key that the host does not name, also one of the same batch', async () => {
    const { send, runtime } = runAgentApp();

    const result = await send(
      replace('/pages/help/title', 'Questions'),
      setApp('app.tip', 'No'),
      add('/app/fresh', 1),
      setApp('app.fresh', 2),
    );

    const issueOf = (operation: number, key: string) => ({
      code: 'APP_KEY_NOT_WRITABLE',
      severity: 'error',
      message:
        `An agent cannot write the key "${key}" of "app", because the option "agentWritable" ` +
        'of the host does not have it.',
      operation,
      path: `/${operation}/path`,
      pathIn: 'operations',
    });
    expect(result).toEqual({ ok: false, issues: [issueOf(1, 'tip'), issueOf(3, 'fresh')] });
    expect(runtime.document).toEqual(agentDocument);
  });

  it('writes a key that the same batch adds, when the host names it', async () => {
    const { send, runtime } = runAgentApp({ options: { agentWritable: ['fresh'] } });

    // The batch adds the key after the operation that writes it.
    const result = await send(setApp('app.fresh', { a: 1 }), add('/app/fresh', { a: 0, b: 0 }));

    expect(result).toMatchObject({
      ok: true,
      liveValues: [{ path: 'app.fresh', value: { a: 1 } }],
    });
    expect(result.ok && 'before' in result.liveValues[0]).toBe(false);
    expect(runtime.getAppValues()).toMatchObject({ fresh: { a: 1 } });
    expect(runtime.document.app).toMatchObject({ fresh: { a: 0, b: 0 } });
  });

  it('writes a live value in a document with no handler', async () => {
    const { send, runtime } = runAgentApp({
      document: {
        formatVersion: 1,
        start: 'pages.home',
        app: { region: 'spain' },
        pages: { home: { path: '/', body: [text('region', '{{ $app.region }}')] } },
      },
    });

    expect(codesOf(await send(setApp('app.region', 'france')))).toBe('applied');
    expect(runtime.getAppValues()).toEqual({ region: 'france' });
  });

  it('refuses an unknown key and one that the batch removes', async () => {
    const { send } = runAgentApp();

    expect(await send(setApp('app.nothing', 1))).toMatchObject({
      issues: [
        {
          code: 'UNKNOWN_APP_KEY',
          message: 'The document after the batch has no key "nothing" of "app".',
          operation: 0,
          path: '/0/path',
        },
      ],
    });
    expect(
      await send(
        setApp('app.region', 'france'),
        replace('/sources/stock/args', {}),
        remove('/app/region'),
      ),
    ).toMatchObject({ issues: [{ code: 'UNKNOWN_APP_KEY', operation: 0 }] });
  });

  it('writes a place below a key, and two times into one place', async () => {
    const document: Json = structuredClone(agentDocument);
    document.app.filter = { status: 'open', year: 2026 };
    const { send, runtime } = runAgentApp({ document });

    const result = await send(
      setApp('app.filter.status', 'closed'),
      setApp('app.filter.status', 'late'),
      setApp('app.filter.month', 5),
    );

    expect(result).toMatchObject({
      ok: true,
      liveValues: [
        { path: 'app.filter.status', before: 'open', value: 'late' },
        { path: 'app.filter.month', value: 5 },
      ],
    });
    expect(runtime.getAppValues()).toMatchObject({
      filter: { status: 'late', year: 2026, month: 5 },
    });
  });

  it('has no entry for a place that a later operation of the batch removes', async () => {
    const document: Json = structuredClone(agentDocument);
    document.app.filter = { status: 'open' };
    const { send } = runAgentApp({ document });

    const result = await send(
      setApp('app.filter.status', 'late'),
      setApp('app.filter', { month: 5 }),
    );

    expect(result).toMatchObject({
      ok: true,
      liveValues: [{ path: 'app.filter', before: { status: 'open' }, value: { month: 5 } }],
    });
  });

  it('refuses a place below a text', async () => {
    const { send, runtime } = runAgentApp();

    expect(await send(setApp('app.filter.status', 'x'))).toMatchObject({
      issues: [
        {
          code: 'UNKNOWN_PATH',
          message: 'The app has no place for a value at "app.filter.status".',
          path: '/0/path',
        },
      ],
    });
    expect(runtime.getAppValues()).toMatchObject({ filter: 'open' });
  });

  it('has the size limit of the host', async () => {
    const { send } = runAgentApp({ options: { limits: { valuePlaces: 10 } } });

    expect(await send(setApp('app.filter', Array(20).fill(1)))).toMatchObject({
      issues: [{ code: 'VALUE_TOO_LARGE', message: 'The value is too large.', path: '/0/value' }],
    });
  });

  it.each(['app.__proto__', 'app.filter.__proto__.polluted', 'app.constructor', 'app', 'pages.x'])(
    'refuses the path %s',
    async (path) => {
      const { send } = runAgentApp({
        options: { agentWritable: ['filter', '__proto__', 'constructor'] },
      });

      expect((await send(setApp(path, 'x'))).ok).toBe(false);
      expect(({} as Json).polluted).toBeUndefined();
    },
  );

  it.each<[string, Json, string, string]>([
    [
      'a path with an empty key',
      setApp('app.filter..name', 'x'),
      'Invalid value of "path" on operation "setApp": expected "app." and keys joined by single ' +
        'dots, such as "app.filters.city", got the string "app.filter..name".',
      'INVALID_VALUE',
    ],
    [
      'a path with a key of a prototype',
      setApp('app.filter.__proto__', 'x'),
      'Invalid value of "path" on operation "setApp": expected a path with no part "__proto__", ' +
        '"constructor" or "prototype", got the string "app.filter.__proto__".',
      'INVALID_VALUE',
    ],
    [
      'no path',
      { op: 'setApp', value: 'x' },
      'Missing required key "path" on operation "setApp".',
      'MISSING_KEY',
    ],
    [
      'a key that it does not know',
      { ...setApp('app.filter', 1), more: 1 },
      'Unknown key "more" on operation "setApp". Allowed keys: op, path, value.',
      'UNKNOWN_KEY',
    ],
  ])('says what is wrong with %s', async (_what, operation, message, code) => {
    const { send } = runAgentApp();

    const result = await send(replace('/pages/help/title', 'Questions'), operation);

    expect(result).toMatchObject({ ok: false, issues: [{ code, message, operation: 1 }] });
  });

  it('refuses a value with the name of a prototype, and a key that the operation does not have', async () => {
    const { send, runtime } = runAgentApp();
    const value = JSON.parse('{ "__proto__": { "polluted": true } }');

    expect((await send(setApp('app.filter', value))).ok).toBe(false);
    expect((await send({ ...setApp('app.filter', 1), more: 1 })).ok).toBe(false);
    expect((await send({ op: 'setApp', path: 'app.filter' })).ok).toBe(false);
    expect(runtime.getAppValues()).toMatchObject({ filter: 'open' });
  });

  it('names each operation in the text with the number of the complete batch', async () => {
    const { send } = runAgentApp();

    const result = await send(setApp('app.filter', 'closed'), null, { op: 'setapp' });

    expect(result).toMatchObject({
      ok: false,
      issues: [
        { operation: 1, path: '/1', message: expect.stringContaining('at index 1') },
        { operation: 2, path: '/2/op', message: expect.stringContaining('mean "setApp"') },
      ],
    });
  });

  it('gives each issue the number of the complete batch', async () => {
    const { send } = runAgentApp();

    const result = await send(
      setApp('app.filter', 'closed'),
      setApp('app.region', 'france'),
      { op: 'nothing' },
      setApp('app.filter', 'late'),
      { op: 'remove' },
      { op: 'setApp', path: 'filter', value: 1 },
    );

    expect(!result.ok && result.issues.map(({ operation }) => operation)).toEqual([2, 4, 5]);
    expect(await send(setApp('app.filter', 'x'), remove('/pages/none'))).toMatchObject({
      issues: [{ code: 'UNKNOWN_PATH', operation: 1, path: '/1/path' }],
    });
  });
});

describe('a refused batch', () => {
  it('leaves the document after a refused `setApp`', async () => {
    const { send, runtime } = runAgentApp();

    await send(replace('/pages/help/title', 'Questions'), setApp('app.tip', 'x'));

    expect(runtime.document).toEqual(agentDocument);
  });

  it('leaves the live values after a refused change of the document', async () => {
    const { send, runtime } = runAgentApp({ answer: false });

    expect((await send(setApp('app.filter', 'closed'), remove('/pages/none'))).ok).toBe(false);
    expect(
      (await send(setApp('app.filter', 'closed'), replace('/pages/signIn/path', '/login'))).ok,
    ).toBe(false);
    expect(runtime.getAppValues()).toMatchObject({ filter: 'open' });
  });
});

describe('the first values of `app`', () => {
  it('can get a new key, and the live value of it is the first value', async () => {
    const { send, runtime } = runAgentApp();
    await send(setApp('app.filter', 'closed'));

    expect(codesOf(await send(add('/app/fresh', 'new')))).toBe('applied');
    expect(runtime.getAppValues()).toMatchObject({ fresh: 'new', filter: 'closed' });
  });

  it('can get another name, and the live value of the old one is gone', async () => {
    const document = { ...agentDocument, app: { ...agentDocument.app, unread: 'a' } };
    const { send, runtime } = runAgentApp({
      document,
      options: { agentWritable: ['filter', 'unread'] },
    });
    await send(setApp('app.filter', 'closed'), setApp('app.unread', 'b'));

    await send(remove('/app/unread'), add('/app/fresh', 'new'));

    const { unread: _unread, ...others } = document.app;
    expect(runtime.getAppValues()).toEqual({ ...others, filter: 'closed', fresh: 'new' });
  });

  it.each<[string, Json]>([
    ['replace', replace('/app/unread', 'x')],
    ['remove', remove('/app/unread')],
    ['move', { op: 'move', from: '/app/unread', path: '/app/other' }],
    ['replace of all', replace('/app', { ...agentDocument.app, unread: 'x' })],
  ])('refuse %s of a key that the host does not name', async (_what, operation) => {
    const document = { ...agentDocument, app: { ...agentDocument.app, unread: 'a' } };
    const { send, runtime } = runAgentApp({ document });

    expect(await send(operation)).toEqual({
      ok: false,
      issues: [
        {
          code: 'APP_KEY_NOT_WRITABLE',
          severity: 'error',
          message:
            'The batch changes the first value of the key "unread" of "app". An agent can change ' +
            'only a key that the option "agentWritable" of the host has. A batch can add a new key.',
          operation: 0,
          path: '/app/unread',
          pathIn: 'document',
        },
      ],
    });
    expect(runtime.document).toEqual(document);
  });

  it('keep the live value, and the result warns about it', async () => {
    const { send, runtime } = runAgentApp();

    const result = await send(
      setApp('app.region', 'france'),
      replace('/app/filter', 'closed'),
      replace('/app/region', 'italy'),
    );

    expect(result).toMatchObject({
      ok: true,
      issues: [
        {
          code: 'LIVE_VALUE_KEPT',
          severity: 'warning',
          message:
            'The first value of the key "filter" of "app" changed, and the running app keeps its ' +
            'live value. The operation "setApp" writes the live value.',
          operation: 1,
          path: '/app/filter',
          pathIn: 'document',
        },
      ],
    });
    expect(result.issues).toHaveLength(1);
    expect(runtime.getAppValues()).toMatchObject({ filter: 'open', region: 'france' });
  });
});

/** Puts widgets and handlers into the page `help`, which can reach no protected request. */
function helpWith(body: Json[], handlers: Json = {}, dialog?: Json[]): Json {
  const document: Json = structuredClone(agentDocument);
  document.pages.help.uses = ['sources.orders'];
  document.pages.help.body.push(...body);
  Object.assign(document.handlers, handlers);
  if (dialog !== undefined) {
    document.dialogs.pay = { title: 'Pay', body: dialog };
  }
  return document;
}

/** A step that an agent cannot start. */
const pay = (args: Json = {}): Json => ({
  effect: 'request',
  request: 'requests.orders.archive',
  args,
});
const PAY = button('pay', { on: { click: 'handlers.pay' } });
const OPEN = button('open', { on: { click: 'handlers.open' } });
const FILTER = '{{ $app.filter }}';
const openPay = (keys: Json = {}): Json => [
  { effect: 'openDialog', dialog: 'dialogs.pay', ...keys },
];

describe('the question about a live value that the user sends with the next click', () => {
  it.each<[string, Json]>([
    [
      'the `data` of a dialog',
      helpWith(
        [OPEN],
        { open: openPay({ data: { to: FILTER } }), pay: [pay({ to: '{{ $event.data.to }}' })] },
        [input('to'), PAY],
      ),
    ],
    [
      'a source that fills a dialog',
      helpWith(
        [OPEN],
        {
          open: openPay({ data: { to: '{{ $sources.orders.data[0].id }}' } }),
          pay: [pay({ to: '{{ $event.data.to }}' })],
        },
        [input('to'), PAY],
      ),
    ],
    [
      'a step `formData`',
      helpWith([input('to'), button('fill', { on: { click: 'handlers.fill' } }), PAY], {
        fill: [{ effect: 'formData', path: 'to', value: FILTER }],
        pay: [pay({ to: '{{ $event.data.to }}' })],
      }),
    ],
    [
      'a step `formProp`',
      helpWith(
        [
          input('to', { type: 'dropdown' }),
          button('fill', { on: { click: 'handlers.fill' } }),
          PAY,
        ],
        {
          fill: [{ effect: 'formProp', uid: 'to', prop: 'items', value: FILTER }],
          pay: [pay({ to: '{{ $event.data.to }}' })],
        },
      ),
    ],
    [
      'the prop of an input',
      helpWith([input('to', { type: 'dropdown', props: { items: FILTER } }), PAY], {
        pay: [pay({ to: '{{ $event.data.to }}' })],
      }),
    ],
    [
      'the prop of a widget with an event',
      helpWith([text('rows', FILTER, { on: { click: 'handlers.pay' } })], {
        pay: [pay({ to: '{{ $event.detail.id }}' })],
      }),
    ],
    ['the label of a button', helpWith([{ ...PAY, label: FILTER }], { pay: [pay()] })],
    [
      'a label with a computed key',
      helpWith([{ ...PAY, label: '{{ $app[$route.page] }}' }], { pay: [pay()] }),
    ],
    [
      'the condition of a button',
      helpWith([{ ...PAY, include: { when: "$app.filter === 'open'" } }], { pay: [pay()] }),
    ],
    [
      'a text of a dialog',
      helpWith([OPEN], { open: openPay(), pay: [pay()] }, [text('question', FILTER), PAY]),
    ],
    [
      'the `context` of a dialog that only shows it',
      helpWith([OPEN], { open: openPay({ context: { name: FILTER } }), pay: [pay()] }, [
        text('question', '{{ $dialog.name }}'),
        PAY,
      ]),
    ],
    [
      'an input of another page that writes a key of the request',
      helpWith(
        [
          input('choice', { type: 'dropdown', props: { items: FILTER } }),
          button('choose', { on: { click: 'handlers.choose' } }),
        ],
        {
          choose: [{ effect: 'set', path: 'app.tip', value: '{{ $event.data.choice }}' }],
          archiveOrders: [pay({ tip: '{{ $app.tip }}' })],
        },
      ),
    ],
  ])('is there for %s', async (_what, document) => {
    const { send, questions } = runAgentApp({ document });

    expect(codesOf(await send(setApp('app.filter', 'closed')))).toBe('applied');
    expect(questions).toHaveLength(1);
    expect(questions[0].reasons).toEqual([
      { kind: 'appValue', changes: [], requests: ['orders.archive'] },
    ]);
  });

  it.each([
    ['a place of `app`', '{{ $app.filter }}'],
    ['a place that a source gives', '{{ $sources.orders.data[0].customer }}'],
  ])('names the page whose free request sends a password to %s', async (_what, server) => {
    const document: Json = structuredClone(agentDocument);
    document.pages.signIn.uses = ['sources.orders'];
    document.handlers.sendSignIn = [
      {
        effect: 'request',
        request: 'requests.orders.list',
        args: { server, password: '{{ $event.data.password }}' },
      },
    ];
    const { send, questions } = runAgentApp({ document });

    await send(setApp('app.filter', 'other.example'));

    expect(questions.map(({ reasons }) => reasons)).toEqual([
      [{ kind: 'appValue', page: 'pages.signIn', changes: [] }],
    ]);
  });

  it('names the page with an input for a password', async () => {
    const document = helpWith([
      input('secret', { label: FILTER, props: { autocomplete: 'current-password' } }),
    ]);
    const { send, questions } = runAgentApp({ document, answer: false });

    const result = await send(setApp('app.filter', 'closed'));

    expect(questions[0].reasons).toEqual([{ kind: 'appValue', page: 'pages.help', changes: [] }]);
    expect(result.ok ? '' : result.issues[0].message).toContain(
      'The batch changes a live value of "app". The page "help" uses it, and it gets a secret ' +
        'value from an input.',
    );
  });

  const table = (props: Json = {}): Json => ({
    kind: 'display',
    type: 'table',
    uid: 'rows',
    props: { rows: '{{ $sources.orders.data }}', ...props },
    on: { click: 'handlers.pay' },
  });
  const tabs = (keys: Json = {}): Json => ({
    kind: 'layout',
    type: 'tabs',
    uid: 'tabs',
    on: { change: 'handlers.pay' },
    children: [],
    ...keys,
  });
  const card = (keys: Json = {}): Json => ({
    ...tabs(keys),
    type: 'card',
    on: { click: 'handlers.pay', ...keys.on },
  });
  const NAME = '{{ $sources.orders.data[0].customer }}';
  const IS_FIRST_ADA = "$sources.orders.data[0].customer === 'Ada'";

  it('is not there for the filter of a list with a button "Delete" in each row', async () => {
    const document = helpWith([table(), text('count', 'The {{ $app.filter }} orders')], {
      pay: [pay({ id: '{{ $event.detail.id }}' })],
    });
    const { send, questions } = runAgentApp({ document });

    expect(codesOf(await send(setApp('app.filter', 'closed')))).toBe('applied');
    expect(questions).toEqual([]);
  });

  const HINT = text('hint', `The {{ $sources.orders.data[0].customer }} orders`);

  it.each<[string, Json]>([
    [
      'a text in a layout whose event sends nothing',
      card({ on: { click: 'handlers.hello' }, children: [HINT] }),
    ],
    ['a text inside the tabs', tabs({ children: [HINT] })],
    [
      'a text inside tabs with another handler in a state',
      tabs({ on: { 'change.small': 'handlers.pay' }, children: [HINT] }),
    ],
    [
      'the rows of a list, also with other rows in a state',
      table({ 'rows.small': '{{ $sources.orders.data.slice(0, 1) }}' }),
    ],
  ])('is not there for %s', async (_what, widget) => {
    const document = helpWith([widget, button('pay', { on: { click: 'handlers.pay' } })], {
      pay: [pay()],
      hello: [{ effect: 'toast', level: 'info', text: 'Hello' }],
    });
    document.pages.help.states = { small: "$route.query.size === 'small'" };
    const { send, questions } = runAgentApp({ document });

    expect(codesOf(await send(setApp('app.filter', 'closed')))).toBe('applied');
    expect(questions).toEqual([]);
  });

  it.each<[string, Json]>([
    ['the caption of a list', table({ caption: `Press a row to pay ${NAME}` })],
    ['the columns of a list', table({ columns: '{{ $sources.orders.data }}' })],
    // Nothing says which one of the two lists has the rows.
    ['the rows of a list with computed columns', table({ columns: "{{ ['id', 'customer'] }}" })],
    ['the labels of the tabs', tabs({ props: { labels: '{{ $sources.orders.data }}' } })],
    ['a text inside a layout', card({ children: [text('hint', `Pay ${NAME}`)] })],
    [
      'the label of an input inside a layout',
      card({ children: [input('hint', { label: `Pay ${NAME}` })] }),
    ],
    [
      'the condition of a text inside a layout',
      card({ children: [text('hint', 'Careful', { include: { when: IS_FIRST_ADA } })] }),
    ],
    [
      'the rows of a list with no event inside a layout',
      card({ children: [{ ...table(), on: {} }] }),
    ],
  ])('is there for %s, which the user reads before the click', async (_what, widget) => {
    const { send, questions } = runAgentApp({
      document: helpWith([widget], { pay: [pay()] }),
    });

    expect(codesOf(await send(setApp('app.filter', 'closed')))).toBe('applied');
    expect(questions.map(({ reasons }) => reasons)).toEqual([
      [{ kind: 'appValue', changes: [], requests: ['orders.archive'] }],
    ]);
  });
});

describe('the question about a live value', () => {
  it('names the requests that read it', async () => {
    const { send, questions } = runAgentApp({ answers: ORDER_ANSWERS });

    await send(setApp('app.warehouse', 'south'));

    expect(questions).toHaveLength(1);
    expect(questions[0].before).toEqual(questions[0].after);
    expect(questions[0].reasons).toEqual([
      { kind: 'appValue', changes: [], requests: ['orders.update'] },
    ]);
  });

  it('is there for a value that the source behind a request reads', async () => {
    const { send, questions } = runAgentApp();

    await send(setApp('app.currency', 'USD'));

    expect(questions[0].reasons).toMatchObject([
      // The id of the deleted order comes from the page, which the same source fills.
      { kind: 'appValue', requests: ['orders.update', 'orders.delete'] },
    ]);
  });

  it('is there for a protected request of a source that no widget shows', async () => {
    const document: Json = structuredClone(agentDocument);
    document.sources.quiet = {
      request: 'requests.customers.list',
      auto: true,
      args: { status: '{{ $app.filter }}' },
    };
    document.pages.help.uses = ['sources.quiet'];
    const { send, questions } = runAgentApp({ document });

    await send(setApp('app.filter', 'closed'));

    expect(questions.flatMap(({ reasons }) => reasons)).toEqual([
      { kind: 'appValue', changes: [], requests: ['customers.list'] },
    ]);
  });

  it('is there when only the data of a source is between the key and the request', async () => {
    const document: Json = structuredClone(agentDocument);
    document.handlers.saveOrder[0] = {
      effect: 'request',
      id: 'saved',
      request: 'requests.orders.update',
      args: { version: '{{ $sources.order.data.version }}' },
    };
    document.handlers.askDelete[0].context = {};
    const { send, questions } = runAgentApp({ document });

    await send(setApp('app.currency', 'USD'));

    expect(questions[0].reasons).toMatchObject([{ kind: 'appValue', requests: ['orders.update'] }]);
  });

  it.each<[string, Json, Json]>([
    [
      'the condition of an earlier step',
      { effect: 'validate', when: "$app.filter === 'open'" },
      { effect: 'request', request: 'requests.orders.archive' },
    ],
    [
      'the result of an earlier step',
      {
        effect: 'request',
        id: 'first',
        request: 'requests.orders.list',
        args: { status: '{{ $app.filter }}' },
      },
      {
        effect: 'request',
        request: 'requests.orders.archive',
        args: { status: '{{ $results.first[0].status }}' },
      },
    ],
  ])('is there when the key decides %s', async (_what, first, second) => {
    const document: Json = structuredClone(agentDocument);
    document.handlers.archiveOrders = [first, second];
    const { send, questions } = runAgentApp({ document });

    expect(codesOf(await send(setApp('app.filter', 'closed')))).toBe('applied');
    expect(questions[0].reasons).toMatchObject([
      { kind: 'appValue', requests: ['orders.archive'] },
    ]);
  });

  it('names a request in the `onError` of a step that can fail because of the key', async () => {
    const document: Json = structuredClone(agentDocument);
    document.handlers.archiveOrders = [
      {
        effect: 'request',
        request: 'requests.orders.list',
        args: { status: '{{ $app.filter }}' },
        onError: [{ effect: 'request', request: 'requests.orders.archive' }],
      },
    ];
    const { send, questions } = runAgentApp({ document });

    await send(setApp('app.filter', 'closed'));

    expect(questions[0].reasons).toMatchObject([
      { kind: 'appValue', requests: ['orders.archive'] },
    ]);
  });

  it('is there when the key decides the state of a handler that a step reads', async () => {
    const document: Json = structuredClone(agentDocument);
    document.handlers.archiveOrders[0] = {
      effect: 'request',
      request: 'requests.orders.archive',
      when: "$handlers.openAbout.status === 'idle'",
    };
    document.handlers.openAbout.push({ effect: 'validate', when: "$app.filter === 'open'" });
    const { send, questions } = runAgentApp({ document });

    await send(setApp('app.filter', 'closed'));

    expect(questions[0].reasons).toMatchObject([
      { kind: 'appValue', requests: ['orders.archive'] },
    ]);
  });

  it('is not there for the value that the key has already', async () => {
    const { send, questions } = runAgentApp();

    expect(codesOf(await send(setApp('app.warehouse', 'north')))).toBe('applied');
    expect(questions).toEqual([]);
  });
});
