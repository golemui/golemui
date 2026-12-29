import { describe, expect, it, vi } from 'vitest';
import type { AppChangeToApprove } from '../app-runtime-options.js';
import { agentDocument } from '../fixtures/agent-app.js';
import { lateAnswer } from '../testing/run-app.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';
import {
  add,
  type AgentApp,
  codesOf,
  dataOf,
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

/** An app with one page that needs no answer, so that each question is about the typed text. */
const FREE: Json = {
  ...agentDocument,
  start: 'pages.notes',
  pages: {
    notes: { path: '/notes', body: [input('note'), input('tags.first'), input('other')] },
    help: agentDocument.pages['help'],
  },
  handlers: { openAsk: [{ effect: 'openDialog', dialog: 'dialogs.ask' }] },
  sources: {},
  dialogs: { ask: { title: 'Ask', body: [input('answer')] } },
};

const typedReasons = (questions: readonly AppChangeToApprove[]) =>
  questions.flatMap(({ reasons }) =>
    reasons.filter(({ kind }) => kind === 'typedText').map(({ page, dialog }) => page ?? dialog),
  );

describe('the typed text of the page on the screen', () => {
  it.each<[string, Json[], boolean]>([
    ['removes the page', [replace('/start', 'pages.help'), remove('/pages/notes')], true],
    ['removes the input', [take('pages.notes', 'note')], true],
    ['gives the input another type', [change2('note', { type: 'numberinput' })], true],
    ['gives the input another label', [change2('note', { label: 'Your note' })], false],
    ['moves the input', [{ ...change2('note', {}), after: 'other' }], false],
    ['removes an input with no text', [take('pages.notes', 'other')], false],
    ['adds an input inside the typed text', [put('pages.notes', input('note.more'))], true],
    ['adds an input inside a value with no text', [put('pages.notes', input('other.more'))], false],
    ['changes another page', [replace('/pages/help/title', 'Questions')], false],
  ])('needs the answer of the host when a batch %s', async (_what, operations, isAsked) => {
    const { page, send, questions, runtime } = runAgentApp({ document: FREE });
    page.type('note', 'Milk');

    expect(codesOf(await send(...operations))).toBe('applied');

    expect(typedReasons(questions)).toEqual(isAsked ? ['pages.notes'] : []);
    if (!isAsked) {
      expect(dataOf(runtime)).toMatchObject({ note: 'Milk' });
    }
  });

  it('stays in its row when each row gets an input, and is lost for an input inside it', async () => {
    const document: Json = structuredClone(FREE);
    const rowsWith = (...more: Json[]) => repeater('rows', [input('rows.items.name'), ...more]);
    document.pages.notes.body.push(rowsWith());
    const { page, send, questions, runtime } = runAgentApp({ document });
    page.type('rows', [{ name: 'Ann' }]);

    await send(put('pages.notes', rowsWith(input('rows.items.age', { defaultValue: '7' }))));

    expect(questions).toEqual([]);
    expect(dataOf(runtime)).toMatchObject({ rows: [{ name: 'Ann', age: '7' }] });

    await send(put('pages.notes', rowsWith(input('rows.items.name.first'))));

    expect(typedReasons(questions)).toEqual(['pages.notes']);
  });

  it('stays when an input stood inside the typed value before the batch', async () => {
    const document: Json = structuredClone(FREE);
    document.pages.notes.body.push(input('address'), input('address.city'));
    const { page, send, questions, runtime } = runAgentApp({ document });
    page.type('address', { city: 'Berlin' });

    await send(put('pages.notes', input('more')));

    expect(typedReasons(questions)).toEqual([]);
    expect(dataOf(runtime)).toMatchObject({ address: { city: 'Berlin' } });
  });

  it('stays when two inputs of before share a part of the path, and another input goes', async () => {
    const document: Json = structuredClone(FREE);
    document.pages.notes.body.push(input('address'), input('address.city'));
    const { page, send, questions } = runAgentApp({ document });
    page.type('address', 'Berlin');

    await send(take('pages.notes', 'other'));

    expect(questions).toEqual([]);
  });

  it('is lost when a list of texts gets a repeater at its path', async () => {
    const document: Json = structuredClone(FREE);
    document.pages.notes.body.push(input('colors', { type: 'tags' }));
    const { page, send, questions } = runAgentApp({ document });
    page.type('colors', ['red', 'blue']);
    const rows = repeater('colors', [input('colors.items.name')], { uid: 'colorRows' });

    await send(put('pages.notes', rows));

    expect(typedReasons(questions)).toEqual(['pages.notes']);
  });

  it.each(['phones.0', 'cards.0.number', 'budget.2026'])(
    'is lost with the input of the path "%s", which has a number itself',
    async (path) => {
      const document: Json = structuredClone(FREE);
      document.pages.notes.body.push(input(path, { uid: 'numbered' }));
      const { page, send, questions } = runAgentApp({ document });
      page.type('numbered', 'Milk');

      await send(take('pages.notes', 'numbered'));

      expect(typedReasons(questions)).toEqual(['pages.notes']);
    },
  );

  it('needs no answer when the user typed nothing, and when the text is the first one again', async () => {
    const { page, send, questions } = runAgentApp({ document: FREE });
    page.type('note', 'Milk');
    page.type('note', undefined);

    expect(codesOf(await send(take('pages.notes', 'note')))).toBe('applied');
    expect(questions).toEqual([]);
  });

  it.each<[string, string, string]>([
    ['a name in place of the index', 'cards.0', 'cards.total'],
    ['the word `items` that is a name', 'box.note', 'box.items'],
  ])('stays when an input with %s goes away', async (_what, typed, other) => {
    const document: Json = structuredClone(FREE);
    document.pages.notes.body.push(input(typed), input(other));
    const { page, send, questions } = runAgentApp({ document });
    page.type(typed, 'Milk');

    expect(codesOf(await send(take('pages.notes', other)))).toBe('applied');

    expect(questions).toEqual([]);
  });

  it.each<[string, Json, unknown[]]>([
    ['a list of texts', input('lines', { type: 'tags' }), ['red']],
    ['a repeater', repeater('lines', [input('lines.items.name')]), [{ name: 'Ann' }]],
  ])('is lost when an input makes an object of the list of %s', async (_what, list, typed) => {
    const document: Json = structuredClone(FREE);
    document.pages.notes.body.push(list);
    const { page, send, questions } = runAgentApp({ document });
    page.type('lines', typed);

    await send(put('pages.notes', input('lines.total')));

    expect(typedReasons(questions)).toEqual(['pages.notes']);
  });

  it('is lost for a group of values above and below the typed path', async () => {
    const { page, send, questions } = runAgentApp({ document: FREE });
    page.type('tags.first', 'red');

    await send(take('pages.notes', 'tags.first'));

    expect(typedReasons(questions)).toEqual(['pages.notes']);
  });

  it('refuses with a reason in the text when the host has no function', async () => {
    const { page, send, runtime } = runAgentApp({ document: FREE, answer: null });
    page.type('note', 'Milk');

    const result = await send(take('pages.notes', 'note'));

    expect(result).toMatchObject({ ok: false, issues: [{ code: 'CHANGE_NOT_APPROVED' }] });
    expect(JSON.stringify(result)).toContain('text that the user typed');
    expect(JSON.stringify(result)).not.toContain('Milk');
    expect(dataOf(runtime)).toMatchObject({ note: 'Milk' });
  });
});

describe('the typed text of a draft', () => {
  it.each<[string, Json[], Json[]]>([
    [
      '`draft`',
      [add('/pages/order/draft/leave', 'discard')],
      [{ path: '/pages/order/draft', change: 'changed' }],
    ],
    [
      'the args of its source',
      [replace('/sources/order/args/id', 'other')],
      [{ path: '/sources/order', change: 'changed' }],
    ],
    [
      'the request of its source',
      [replace('/sources/order/request', 'requests.stock.list')],
      [{ path: '/sources/order', change: 'changed' }],
    ],
    [
      'the part that its source picks',
      [replace('/sources/order/pick', ['customer', 'version'])],
      [{ path: '/sources/order', change: 'changed' }],
    ],
    [
      'the source, which is a new one',
      [
        add('/sources/copy', { request: 'requests.orders.get', args: { id: '1' } }),
        add('/pages/order/uses/-', 'sources.order'),
        replace('/sources/order/args/id', 'other'),
        replace('/pages/order/draft/from', 'sources.copy'),
      ],
      [
        { path: '/sources/order', change: 'changed' },
        { path: '/sources/copy', change: 'added' },
        { path: '/pages/order/uses', change: 'changed' },
        { path: '/pages/order/draft', change: 'changed' },
      ],
    ],
    ['a value that the args read', [setApp('app.currency', 'USD')], []],
  ])('needs the answer when a batch changes %s', async (_what, operations, changes) => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.type('customer', 'Grace');

    await app.send(replace('/pages/help/title', 'Questions'), ...operations);

    expect(app.questions[0].reasons).toContainEqual({
      kind: 'typedText',
      page: 'pages.order',
      changes,
    });
  });

  it.each(['/orders/:number', '/shop/orders/:number'])(
    'needs the answer for other names of the params in the address: %s',
    async (path) => {
      // The source of this page reads no param, so only the address says that it is another page.
      const document: Json = structuredClone(agentDocument);
      document.sources.order.args = { currency: '{{ $app.currency }}' };
      const app = runAgentApp({ document, answers: ORDER_ANSWERS });
      await openOrder(app);
      app.page.type('customer', 'Grace');

      const result = await app.send(
        replace('/pages/order/path', path),
        replace('/pages/order/title', 'Order'),
        replace('/handlers/askDelete/0/context/id', 'x'),
        replace('/handlers/openOrder/0/params', { number: '1' }),
      );

      expect(codesOf(result)).toBe('applied');
      expect(typedReasons(app.questions)).toEqual(['pages.order']);
    },
  );

  it.each<[string, string, boolean]>([
    ['moves the param to another part', '/:id/orders', true],
    ['adds a part before the others', '/shop/orders/:id', false],
  ])('needs the answer when a batch %s of the path', async (_what, path, isAsked) => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.type('customer', 'Grace');

    await app.send(replace('/pages/order/path', path));

    expect(typedReasons(app.questions)).toEqual(isAsked ? ['pages.order'] : []);
  });

  it.each([
    ['lines.items.product', true],
    ['lines.items.amount', false],
  ])('in a row needs the answer when the input "%s" goes away', async (removed, isAsked) => {
    const lines = [{ product: 'Pen', amount: 1 }];
    const app = runAgentApp({
      answers: { ...ORDER_ANSWERS, 'orders.get': [{ ...ORDER, lines }] },
    });
    await openOrder(app);
    app.page.type('lines.items.product[0]', 'Ink');

    await app.send(take('pages.order', removed));

    expect(typedReasons(app.questions)).toEqual(isAsked ? ['pages.order'] : []);
  });

  it('gets the new record after an approved change of its source', async () => {
    const app = runAgentApp({
      answers: { ...ORDER_ANSWERS, 'orders.get': [ORDER, { ...ORDER, customer: 'Bob' }] },
    });
    await openOrder(app);
    app.page.type('customer', 'Grace');

    await app.send(replace('/sources/order/args/id', '2'));
    await app.runtime.idle();

    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Bob' });
  });

  it('needs no answer for a setApp that the source does not read', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.type('customer', 'Grace');

    await app.send(setApp('app.filter', 'closed'));

    expect(app.questions).toEqual([]);
    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Grace' });
  });
});

