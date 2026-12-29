import { MOST_REPORTED_ISSUES } from '../decode/decoders.js';
import type { AppIssueCode } from '../issues/app-issue.js';
import { appIssueCodes } from '../issues/app-issue.js';
import { applyOperations } from '../operations/apply-operations.js';
import type { AppOperationIssueCode } from '../operations/operation-issue.js';
import { type Json, newDocument, OPTIONS } from '../operations/operations.spec.utils.js';
import {
  add,
  type AgentApp,
  type AgentAppSetup,
  change,
  put,
  replace,
  runAgentApp,
  setApp,
} from '../runtime/agent/agent.spec.utils.js';
import type { AppRuntimeIssue, AppRuntimeIssueCode } from '../runtime/app-runtime-issue.js';
import type { AppRuntimeOperationsResult } from '../runtime/app-runtime-operation.js';
import { appOf, stepsApp, toast } from '../runtime/handlers/handlers.spec.utils.js';
import { MOST_KEPT_PAGES } from '../runtime/routes/kept-texts.js';
import { createMemoryRouter } from '../runtime/routes/routers.js';
import { openCustomers } from '../runtime/routes/routes.spec.utils.js';
import { MOST_WAITING_BATCHES } from '../runtime/runtime-limits.js';
import { openPage } from '../runtime/testing/open-page.js';
import { runApp, type TestApp } from '../runtime/testing/run-app.js';
import { button, input, text } from '../runtime/testing/widgets.js';
import {
  validateAppDocument,
  type ValidateAppDocumentOptions,
} from '../validate/validate-app-document.js';

/** What the issues of a document, of a batch and of a running app have together. */
type DescribableIssueLike = {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  path?: string;
  pathIn?: 'document' | 'operations';
  operation?: number;
  page?: string;
  dialog?: string;
  uid?: string;
};

/** One issue that the code of the package gave, with the code that the case is for. */
export type RealIssue = { code: string; issue: DescribableIssueLike };

type Issues = readonly DescribableIssueLike[];

/** Finds the issue of a case. It throws when the package does not give the code any more. */
function realIssueOf(code: string, issues: Issues): RealIssue {
  const issue = issues.find((candidate) => candidate.code === code);
  if (issue === undefined) {
    const codes = issues.map((candidate) => candidate.code).join(', ');
    throw new Error(`The case of ${code} did not give this code. It gave: ${codes || 'nothing'}.`);
  }
  return { code, issue };
}

/** Validates the example document after one change of it. */
function issuesAfter(
  changeDocument: (document: Json) => void,
  options: ValidateAppDocumentOptions = OPTIONS,
): Issues {
  const document = newDocument();
  changeDocument(document);
  return validateAppDocument(document, options).issues;
}

const heading = (value: string): Json => ({
  kind: 'display',
  type: 'heading',
  uid: 'total',
  props: { text: value },
});

