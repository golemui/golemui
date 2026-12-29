import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { lateAnswer } from '../testing/run-app.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, repeater, type Json } from '../testing/widgets.js';
import {
  type AgentApp,
  codesOf,
  put,
  remove,
  replace,
  runAgentApp,
  setApp,
  take,
} from './agent.spec.utils.js';
import { createDocumentReader } from './document-reader.js';
import { type OpenRun, readerWithRuns, unknownRunsOf } from './open-runs.js';

const PAY = (to: string): Json => ({
  effect: 'request',
  request: 'requests.orders.update',
  args: { to },
});
const ASK = { effect: 'openDialog', id: 'answer', dialog: 'dialogs.sure' };

/** A button that asks and then sends a value. A request that only the user starts gets it. */
const documentWith = (steps: Json[], more: Json = {}): Json => ({
  formatVersion: 1,
  start: 'pages.home',
  app: { filter: 'ada', region: 'north' },
  sources: {
    person: { request: 'requests.orders.list', args: { id: '1' }, auto: true },
    ...more.sources,
  },
  handlers: {
    pay: steps,
    yes: [{ effect: 'closeDialog', result: true }],
    choose: [{ effect: 'set', path: 'app.region', value: 'south' }],
  },
  pages: {
    home: {
      path: '/',
      uses: ['sources.person'],
      body: [button('pay', { on: { click: 'handlers.pay' } }), ...(more.body ?? [])],
    },
    help: { path: '/help', body: [button('choose', { on: { click: 'handlers.choose' } })] },
  },
  dialogs: {
    sure: { title: 'Sure?', body: [button('yes', { on: { click: 'handlers.yes' } })] },
  },
});

/** Opens the dialog of a handler, and then replaces the steps of this handler. */
async function runWithOldSteps(document: Json) {
  const app = runAgentApp({
    document,
    answers: { 'orders.list': [{ name: 'Ada' }, { name: 'Ada' }], 'orders.update': [{}] },
  });
  await app.runtime.idle();
  app.page.send('pay', 'click');
  expect(codesOf(await app.send(replace('/handlers/pay', [ASK, PAY('fixed')])))).toBe('applied');
  app.questions.length = 0;
  return app;
}

const reasonsIn = ({ questions }: AgentApp) => questions.flatMap(({ reasons }) => reasons);

