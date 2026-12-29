/**
 * Runs one page body and one app with the exports of `@golemui/apps/runtime`, and prints what they
 * show and send as JSON. `runtime/no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function` throw
 * an EvalError, as in a runtime that forbids them. The process also has no browser.
 */
import type { AppCatalogEntry } from '../src/index';
import { agentDocument, agentRequests } from '../src/lib/runtime/fixtures/agent-app';
import { dialogsApp } from '../src/lib/runtime/fixtures/dialogs-app';
import { showForm } from '../src/lib/runtime/testing/show-form';
import { CATALOG, validator } from '../src/lib/runtime/testing/spec-catalog';
import { button, input, repeater, text } from '../src/lib/runtime/testing/widgets';
import {
  createAppRuntime,
  createHistoryRouter,
  createMemoryRouter,
  createPageRuntime,
} from '../src/runtime';

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

async function sentByPage(): Promise<unknown[]> {
  const sent: unknown[] = [];
  const page = createPageRuntime(
    [
      input('name', { validator: { type: 'string', required: true } }),
      input('at', { type: 'dateTimePicker' }),
      repeater('lines', [
        input('lines.items.price', { include: { when: '$index > 0' } }),
        text('double', '{{ $item.price * 2 }}'),
      ]),
      button('send', { actionType: 'submit' }),
    ],
    {
      catalog: CATALOG,
      name: 'page',
      validator,
      data: { at: '2026-01-01T09:00:00Z', lines: [{ price: 1 }, { price: 2 }] },
      onSubmit: (data) => {
        sent.push(data);
      },
    },
  );
  page.start();
  const form = showForm(page.view);
  form.submit();
  form.type('name', 'Ada');
  form.submit();
  await page.idle();
  return [...sent, form.widget('double[1]').props.value];
}

function shownByApp(): unknown[] {
  // This process has no history. The call only runs the code that creates the router.
  createHistoryRouter({ basePath: '/crm' });
  const app = createAppRuntime(dialogsApp(), {
    catalog: CATALOG,
    router: createMemoryRouter('/customer'),
  });
  app.start();
  const form = showForm(app.view);
  form.type('name', 'Ada');
  return [app.view.documentTitle(), form.widget('hello').props.value, app.getData()];
}

/** An agent changes a page with a password, and a live value. The host accepts it. */
async function changedByAgent(): Promise<unknown[]> {
  const requests = Object.entries(agentRequests).map(([id, request]) => [
    id,
    { ...request, run: () => null },
  ]);
  const kinds: string[] = [];
  const app = createAppRuntime(agentDocument, {
    catalog: CATALOG,
    validator,
    requests: Object.fromEntries(requests),
    agentWritable: ['filter'],
    approveChange({ reasons }) {
      kinds.push(...reasons.map(({ kind }) => kind));
      return true;
    },
  });
  app.start();
  const result = await app.applyOperations([
    { op: 'removeWidget', page: 'pages.signIn', uid: 'password' },
    { op: 'setApp', path: 'app.filter', value: 'closed' },
  ]);
  return [result.ok, kinds, app.getAppValues()['filter']];
}

const IMAGE: AppCatalogEntry = {
  kind: 'display',
  events: [],
  props: { value: {}, src: { type: 'string', format: 'image-url' } },
};

/** An app with an expression at each kind of place, a request with a schema and secret values. */
async function sentByHandler(): Promise<unknown[]> {
  const sent: unknown[] = [];
  const read = '{{ $app.names.map((name) => name + $fn.mark()).join() }}';
  const step = { effect: 'request', request: 'requests.save' };
  const app = createAppRuntime(
    {
      formatVersion: 1,
      start: 'pages.home',
      app: { names: ['Ada', 'Bob'], saved: '' },
      sources: { list: { request: 'requests.list', auto: true, args: { names: read } } },
      handlers: {
        save: [
          {
            ...step,
            args: { count: '{{ $app.names.join() }}' },
            onError: [{ effect: 'emit', name: 'refused' }],
          },
        ],
        send: [
          {
            ...step,
            id: 'saved',
            args: { count: '{{ $app.names.length }}', all: '{{ $event.data }}' },
          },
          {
            effect: 'set',
            path: 'app.saved',
            value: '{{ $results.saved }}',
            when: '$app.saved === ""',
          },
          { effect: 'toast', level: 'info', text: 'Saved {{ $app.saved }}' },
        ],
      },
      pages: {
        home: {
          path: '/',
          title: `Names ${read}`,
          uses: ['sources.list'],
          states: { many: '$app.names.length > 1' },
          body: [
            input('card', { props: { autocomplete: 'cc-number' } }),
            text('rows', '{{ $sources.list.data }}', { include: { in: ['many'] } }),
            text('image', '', {
              type: 'image',
              props: { src: '{{ "https://a.example.com/" + $form.card }}' },
            }),
            button('refused', { on: { click: 'handlers.save' } }),
            button('go', { on: { click: 'handlers.send' } }),
          ],
        },
      },
    },
    {
      catalog: { ...CATALOG, image: IMAGE },

      functions: { mark: () => '!' },
      onEvent: (event) => sent.push([event.name, event.data]),
      onIssue: (issue) => sent.push(issue.code),
      onToast: (toast) => sent.push(toast.text),
      requests: {
        list: { readOnly: true, run: ({ names }) => names },
        save: {
          args: {
            type: 'object',
            properties: { count: { type: 'number' }, all: { type: 'object' } },
            required: ['count'],
          },
          run: (args) => {
            sent.push(args);
            return 'yes';
          },
        },
      },
    },
  );
  app.start();
  await app.idle();
  const form = showForm(app.view);
  form.type('card', '4111');
  form.send('refused', 'click');
  await app.idle();
  form.send('go', 'click');
  await app.idle();
  return [app.view.documentTitle(), form.widget('rows').props.value, ...sent];
}

async function main(): Promise<void> {
  console.log(
    JSON.stringify({
      codeGenerationBlocked: isCodeGenerationBlocked(),
      globalNamesOfBrowser: ['document', 'window', 'history', 'location'].filter(
        (name) => name in globalThis,
      ),
      page: await sentByPage(),
      app: shownByApp(),
      agent: await changedByAgent(),
      handler: await sentByHandler(),
    }),
  );
}

void main();