/** The type of the table makes the compiler refuse a new code that has no case. */
const DOCUMENT_CASES: { readonly [Code in AppIssueCode]: () => Issues } = {
  INVALID_TYPE: () =>
    issuesAfter(({ pages }) => {
      pages.customers.title = 7;
    }),
  INVALID_VALUE: () =>
    issuesAfter(({ handlers }) => {
      handlers.save[1].level = 'good';
    }),
  MISSING_KEY: () =>
    issuesAfter((document) => {
      delete document.start;
    }),
  UNKNOWN_KEY: () =>
    issuesAfter(({ pages }) => {
      pages.customers.titel = 'Customers';
    }),
  INVALID_REFERENCE: () =>
    issuesAfter((document) => {
      document.start = 'customers';
    }),
  UNSUPPORTED_FORMAT_VERSION: () =>
    issuesAfter((document) => {
      document.formatVersion = 2;
    }),
  FORBIDDEN_KEY: () =>
    issuesAfter((document) => {
      // An object literal with this key changes the prototype, and `JSON.parse` writes the key.
      document.app = JSON.parse('{ "__proto__": "all" }');
    }),
  TOO_MANY_ISSUES: () =>
    issuesAfter((document) => {
      for (let index = 0; index <= MOST_REPORTED_ISSUES; index += 1) {
        document[`extra${index}`] = true;
      }
    }),
  UNKNOWN_WIDGET_TYPE: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[0].type = 'headin';
    }),
  WIDGET_TYPE_NOT_ALLOWED: () =>
    // The example document has a repeater, which this list does not have.
    issuesAfter(() => undefined, {
      ...OPTIONS,
      allowedWidgets: ['textinput', 'button', 'heading', 'grid', 'split'],
    }),
  UNKNOWN_EVENT: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[1].on = { press: 'handlers.close' };
    }),
  UNKNOWN_HOST_EVENT: () =>
    issuesAfter(({ dialogs }) => {
      dialogs.confirm.body[0].children[0].on = { click: 'exportStart' };
    }),
  HOST_EVENT_NOT_ALLOWED: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[1].on = { change: 'exportStarted' };
    }),
  UNKNOWN_STATE: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[1]['label.editing'] = 'Search again';
    }),
  DUPLICATE_NAME: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body.push(heading('One'), heading('Two'));
    }),
  UNKNOWN_VALIDATOR: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[1].validator = { type: 'text' };
    }),
  INVALID_EXPRESSION: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[0].props.text = '{{ $form.search + }}';
    }),
  ROOT_NOT_ALLOWED: () =>
    issuesAfter(({ pages }) => {
      pages.customers.title = '{{ $form.search }}';
    }),
  UNKNOWN_FUNCTION: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[0].props.text = '{{ $fn.tomorrow() }}';
    }),
  ORIGIN_NOT_ALLOWED: () =>
    issuesAfter(({ pages }) => {
      const props = { src: 'https://images.example.org/logo.png' };
      pages.customers.body.push({ kind: 'display', type: 'photo', uid: 'logo', props });
    }),
  UNKNOWN_PAGE: () =>
    issuesAfter((document) => {
      document.start = 'pages.home';
    }),
  UNKNOWN_DIALOG: () =>
    issuesAfter(({ handlers }) => {
      handlers.save.push({ effect: 'openDialog', dialog: 'dialogs.remove' });
    }),
  UNKNOWN_SOURCE: () =>
    issuesAfter(({ pages }) => {
      pages.customers.uses = ['sources.orders'];
    }),
  UNKNOWN_HANDLER: () =>
    issuesAfter(({ pages }) => {
      pages.customer.on.submit = 'handlers.store';
    }),
  UNKNOWN_REQUEST: () =>
    issuesAfter(({ sources }) => {
      sources.customers.request = 'requests.customers.search';
    }),
  REQUEST_NOT_READ_ONLY: () =>
    issuesAfter(() => undefined, {
      ...OPTIONS,
      requests: { ...OPTIONS.requests, 'customers.list': { userGesture: true } },
    }),
  UNKNOWN_ANSWER_KEY: () =>
    issuesAfter(
      ({ pages }) => {
        pages.customers.title = '{{ $sources.customers.data.totl }}';
      },
      {
        ...OPTIONS,
        requests: {
          ...OPTIONS.requests,
          'customers.list': { result: { type: 'object', properties: { rows: {}, total: {} } } },
        },
      },
    ),
  UNKNOWN_APP_KEY: () =>
    issuesAfter(({ handlers }) => {
      handlers.save.push({ effect: 'set', path: 'app.sort', value: 'name' });
    }),
  UNKNOWN_WIDGET: () =>
    issuesAfter(({ handlers }) => {
      handlers.save.push({ effect: 'formProp', uid: 'total', prop: 'text', value: 'Saved' });
    }),
  DUPLICATE_ROUTE: () =>
    issuesAfter(({ pages }) => {
      pages.people = { path: '/customers', body: [] };
    }),
  HANDLER_NOT_ALLOWED: () =>
    issuesAfter(({ pages }) => {
      pages.customers.body[1].on = { load: 'handlers.close' };
    }),
  SUBMIT_NOT_HANDLED: () =>
    issuesAfter(({ pages }) => {
      delete pages.customer.on;
    }),
};