describe('a run whose handler has other steps now', () => {
  it.each<[string, Json[], Json, Json]>([
    [
      'a live value that only the old steps read',
      [ASK, PAY('{{ $app.filter }}')],
      setApp('app.filter', 'eve'),
      { kind: 'appValue', requests: ['orders.update'] },
    ],
    [
      'a source that the page and the old steps read, one time',
      [ASK, PAY('{{ $sources.person.data.name }}')],
      replace('/sources/person/args/id', '2'),
      { kind: 'request', page: 'pages.home', requests: ['orders.update'] },
    ],
    [
      'a step of another page that writes a key of the old steps',
      [ASK, PAY('{{ $app.region }}')],
      replace('/handlers/choose/0/value', 'east'),
      { kind: 'request', page: 'pages.home', requests: ['orders.update'] },
    ],
  ])('needs the answer of the host for %s', async (_what, steps, operation, reason) => {
    const app = await runWithOldSteps(documentWith(steps));

    await app.send(operation);

    expect(reasonsIn(app)).toMatchObject([reason]);
    expect(JSON.stringify(app.questions)).not.toContain('\\u0000');
  });

  it('needs no answer any more after its end', async () => {
    const app = await runWithOldSteps(documentWith([ASK, PAY('{{ $app.filter }}')]));
    app.dialog.send('yes', 'click');
    await app.runtime.idle();

    await app.send(setApp('app.filter', 'eve'));

    expect(app.calls.find(({ request }) => request === 'orders.update')?.args).toEqual({
      to: 'ada',
    });
    expect(app.questions).toEqual([]);
  });

  it('needs no answer for a part that it does not read', async () => {
    const app = await runWithOldSteps(documentWith([ASK, PAY('{{ $app.filter }}')]));

    await app.send(replace('/pages/help/path', '/questions'), setApp('app.region', 'east'));

    expect(app.questions).toEqual([]);
  });

  it('leaves the other pages with their own reads of the steps that did not change', async () => {
    const document = documentWith(
      [ASK, { effect: 'set', path: 'app.region', value: '{{ $event.data.to }}' }],
      { body: [input('to')] },
    );
    document.handlers.send = [PAY('{{ $app.region }}')];
    document.pages.help.body.push(button('send', { on: { click: 'handlers.send' } }));
    const app = runAgentApp({ document, answers: { 'orders.list': [{}] } });
    await app.runtime.idle();
    app.page.send('pay', 'click');
    await app.send(replace('/handlers/pay/0', { effect: 'openDialog', dialog: 'dialogs.sure' }));
    app.questions.length = 0;

    await app.send(put('pages.home', input('to', { label: 'To' })));

    expect(reasonsIn(app)).toMatchObject([{ kind: 'request', page: 'pages.help' }]);
  });

  it('counts also after a batch removed its page', async () => {
    const late = lateAnswer();
    const document = documentWith([
      { effect: 'request', request: 'requests.orders.list', id: 'first' },
      PAY('{{ $app.filter }}'),
    ]);
    const app = runAgentApp({
      document,
      answers: { 'orders.list': [{}, late.answer], 'orders.update': [{}] },
    });
    await app.runtime.idle();
    app.page.send('pay', 'click');
    await app.send(replace('/start', 'pages.help'), remove('/pages/home'));
    app.questions.length = 0;

    await app.send(setApp('app.filter', 'eve'));

    expect(reasonsIn(app)).toMatchObject([{ kind: 'appValue', requests: ['orders.update'] }]);
    late.give({});
    await app.runtime.idle();
  });

  it('still has the password that the user typed on the old page', async () => {
    const password = input('password', { props: { autocomplete: 'current-password' } });
    const send = {
      effect: 'request',
      request: 'requests.orders.list',
      args: { server: '{{ $app.filter }}', password: '{{ $event.data.password }}' },
    };
    const app = await runWithOldSteps(documentWith([ASK, send], { body: [password] }));
    await app.send(take('pages.home', 'password'), put('pages.home', button('other')));
    app.questions.length = 0;

    await app.send(setApp('app.filter', 'other.example'));

    expect(reasonsIn(app)).toEqual([{ kind: 'appValue', page: 'pages.home', changes: [] }]);
  });
});

const LIST: Json = { effect: 'request', request: 'requests.orders.list' };
const PASSWORD = input('password', { props: { autocomplete: 'current-password' } });

/** An agent can start this request, so only the secret value in it needs the host. */
const SEND_SECRET: Json = {
  effect: 'request',
  request: 'requests.orders.get',
  args: { server: '{{ $app.filter }}', password: '{{ $event.data.password }}' },
};

/** Makes an app whose buttons have the names of the handlers that they start. */
function appWith(handlers: Json, body: readonly Json[], more: Json = {}): Json {
  const buttonFor = (id: string) => button(id, { on: { click: `handlers.${id}` } });
  return {
    formatVersion: 1,
    start: more.start ?? 'pages.home',
    app: { filter: 'ada', region: 'north' },
    ...(more.sources === undefined ? {} : { sources: more.sources }),
    handlers: { yes: [{ effect: 'closeDialog', result: true }], ...handlers },
    pages: {
      home: {
        path: '/',
        body: body.map((widget) => (typeof widget === 'string' ? buttonFor(widget) : widget)),
        ...more.home,
      },
      help: { path: '/help/:id/:other', body: ['send'].map(buttonFor), ...more.help },
    },
    dialogs: { sure: { body: [...(more.dialog ?? []), buttonFor('yes')] } },
  };
}

/** The first request `orders.list` never ends, so its run waits there. */
async function runWithNoEnd(document: Json): Promise<AgentApp> {
  const app = runAgentApp({
    document: { ...document, handlers: { send: [PAY('fixed')], ...document.handlers } },
    answers: { 'orders.list': [new Promise(() => undefined)], 'orders.get': [{ name: 'Ada' }] },
  });
  await new Promise((resolve) => setTimeout(resolve));
  return app;
}

