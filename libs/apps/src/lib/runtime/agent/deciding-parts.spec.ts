import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import type { AppChangeToApprove } from '../app-runtime-options.js';
import { agentRequests } from '../fixtures/agent-app.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { createDocumentReader } from './document-reader.js';
import { add, codesOf, ORDER, remove, replace, runAgentApp, setApp } from './agent.spec.utils.js';

/** The page `help` needs no answer, and the page `pay` sends the key `region`. */
function appWith(body: Json[], handlers: Json = {}, more: Json = {}): Json {
  return {
    formatVersion: 1,
    start: 'pages.help',
    app: { region: 'spain', filter: 'open' },
    sources: more.sources ?? {},
    handlers: {
      pay: [request('orders.archive', { region: '{{ $app.region }}' })],
      ...handlers,
    },
    pages: {
      help: { path: '/help', title: 'Help', body, ...more.help },
      pay: { path: '/pay', body: [button('pay', { on: { click: 'handlers.pay' } })] },
      ...more.pages,
    },
    dialogs: more.dialogs ?? {},
  };
}

const request = (id: string, args: Json = {}, more: Json = {}): Json => ({
  effect: 'request',
  request: `requests.${id}`,
  args,
  ...more,
});
const setRegion = (value: Json): Json => ({ effect: 'set', path: 'app.region', value });
const starts = (id: string, more: Json = {}): Json =>
  button(id, { ...more, on: { click: `handlers.${id}` } });
const putIntoHelp = (widget: Json): Json => ({ op: 'upsertWidget', page: 'pages.help', widget });
const FILTER = '{{ $app.filter }}';
const tabsWith = (handler: string, ...children: Json[]): Json => ({
  kind: 'layout',
  type: 'tabs',
  uid: 'tabs',
  on: { change: `handlers.${handler}` },
  children,
});
/** A layout that the user presses at its content. */
const cardWith = (handler: string, ...children: Json[]): Json => ({
  kind: 'layout',
  type: 'card',
  uid: 'card',
  on: { click: `handlers.${handler}` },
  children,
});
const CHOOSE = starts('choose');
const chooseSteps = (...steps: Json[]) => ({ choose: steps });

/** The step writes the answer of a dialog. */
function withDialog(result: Json, label?: string): Json {
  return appWith(
    [CHOOSE],
    {
      choose: [
        { effect: 'openDialog', id: 'answer', dialog: 'dialogs.region' },
        setRegion('{{ $results.answer }}'),
      ],
      italy: [{ effect: 'closeDialog', result }],
    },
    {
      dialogs: {
        region: { title: 'Region', body: [starts('italy', label === undefined ? {} : { label })] },
      },
    },
  );
}

/** A dialog with an input, whose button writes the text of the input. */
function withInputInDialog(open: Json, more: Json = {}, before: Json[] = []): Json {
  return appWith(
    [starts('open')],
    {
      open: [...before, { effect: 'openDialog', dialog: 'dialogs.region', ...open }],
      ...chooseSteps(setRegion('{{ $event.data.to }}')),
    },
    { dialogs: { region: { title: 'Region', body: [input('to', more), CHOOSE] } } },
  );
}

/** A draft whose record a step writes. */
const withDraft = (team: string): Json =>
  appWith([input('to'), CHOOSE], chooseSteps(setRegion('{{ $event.data.to }}')), {
    sources: { first: { request: 'requests.orders.get', args: { team } } },
    help: { draft: { from: 'sources.first' } },
  });

/** A handler that puts something into the input whose text a step writes. */
const withFill = (step: Json): Json =>
  appWith([input('to', { type: 'dropdown' }), starts('fill'), CHOOSE], {
    fill: [step],
    ...chooseSteps(setRegion('{{ $event.data.to }}')),
  });

/** Two buttons that open one dialog, each one with its own region. The dialog writes the region. */
const withTwoOpeners = (): Json =>
  appWith(
    [starts('italy'), starts('france')],
    {
      italy: [{ effect: 'openDialog', dialog: 'dialogs.region', context: { to: 'italy' } }],
      france: [{ effect: 'openDialog', dialog: 'dialogs.region', context: { to: 'france' } }],
      ...chooseSteps(setRegion('{{ $dialog.to }}')),
    },
    { dialogs: { region: { title: 'Region', body: [CHOOSE] } } },
  );

/** A dialog that says what its button writes. */
const withTextInDialog = (value: string): Json =>
  appWith(
    [starts('open')],
    {
      open: [{ effect: 'openDialog', dialog: 'dialogs.region' }],
      ...chooseSteps(setRegion('italy')),
    },
    { dialogs: { region: { title: 'Region', body: [text('hint', value), CHOOSE] } } },
  );

/** The run waits for a dialog and does not read its answer. */
const withDialogBefore = (): Json =>
  appWith(
    [CHOOSE],
    {
      close: [{ effect: 'closeDialog' }],
      ...chooseSteps(
        { effect: 'openDialog', id: 'answer', dialog: 'dialogs.region' },
        setRegion('italy'),
      ),
    },
    {
      dialogs: { region: { title: 'Region', body: [text('hint', 'Italy?'), starts('close')] } },
    },
  );

/** A button fills a list with a live value, and a button of a row writes the region. */
const withRows = (template: Json[], region: Json): Json =>
  appWith([starts('fill'), repeater('rows', template)], {
    fill: [{ effect: 'formData', path: 'rows', value: FILTER }],
    ...chooseSteps(setRegion(region)),
  });

const FIRST = { first: { request: 'requests.orders.get', args: { id: 1 } } };

const PARAM = '{{ $route.params.to }}';

const BY_PARAM = { first: { request: 'requests.orders.get', args: { id: PARAM } } };

/** A button opens a dialog, and the step runs there. The page `other` has the source too. */
const withDialogOf = (step: Json): Json =>
  appWith(
    [starts('open')],
    { open: [{ effect: 'openDialog', dialog: 'dialogs.region' }], ...chooseSteps(step) },
    {
      dialogs: { region: { title: 'Region', body: [CHOOSE] } },
      pages: { other: { path: '/other', uses: ['sources.first'], body: [CHOOSE] } },
    },
  );

/** A run opens another page, and then a dialog there that writes a param of the page. */
const withLaterDialog = (): Json =>
  appWith(
    [starts('open')],
    {
      open: [
        { effect: 'navigate', page: 'pages.from', params: { to: 'italy', by: 'train' } },
        { effect: 'openDialog', dialog: 'dialogs.region' },
      ],
      ...chooseSteps(setRegion(PARAM)),
    },
    {
      pages: { from: { path: '/from/:to/:by', body: [] } },
      dialogs: { region: { title: 'Region', body: [CHOOSE] } },
    },
  );

/** The page `from` has the params of its path, and a click there writes one of them. */
const withParams = (value: string, more: Json = {}): Json =>
  appWith(
    [],
    { ...chooseSteps(setRegion(value)), ...more.handlers },
    {
      ...more,
      pages: { from: { path: '/from/:to/:by', body: [CHOOSE], ...more.from } },
    },
  );

/** A dialog that has only a text. The user closes it with the Escape key. */
const withoutButton = (): Json => {
  const document = withDialogBefore();
  document.dialogs.region.body = [text('hint', 'Italy?')];
  return document;
};

/** A dialog that shows a message below its input before the user presses a button. */
const withMessageInDialog = (): Json => {
  const document = withInputInDialog({});
  document.handlers.check = [{ effect: 'formErrors', issues: { to: 'Italy?' } }];
  document.dialogs.region.body.push(starts('check'));
  return document;
};