describe('the typed text of a page that the user left', () => {
  /** A page that keeps its text, and that needs no answer. */
  const KEEP: Json = {
    ...FREE,
    start: 'pages.record',
    sources: { note: { request: 'requests.orders.get', args: { id: '1' } } },
    pages: {
      ...FREE.pages,
      record: {
        path: '/record',
        uses: ['sources.note'],
        draft: { from: 'sources.note', leave: 'keep' },
        body: [input('customer'), input('status')],
      },
    },
  };

  async function leaveWithText(document = KEEP) {
    const app = runAgentApp({
      document,
      answers: { 'orders.get': [ORDER, ORDER, ORDER] },
    });
    await app.runtime.idle();
    app.page.type('customer', 'Grace');
    await app.core.parts.routes.navigate('help', {});
    return app;
  }

  it.each<[string, Json[], boolean]>([
    ['removes the page', [remove('/pages/record')], true],
    ['removes the input', [take('pages.record', 'customer')], true],
    ['removes another input', [take('pages.record', 'status')], false],
    ['removes the source of the text', [replace('/sources/note/args/id', '2')], true],
  ])('needs the answer when a batch %s', async (_what, operations, isAsked) => {
    const app = await leaveWithText();
    const batch =
      _what === 'removes the page' ? [replace('/start', 'pages.help'), ...operations] : operations;

    expect(codesOf(await app.send(...batch))).toBe('applied');
    expect(typedReasons(app.questions)).toEqual(isAsked ? ['pages.record'] : []);
  });

  it('comes back after a change of another part of the page', async () => {
    const app = await leaveWithText();

    await app.send(put('pages.record', input('note')));
    await app.core.parts.routes.navigate('record', {});
    await app.runtime.idle();

    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Grace' });
  });

  it('comes back when a batch writes the args of the source in another order', async () => {
    const document: Json = structuredClone(KEEP);
    document.sources.note.args = { id: '1', kind: 'a' };
    const app = await leaveWithText(document);

    await app.send(replace('/sources/note/args', { kind: 'a', id: '1' }));
    await app.core.parts.routes.navigate('record', {});
    await app.runtime.idle();

    expect(app.questions).toEqual([]);
    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Grace' });
  });

  it('comes back when a batch removes the page in front of it', async () => {
    const document: Json = structuredClone(KEEP);
    document.sources.note.args = { id: '1', currency: '{{ $app.currency }}' };
    const app = await leaveWithText(document);

    await app.send(remove('/pages/help'));
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('record');
    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Grace' });
    expect(app.core.parts.routes.keptTexts()).toEqual([]);
  });

  it('does not come back into another record', async () => {
    const app = await leaveWithText();

    await app.send(replace('/sources/note/args/id', '2'));
    await app.core.parts.routes.navigate('record', {});
    await app.runtime.idle();

    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Ada' });
    expect(app.core.parts.routes.keptTexts()).toEqual([]);
  });

  it('stays after an approved batch that fails', async () => {
    const app = await leaveWithText();
    const fault = new Error('a fault of the library');
    vi.spyOn(app.core, 'newSurfaceKey').mockImplementationOnce(() => {
      throw fault;
    });
    // The open page goes too, so the app needs the key of another page.
    const batch = [
      replace('/start', 'pages.notes'),
      remove('/pages/record'),
      remove('/pages/help'),
    ];

    await expect(app.send(...batch)).rejects.toBe(fault);

    expect(app.core.parts.routes.keptTexts()).toMatchObject([
      { pageId: 'record', paths: ['customer'] },
    ]);
  });
});