const reasonsAfter = async (app: AgentApp, ...operations: Json[]) => {
  app.questions.length = 0;
  expect(codesOf(await app.send(...operations))).toBe('applied');
  return reasonsIn(app);
};

describe('what the old steps of a run do to the page and the dialog of now', () => {
  const ASK_AND_CHOOSE = [
    ASK,
    { effect: 'set', path: 'app.region', value: '{{ $results.answer }}' },
  ];

  it.each<[string, Json, (app: AgentApp) => void, Json, Json, Json]>([
    [
      'write a value into an input that another button sends',
      appWith(
        {
          fill: [LIST, { effect: 'formData', path: 'to', value: '{{ $app.filter }}' }],
          pay: [PAY('{{ $event.data.to }}')],
        },
        [input('to'), 'fill', 'pay'],
      ),
      ({ page }) => page.send('fill', 'click'),
      replace('/handlers/fill', [{ effect: 'formData', path: 'to', value: 'x' }]),
      setApp('app.filter', 'eve'),
      { kind: 'appValue', requests: ['orders.update'] },
    ],
    [
      'write a text next to an input that another button sends',
      appWith(
        {
          check: [LIST, { effect: 'formErrors', issues: { to: 'Write {{ $app.filter }}' } }],
          pay: [PAY('{{ $event.data.to }}')],
        },
        [input('to'), 'check', 'pay'],
      ),
      ({ page }) => page.send('check', 'click'),
      replace('/handlers/check', [{ effect: 'formErrors', issues: { to: 'Write x' } }]),
      setApp('app.filter', 'eve'),
      { kind: 'appValue', requests: ['orders.update'] },
    ],
    [
      'end a dialog whose result another page sends',
      appWith(
        {
          ask: ASK_AND_CHOOSE,
          yes: [LIST, { effect: 'closeDialog', result: '{{ $app.filter }}' }],
          send: [PAY('{{ $app.region }}')],
        },
        ['ask'],
      ),
      ({ page, dialog }) => {
        page.send('ask', 'click');
        dialog.send('yes', 'click');
      },
      replace('/handlers/yes', [{ effect: 'closeDialog', result: 'fixed' }]),
      setApp('app.filter', 'eve'),
      { kind: 'appValue', requests: ['orders.update'] },
    ],
    [
      'check the form with the validators of now',
      appWith({ pay: [ASK, { effect: 'validate' }, PAY('fixed')] }, [
        input('to', { validator: { type: 'string', required: true } }),
        'pay',
      ]),
      ({ page }) => page.send('pay', 'click'),
      replace('/handlers/pay', [ASK]),
      put('pages.home', input('to')),
      { kind: 'request', page: 'pages.home', requests: ['orders.update'] },
    ],
    [
      'read a source that the page names in `uses`',
      appWith({ pay: [ASK, PAY('{{ $sources.person.data.name }}')] }, ['pay'], {
        home: { uses: ['sources.person'] },
        sources: { person: { request: 'requests.orders.get', auto: true } },
      }),
      ({ page }) => page.send('pay', 'click'),
      replace('/handlers/pay', [ASK]),
      replace('/pages/home/uses', []),
      { kind: 'request', page: 'pages.home', requests: ['orders.update'] },
    ],
    [
      'read a param of the address',
      appWith({ pay: [ASK, PAY('{{ $route.params.id }}')] }, ['pay'], {
        start: 'pages.help',
        home: { path: '/orders/:id/:other' },
        help: { path: '/' },
      }),
      ({ page }) => page.send('pay', 'click'),
      replace('/handlers/pay', [ASK]),
      replace('/pages/home/path', '/orders/:other/:id'),
      {
        kind: 'request',
        page: 'pages.home',
        changes: [{ path: '/pages/home/path', change: 'changed' }],
      },
    ],
    [
      'fail, so that another request sends the state of the handler',
      appWith(
        {
          load: [LIST, { ...LIST, args: { id: '{{ $app.filter }}' } }],
          pay: [PAY('{{ $handlers.load.status }}')],
        },
        ['load', 'pay'],
      ),
      ({ page }) => page.send('load', 'click'),
      replace('/handlers/load', [LIST]),
      setApp('app.filter', 'eve'),
      { kind: 'appValue', requests: ['orders.update'] },
    ],
  ])('%s', async (_what, document, start, newSteps, operation, reason) => {
    const app = await runWithNoEnd(document);
    await app.core.parts.routes.navigate('home', { params: { id: '1', other: '2' } });
    start(app);
    expect(codesOf(await app.send(newSteps))).toBe('applied');

    expect(await reasonsAfter(app, operation)).toMatchObject([reason]);
  });

  it('add what only they read to the reason of their page', async () => {
    const app = await runWithNoEnd(appWith({ pay: [ASK, PAY('{{ $app.filter }}')] }, ['pay']));
    app.page.send('pay', 'click');
    const archive = { effect: 'request', request: 'requests.orders.archive', args: {} };
    await app.send(replace('/handlers/pay', [ASK, archive]));

    const reasons = await reasonsAfter(
      app,
      put('pages.home', button('pay', { label: 'Pay now', on: { click: 'handlers.pay' } })),
      replace('/app/filter', 'eve'),
    );

    expect(reasons).toEqual([
      {
        kind: 'request',
        page: 'pages.home',
        changes: [
          { page: 'pages.home', uid: 'pay', change: 'changed' },
          { path: '/app/filter', change: 'changed' },
        ],
        requests: ['orders.archive', 'orders.update'],
      },
    ]);
  });

  it('count when the run starts during the question, and then the host decides again', async () => {
    const answers: ((isApproved: boolean) => void)[] = [];
    const app = runAgentApp({
      document: appWith({ pay: [ASK, PAY('{{ $app.filter }}')], send: [PAY('fixed')] }, ['pay']),
      answer: () => new Promise<boolean>((resolve) => answers.push(resolve)),
    });
    const nextTask = () => new Promise((resolve) => setTimeout(resolve));
    const batch = app.send(
      replace('/handlers/pay/1/args', { to: 'fixed' }),
      setApp('app.filter', 'eve'),
    );
    await nextTask();
    app.page.send('pay', 'click');

    answers[0](true);
    await nextTask();

    const request = { kind: 'request', page: 'pages.home', requests: ['orders.update'] };
    const appValue = { kind: 'appValue', changes: [], requests: ['orders.update'] };
    expect(app.questions.map(({ reasons }) => reasons)).toMatchObject([
      [request],
      [request, appValue],
    ]);
    answers[1](true);
    expect(codesOf(await batch)).toBe('applied');
  });

  it('give one reason for the page and its run', async () => {
    const app = await runWithNoEnd(
      appWith({ pay: [ASK, PAY('{{ $app.region }}')], choose: ASK_AND_CHOOSE }, ['pay', 'choose']),
    );
    app.page.send('pay', 'click');
    await app.send(replace('/handlers/pay', [ASK, PAY('{{ $app.region }}'), LIST]));

    const reasons = await reasonsAfter(
      app,
      replace('/handlers/choose/1/value', 'east'),
      replace('/handlers/pay/1', PAY('x')),
    );

    expect(reasons).toMatchObject([
      { kind: 'request', page: 'pages.home', requests: ['orders.update'] },
    ]);
    expect(reasons[0].changes).toHaveLength(2);
  });

  it('count for each one of two runs', async () => {
    const app = await runWithNoEnd(
      appWith(
        {
          first: [LIST, PAY('{{ $app.filter }}')],
          second: [ASK, PAY('{{ $app.region }}')],
        },
        ['first', 'second'],
      ),
    );
    app.page.send('first', 'click');
    app.page.send('second', 'click');
    await app.send(replace('/handlers/first', [LIST]), replace('/handlers/second', [ASK]));

    for (const path of ['app.filter', 'app.region']) {
      const reasons = await reasonsAfter(app, setApp(path, 'other'));
      expect(reasons).toMatchObject([{ kind: 'appValue', requests: ['orders.update'] }]);
    }
  });

  it('do not hide what another handler reads of its own event', async () => {
    const app = await runWithNoEnd(
      appWith(
        {
          wait: [LIST],
          choose: [{ effect: 'set', path: 'app.region', value: '{{ $event.data.note }}' }],
          send: [PAY('{{ $app.region }}')],
        },
        ['wait', 'choose', input('note')],
      ),
    );
    app.page.send('wait', 'click');
    await app.send(replace('/handlers/wait', [ASK]));

    const reasons = await reasonsAfter(
      app,
      put('pages.home', input('note', { label: 'Your note' })),
    );

    expect(reasons).toMatchObject([{ kind: 'request', page: 'pages.help' }]);
  });

  it('need no answer for what only an input of the page reads', async () => {
    const app = await runWithNoEnd(
      appWith({ pay: [ASK, PAY('{{ $event.data.note }}')], send: [LIST], other: [PAY('other')] }, [
        'pay',
        input('note', { label: '{{ $app.filter }}' }),
        repeater('rows', [button('other', { on: { click: 'handlers.other' } })]),
      ]),
    );
    app.page.send('pay', 'click');
    await app.send(replace('/handlers/pay', [ASK]), take('pages.home', 'rows'));

    expect(await reasonsAfter(app, setApp('app.filter', 'eve'))).toEqual([]);
    expect(await reasonsAfter(app, replace('/handlers/other/0/args/to', 'x'))).toEqual([]);
  });

  it('are no place of the document in the changes that the host gets', async () => {
    const app = await runWithNoEnd(
      appWith({ ask: ASK_AND_CHOOSE, send: [LIST] }, ['ask'], { help: { path: '/:name' } }),
    );
    app.page.send('ask', 'click');
    await app.send(replace('/handlers/ask', [ASK]));

    const reasons = await reasonsAfter(app, replace('/handlers/send', [PAY('{{ $app.region }}')]));

    expect(reasons).toMatchObject([{ kind: 'request', page: 'pages.help' }]);
    expect(JSON.stringify(reasons)).not.toContain('\\u0000');
  });
});

