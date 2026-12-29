import type { AppDocument, AppDraftLeave } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppRouter } from '../app-router.js';
import type { PartFactories } from '../create-app-runtime.js';
import { routesApp } from '../fixtures/routes-app.js';
import type { SourceState } from '../runtime-core.js';
import { type RunAppSetup, runApp, type TestApp } from '../testing/run-app.js';
import { createMemoryRouter } from './routers.js';

/**
 * The records of the server. The key is the `id` of the params, of the query or of `$app`, or
 * `none` with no such value.
 */
export type TestRecords = { [id: string]: JsonObject };

/**
 * Makes a version of the sources that answers at once. The source `customer` has the record of the
 * `id`, and `refresh` reads the records again.
 *
 * @param records - The records. A spec can change them before a `refresh`.
 * @returns The function that creates the part.
 */
export function sourcesWith(records: TestRecords): PartFactories['sources'] {
  return (core) => {
    const none: { [id: string]: SourceState } = {};
    let known: { data: JsonValue; sources: { [id: string]: SourceState } } | undefined;
    return {
      recordsFor({ route, app }) {
        const { id = 'none' } = { ...app, ...route.query, ...route.params } as { id?: string };
        const data = Object.hasOwn(records, id) ? records[id] : undefined;
        if (data === undefined) {
          return none;
        }
        if (known?.data !== data) {
          known = { data, sources: { customer: { status: 'ready', data } } };
        }
        return known.sources;
      },
      loadWhatIsNeeded: () => undefined,
      startedByAgent: () => undefined,
      reload: () => Promise.resolve(),
      request: () => Promise.resolve(undefined),
      refresh: () => core.update((state) => ({ ...state })),
    };
  };
}

/** The requests of `routesApp`. The update of a customer makes the list and the customer old. */
export const REQUESTS: RunAppSetup['requests'] = {
  'customers.get': { readOnly: true },
  'customers.list': { readOnly: true },
  'customers.update': { invalidates: ['customers.list', 'customers.get'] },
  'customers.sendEmail': { invalidates: ['customers.list'] },
};

/** An app of the specs with the calls that they need often. */
export type CustomersApp = TestApp & {
  readonly records: TestRecords;
  readonly router: AppRouter;
  /** The page with its params, and the query when there is one, such as `customer 1`. */
  shown(): string;
  /** The step `navigate` to the page of a customer. */
  openCustomer(id: string | number): Promise<boolean>;
  /** The step `navigate` to the list. */
  openList(): Promise<boolean>;
  /** A run of the page sent these data, and the request succeeded. */
  save(data?: JsonObject, requestId?: string): void;
};

/**
 * Starts `routesApp` with a source that answers at once.
 *
 * @param setup - What is different from the default.
 * @returns The app at the address `/customers`, except with another router.
 */
export function openCustomers({
  leave,
  records = { 1: { name: 'Ada', phone: '1' }, 2: { name: 'Linus', phone: null } },
  router = createMemoryRouter('/customers'),
  change = (document) => document,
  ...setup
}: Omit<RunAppSetup, 'options'> & {
  leave?: AppDraftLeave;
  records?: TestRecords;
  router?: AppRouter;
  change?: (document: AppDocument) => AppDocument;
  options?: RunAppSetup['options'];
} = {}): CustomersApp {
  const app = runApp(change(routesApp(leave)), {
    requests: REQUESTS,
    ...setup,
    options: { router, ...setup.options },
    parts: { sources: sourcesWith(records), ...setup.parts },
  });
  const { core } = app;
  const { navigate } = core.parts.routes;
  return {
    ...app,
    records,
    router,
    shown() {
      const { route } = core.getState();
      const query = String(new URLSearchParams(route.query));
      const texts = [route.page, ...Object.values(route.params), query];
      return texts.filter((text) => text !== '').join(' ');
    },
    openCustomer: (id) => navigate('customer', { params: { id } }),
    openList: () => navigate('customers', {}),
    save(data, requestId = 'customers.update') {
      const surface = core.surface(core.getState().page.key);
      if (surface !== undefined) {
        core.parts.routes.requestSucceeded(surface, requestId, data ?? surface.data());
      }
    },
  };
}