/** Applies a batch to the example document. */
const issuesOfBatch = (...operations: Json[]): Issues =>
  applyOperations(newDocument(), operations, OPTIONS).issues;

/** A batch whose operations read one long text so often that it reaches the limit of its work. */
function batchWithTooMuchWork(): Json[] {
  const copies = Array.from({ length: 100 }, (_item, index) => ({
    op: 'copy',
    from: '/app/long',
    path: `/app/copy${index}`,
  }));
  return [add('/app/long', 'x'.repeat(10_000)), ...copies];
}

const OPERATION_CASES: { readonly [Code in AppOperationIssueCode]: () => Issues } = {
  INVALID_POINTER: () => issuesOfBatch(replace('app/filter', 'open')),
  FORBIDDEN_PATH: () => issuesOfBatch(replace('/formatVersion', 2)),
  UNKNOWN_PATH: () => issuesOfBatch(replace('/pages/orders/title', 'Orders')),
  EXISTING_PATH: () => issuesOfBatch(add('/app/filter', 'open')),
  INVALID_POSITION: () =>
    // Only a layout can be the parent of a widget, and `name` is an input.
    issuesOfBatch(put('pages.customer', input('vat'), { parent: 'name' })),
  TEST_FAILED: () => issuesOfBatch({ op: 'test', path: '/pages/customer/title', value: 'Client' }),
  LIMIT_EXCEEDED: () => issuesOfBatch(...batchWithTooMuchWork()),
};

/** Runs an app, and gives the issues that the host got until no work was open. */
async function issuesOfApp<App extends TestApp>(
  app: App,
  act: (app: App) => unknown = () => undefined,
): Promise<Issues> {
  try {
    await act(app);
    await app.runtime.idle();
    return app.issues;
  } finally {
    app.runtime.dispose();
  }
}

/** Runs the example app of the changes of an agent, and gives the issues of one batch. */
async function issuesOfAgent(
  setup: AgentAppSetup,
  act: (app: AgentApp) => Promise<AppRuntimeOperationsResult>,
): Promise<Issues> {
  const app = runAgentApp(setup);
  try {
    const { issues } = await act(app);
    return issues;
  } finally {
    app.runtime.dispose();
  }
}

/** An app whose page loads the source `orders`. */
const appWithSource = (args: Json = {}): Json =>
  appOf(
    [text('count', '{{ $sources.orders.data.length }} orders')],
    {},
    {
      app: { filter: 'open' },
      sources: { orders: { request: 'requests.orders.list', auto: true, args } },
      page: { uses: ['sources.orders'] },
    },
  );

/** An app that shows one expression. It reads `$app.rows`, which has 200 numbers. */
const appWithRows = (value: string): Json =>
  appOf(
    [text('rows', value)],
    {},
    { app: { rows: Array.from({ length: 200 }, (_item, index) => index) } },
  );