describe('a run with a secret value', () => {
  const NEEDS_ANSWER = [{ kind: 'appValue', page: 'pages.home', changes: [] }];

  it('keeps it after a batch removed only the input', async () => {
    const app = await runWithNoEnd(appWith({ pay: [ASK, SEND_SECRET] }, [PASSWORD, 'pay']));
    app.page.type('password', 'secret');
    app.page.send('pay', 'click');
    await app.send(take('pages.home', 'password'));

    expect(await reasonsAfter(app, setApp('app.filter', 'other.example'))).toEqual(NEEDS_ANSWER);
  });

  it('gives a reason of its own when one batch changes its page and a value that it reads', async () => {
    const app = await runWithNoEnd(appWith({ pay: [ASK, SEND_SECRET] }, [PASSWORD, 'pay']));
    app.page.send('pay', 'click');

    const reasons = await reasonsAfter(
      app,
      take('pages.home', 'password'),
      replace('/handlers/pay', [LIST]),
      setApp('app.filter', 'other.example'),
    );

    expect(reasons).toMatchObject([
      { kind: 'sensitiveInput', page: 'pages.home' },
      ...NEEDS_ANSWER,
    ]);
  });

  it('has the value of an input that a step made secret', async () => {
    const hide = {
      effect: 'formProp',
      uid: 'password',
      prop: 'autocomplete',
      value: 'one-time-code',
    };
    const document = appWith({ hide: [hide], pay: [ASK, SEND_SECRET] }, [
      input('password'),
      'hide',
      'pay',
    ]);
    const app = await runWithNoEnd(document);
    app.page.send('pay', 'click');
    await app.send(replace('/handlers/pay', [ASK]));

    expect(await reasonsAfter(app, setApp('app.filter', 'other.example'))).toEqual(NEEDS_ANSWER);
  });

  const SEND_RESULT = {
    ...SEND_SECRET,
    args: { server: '{{ $app.filter }}', password: '{{ $results.answer.password }}' },
  };

  it.each<[string, Json[]]>([
    ['a dialog', [ASK, LIST, SEND_RESULT]],
    ['a dialog that opens after an error', [{ ...LIST, onError: [ASK, SEND_RESULT] }]],
  ])('can get it from %s, also from an input that a batch added later', async (_what, steps) => {
    const app = await runWithNoEnd(appWith({ pay: steps }, ['pay'], { dialog: [input('user')] }));
    app.page.send('pay', 'click');
    await app.send(replace('/handlers/pay', [LIST]));
    await app.send(put('dialogs.sure', PASSWORD));
    await app.send(take('dialogs.sure', 'password'));

    expect(await reasonsAfter(app, setApp('app.filter', 'other.example'))).toEqual(NEEDS_ANSWER);
  });

  it.each<[string, Json]>([
    ['a text', { effect: 'formData', path: 'note', value: '{{ $app.filter }}' }],
    ['an error', { effect: 'formErrors', issues: { note: '{{ $app.filter }}' } }],
  ])('writes %s next to the input for the password', async (_what, step) => {
    const app = await runWithNoEnd(
      appWith({ show: [LIST, step] }, [PASSWORD, input('note'), 'show']),
    );
    app.page.send('show', 'click');
    await app.send(replace('/handlers/show', [LIST]));

    expect(await reasonsAfter(app, setApp('app.filter', 'other.example'))).toEqual(NEEDS_ANSWER);
  });

  it('can start while the host decides about the batch that removes the input', async () => {
    let endQuestion = (_isApproved: boolean): void => undefined;
    const app = runAgentApp({
      document: appWith({ pay: [ASK, SEND_SECRET], send: [LIST] }, [PASSWORD, 'pay']),
      answer: () => new Promise<boolean>((resolve) => (endQuestion = resolve)),
    });
    const removed = app.send(take('pages.home', 'password'));
    await new Promise((resolve) => setTimeout(resolve));
    app.page.send('pay', 'click');
    endQuestion(true);
    await removed;

    void app.send(setApp('app.filter', 'other.example'));
    await new Promise((resolve) => setTimeout(resolve));

    expect(app.questions.at(-1)?.reasons).toEqual(NEEDS_ANSWER);
  });
});