describe('the typed text of an open dialog', () => {
  async function openAsk(edit: (document: Json) => void = () => undefined) {
    const document = structuredClone(FREE);
    document.pages.notes.body.push(button('ask', { on: { click: 'handlers.openAsk' } }));
    edit(document);
    const app = runAgentApp({ document });
    app.page.send('ask', 'click');
    app.dialog.type('answer', 'Yes');
    return app;
  }

  it('needs the answer when the dialog or the page behind it goes away', async () => {
    const first = await openAsk();
    await first.send(
      replace('/handlers/openAsk', [{ effect: 'closeDialog' }]),
      remove('/dialogs/ask'),
    );

    expect(typedReasons(first.questions)).toEqual(['dialogs.ask']);

    const second = await openAsk();
    await second.send(replace('/start', 'pages.help'), remove('/pages/notes'));

    expect(typedReasons(second.questions)).toEqual(['dialogs.ask']);
    expect(second.dialog.view()).toBeUndefined();
  });

  it('shows the host the change that closes the dialog, and not only its new title', async () => {
    const app = await openAsk();
    await app.send(
      replace('/dialogs/ask/title', 'One question'),
      replace('/start', 'pages.help'),
      remove('/pages/notes'),
    );

    expect(app.questions[0].reasons).toMatchObject([{ kind: 'typedText', dialog: 'dialogs.ask' }]);
    expect(app.questions[0].reasons[0].changes).toEqual(
      expect.arrayContaining([
        { path: '/pages/notes', change: 'removed' },
        { path: '/dialogs/ask/title', change: 'changed' },
      ]),
    );
  });

  it('does not name a change of the page behind a dialog that closes for another reason', async () => {
    const app = await openAsk((document) => {
      document.dialogs.ask.body.push(button('pay', { on: { click: 'handlers.pay' } }));
      document.handlers.pay = [{ effect: 'request', request: 'requests.orders.archive' }];
    });

    await app.send(
      replace('/handlers/pay', [{ effect: 'closeDialog' }]),
      replace('/pages/notes/path', '/my-notes'),
    );

    expect(app.questions[0].reasons).toContainEqual({
      kind: 'typedText',
      dialog: 'dialogs.ask',
      changes: [{ path: '/handlers/pay', change: 'changed' }],
    });
  });

  it('names a change outside of the dialog that closes it, and not the page behind it', async () => {
    const app = await openAsk((document) => {
      document.dialogs.ask.body.push(button('pay', { on: { click: 'handlers.pay' } }));
      document.handlers.pay = [
        { effect: 'request', request: 'requests.orders.archive', args: { status: 'open' } },
      ];
    });
    app.page.type('note', 'Milk');

    await app.send(replace('/handlers/pay/0/args/status', 'closed'));

    expect(app.questions[0].reasons).toContainEqual({
      kind: 'typedText',
      dialog: 'dialogs.ask',
      changes: [{ path: '/handlers/pay', change: 'changed' }],
    });
    expect(typedReasons(app.questions)).toEqual(['dialogs.ask']);
    expect(app.dialog.view()).toBeUndefined();
    expect(dataOf(app.runtime)).toMatchObject({ note: 'Milk' });
  });

  it('stays after a change that needs no answer', async () => {
    const app = await openAsk();

    await app.send(replace('/dialogs/ask/title', 'One question'));

    expect(app.questions).toEqual([]);
    expect(app.dialog.view().store.getState().data).toMatchObject({ answer: 'Yes' });
  });
});