/** Each case runs its own app, so no case gets an issue of another one. */
const RUNTIME_CASES: { readonly [Code in AppRuntimeIssueCode]: () => Promise<Issues> } = {
  CHANGE_NOT_APPROVED: () =>
    issuesOfAgent({ answer: false }, ({ send }) =>
      send(change('pages.signIn', 'send', { label: 'Go on' })),
    ),
  APP_KEY_NOT_WRITABLE: () => issuesOfAgent({}, ({ send }) => send(setApp('app.tip', 'No'))),
  TOO_MANY_BATCHES: () =>
    // The host never answers the first batch, so each later one waits.
    issuesOfAgent({ answer: () => new Promise(() => undefined) }, ({ send }) => {
      void send(change('pages.signIn', 'send', { label: 'Go on' }));
      for (let count = 0; count < MOST_WAITING_BATCHES; count += 1) {
        void send(replace('/pages/help/title', 'Questions'));
      }
      return send(replace('/pages/help/title', 'Questions'));
    }),
  RUNTIME_DISPOSED: () =>
    issuesOfAgent({}, ({ runtime, send }) => {
      runtime.dispose();
      return send(replace('/pages/help/title', 'Questions'));
    }),
  VALIDATOR_MISSING: () =>
    issuesOfAgent(
      { document: appOf([input('name')], {}), options: { validator: undefined } },
      ({ send }) =>
        send(put('pages.home', input('vat', { validator: { type: 'string', required: true } }))),
    ),
  LIVE_VALUE_CHANGED: () => {
    let approve: (answer: boolean) => void = () => undefined;
    const answer = () =>
      new Promise<boolean>((resolve) => {
        approve = resolve;
      });
    return issuesOfAgent({ answer }, async ({ core, send }) => {
      const result = send(setApp('app.warehouse', 'south'));
      // The runtime asks the host after the call.
      await Promise.resolve();
      core.update((state) => ({ ...state, app: { ...state.app, warehouse: 'west' } }));
      approve(true);
      return result;
    });
  },
  LIVE_VALUE_KEPT: () => issuesOfAgent({}, ({ send }) => send(replace('/app/filter', 'closed'))),
  REQUEST_NOT_ALLOWED: () =>
    // An input that only loses the focus is no reason to send data.
    issuesOfApp(
      runApp(
        appOf([input('name', { on: { blur: 'handlers.save' } })], {
          save: [{ effect: 'request', request: 'requests.orders.update' }],
        }),
        { requests: { 'orders.update': {} } },
      ),
      ({ page }) => page.send('name', 'blur'),
    ),
  REQUEST_FAILED: () =>
    issuesOfApp(
      runApp(appWithSource(), {
        requests: { 'orders.list': { readOnly: true } },
        answers: { 'orders.list': [new Error('The server is down.')] },
      }),
    ),
  INVALID_REQUEST_ARGS: () => {
    // The validator does not know the value of an expression, so only the running app sees it.
    const args = { type: 'object', properties: { status: { type: 'integer' } } };
    return issuesOfApp(
      runApp(appWithSource({ status: '{{ $app.filter }}' }), {
        requests: { 'orders.list': { readOnly: true, args } },
      }),
    );
  },
  INVALID_REQUEST_RESULT: () =>
    issuesOfApp(
      runApp(appWithSource(), {
        requests: { 'orders.list': { readOnly: true } },
        answers: { 'orders.list': [() => ({ save: () => undefined })] },
      }),
    ),
  VALUE_TOO_LARGE: () =>
    issuesOfApp(
      runApp(appWithRows('{{ $app.rows }}'), { options: { limits: { valuePlaces: 100 } } }),
    ),
  COMPUTATION_TOO_LARGE: () =>
    issuesOfApp(
      runApp(appWithRows('{{ $app.rows.filter(row => row > 5).length }}'), {
        options: { limits: { steps: 100 } },
      }),
    ),
  TOO_MUCH_WORK: async () => {
    const issues: AppRuntimeIssue[] = [];
    const { runtime } = openPage([input('name')], { onIssue: (issue) => issues.push(issue) });
    let hasError = true;
    try {
      runtime.start();
      // Each call of the listener changes the page, and each change calls the listener.
      runtime.view.subscribe(() => {
        hasError = !hasError;
        runtime.setError(hasError ? { message: 'Wait' } : null);
      });
      runtime.setError({ message: 'Wait' });
      return issues;
    } finally {
      runtime.dispose();
    }
  },
  WIDGET_ERROR: () =>
    issuesOfApp(
      runApp(appOf([text('total', '{{ $app.total.toFixed(2) }}')], {}, { app: { total: 'none' } })),
    ),
  STEP_FAILED: () =>
    issuesOfApp(
      runApp(stepsApp([toast('{{ $app.total.toFixed(2) }}')], { app: { total: 'none' } })),
      ({ page }) => page.send('go', 'click'),
    ),
  STEP_SKIPPED: () =>
    // Both handlers start in the same moment, and the page of the second one is gone at its step.
    issuesOfApp(
      runApp(
        appOf(
          [
            input('name', { on: { blur: 'handlers.openList' } }),
            button('go', { on: { click: 'handlers.openHelp' } }),
          ],
          {
            openList: [{ effect: 'navigate', page: 'pages.list' }],
            openHelp: [{ effect: 'navigate', page: 'pages.help' }],
          },
          { pages: { list: { path: '/list', body: [] }, help: { path: '/help', body: [] } } },
        ),
      ),
      ({ page }) => {
        page.send('name', 'blur');
        page.send('go', 'click');
      },
    ),
  PART_MISSING: () =>
    // The runtime refuses each document that names a missing part, so only its state can have one.
    issuesOfApp(runAgentApp(), async ({ core, page, runtime }) => {
      await runtime.idle();
      core.update((state) => ({ ...state, missing: ['/handlers/openAbout/0/dialog'] }));
      page.send('about', 'click');
    }),
  INPUT_NOT_FOUND: () =>
    issuesOfApp(
      runApp(
        stepsApp([{ effect: 'formData', path: 'nmae', value: 'Ada' }], { body: [input('name')] }),
      ),
      ({ page }) => page.send('go', 'click'),
    ),
  INVALID_ADDRESS: () =>
    issuesOfApp(
      runApp(appOf([input('name')], {}), {
        options: { router: createMemoryRouter('/orders%E0%A4%A') },
      }),
    ),
  KEPT_DATA_DROPPED: () => {
    const ids = Array.from({ length: MOST_KEPT_PAGES + 1 }, (_item, index) => `c${index}`);
    const records = Object.fromEntries(ids.map((id) => [id, { name: 'Ada' }]));
    return issuesOfApp(openCustomers({ leave: 'keep', records }), async (app) => {
      for (const id of ids) {
        await app.openCustomer(id);
        app.page.type('name', `typed ${id}`);
      }
      await app.openList();
    });
  },
  CALLBACK_FAILED: () => {
    const onEvent = () => {
      throw new Error('The host failed.');
    };
    return issuesOfApp(
      runApp(appOf([button('go', { on: { click: 'clicked' } })], {}), { options: { onEvent } }),
      ({ page }) => page.send('go', 'click'),
    );
  },
};