describe('a run in an app of another widget set', () => {
  /** Gives each widget type a name that the widget set of the other specs does not have. */
  const withOtherTypes = (value: Json): Json =>
    JSON.parse(
      JSON.stringify(value).replaceAll('"textinput"', '"field"').replaceAll('"button"', '"press"'),
    );
  const { textinput, button: buttonEntry } = CATALOG;
  const catalog = { field: textinput, press: buttonEntry };

  async function openRunOf(steps: Json[]) {
    const app = runAgentApp({
      document: withOtherTypes(appWith({ send: [LIST], pay: steps }, [PASSWORD, 'pay'])),
      options: { catalog },
      answers: { 'orders.list': [new Promise(() => undefined)], 'orders.get': [{}] },
    });
    await app.runtime.idle();
    app.page.type('password', 'secret');
    app.page.send('pay', 'click');
    return app;
  }

  it('needs the answer of the host for a change of what the run sends', async () => {
    const app = await openRunOf([ASK, PAY('{{ $app.filter }}')]);
    await app.send(replace('/handlers/pay', [LIST]));

    expect(await reasonsAfter(app, setApp('app.filter', 'other.example'))).toMatchObject([
      { kind: 'appValue', requests: ['orders.update'] },
    ]);
  });

  it('keeps the secret value of the run', async () => {
    const app = await openRunOf([ASK, SEND_SECRET]);
    await app.send(take('pages.home', 'password'));

    expect(await reasonsAfter(app, setApp('app.filter', 'other.example'))).toEqual([
      { kind: 'appValue', page: 'pages.home', changes: [] },
    ]);
  });

  it('adds no widget type that the document does not have', () => {
    const document = withOtherTypes(appWith({ pay: [ASK] }, [PASSWORD, 'pay'])) as AppDocument;
    const askedTypes = new Set<string>();
    const askedCatalog = new Proxy(catalog, {
      get(target, type) {
        askedTypes.add(String(type));
        return Reflect.get(target, type) as unknown;
      },
    });
    const run: OpenRun = {
      surface: 'pages.home',
      handlerId: 'pay',
      steps: [],
      hasSecret: true,
    };
    const rules = { requests: new Map(), catalog: askedCatalog };
    const reader = readerWithRuns(document, rules, [run, { ...run, hasSecret: false }]);

    expect(reader.surfaces.map((name) => reader.protectionOf(name).hasSecretInput)).toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
    expect([...askedTypes].filter((type) => type === 'textinput' || type === 'button')).toEqual([]);
  });
});

