import { describe, expect, it, vi } from 'vitest';
import { agentDocument } from '../fixtures/agent-app.js';
import type { Json } from '../testing/widgets.js';
import { button, input } from '../testing/widgets.js';
import {
  add,
  type AgentApp,
  change,
  codesOf,
  LISTS,
  openOrder,
  ORDER,
  ORDER_ANSWERS,
  put,
  remove,
  replace,
  runAgentApp,
  setApp,
  take,
} from './agent.spec.utils.js';

const SAVE = '/handlers/saveOrder/0';

/** The places that a question names, for a batch with an approved change. */
async function askedAbout(...operations: Json[]): Promise<string[]> {
  const { send, questions } = runAgentApp();
  const result = await send(...operations);
  expect(codesOf(result)).toBe('applied');
  return questions.flatMap(({ reasons }) =>
    reasons.map(({ kind, page, dialog }) => [kind, page ?? dialog].join(' ').trim()),
  );
}

const ORDER_REASON = 'request pages.order';
const DELETE_REASON = 'request dialogs.confirmDelete';

describe('what an agent cannot change alone', () => {
  it.each<[string, Json[], string[]]>([
    [
      'other args of an approved request',
      [replace(`${SAVE}/args/order`, { id: 'other' })],
      [ORDER_REASON],
    ],
    [
      'a save that calls another request',
      [replace(`${SAVE}/request`, 'requests.orders.archive')],
      [ORDER_REASON],
    ],
    [
      'a save that sends the typed data to the host',
      [
        replace(SAVE, { effect: 'emit', name: 'saved', context: { data: '{{ $event.data }}' } }),
        // The later steps read the result of the request that is gone.
        replace('/handlers/saveOrder/1/value', 'saved'),
      ],
      [ORDER_REASON],
    ],
    [
      'a `defaultValue`',
      [change('pages.order', 'customer', { defaultValue: 'Mallory' })],
      [ORDER_REASON],
    ],
    [
      'a hidden input',
      [put('pages.order', input('note', { include: { when: 'false' } }))],
      [ORDER_REASON],
    ],
    [
      'a new condition of an input',
      [change('pages.order', 'customer', { include: { when: '$form.status === 1' } })],
      [ORDER_REASON],
    ],
    [
      'a step that writes a key of `app` that a request reads',
      [add('/handlers/openAbout/-', { effect: 'set', path: 'app.warehouse', value: 'south' })],
      [ORDER_REASON],
    ],
    [
      'a step that writes such a key through a second key',
      [
        add('/handlers/openAbout/-', {
          effect: 'set',
          path: 'app.defaultWarehouse',
          value: 'south',
        }),
      ],
      [ORDER_REASON],
    ],
    [
      'a new `context` of the dialog that deletes',
      [replace('/handlers/askDelete/0/context/id', 'other')],
      [ORDER_REASON, DELETE_REASON],
    ],
    [
      'the label "Delete" changed to "Cancel"',
      [change('dialogs.confirmDelete', 'confirm', { label: 'Cancel' })],
      [DELETE_REASON],
    ],
    ['`draft.leave`', [add('/pages/order/draft/leave', 'discard')], [ORDER_REASON]],
    [
      'other args of the source of a draft',
      [replace('/sources/order/args/id', 'other')],
      [ORDER_REASON],
    ],
    [
      'the order of the buttons',
      [{ ...change('pages.order', 'delete', {}), before: 'save' }],
      [ORDER_REASON],
    ],
  ])('asks about %s', async (_what, operations, reasons) => {
    expect((await askedAbout(...operations)).sort()).toEqual([...reasons].sort());
  });

  it('asks about none of the texts of a page, and about each text of the dialog', async () => {
    expect(await askedAbout(replace('/pages/order/title', 'Order'))).toEqual([]);
    expect(
      await askedAbout(change('pages.order', 'warning', { props: { value: 'Attention' } })),
    ).toEqual([]);
    expect(await askedAbout(replace('/dialogs/confirmDelete/title', 'Close this page?'))).toContain(
      DELETE_REASON,
    );
    expect(
      await askedAbout(
        change('dialogs.confirmDelete', 'advice', { props: { value: 'It comes back.' } }),
      ),
    ).toContain(DELETE_REASON);
  });

  it('asks about a protected request in an `onError`', async () => {
    const step = { effect: 'request', request: 'requests.orders.archive', args: {} };
    const inner = { effect: 'request', request: 'requests.orders.list', onError: [step] };

    expect(
      await askedAbout(
        add('/handlers/openAbout/-', {
          effect: 'request',
          request: 'requests.orders.list',
          onError: [inner],
        }),
      ),
    ).toContain('request pages.orders');
  });

  it('asks about the reload of a source that only the user can load', async () => {
    expect(
      await askedAbout(add('/handlers/openAbout/-', { effect: 'reload', source: 'sources.stock' })),
    ).toEqual(['request pages.orders', 'request pages.order', 'request dialogs.about']);
  });

  it.each<[string, (document: Json) => void]>([
    [
      'the condition of a button',
      ({ pages }) => {
        const [save] = pages.order.body.at(-1).children;
        save.include = { when: "$handlers.openAbout.status === 'idle'" };
      },
    ],
    [
      'the condition of a step',
      ({ handlers }) => {
        handlers.saveOrder[0].when = "$handlers.openAbout.status === 'idle'";
      },
    ],
  ])('asks about a handler of another page when %s reads its state', async (_name, prepare) => {
    const document: Json = structuredClone(agentDocument);
    prepare(document);
    const { send, questions } = runAgentApp({ document });

    await send(add('/handlers/openAbout/-', { effect: 'toast', text: 'Opened', level: 'info' }));

    expect(questions[0].reasons).toMatchObject([{ kind: 'request', page: 'pages.order' }]);
  });

  it('asks about another page that starts a handler of an approved page only for its state', async () => {
    const documentWith = (note: Json): Json => {
      const document: Json = structuredClone(agentDocument);
      document.handlers.note = [
        { effect: 'emit', name: 'noted', context: { data: '{{ $event.data }}' } },
      ];
      document.pages.order.body.push(note);
      document.pages.orders.body.push(note, input('hint', { label: 'Hint' }));
      return document;
    };
    const note = button('note', { on: { click: 'handlers.note' } });
    const disabled = { when: "$handlers.note.status === 'running'" };
    const free = runAgentApp({ document: documentWith(note) });
    const withState = runAgentApp({ document: documentWith({ ...note, disabled }) });

    expect(codesOf(await free.send(take('pages.orders', 'hint')))).toBe('applied');
    expect(free.questions).toEqual([]);
    await withState.send(take('pages.orders', 'hint'));
    expect(withState.questions).toHaveLength(1);
  });

  it('asks about the exchanged handlers of the two buttons of a dialog', async () => {
    expect(
      await askedAbout(
        change('dialogs.confirmDelete', 'keep', { on: { click: 'handlers.deleteOrder' } }),
        change('dialogs.confirmDelete', 'confirm', { on: { click: 'handlers.keepOrder' } }),
      ),
    ).toContain(DELETE_REASON);
  });

  it('asks about a new input for a password, and about one that moves', async () => {
    const password = input('secret', { props: { autocomplete: 'one-time-code' } });

    expect(await askedAbout(put('pages.help', password))).toEqual(['sensitiveInput pages.help']);
    expect(
      (await askedAbout(take('pages.signIn', 'password'), put('pages.help', password))).sort(),
    ).toEqual(['sensitiveInput pages.help', 'sensitiveInput pages.signIn']);
  });

  it('asks about a page that takes an address of an approved page', async () => {
    expect(
      await askedAbout(add('/pages/fake', { path: '/orders/new', body: [button('go')] })),
    ).toEqual([ORDER_REASON]);
  });

  it('gives no question for a list that an agent may load', async () => {
    expect(
      await askedAbout(
        change('pages.orders', 'count', { props: { value: 'All' } }),
        replace('/sources/orders/args/status', 'closed'),
        setApp('app.filter', 'closed'),
      ),
    ).toEqual([]);
  });

  it('shows the complete page in the last one of three batches', async () => {
    const { send, questions } = runAgentApp();
    const steps = structuredClone(agentDocument.handlers?.['deleteOrder']) as Json[];

    // Without the request, nobody has to approve the next batch.
    expect(codesOf(await send(remove('/handlers/deleteOrder/0')))).toBe('applied');
    questions.length = 0;
    expect(
      codesOf(
        await send(
          replace('/dialogs/confirmDelete/title', 'Close?'),
          change('dialogs.confirmDelete', 'confirm', { label: 'Cancel' }),
        ),
      ),
    ).toBe('applied');
    expect(questions).toEqual([]);
    expect(codesOf(await send(add('/handlers/deleteOrder/0', steps[0])))).toBe('applied');

    const reason = questions[0].reasons.find(({ dialog }) => dialog === 'dialogs.confirmDelete');
    expect(reason?.requests).toEqual(['orders.delete']);
    expect(reason?.changes).toEqual(
      expect.arrayContaining([
        { dialog: 'dialogs.confirmDelete', uid: 'confirm', change: 'added' },
        { dialog: 'dialogs.confirmDelete', uid: 'question', change: 'added' },
      ]),
    );
  });

  it('names only the places that a page has, for a page that needs the host from now on', async () => {
    const { send, questions } = runAgentApp();

    await send(put('pages.help', button('save', { on: { click: 'handlers.saveOrder' } })));

    const paths = questions[0].reasons.flatMap(({ changes }: Json) =>
      changes.flatMap(({ path }: Json) => path ?? []),
    );
    expect(questions[0].reasons).toMatchObject([{ page: 'pages.help' }]);
    expect(questions[0].reasons[0].changes).toEqual(
      expect.arrayContaining([
        { path: '/handlers/saveOrder', change: 'added' },
        { page: 'pages.help', uid: 'save', change: 'added' },
      ]),
    );
    expect(paths).not.toContain('/start');
    expect(paths).not.toContain('/pages/help/uses');
  });

  it('gives one reason for a page and an open run of it', async () => {
    const answers = [true, false];
    const app: AgentApp = runAgentApp({
      answer: () => answers.shift() === true,
      answers: { ...ORDER_ANSWERS, 'orders.update': [new Promise(() => undefined)] },
    });
    const { send, questions } = app;
    await openOrder(app);
    app.page.submit();
    await send(replace('/handlers/saveOrder/2/text', 'Saved.'));

    const result = await send(replace('/sources/order/args/currency', 'USD'));

    expect(questions[1].reasons).toEqual([
      {
        kind: 'request',
        page: 'pages.order',
        changes: [{ path: '/sources/order', change: 'changed' }],
        requests: ['orders.update', 'orders.delete', 'stock.list'],
      },
    ]);
    expect(result).toMatchObject({ ok: false, issues: [{ page: 'pages.order' }] });
  });

  it('gives one reason for a page with a secret input and an open run of it', async () => {
    const document: Json = structuredClone(agentDocument);
    document.start = 'pages.signIn';
    document.handlers.sendSignIn = [
      {
        effect: 'request',
        request: 'requests.orders.list',
        args: { status: '{{ $event.data.password }}' },
      },
      { effect: 'emit', name: 'signInAsked' },
    ];
    const { send, questions, page } = runAgentApp({
      document,
      answers: { 'orders.list': [new Promise(() => undefined)] },
    });
    page.type('password', 'secret');
    page.send('send', 'click');

    await send(
      change('pages.signIn', 'user', { label: 'Name' }),
      replace('/handlers/sendSignIn/1/name', 'asked'),
    );

    expect(questions[0].reasons).toEqual([
      {
        kind: 'sensitiveInput',
        page: 'pages.signIn',
        changes: [
          { path: '/handlers/sendSignIn', change: 'changed' },
          { uid: 'user', page: 'pages.signIn', change: 'changed' },
        ],
      },
    ]);
  });

  it('gives one reason for each of two dialogs', async () => {
    const document: Json = structuredClone(agentDocument);
    document.dialogs.confirmArchive = structuredClone(document.dialogs.confirmDelete);
    document.handlers.archiveOrders.unshift({
      effect: 'openDialog',
      dialog: 'dialogs.confirmArchive',
      id: 'answer',
    });
    const { send, questions } = runAgentApp({ document });

    await send(
      replace('/dialogs/confirmDelete/title', 'Close?'),
      replace('/dialogs/confirmArchive/title', 'Close all?'),
    );

    expect(questions[0].reasons).toMatchObject([
      { dialog: 'dialogs.confirmDelete' },
      { dialog: 'dialogs.confirmArchive' },
    ]);
  });

  it('works in a window with no global `structuredClone`', async () => {
    const { send, questions } = runAgentApp();
    vi.stubGlobal('structuredClone', undefined);

    try {
      await expect(send(replace('/pages/help/title', 'Questions'))).resolves.toMatchObject({
        ok: true,
      });
      await expect(send(replace(`${SAVE}/args/warehouse`, 'south'))).resolves.toMatchObject({
        ok: true,
      });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(questions).toHaveLength(1);
  });

  it('gives each reason with its requests and never an empty list of changes', async () => {
    const { send, questions } = runAgentApp();

    await send(replace(`${SAVE}/args/warehouse`, 'south'));

    expect(questions[0].reasons).toEqual([
      {
        kind: 'request',
        page: 'pages.order',
        changes: [{ path: '/handlers/saveOrder', change: 'changed' }],
        requests: expect.arrayContaining(['orders.update', 'orders.delete', 'stock.list']),
      },
    ]);
  });
});

describe('the names of the prototype of an object', () => {
  it.each(['/__proto__', '/pages/__proto__', '/app/__proto__', '/handlers/constructor/prototype'])(
    'changes no prototype with an operation for %s',
    async (path) => {
      const { send, runtime } = runAgentApp();

      expect((await send(add(path, { polluted: true }))).ok).toBe(false);
      expect(({} as Json).polluted).toBeUndefined();
      expect(runtime.document).toEqual(agentDocument);
    },
  );

  it('changes no prototype with a value', async () => {
    const { send } = runAgentApp();
    const value = JSON.parse('{ "__proto__": { "polluted": true } }');

    expect((await send(add('/app/safe', value))).ok).toBe(false);
    expect(({} as Json).polluted).toBeUndefined();
  });
});

describe('the user on an approved page', () => {
  it('sends the approved args after the change', async () => {
    const { send, page, calls, runtime, core } = runAgentApp({
      answers: {
        ...LISTS,
        'orders.get': [ORDER],
        'stock.list': [{ total: 7 }],
        'orders.update': [{ id: '1' }],
      },
    });
    await core.parts.routes.navigate('order', { params: { id: '1' } });
    await runtime.idle();

    await send(replace(`${SAVE}/args/warehouse`, 'south'));
    page.submit();
    await runtime.idle();

    const saves = calls.filter(({ request }) => request === 'orders.update');
    expect(saves).toHaveLength(1);
    expect(saves[0].args).toMatchObject({ warehouse: 'south', order: { customer: 'Ada' } });
    expect(saves[0].context).toMatchObject({ caller: 'user' });
  });
});