/**
 * Gives one real issue for each code of `appIssueCodes`, in the order of that list.
 *
 * @returns The issues of `validateAppDocument`. Each code is there one time.
 * @throws An `Error` when the document of a code does not give this code.
 */
export function issuesOfDocuments(): RealIssue[] {
  return appIssueCodes.map((code) => realIssueOf(code, DOCUMENT_CASES[code]()));
}

/**
 * Gives one real issue for each code of `AppOperationIssueCode`, in the order of that type.
 *
 * @returns The issues of `applyOperations`. Each code is there one time.
 * @throws An `Error` when the batch of a code does not give this code.
 */
export function issuesOfOperations(): RealIssue[] {
  return Object.entries(OPERATION_CASES).map(([code, issuesOfCase]) =>
    realIssueOf(code, issuesOfCase()),
  );
}

/**
 * Gives one real issue for each code of `AppRuntimeIssueCode`, in the order of that type. Each app
 * is disposed at the end. The console gets no line of the faults that the cases cause.
 *
 * @returns The issues of the running apps and of their batches. Each code is there one time.
 * @throws An `Error` when the app of a code does not give this code.
 */
export async function issuesOfRuntime(): Promise<RealIssue[]> {
  const realIssues: RealIssue[] = [];
  const writeError = console.error;
  console.error = () => undefined;
  try {
    for (const [code, issuesOfCase] of Object.entries(RUNTIME_CASES)) {
      realIssues.push(realIssueOf(code, await issuesOfCase()));
    }
  } finally {
    console.error = writeError;
  }
  return realIssues;
}