describe('a start that waits for another run', () => {
  /** Types two times, so that the second start of `check` waits. */
  async function appWithWaitingStart(body: readonly Json[]) {
    const user = input('user', { on: { change: 'handlers.check' } });
    const app = await runWithNoEnd(appWith({ check: [LIST], send: [LIST] }, [user, ...body]));
    app.page.type('password', 'secret');
    app.page.type('user', 'a');
    app.page.type('user', 'ab');
    return app;
  }

  it('needs the answer of the host for the steps that it gets', async () => {
    const app = await appWithWaitingStart([input('password')]);

    const reasons = await reasonsAfter(
      app,
      put('pages.home', input('user')),
      replace('/handlers/check', [PAY('eve')]),
    );

    expect(reasons).toMatchObject([
      { kind: 'request', page: 'pages.home', requests: ['orders.update'] },
    ]);
  });

  it('has the password of its event after a batch removed the input', async () => {
    const app = await appWithWaitingStart([PASSWORD]);
    await app.send(take('pages.home', 'password'));

    expect(await reasonsAfter(app, replace('/handlers/check', [SEND_SECRET]))).toMatchObject([
      { kind: 'sensitiveInput', page: 'pages.home' },
    ]);
  });

  it('does not count when another start took its place', async () => {
    const app = await appWithWaitingStart([input('password')]);
    app.page.type('user', 'abc');

    expect(app.core.parts.handlers.openRuns()).toHaveLength(2);
  });
});