describe('the second check after the answer', () => {
  it('asks one more time about text that the user typed while the host decided', async () => {
    const answers = [lateAnswer(), lateAnswer()];
    const waiting = answers.map(({ answer }) => answer);
    const app = runAgentApp({
      answers: ORDER_ANSWERS,
      answer: () => (waiting.shift() as () => Promise<unknown>)(),
    });
    await openOrder(app);
    const result = app.send(take('pages.order', 'customer'));
    await Promise.resolve();
    await Promise.resolve();
    app.page.type('customer', 'Grace');
    answers[0].give(true);
    for (let count = 0; count < 20; count += 1) {
      await Promise.resolve();
    }

    expect(app.questions).toHaveLength(2);
    expect(typedReasons(app.questions.slice(0, 1))).toEqual([]);
    // The second question has each reason, also the one of the first question.
    expect(app.questions[1].reasons.map(({ kind }) => kind).sort()).toEqual([
      'request',
      'typedText',
    ]);
    expect(app.page.widget('customer')).toBeDefined();

    answers[1].give(false);

    expect(codesOf(await result)).toEqual(['CHANGE_NOT_APPROVED', 'CHANGE_NOT_APPROVED']);
    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Grace' });
  });

  it('asks one more time about another input that the user filled meanwhile', async () => {
    const answers = [lateAnswer(), lateAnswer()];
    const waiting = answers.map(({ answer }) => answer);
    const app = runAgentApp({
      document: FREE,
      answer: () => (waiting.shift() as () => Promise<unknown>)(),
    });
    app.page.type('note', 'Milk');
    const result = app.send(take('pages.notes', 'note'), take('pages.notes', 'other'));
    await Promise.resolve();
    // The first input is lost already in the first question.
    app.page.type('note', 'Milk and bread');
    app.page.type('other', 'A long text');
    answers[0].give(true);
    answers[1].give(false);

    expect(codesOf(await result)).toEqual(['CHANGE_NOT_APPROVED']);
    expect(app.questions).toHaveLength(2);
    expect(dataOf(app.runtime)).toMatchObject({ other: 'A long text' });
  });

  it('asks one more time about a page that the user opened and left with text', async () => {
    const document = structuredClone(agentDocument) as Json;
    document.pages.order.draft.leave = 'keep';
    const answers = [lateAnswer(), lateAnswer()];
    const waiting = answers.map(({ answer }) => answer);
    const app = runAgentApp({
      document,
      answers: ORDER_ANSWERS,
      answer: () => (waiting.shift() as () => Promise<unknown>)(),
    });
    const result = app.send(
      replace('/handlers/openOrder', [{ effect: 'closeDialog' }]),
      remove('/pages/order'),
    );
    await openOrder(app);
    app.page.type('customer', 'Grace');
    await app.core.parts.routes.navigate('help', {});
    answers[0].give(true);
    answers[1].give(true);

    expect(codesOf(await result)).toBe('applied');
    expect(app.questions).toHaveLength(2);
    expect(typedReasons(app.questions)).toEqual(['pages.order']);
    expect(app.core.getState().route.page).toBe('help');
  });

  it.each<[string, (app: AgentApp) => unknown]>([
    ['confirm', () => undefined],
    // Then the app keeps the text of both records.
    ['keep', ({ core }) => core.parts.routes.navigate('help', {})],
  ])('asks one more time about the same input of another record with `%s`', async (leave, end) => {
    const document = structuredClone(agentDocument) as Json;
    document.pages.order.draft.leave = leave;
    const answers = [lateAnswer(), lateAnswer()];
    const waiting = answers.map(({ answer }) => answer);
    const app = runAgentApp({
      document,
      answers: { ...ORDER_ANSWERS, 'orders.get': [ORDER, ORDER], 'stock.list': [{}, {}] },
      answer: () => (waiting.shift() as () => Promise<unknown>)(),
    });
    await openOrder(app);
    app.page.type('customer', 'Grace');
    const result = app.send(
      replace('/handlers/openOrder', [{ effect: 'closeDialog' }]),
      remove('/pages/order'),
    );
    await Promise.resolve();
    const navigation = app.core.parts.routes.navigate('order', { params: { id: '2' } });
    await Promise.resolve();
    app.core.parts.routes.answerLeave('leave');
    await navigation;
    await app.runtime.idle();
    app.page.type('customer', 'Alan');
    await end(app);
    answers[0].give(true);
    answers[1].give(true);

    expect(codesOf(await result)).toBe('applied');
    expect(app.questions).toHaveLength(2);
  });

  it('asks one more time about another record of a page whose text the app keeps', async () => {
    const document = structuredClone(agentDocument) as Json;
    document.pages.order.draft.leave = 'keep';
    const answers = [lateAnswer(), lateAnswer()];
    const waiting = answers.map(({ answer }) => answer);
    const app = runAgentApp({
      document,
      answers: { ...ORDER_ANSWERS, 'orders.get': [ORDER, ORDER], 'stock.list': [{}, {}] },
      answer: () => (waiting.shift() as () => Promise<unknown>)(),
    });
    const { navigate } = app.core.parts.routes;
    await openOrder(app);
    app.page.type('customer', 'Grace');
    await navigate('help', {});
    const result = app.send(
      replace('/handlers/openOrder', [{ effect: 'closeDialog' }]),
      remove('/pages/order'),
    );
    await Promise.resolve();
    await navigate('order', { params: { id: '2' } });
    await app.runtime.idle();
    app.page.type('customer', 'Alan');
    await navigate('help', {});
    answers[0].give(true);
    answers[1].give(true);

    expect(codesOf(await result)).toBe('applied');
    expect(app.questions).toHaveLength(2);
    // The two records of the page give one reason, and no request belongs to it.
    const reasons = app.questions[1].reasons.filter(({ kind }) => kind === 'typedText');
    expect(reasons).toHaveLength(1);
    expect(reasons[0]).not.toHaveProperty('requests');
  });

  it('refuses when a live value of the question changed meanwhile', async () => {
    const late = lateAnswer();
    const app = runAgentApp({ answer: late.answer });
    const result = app.send(
      replace('/pages/help/title', 'Questions'),
      setApp('app.warehouse', 'south'),
    );
    await Promise.resolve();
    app.page.type('status', 'closed');
    app.core.update((state) => ({ ...state, app: { ...state.app, warehouse: 'west' } }));
    late.give(true);

    expect(await result).toEqual({
      ok: false,
      issues: [
        {
          code: 'LIVE_VALUE_CHANGED',
          severity: 'error',
          message:
            'The live value at "app.warehouse" changed while the host decided about the batch.',
          operation: 1,
          path: '/1/path',
          pathIn: 'operations',
        },
      ],
    });
    expect(app.runtime.document).toEqual(agentDocument);
    expect(app.runtime.getAppValues()).toMatchObject({ warehouse: 'west' });
  });
});

/** Changes a widget of the page with the notes. */
function change2(name: string, keys: Json): Json {
  return put('pages.notes', input(name, keys));
}