/** The page `pay` sends the data of a source, and a button of the page `help` loads it again. */
const withReload = (reload: Json = {}, source = 'orders.get', before: Json[] = []): Json =>
  appWith(
    [starts('refresh')],
    {
      refresh: [...before, { effect: 'reload', source: 'sources.price', ...reload }],
      pay: [request('orders.archive', { amount: '{{ $sources.price.data.version }}' })],
    },
    {
      sources: { price: { request: `requests.${source}` } },
      help: { uses: ['sources.price'] },
      pages: {
        pay: {
          path: '/pay',
          uses: ['sources.price'],
          body: [button('pay', { on: { click: 'handlers.pay' } })],
        },
      },
    },
  );

const putIntoDialog = (widget: Json): Json => ({
  op: 'upsertWidget',
  dialog: 'dialogs.region',
  widget,
});

/** The page `pay` has its button only after the handler `check` failed. */
function withStateOfHandler(help: Json[], check: Json, pay: Json[] = []): Json {
  const document = appWith(help, { check: [check] });
  const when = "$handlers.check.status === 'failed'";
  document.pages.pay.body = [...pay, starts('pay', { include: { when } })];
  return document;
}

const reasonsOf = (questions: readonly AppChangeToApprove[]) =>
  questions.flatMap(({ reasons }) =>
    reasons.map(({ kind, page, dialog }) => `${kind} ${page ?? dialog ?? ''}`),
  );

async function reasonsFor(document: Json, operations: Json[]): Promise<string[]> {
  const { runtime, send, questions } = runAgentApp({
    document,
    answers: { 'orders.get': [ORDER, ORDER], 'orders.list': [[]] },
  });
  expect(codesOf(await send(...operations))).toBe('applied');
  runtime.dispose();
  return reasonsOf(questions);
}