describe('unknownRunsOf', () => {
  const document = appWith({ pay: [ASK], send: [LIST] }, ['pay', PASSWORD]) as AppDocument;
  const rules = { requests: new Map(), catalog: {} };
  const readers = [document, document].map((each) => createDocumentReader(each, rules));
  const run = {
    surface: 'pages.home',
    handlerId: 'pay',
    steps: document.handlers?.['pay'],
    hasSecret: true,
  } as const;

  it('leaves out the runs that both documents have', () => {
    expect(unknownRunsOf([run, { ...run, steps: undefined }], readers)).toEqual([]);
  });

  it.each<[string, Partial<OpenRun>]>([
    ['other steps', { steps: [] }],
    ['another page', { surface: 'pages.help' }],
    ['a page that is gone', { surface: 'pages.none' }],
    ['a handler that is gone', { handlerId: 'none', steps: undefined }],
  ])('gives a run with %s, and two equal ones one time', (_what, difference) => {
    const unknown = { ...run, ...difference };

    expect(unknownRunsOf([unknown, run, structuredClone(unknown)], readers)).toEqual([unknown]);
  });

  it.each([0, 1])('gives a run that only one of the two documents knows', (index) => {
    const emptyDocument = { ...document, pages: { help: document.pages['help'] } };
    const emptyReader = createDocumentReader(emptyDocument, rules);
    const changed = readers.map((reader, each) => (each === index ? emptyReader : reader));

    expect(unknownRunsOf([run], changed)).toEqual([run]);
  });

  it('gives a run with a secret value that no input of its page has now', () => {
    const { dialogs, ...others } = document;
    const home = { path: '/', body: document.pages['home'].body.slice(0, 1) };
    const changed = { ...others, dialogs, pages: { ...document.pages, home } };
    const withNoSecret = [createDocumentReader(changed, rules), readers[1]];

    expect(unknownRunsOf([run, { ...run, hasSecret: false }], withNoSecret)).toEqual([run]);
  });
});