describe('a value that a click on a free page writes, and that a request of the user sends', () => {
  const ROWS = '{{ $sources.first.data.lines }}';
  const table = { kind: 'display', type: 'table', uid: 'rows', props: { rows: ROWS } };
  it.each<[string, Json, Json[]]>([
    [
      'the value',
      appWith([CHOOSE], chooseSteps(setRegion('italy'))),
      [replace('/handlers/choose/0/value', 'france')],
    ],
    [
      'the source of the rows of a table that the user presses',
      appWith(
        [{ ...table, on: { click: 'handlers.choose' } }],
        chooseSteps(setRegion('{{ $event.detail.id }}')),
        { sources: FIRST, help: { uses: ['sources.first'] } },
      ),
      [replace('/sources/first/args/id', 2)],
    ],
    [
      'the source of the value in the `onError` of the second step',
      appWith(
        [CHOOSE],
        chooseSteps(
          request('orders.list', {}, { onError: [setRegion('italy')] }),
          request('orders.list', {}, { onError: [setRegion('{{ $sources.first.data.id }}')] }),
        ),
        { sources: FIRST, help: { uses: ['sources.first'] } },
      ),
      [replace('/sources/first/args/id', 2)],
    ],
    [
      'the text of the first one of two dialogs before the step',
      appWith(
        [CHOOSE],
        {
          ...chooseSteps(
            { effect: 'openDialog', id: 'first', dialog: 'dialogs.first' },
            { effect: 'openDialog', id: 'answer', dialog: 'dialogs.region' },
            setRegion('{{ $results.answer }}'),
          ),
          next: [{ effect: 'closeDialog' }],
          italy: [{ effect: 'closeDialog', result: 'italy' }],
        },
        {
          dialogs: {
            first: { title: 'First', body: [text('hint', 'Go on?'), starts('next')] },
            region: { title: 'Region', body: [starts('italy')] },
          },
        },
      ),
      [{ op: 'upsertWidget', dialog: 'dialogs.first', widget: text('hint', 'Stop?') }],
    ],
    [
      'the request whose error the dialog of the step shows',
      appWith(
        [starts('open')],
        {
          open: [
            request(
              'orders.list',
              { page: 1 },
              {
                onError: [
                  {
                    effect: 'openDialog',
                    dialog: 'dialogs.region',
                    context: { why: '{{ $error.message }}' },
                  },
                ],
              },
            ),
          ],
          ...chooseSteps(setRegion('italy')),
        },
        { dialogs: { region: { title: 'Region', body: [CHOOSE] } } },
      ),
      [replace('/handlers/open/0/args/page', 2)],
    ],
    [
      'an input that decides the state of a handler after an error',
      appWith(
        [
          input('to'),
          starts('check'),
          starts('choose', { include: { when: "$handlers.check.status !== 'done'" } }),
        ],
        {
          check: [request('orders.list', {}, { onError: [{ effect: 'validate' }] })],
          ...chooseSteps(setRegion('italy')),
        },
      ),
      [putIntoHelp(input('to', { validator: { type: 'string', required: true } }))],
    ],
    [
      'the rows of an event that the step reads with a computed key',
      appWith([repeater('rows', [CHOOSE]), starts('fill')], {
        fill: [{ effect: 'formData', path: 'rows', value: [{ name: 'Italy' }] }],
        ...chooseSteps(setRegion('{{ $event[$app.filter] }}')),
      }),
      [replace('/handlers/fill/0/value', [{ name: 'France' }])],
    ],
    [
      'an input of an event that the step reads with a computed key',
      appWith([input('to'), CHOOSE], chooseSteps(setRegion('{{ $event[$app.filter] }}'))),
      [putIntoHelp(input('to', { label: 'Your name' }))],
    ],
    [
      'the rows of the second page whose button writes their number',
      appWith(
        [repeater('rows', [CHOOSE])],
        {
          fill: [{ effect: 'formData', path: 'list', value: [{ name: 'Italy' }] }],
          ...chooseSteps(setRegion('{{ $event.row.index }}')),
        },
        {
          pages: {
            more: {
              path: '/more',
              body: [
                repeater('list', [button('pick', { on: { click: 'handlers.choose' } })]),
                starts('fill'),
              ],
            },
          },
        },
      ),
      [replace('/handlers/fill/0/value', [{ name: 'France' }])],
    ],
    [
      'the answer of a dialog',
      withDialog('italy'),
      [replace('/handlers/italy/0/result', 'france')],
    ],
    [
      'the label of a button in such a dialog',
      withDialog('italy'),
      [putIntoDialog(starts('italy', { label: 'France' }))],
    ],
    [
      'the title of such a dialog',
      withDialog('italy'),
      [replace('/dialogs/region/title', 'Color')],
    ],
    [
      'the args of the source of a draft',
      withDraft('a'),
      [replace('/sources/first/args', { team: 'b' })],
    ],
    [
      'the request of the source of a draft',
      withDraft('a'),
      [replace('/sources/first/request', 'requests.orders.list')],
    ],
    [
      'a step `formData`',
      withFill({ effect: 'formData', path: 'to', value: 'italy' }),
      [replace('/handlers/fill/0/value', 'france')],
    ],
    [
      'a step `formProp`',
      withFill({ effect: 'formProp', uid: 'to', prop: 'items', value: ['italy'] }),
      [replace('/handlers/fill/0/value', ['france'])],
    ],
    [
      'the `data` of a dialog',
      withInputInDialog({ data: { to: 'italy' } }),
      [replace('/handlers/open/0/data', { to: 'france' })],
    ],
    [
      'the `context` of a dialog behind a prop',
      withInputInDialog(
        { context: { items: ['italy'] } },
        {
          type: 'dropdown',
          props: { items: '{{ $dialog.items }}' },
        },
      ),
      [replace('/handlers/open/0/context', { items: ['france'] })],
    ],
    [
      'the condition of a step before',
      appWith(
        [CHOOSE],
        chooseSteps({ effect: 'validate', when: "$app.filter === 'open'" }, setRegion('italy')),
      ),
      [replace('/handlers/choose/0/when', "$app.filter === 'closed'")],
    ],
    [
      'a step before that goes away',
      appWith([CHOOSE], chooseSteps({ effect: 'validate' }, setRegion('italy'))),
      [remove('/handlers/choose/0')],
    ],
    [
      'a message before with an expression, which can need too much work',
      appWith([CHOOSE], chooseSteps(setRegion('italy'))),
      [add('/handlers/choose/0', { effect: 'toast', level: 'info', text: FILTER })],
    ],
    [
      'the step whose `onError` writes it',
      appWith(
        [CHOOSE],
        chooseSteps(request('orders.list', { page: 1 }, { onError: [setRegion('italy')] })),
      ),
      [replace('/handlers/choose/0/args', { page: 2 })],
    ],
    [
      'the button that starts the step',
      appWith([CHOOSE, button('other')], chooseSteps(setRegion('italy'))),
      [putIntoHelp(starts('choose', { label: 'Help' }))],
    ],
    [
      'one more button that starts the step',
      appWith([CHOOSE, button('other')], chooseSteps(setRegion('italy'))),
      [putIntoHelp(button('other', { on: { click: 'handlers.choose' } }))],
    ],
    [
      'the button of a row that starts the step',
      appWith(
        [repeater('rows', [input('rows.items.name'), CHOOSE])],
        chooseSteps(setRegion('italy')),
      ),
      [
        putIntoHelp(
          repeater('rows', [input('rows.items.name'), starts('choose', { label: 'Help' })]),
        ),
      ],
    ],
    [
      'the button that submits the page',
      appWith([button('send', { actionType: 'submit' })], chooseSteps(setRegion('italy')), {
        help: { on: { submit: 'handlers.choose' } },
      }),
      [putIntoHelp(button('send', { actionType: 'submit', label: 'Help' }))],
    ],
    [
      'the look of the button that submits the page',
      appWith([button('send', { actionType: 'submit' })], chooseSteps(setRegion('italy')), {
        help: { on: { submit: 'handlers.choose' } },
      }),
      [putIntoHelp(button('send', { actionType: 'submit', props: { variant: 'text' } }))],
    ],
    [
      'the state that decides if the button is there',
      appWith(
        [input('to'), starts('choose', { include: { in: ['ready'] } })],
        chooseSteps(setRegion('italy')),
        { help: { states: { ready: "$form.to === 'a'" } } },
      ),
      [replace('/pages/help/states/ready', "$form.to === 'b'")],
    ],
    [
      'the input that decides if the button is there',
      appWith(
        [input('to'), starts('choose', { include: { when: "$form.to === 'a'" } })],
        chooseSteps(setRegion('italy')),
      ),
      [putIntoHelp(input('to', { defaultValue: 'a' }))],
    ],
    [
      'the input that the step reads',
      appWith([input('to'), CHOOSE], chooseSteps(setRegion('{{ $event.data.to }}'))),
      [putIntoHelp(input('to', { label: 'Your name' }))],
    ],
    [
      'the detail of the widget that starts the step',
      appWith(
        [text('rows', 'One', { on: { click: 'handlers.choose' } })],
        chooseSteps(setRegion('{{ $event.detail.id }}')),
      ),
      [putIntoHelp(text('rows', 'Two', { on: { click: 'handlers.choose' } }))],
    ],
    [
      'a validator that ends the handler before the step',
      appWith([input('to'), CHOOSE], chooseSteps({ effect: 'validate' }, setRegion('italy'))),
      [putIntoHelp(input('to', { validator: { type: 'string', required: true } }))],
    ],
    [
      'a validator that stops the submit',
      appWith(
        [input('to'), button('send', { actionType: 'submit' })],
        chooseSteps(setRegion('italy')),
        { help: { on: { submit: 'handlers.choose' } } },
      ),
      [putIntoHelp(input('to', { validator: { type: 'string', required: true } }))],
    ],
    [
      'the button that opens a dialog with other data',
      withTwoOpeners(),
      [putIntoHelp(button('italy', { on: { click: 'handlers.france' } }))],
    ],
    [
      'a text of the dialog with the button that starts the step',
      withTextInDialog('Italy?'),
      [putIntoDialog(text('hint', 'France?'))],
    ],
    [
      'a text of a dialog before the step that has no button',
      withoutButton(),
      [putIntoDialog(text('hint', 'France?'))],
    ],
    [
      'a message of a step `formErrors` in the dialog of the step',
      withMessageInDialog(),
      [replace('/handlers/check/0/issues', { to: 'France?' })],
    ],
    [
      'the label of the button that starts a step `formData`',
      withFill({ effect: 'formData', path: 'to', value: 'italy' }),
      [putIntoHelp(starts('fill', { label: 'Help' }))],
    ],
    [
      'a message before with a condition, which can fail',
      appWith([CHOOSE], chooseSteps(setRegion('italy'))),
      [
        add('/handlers/choose/0', {
          effect: 'toast',
          level: 'info',
          text: 'One moment',
          when: "$app.filter === 'open'",
        }),
      ],
    ],
    [
      'the step before the one that opens a dialog with its result',
      withInputInDialog({ data: { to: '{{ $results.record.customer }}' } }, {}, [
        request('orders.get', { id: 1 }, { id: 'record' }),
      ]),
      [replace('/handlers/open/0/args', { id: 2 })],
    ],
    [
      'the source of a step `reload` before the step',
      appWith(
        [CHOOSE],
        chooseSteps({ effect: 'reload', source: 'sources.first' }, setRegion('italy')),
        {
          sources: FIRST,
        },
      ),
      [replace('/sources/first/args', { id: 2 })],
    ],
    [
      'the path whose param a source reads for the step',
      withParams('{{ $sources.first.data.customer }}', {
        sources: {
          first: { request: 'requests.orders.get', args: { id: '{{ $route.params.to }}' } },
        },
        from: { uses: ['sources.first'] },
      }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the path whose param a step of a dialog reads',
      withParams('{{ $route.params.to }}', {
        from: { body: [starts('open')] },
        dialogs: { region: { title: 'Region', body: [CHOOSE] } },
        handlers: { open: [{ effect: 'openDialog', dialog: 'dialogs.region' }] },
      }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'a text of a dialog before the step, whose answer nothing reads',
      withDialogBefore(),
      [putIntoDialog(text('hint', 'France?'))],
    ],
    [
      'a step `formProp` for the widget that starts the step',
      appWith([text('rows', 'One', { on: { click: 'handlers.choose' } }), starts('fill')], {
        fill: [{ effect: 'formProp', uid: 'rows', prop: 'value', value: 'Two' }],
        ...chooseSteps(setRegion('{{ $event.detail.id }}')),
      }),
      [replace('/handlers/fill/0/value', 'Three')],
    ],
    [
      'the input behind the state of a handler that the page starts too',
      withStateOfHandler(
        [input('to'), starts('check')],
        request('orders.list', { to: '{{ $event.data.to }}' }),
        [input('to'), starts('check')],
      ),
      [putIntoHelp(input('to', { defaultValue: 'a' }))],
    ],
    [
      'the button that gives a handler its state',
      withStateOfHandler([button('other')], request('orders.list')),
      [putIntoHelp(button('other', { on: { click: 'handlers.check' } }))],
    ],
    [
      'the sources that the page of the step loads',
      appWith(
        [CHOOSE],
        chooseSteps({
          ...setRegion("{{ $sources.first.data.customer ?? 'italy' }}"),
          when: "$app.filter === 'open'",
        }),
        {
          sources: FIRST,
          pages: { other: { path: '/other', uses: ['sources.first'], body: [CHOOSE] } },
        },
      ),
      [add('/pages/help/uses', ['sources.first'])],
    ],
    [
      'the path whose param the step reads',
      withParams('{{ $route.params.to }}'),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the answer to unsaved text before the step',
      appWith(
        [input('to'), CHOOSE],
        chooseSteps({ effect: 'navigate', page: 'pages.pay' }, setRegion('italy')),
        {
          sources: FIRST,
          help: { draft: { from: 'sources.first', leave: 'confirm' } },
        },
      ),
      [replace('/pages/help/draft/leave', 'discard')],
    ],
    [
      'the source of the rows of a list, when the step writes the index',
      appWith(
        [repeater('rows', [input('rows.items.name'), CHOOSE])],
        chooseSteps(setRegion('{{ $event.row.index }}')),
        {
          sources: FIRST,
          help: { draft: { from: 'sources.first' } },
        },
      ),
      [replace('/sources/first/args', { id: 2 })],
    ],
    [
      'the sources of the page behind the dialog of the step',
      {
        ...withDialogOf({
          ...setRegion("{{ $sources.first.data.customer ?? 'italy' }}"),
          when: "$app.filter === 'open'",
        }),
        sources: { first: { ...FIRST.first, auto: true } },
      },
      [add('/pages/help/uses', ['sources.first'])],
    ],
    [
      'the path whose param the source of a draft reads',
      withParams('{{ $event.data.customer }}', {
        sources: BY_PARAM,
        from: { draft: { from: 'sources.first' }, body: [input('customer'), CHOOSE] },
      }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the path whose param the button shows',
      withParams('italy', { from: { body: [starts('choose', { label: PARAM })] } }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the path whose param the source behind the button reads',
      withParams('italy', {
        sources: { first: { ...BY_PARAM.first, auto: true } },
        from: {
          uses: ['sources.first'],
          body: [starts('choose', { label: '{{ $sources.first.data.customer }}' })],
        },
      }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the path whose param a text of the dialog of the step reads',
      withParams('italy', {
        from: { body: [starts('open')] },
        dialogs: { region: { title: 'Region', body: [text('hint', PARAM), CHOOSE] } },
        handlers: { open: [{ effect: 'openDialog', dialog: 'dialogs.region' }] },
      }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the path whose param a source reads that the run loads again',
      withParams('italy', {
        sources: BY_PARAM,
        from: { uses: ['sources.first'] },
        handlers: chooseSteps({ effect: 'reload', source: 'sources.first' }, setRegion('italy')),
      }),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'the use of a source that the run loads again',
      appWith(
        [CHOOSE],
        chooseSteps({ effect: 'reload', source: 'sources.first' }, setRegion('italy')),
        { sources: FIRST },
      ),
      [add('/pages/help/uses', ['sources.first'])],
    ],
    [
      'the `draft` that loads the source of the step',
      withParams("{{ $sources.first.data.customer ?? 'italy' }}", {
        sources: FIRST,
        from: { draft: { from: 'sources.first' } },
      }),
      [remove('/pages/from/draft'), add('/pages/from/uses', ['sources.first'])],
    ],
    [
      'the `draft` of another page that loads the source of the step',
      appWith([CHOOSE], chooseSteps(setRegion("{{ $sources.first.data.customer ?? 'italy' }}")), {
        sources: FIRST,
        help: { uses: ['sources.first'] },
        pages: { order: { path: '/order', body: [input('customer')] } },
      }),
      [add('/pages/order/draft', { from: 'sources.first' })],
    ],
    [
      'the `draft` that loads the source of the text of the button',
      withParams('italy', {
        sources: FIRST,
        from: {
          draft: { from: 'sources.first' },
          body: [starts('choose', { label: '{{ $sources.first.data.customer }}' })],
        },
      }),
      [remove('/pages/from/draft'), add('/pages/from/uses', ['sources.first'])],
    ],
    [
      'the path of the page that the run opens before the dialog of the step',
      withLaterDialog(),
      [replace('/pages/from/path', '/from/:by/:to')],
    ],
    [
      'an input whose errors hide the button',
      appWith(
        [
          input('to', { validator: { type: 'string', minLength: 5 } }),
          starts('choose', { include: { when: '$formIsInvalid !== true' } }),
        ],
        chooseSteps(setRegion('italy')),
      ),
      [putIntoHelp(input('to'))],
    ],
    [
      'a rule of an input whose message the button shows',
      appWith(
        [
          input('to', { validator: { type: 'string', minLength: 5 } }),
          starts('choose', { label: 'Choose {{ $errors.to }}' }),
        ],
        chooseSteps(setRegion('italy')),
      ),
      [putIntoHelp(input('to'))],
    ],
    [
      'the messages that hide the button',
      appWith(
        [
          input('to'),
          starts('check'),
          starts('choose', { include: { when: '$formIsInvalid !== true' } }),
        ],
        {
          check: [{ effect: 'formErrors', issues: { to: 'Italy' } }],
          ...chooseSteps(setRegion('italy')),
        },
      ),
      [replace('/handlers/check/0/issues', {})],
    ],
    [
      'the message of an input that the button shows',
      appWith(
        [input('to'), starts('check'), starts('choose', { label: 'Choose {{ $errors.to }}' })],
        {
          check: [{ effect: 'formErrors', issues: { to: 'Italy' } }],
          ...chooseSteps(setRegion('italy')),
        },
      ),
      [replace('/handlers/check/0/issues', { to: 'France' })],
    ],
    [
      'the rows whose text the button shows',
      appWith(
        [
          repeater('rows', [starts('choose', { label: 'Choose {{ $item.name }}' })]),
          starts('fill'),
        ],
        {
          fill: [{ effect: 'formData', path: 'rows', value: [{ name: 'Italy' }] }],
          ...chooseSteps(setRegion('italy')),
        },
      ),
      [replace('/handlers/fill/0/value', [{ name: 'France' }])],
    ],
    [
      'a step `navigate` that ends the dialog before the step',
      {
        ...withDialogBefore(),
        handlers: {
          ...withDialogBefore().handlers,
          close: [{ effect: 'emit', name: 'more' }],
        },
      },
      [replace('/handlers/close', [{ effect: 'navigate', page: 'pages.pay' }])],
    ],
    [
      'a step `openDialog` that ends the dialog before the step',
      {
        ...withDialogBefore(),
        handlers: {
          ...withDialogBefore().handlers,
          close: [{ effect: 'emit', name: 'more' }],
        },
        dialogs: {
          ...withDialogBefore().dialogs,
          about: { title: 'About', body: [text('about', 'About')] },
        },
      },
      [replace('/handlers/close', [{ effect: 'openDialog', dialog: 'dialogs.about' }])],
    ],
    [
      'a text that the user presses to start the step',
      appWith(
        [text('rows', 'Italy', { on: { click: 'handlers.choose' } })],
        chooseSteps(setRegion('italy')),
      ),
      [putIntoHelp(text('rows', 'France', { on: { click: 'handlers.choose' } }))],
    ],
    [
      'a text inside a layout that the user presses to start the step',
      appWith([cardWith('choose', text('hint', 'One'))], chooseSteps(setRegion('italy'))),
      [putIntoHelp(text('hint', 'Two'))],
    ],
    [
      'the label of an input inside a layout that the user presses to start the step',
      appWith(
        [cardWith('choose', input('hint', { label: 'One' }))],
        chooseSteps(setRegion('italy')),
      ),
      [putIntoHelp(input('hint', { label: 'Two' }))],
    ],
    [
      'the labels of the tabs that start the step',
      appWith(
        [{ ...tabsWith('choose'), props: { labels: ['One'] } }],
        chooseSteps(setRegion('italy')),
      ),
      [putIntoHelp({ ...tabsWith('choose'), props: { labels: ['Two'] } })],
    ],
  ])('needs the answer of the host for a change of %s', async (_what, document, operations) => {
    expect(await reasonsFor(document, operations)).toEqual(['request pages.pay']);
  });

  describe('from a source that only other pages load', () => {
    const sendsCustomer = request(
      'orders.archive',
      { to: "{{ $sources.first.data.customer ?? 'nobody' }}" },
      { when: "$app.filter === 'open'" },
    );
    const documentWith = (source: Json, help: Json = {}) =>
      appWith(
        [input('customer')],
        { pay: [sendsCustomer] },
        {
          sources: { first: { request: 'requests.orders.get', ...source } },
          help: { path: '/', ...help },
          pages: { other: { path: '/other', uses: ['sources.first'], body: [starts('pay')] } },
        },
      );

    it.each<[string, Json, Json]>([
      [
        'one more page with the source',
        documentWith({ args: { id: '1' }, auto: true }),
        add('/pages/help/uses', ['sources.first']),
      ],
      [
        'the path of a page whose draft reads a param',
        {
          ...documentWith(
            { args: { id: '{{ $route.params.id }}' } },
            { path: '/help/:id/:by', draft: { from: 'sources.first' } },
          ),
          start: 'pages.pay',
        },
        replace('/pages/help/path', '/help/:by/:id'),
      ],
      [
        'one more page with a draft',
        documentWith({ args: { id: '1' } }),
        add('/pages/help/draft', { from: 'sources.first' }),
      ],
    ])('needs the answer for %s', async (_what, document, operation) => {
      expect(await reasonsFor(document, [operation])).toContain('request pages.pay');
    });

    it('needs no answer when the page of the click loads the source itself', async () => {
      const document = documentWith({ args: { id: '1' }, auto: true });
      document.pages.pay.uses = ['sources.first'];

      expect(await reasonsFor(document, [add('/pages/help/uses', ['sources.first'])])).toEqual([]);
    });

    const withThirdPage = () => {
      const document = documentWith({ args: { id: '1' }, auto: true });
      const third = { path: '/third', title: 'Third', uses: ['sources.first'], body: [] };
      document.pages = { third, ...document.pages };
      return { document, third };
    };

    it('needs no answer for another order of the pages', async () => {
      const { document, third } = withThirdPage();

      const reasons = await reasonsFor(document, [
        remove('/pages/third'),
        add('/pages/third', third),
      ]);

      expect(reasons).toEqual([]);
    });

    it('shows the host the page that is gone', async () => {
      const { send, questions } = runAgentApp({ document: withThirdPage().document });

      await send(remove('/pages/third'));

      const [reason] = questions[0].reasons;
      expect(reason).toMatchObject({
        page: 'pages.pay',
        changes: [{ path: '/pages/third', change: 'removed' }],
      });
    });
  });

  describe('in a dialog, from a source that only the draft of another page loads', () => {
    /** Which pages load the source decides about the dialog only through the page behind it. */
    const document = () =>
      appWith(
        [input('customer')],
        {
          open: [{ effect: 'openDialog', dialog: 'dialogs.confirm' }],
          confirm: [
            request('orders.archive', { to: "{{ $sources.first.data.customer ?? 'nobody' }}" }),
          ],
        },
        {
          sources: { first: { request: 'requests.orders.get', args: { id: '1' } } },
          pages: { pay: { path: '/pay', body: [starts('pay'), starts('open')] } },
          dialogs: {
            confirm: { title: 'Confirm', uses: ['sources.first'], body: [starts('confirm')] },
          },
        },
      );
    const loadInHelp = add('/pages/help/draft', { from: 'sources.first' });

    it('needs the answer for a free page that loads the source now', async () => {
      expect(await reasonsFor(document(), [loadInHelp])).toEqual(['request dialogs.confirm']);
    });

    it('shows the host this page also next to a change with its own reason', async () => {
      const { send, questions } = runAgentApp({ document: document() });

      await send(loadInHelp, replace('/app/region', 'france'));

      const shown = questions[0].reasons.flatMap(({ changes }) => changes);
      expect(shown).toContainEqual({ path: '/pages/help/draft', change: 'added' });
      expect(shown).toContainEqual({ path: '/app/region', change: 'changed' });
    });

    it('keeps another open dialog that reads the source and needs no answer', async () => {
      const withNote = document();
      withNote.handlers.openNote = [{ effect: 'openDialog', dialog: 'dialogs.note' }];
      withNote.pages.pay.body.push(starts('openNote'));
      withNote.dialogs.note = {
        title: 'Note',
        uses: ['sources.first'],
        body: [text('who', '{{ $sources.first.data.customer }}')],
      };
      const { core, dialog, page, questions, send } = runAgentApp({ document: withNote });
      await core.parts.routes.navigate('pay', {});
      page.send('openNote', 'click');
      const { key } = dialog.view();

      const result = await send(loadInHelp);

      expect(codesOf(result)).toBe('applied');
      expect(questions[0].reasons).toMatchObject([{ dialog: 'dialogs.confirm' }]);
      expect(dialog.view()?.key).toBe(key);
    });
  });

  it('needs the answer for a source that a click on a free page loads again', async () => {
    const reasons = await reasonsFor(withReload(), [
      add('/handlers/refresh/0/when', "$app.filter === 'closed'"),
    ]);

    expect(reasons).toEqual(['request pages.pay']);
  });

  it.each<[string, Json, Json[]]>([
    [
      'a step after the one that writes it',
      appWith([CHOOSE], chooseSteps(setRegion('italy'), { effect: 'validate' })),
      [remove('/handlers/choose/1')],
    ],
    [
      'a message before with a fixed text',
      appWith([CHOOSE], chooseSteps(setRegion('italy'))),
      [add('/handlers/choose/0', { effect: 'toast', level: 'info', text: 'One moment' })],
    ],
    [
      'an event before for the host with a fixed context',
      appWith([CHOOSE], chooseSteps(setRegion('italy'))),
      [add('/handlers/choose/0', { effect: 'emit', name: 'chosen', context: { by: 'user' } })],
    ],
    [
      'the `onError` of an earlier step that writes nothing',
      appWith([CHOOSE], chooseSteps(request('orders.list'), setRegion('italy'))),
      [add('/handlers/choose/0/onError', [{ effect: 'toast', level: 'error', text: 'No' }])],
    ],
    [
      'another button of the same page',
      appWith([CHOOSE, button('other')], chooseSteps(setRegion('italy'))),
      [putIntoHelp(button('other', { label: 'Help' }))],
    ],
    [
      'an input that the step does not read',
      appWith([input('to'), CHOOSE], chooseSteps(setRegion('italy'))),
      [putIntoHelp(input('to', { label: 'Your name' }))],
    ],
    [
      'another button beside an input that the step reads',
      appWith(
        [input('to'), CHOOSE, button('other')],
        chooseSteps(setRegion('{{ $event.data.to }}')),
      ),
      [putIntoHelp(button('other', { label: 'Help' }))],
    ],
    [
      'a step `formProp` for another widget',
      appWith([CHOOSE, text('hint', 'One'), starts('fill')], {
        fill: [{ effect: 'formProp', uid: 'hint', prop: 'value', value: 'Two' }],
        ...chooseSteps(setRegion('italy')),
      }),
      [replace('/handlers/fill/0/value', 'Three')],
    ],
    [
      'the sources that the page of the step loads for another reason',
      appWith([CHOOSE], chooseSteps(setRegion('{{ $sources.first.data.customer }}')), {
        sources: { ...FIRST, second: { request: 'requests.orders.list' } },
        help: { uses: ['sources.first'] },
      }),
      [add('/pages/help/uses/1', 'sources.second')],
    ],
    [
      'a text beside the button',
      appWith([CHOOSE, text('hint', 'One')], chooseSteps(setRegion('italy'))),
      [putIntoHelp(text('hint', 'Two'))],
    ],
    [
      'a text inside the tabs that start the step',
      appWith([tabsWith('choose', text('hint', 'One'))], chooseSteps(setRegion('italy'))),
      [putIntoHelp(text('hint', 'Two'))],
    ],
    [
      'a text inside a layout that starts another handler',
      appWith([CHOOSE, cardWith('other', text('hint', 'One'))], {
        ...chooseSteps(setRegion('italy')),
        other: [{ effect: 'toast', level: 'info', text: 'Hello' }],
      }),
      [putIntoHelp(text('hint', 'Two'))],
    ],
    [
      'the event of a layout around the button',
      appWith([cardWith('other', CHOOSE)], {
        ...chooseSteps(setRegion('italy')),
        other: [{ effect: 'toast', level: 'info', text: 'Hello' }],
        more: [{ effect: 'toast', level: 'info', text: 'Bye' }],
      }),
      [
        // With no `children`, the layout keeps what is inside it.
        putIntoHelp({ kind: 'layout', type: 'card', uid: 'card', on: { click: 'handlers.more' } }),
      ],
    ],
  ])('needs no answer for a change of %s', async (_what, document, operations) => {
    expect(await reasonsFor(document, operations)).toEqual([]);
  });
});

describe('a live value before the step that writes a key of a request', () => {
  it.each<[string, Json]>([
    ['the answer of a dialog', withDialog(FILTER)],
    ['a label of such a dialog', withDialog('italy', FILTER)],
    ['the args of the source of a draft', withDraft(FILTER)],
    [
      'the condition of a step before',
      appWith(
        [CHOOSE],
        chooseSteps({ effect: 'validate', when: "$app.filter === 'open'" }, setRegion('italy')),
      ),
    ],
    [
      'the args of a step before, which can fail',
      appWith([CHOOSE], chooseSteps(request('orders.list', { page: FILTER }), setRegion('italy'))),
    ],
    [
      'the args of the step whose `onError` writes it',
      appWith(
        [CHOOSE],
        chooseSteps(request('orders.list', { page: FILTER }, { onError: [setRegion('italy')] })),
      ),
    ],
    [
      'the label of the button',
      appWith([starts('choose', { label: FILTER })], chooseSteps(setRegion('italy'))),
    ],
    ['a text of the dialog with the button', withTextInDialog(FILTER)],
    [
      'the key that a step before writes a part of',
      {
        ...appWith(
          [CHOOSE],
          chooseSteps({ effect: 'set', path: 'app.filter.page', value: 1 }, setRegion('italy')),
        ),
        app: { region: 'spain', filter: { page: 0 } },
      },
    ],
    [
      'the condition of a step that ends the dialog before it',
      {
        ...withDialogBefore(),
        handlers: {
          ...withDialogBefore().handlers,
          close: [{ effect: 'navigate', page: 'pages.pay', when: "$app.filter === 'open'" }],
        },
      },
    ],
    [
      'the rows whose text the button shows',
      withRows([starts('choose', { label: 'Choose {{ $item.name }}' })], 'italy'),
    ],
    [
      'the rows whose index the step writes',
      withRows([input('rows.items.name'), CHOOSE], '{{ $event.row.index }}'),
    ],
  ])('needs the answer of the host in %s', async (_what, document) => {
    expect(await reasonsFor(document, [setApp('app.filter', 'closed')])).toEqual(['appValue ']);
  });

  it.each<[string, Json, string[]]>([
    ['a step `reload`', withReload({ when: "$app.filter === 'open'" }), ['orders.archive']],
    [
      'a step before a step `reload`',
      withReload({}, 'orders.get', [{ effect: 'validate', when: "$app.filter === 'open'" }]),
      ['orders.archive'],
    ],
    [
      'a step `reload` for a request of the user',
      withReload({ when: "$app.filter === 'open'" }, 'stock.list'),
      ['orders.archive', 'stock.list'],
    ],
    [
      'a step that opens a dialog with a source for a request of the user',
      appWith(
        [starts('open')],
        {
          open: [
            { effect: 'validate', when: "$app.filter === 'open'" },
            { effect: 'openDialog', dialog: 'dialogs.stock' },
          ],
          pay: [request('orders.archive')],
        },
        {
          sources: { stock: { request: 'requests.stock.list', auto: true } },
          dialogs: { stock: { title: 'Stock', uses: ['sources.stock'], body: [] } },
        },
      ),
      ['stock.list'],
    ],
  ])('names the requests that the condition of %s decides', async (_what, document, requests) => {
    const { runtime, send, questions } = runAgentApp({ document });

    await send(setApp('app.filter', 'closed'));
    runtime.dispose();

    expect(questions.map(({ reasons }) => reasons)).toEqual([
      [{ kind: 'appValue', changes: [], requests }],
    ]);
  });

  it('names the request that reads a source which another request loads again', async () => {
    const document = withReload();
    document.handlers.refresh = [request('orders.touch', {}, { when: "$app.filter === 'open'" })];
    const requests = {
      ...agentRequests,
      'orders.touch': { callers: ['user', 'agent'], invalidates: ['orders.get'] },
    } as typeof agentRequests;
    const { runtime, send, questions } = runAgentApp({ document, requests });

    await send(replace('/handlers/refresh/0/when', "$app.filter === 'closed'"));
    await send(setApp('app.filter', 'closed'));
    runtime.dispose();

    expect(reasonsOf(questions)).toEqual(['request pages.pay', 'appValue ']);
  });

  it('needs no answer in a step after it', async () => {
    const steps = chooseSteps(setRegion('italy'), request('orders.list', { page: FILTER }));

    expect(await reasonsFor(appWith([CHOOSE], steps), [setApp('app.filter', 'closed')])).toEqual(
      [],
    );
  });
});

describe('a live value that only the args of a source read', () => {
  const NAME = '{{ $sources.first.data.customer }}';
  const IS_OPEN = "$sources.first.data.status === 'open'";
  const OPEN = { states: { open: IS_OPEN } };
  const ONLY_OPEN = { include: { when: IS_OPEN } };
  const stackWith = (...children: Json[]): Json => ({
    kind: 'layout',
    type: 'stack',
    uid: 'part',
    children,
  });
  /** A table whose rows the user presses. */
  const tableWith = (props: Json): Json => ({
    kind: 'display',
    type: 'table',
    uid: 'rows',
    props,
    on: { click: 'handlers.pay' },
  });

  /** The page `pay` sends no key of `app`, so the value can only change what a person sees. */
  function payWith(body: Json[], page: Json = {}, args: Json = {}): Json {
    const document = appWith(
      [],
      { pay: [request('orders.archive', args)], italy: [request('orders.archive')] },
      { sources: { first: { request: 'requests.orders.get', args: { id: FILTER } } } },
    );
    document.pages.pay = { path: '/pay', uses: ['sources.first'], body, ...page };
    return document;
  }

  /** The dialog has the button for the request. */
  function payInDialog(body: Json[], more: Json = {}): Json {
    const document = payWith([starts('ask')]);
    document.handlers.ask = [{ effect: 'openDialog', dialog: 'dialogs.sure' }];
    document.dialogs.sure = {
      title: 'Pay?',
      uses: ['sources.first'],
      body: [...body, starts('pay')],
      ...more,
    };
    return document;
  }

  /** A button gives the input of the request a message, after a request that reads the filter. */
  function payWithMessage(message: string): Json {
    const document = payWith([input('to'), starts('check'), starts('pay')]);
    document.handlers.check = [
      request('orders.list', { page: FILTER }),
      { effect: 'formErrors', issues: { to: message } },
    ];
    return document;
  }

  it.each<[string, Json]>([
    ['the label of a button', payWith([starts('pay', { label: `Pay ${NAME}` })])],
    [
      'a prop of a button, which can have its text',
      payWith([starts('pay', { props: { variant: `Pay ${NAME}` } })]),
    ],
    [
      'a prop of the button that submits a form',
      payWith([button('send', { actionType: 'submit', props: { variant: `Pay ${NAME}` } })], {
        on: { submit: 'handlers.pay' },
      }),
    ],
    [
      'the label of a button in a row',
      payWith([repeater('rows', [starts('pay', { label: `Pay ${NAME}` })])]),
    ],
    [
      'the state that picks a label',
      payWith([starts('pay', { label: 'Pay', 'label.open': 'Pay more' })], OPEN),
    ],
    [
      'the state that picks a handler',
      payWith(
        [button('pay', { on: { click: 'handlers.pay', 'click.open': 'handlers.italy' } })],
        OPEN,
      ),
    ],
    [
      'the state that picks a handler for a table',
      payWith(
        [text('rows', 'One', { on: { click: 'handlers.pay', 'click.open': 'handlers.italy' } })],
        OPEN,
      ),
    ],
    [
      'a label with the data of a draft',
      payWith([input('customer'), starts('pay', { label: 'Pay {{ $form.customer }}' })], {
        uses: [],
        draft: { from: 'sources.first' },
      }),
    ],
    [
      'the condition of an input that the request sends',
      payWith(
        [input('to', { include: { when: IS_OPEN } }), starts('pay')],
        {},
        {
          to: '{{ $event.data.to }}',
        },
      ),
    ],
    [
      'the label of an input that the request sends',
      payWith([input('to', { label: NAME }), starts('pay')], {}, { to: '{{ $event.data.to }}' }),
    ],
    [
      'the condition of a layout around an input that the request sends',
      payWith(
        [
          {
            kind: 'layout',
            type: 'stack',
            uid: 'part',
            include: { when: IS_OPEN },
            children: [input('to')],
          },
          starts('pay'),
        ],
        {},
        { to: '{{ $event.data.to }}' },
      ),
    ],
    [
      'the label of an input that starts the request',
      payWith([input('to', { label: NAME, on: { change: 'handlers.pay' } })]),
    ],
    ['the title of a dialog', payInDialog([], { title: `Pay ${NAME}?` })],
    ['a text of a dialog', payInDialog([text('who', NAME)])],
    [
      'the state that picks a text of a dialog',
      payInDialog([text('who', 'Pay', { props: { 'value.open': 'Pay more' } })], OPEN),
    ],
    [
      'what decides if a form is valid, which the label of a button says',
      payWith([
        input('to', { validator: '{{ $sources.first.data.rule }}' }),
        starts('pay', { label: "{{ $formIsInvalid ? 'Do not pay' : 'Pay' }}" }),
      ]),
    ],
    [
      'what decides if the submit of a form starts the request',
      payWith(
        [
          input('to', { validator: '{{ $sources.first.data.rule }}' }),
          button('send', { actionType: 'submit' }),
        ],
        { on: { submit: 'handlers.pay' } },
      ),
    ],
    [
      'a text that the user presses',
      payWith([text('pay', `Pay ${NAME}`, { on: { click: 'handlers.pay' } })]),
    ],
    [
      'a text deep inside a card that the user presses',
      payWith([cardWith('pay', stackWith(text('who', NAME)))]),
    ],
    [
      'a text in the card of a row',
      payWith([repeater('rows', [cardWith('pay', text('who', NAME))])]),
    ],
    [
      'a prop that can be a list or a text',
      payWith([tableWith({ rows: '{{ $sources.first.data.lines }}', total: NAME })]),
    ],
    [
      'the only expression of a table, for a prop that can be a list or a text',
      payWith([tableWith({ total: NAME })]),
    ],
    ['the message of a step `formErrors`', payWithMessage(`Write ${FILTER}`)],
  ])('needs the answer of the host for %s', async (_what, document) => {
    expect(await reasonsFor(document, [setApp('app.filter', 'closed')])).toEqual(['appValue ']);
  });

  it.each<[string, Json]>([
    ...['disabled', 'include', 'exclude'].map((key): [string, Json] => [
      `the condition "${key}" of a button`,
      payWith([starts('pay', { [key]: { when: '$sources.first.data.lines.length === 0' } })]),
    ]),
    [
      'the condition of a text that the user presses to send the data',
      payWith(
        [input('to'), text('pay', 'Pay', { ...ONLY_OPEN, on: { click: 'handlers.pay' } })],
        {},
        { to: '{{ $event.data.to }}' },
      ),
    ],
    [
      'the condition of a layout around the button that sends the data',
      payWith(
        [input('to'), { ...stackWith(starts('pay')), ...ONLY_OPEN }],
        {},
        { to: '{{ $event.data.to }}' },
      ),
    ],
    ['a text in a row', payWith([repeater('rows', [text('who', NAME), starts('pay')])])],
    [
      'the condition of a text in a row whose data the request sends',
      payWith(
        [
          repeater('rows', [input('rows.items.name'), text('who', 'New', ONLY_OPEN)]),
          starts('pay'),
        ],
        {},
        { rows: '{{ $event.data.rows }}' },
      ),
    ],
    [
      'the label of an input that nothing sends',
      payWith([input('to', { label: NAME }), starts('pay')]),
    ],
    [
      'the items of an input that starts the request',
      payWith([
        input('to', {
          type: 'dropdown',
          props: { items: '{{ $sources.first.data.lines }}' },
          on: { change: 'handlers.pay' },
        }),
      ]),
    ],
    ['a text of a page', payWith([text('who', NAME), starts('pay')])],
    [
      'the items of an input that the request sends',
      payWith(
        [
          input('to', { type: 'dropdown', props: { items: '{{ $sources.first.data.lines }}' } }),
          starts('pay'),
        ],
        {},
        { to: '{{ $event.data.to }}' },
      ),
    ],
    [
      'the condition of an input that nothing sends',
      payWith([input('to', { include: { when: IS_OPEN } }), starts('pay')]),
    ],
    [
      'the rows of a list with a button in each row',
      payWith(
        [repeater('rows', [input('rows.items.name'), starts('pay')])],
        { uses: [], draft: { from: 'sources.first' } },
        { index: '{{ $event.row.index }}' },
      ),
    ],
    ['a step before a message with a fixed text', payWithMessage('Write your name')],
    [
      'the rows of a table with an event',
      payWith([tableWith({ rows: '{{ $sources.first.data.lines }}' })]),
    ],
  ])('needs no answer for %s', async (_what, document) => {
    expect(await reasonsFor(document, [setApp('app.filter', 'closed')])).toEqual([]);
  });
});

/** A dialog asks for a password, and its button gives the password to the run that opened it. */
const withPassword = (id?: string): Json =>
  appWith(
    [starts('login')],
    {
      login: [
        { effect: 'openDialog', dialog: 'dialogs.signIn', ...(id === undefined ? {} : { id }) },
      ],
      ok: [{ effect: 'closeDialog', result: '{{ $event.data.password }}' }],
    },
    {
      dialogs: {
        signIn: {
          title: 'Sign in',
          body: [input('password', { props: { autocomplete: 'current-password' } }), starts('ok')],
        },
      },
    },
  );

describe('a text that the user presses on a page with an input for a password', () => {
  it('needs the answer of the host, because the press can send the password', async () => {
    const document = appWith(
      [
        input('password', { props: { autocomplete: 'current-password' } }),
        cardWith('other', text('hint', 'One')),
      ],
      { other: [{ effect: 'toast', level: 'info', text: 'Hello' }] },
    );

    expect(await reasonsFor(document, [putIntoHelp(text('hint', 'Two'))])).toEqual([
      'sensitiveInput pages.help',
    ]);
  });

  it.each<[string, Json]>([
    ['reads', { status: FILTER }],
    ['has in its condition', { status: 'open' }],
  ])('needs the answer for a live value that one of two handlers %s', async (what, args) => {
    const send = request('orders.list', { ...args, password: '{{ $event.data.password }}' });
    const document = appWith(
      [
        input('password', { props: { autocomplete: 'current-password' } }),
        starts('other'),
        starts('send'),
      ],
      {
        other: [{ effect: 'toast', level: 'info', text: 'Hello' }],
        send: [what === 'reads' ? send : { ...send, when: "$app.filter === 'closed'" }],
      },
    );

    expect(await reasonsFor(document, [setApp('app.filter', 'closed')])).toEqual([
      'appValue pages.help',
    ]);
  });
});

describe('the password that a dialog gives to a page', () => {
  it.each<[string, Json]>([
    ['a request', request('orders.list', { text: '{{ $results.answer }}' })],
    ['a value of `app`', { effect: 'set', path: 'app.filter', value: '{{ $results.answer }}' }],
  ])('needs the answer of the host for a new step that sends it to %s', async (_what, step) => {
    expect(await reasonsFor(withPassword('answer'), [add('/handlers/login/-', step)])).toEqual([
      'sensitiveInput pages.help',
    ]);
  });

  it('needs the answer for a new param of the page behind the dialog that sends it', async () => {
    const document = withPassword();
    document.start = 'pages.pay';
    document.pages.help.path = '/help/:to';
    document.handlers.ok = [
      request('orders.list', { to: PARAM, password: '{{ $event.data.password }}' }),
    ];

    expect(await reasonsFor(document, [replace('/pages/help/path', '/help/:by/:to')])).toEqual([
      'sensitiveInput dialogs.signIn',
    ]);
  });

  it('needs no answer for a page whose step does not wait for the dialog', async () => {
    const step = { effect: 'set', path: 'app.filter', value: 'closed' };

    expect(await reasonsFor(withPassword(), [add('/handlers/login/-', step)])).toEqual([]);
  });
});

describe('a dialog that opens after an error, before a request with the password', () => {
  it('needs the answer of the host for another text, because the user presses there', async () => {
    const steps = [
      { effect: 'openDialog', id: 'answer', dialog: 'dialogs.region' },
      request('orders.list', {
        password: '{{ $event.data.password }}',
        to: '{{ $results.answer }}',
      }),
    ];
    const document = appWith(
      [input('password', { props: { autocomplete: 'current-password' } }), starts('send')],
      {
        send: [request('orders.list', {}, { onError: steps })],
        italy: [{ effect: 'closeDialog', result: 'italy' }],
      },
      { dialogs: { region: { title: 'Region', body: [text('hint', 'Italy'), starts('italy')] } } },
    );

    const reasons = await reasonsFor(document, [
      { op: 'upsertWidget', dialog: 'dialogs.region', widget: text('hint', 'France') },
    ]);

    expect(reasons).toEqual(['sensitiveInput pages.help']);
  });
});

describe('two inputs with one value', () => {
  const strict = input('to', { uid: 'strict', validator: { type: 'string', minLength: 5 } });
  const loose = input('to', { uid: 'loose' });
  const payWith = (inputs: Json[]) => {
    const document = appWith([], { pay: [request('orders.archive', { to: '{{ $event.data }}' })] });
    document.pages.pay.body.unshift(...inputs);
    return document;
  };
  const moveToStart = (widget: Json): Json => ({
    op: 'upsertWidget',
    page: 'pages.pay',
    widget,
    position: 'start',
  });

  it.each<[string, Json[], Json, string[]]>([
    ['the same path', [loose, strict], strict, ['request pages.pay']],
    [
      'a path below the other one',
      [input('to.name', { uid: 'below' }), loose],
      loose,
      ['request pages.pay'],
    ],
    [
      'a path two keys below the other one',
      [input('data.to.name', { uid: 'below' }), input('data.to', { uid: 'whole' })],
      input('data.to', { uid: 'whole' }),
      ['request pages.pay'],
    ],
    [
      'two paths of one group',
      [input('to.name', { uid: 'a' }), input('to.city', { uid: 'b' })],
      input('to.city', { uid: 'b' }),
      [],
    ],
    ['another path', [input('from'), strict], strict, []],
  ])(
    'need the answer of the host for another order with %s',
    async (_what, inputs, moved, asked) => {
      const [first] = inputs;
      const { uid: _uid, ...widget } = moved;
      const operation = {
        ...moveToStart({ ...widget, uid: moved.uid }),
        before: first.uid ?? first.path,
      };
      delete operation.position;

      expect(await reasonsFor(payWith(inputs), [operation])).toEqual(asked);
    },
  );
});

describe('a chain that is longer than the call stack', () => {
  const LENGTH = 3_000;
  const names = Array.from({ length: LENGTH }, (_item, index) => `k${index}`);
  const next = (index: number) => names[index + 1];

  it('gets the reasons for a value that goes through very many keys', async () => {
    const document = appWith([starts('choose')], {
      choose: names.slice(1).map((name, index) => ({
        effect: 'set',
        path: `app.${name}`,
        value: `{{ $app.${names[index]} }}`,
      })),
      pay: [request('orders.archive', { to: `{{ $app.${names.at(-1)} }}` })],
    });
    document.app = Object.fromEntries(names.map((name) => [name, 'a']));
    const app = runAgentApp({ document, options: { agentWritable: ['k0'] } });

    expect(codesOf(await app.send(setApp('app.k0', 'b')))).toBe('applied');
    expect(codesOf(await app.send(replace('/handlers/choose/0/value', 'c')))).toBe('applied');

    expect(reasonsOf(app.questions)).toEqual(['appValue ', 'request pages.pay']);
  });

  it('finds the request behind very many dialogs', async () => {
    const document = appWith([button('first', { on: { click: 'handlers.k0' } })]);
    document.handlers = Object.fromEntries(
      names.map((name, index) => [
        name,
        next(index) === undefined
          ? [request('orders.archive')]
          : [{ effect: 'openDialog', dialog: `dialogs.${name}` }],
      ]),
    );
    document.dialogs = Object.fromEntries(
      names
        .slice(0, -1)
        .map((name, index) => [
          name,
          { title: name, body: [button('go', { on: { click: `handlers.${next(index)}` } })] },
        ]),
    );
    delete document.pages.pay;
    const reader = createDocumentReader(nameWidgets(document as AppDocument), {
      requests: new Map(),
      catalog: CATALOG,
    });

    expect([...reader.protectionOf('pages.help').requests]).toEqual(['orders.archive']);
  });
});

describe('the start page', () => {
  it('needs the answer of the host when it is a page that needs it, before or after', async () => {
    const document = appWith([]);

    expect(await reasonsFor(document, [replace('/start', 'pages.pay')])).toEqual([
      'request pages.pay',
    ]);
    expect(
      await reasonsFor({ ...document, start: 'pages.pay' }, [replace('/start', 'pages.help')]),
    ).toEqual(['request pages.pay']);
  });
});
