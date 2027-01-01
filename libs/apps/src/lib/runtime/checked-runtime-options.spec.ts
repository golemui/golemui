import { describe, expect, it, vi } from 'vitest';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';
import type { ValidatePageBodyOptions } from '../validate/validate-page-body.js';
import type { AppRuntimeOptions, PageRuntimeOptions } from './app-runtime-options.js';
import {
  checkedAppOptions,
  checkedPageOptions,
  validationOptionsOfApp,
  validationOptionsOfPage,
} from './checked-runtime-options.js';
import { CATALOG } from './testing/spec-catalog.js';
import type { Json } from './testing/widgets.js';

const run = () => undefined;
const ARGS = { type: 'object', properties: { id: { type: 'string' } } };
const RESULT = { type: 'object', properties: { name: { type: 'string' } } };
const FUNCTION_ARGS = [{ name: 'value', schema: { type: 'number' } }];

/** Each option of `createAppRuntime`. */
const APP_OPTIONS: Required<AppRuntimeOptions> = {
  catalog: CATALOG,
  name: 'crm',
  functions: {
    today: () => '2026-01-01',
    format: { run: (value) => `${value}`, description: 'A price.', args: FUNCTION_ARGS },
  },
  hostEvents: { opened: { events: ['click'] } },
  validator: () => null as Json,
  validators: { string: {}, custom: { rules: ['required'] } },
  allowedWidgets: ['textinput'],
  imageOrigins: ['https://images.example.com'],
  validateOn: ['blur', 'submit'],
  localization: { lang: 'en', translate: (key) => key, subscribe: () => () => undefined },
  limits: { steps: 1, builtSize: 2, valuePlaces: 3 },
  devTools: true,
  onEvent: run,
  onHealth: run,
  onIssue: run,
  onWidgetErrors: run,
  requests: {
    'customers.get': {
      run,
      description: 'One customer.',
      args: ARGS,
      result: RESULT,
      readOnly: true,
      callers: ['user', 'agent'],
    },
    'customers.update': { run, userGesture: true, invalidates: ['customers.get'] },
  },
  router: { location: () => '/', push: run, subscribe: () => run },
  agentWritable: ['filter'],
  approveChange: () => Promise.resolve(true),
  onRequestFailed: run,
  onToast: run,
  onTitle: run,
};

/** Each option of `createPageRuntime` that `createAppRuntime` does not have. */
const PAGE_ONLY: Omit<Required<PageRuntimeOptions>, keyof AppRuntimeOptions> = {
  states: { short: 'true' },
  data: { name: 'Ada' },
  values: { limit: 3 },
  onSubmit: run,
};

function pageOptions(options: Json = {}): PageRuntimeOptions {
  return { catalog: CATALOG, name: 'signup', ...options };
}

/** The lines of the error with no first line. */
function faultsOf(check: () => unknown): string[] {
  try {
    check();
  } catch (error) {
    expect(error).toBeInstanceOf(TypeError);
    return (error as TypeError).message.split('\n').slice(1);
  }
  return [];
}

const appFaults = (options: Json) =>
  faultsOf(() => checkedAppOptions({ catalog: CATALOG, ...options }));
const pageFaults = (options: Json) => faultsOf(() => checkedPageOptions(pageOptions(options)));

describe('the options for the validators', () => {
  it('have each key of `validateAppDocument` from its option', () => {
    const expected: Required<Omit<ValidateAppDocumentOptions, 'scopeRoots'>> = {
      catalog: APP_OPTIONS.catalog,
      allowedWidgets: APP_OPTIONS.allowedWidgets,
      hostEvents: APP_OPTIONS.hostEvents,
      validators: APP_OPTIONS.validators,
      requests: {
        'customers.get': {
          args: ARGS,
          result: RESULT,
          readOnly: true,
          callers: ['user', 'agent'],
        },
        'customers.update': {
          args: undefined,
          result: undefined,
          readOnly: false,
          callers: undefined,
        },
      },
      functions: { today: {}, format: { description: 'A price.', args: FUNCTION_ARGS } },
      imageOrigins: ['https://images.example.com'],
    };

    expect(validationOptionsOfApp(APP_OPTIONS)).toStrictEqual(expected);
  });

  it('have each key of `validatePageBody` from its option, and the name `$meta`', () => {
    const { requests: _requests, ...shared } = validationOptionsOfApp(APP_OPTIONS);
    const expected: Required<Omit<ValidatePageBodyOptions, 'requests'>> = {
      ...(shared as Required<typeof shared>),
      scopeRoots: ['meta'],
    };

    expect(validationOptionsOfPage({ ...APP_OPTIONS, ...PAGE_ONLY })).toStrictEqual(expected);
  });

  it('refuse each request, each function and each image for a host that gave none', () => {
    expect(validationOptionsOfApp({ catalog: CATALOG })).toEqual({
      catalog: CATALOG,
      requests: {},
      functions: {},
      imageOrigins: [],
    });
  });

  it('have no list of origins for `imageOrigins: "any"`, because each image passes', () => {
    const options = validationOptionsOfApp({ catalog: CATALOG, imageOrigins: 'any' });

    expect(options.imageOrigins).toBeUndefined();
  });
});

describe('the check of the options', () => {
  it('accepts each option of both functions', () => {
    const {
      requests,
      router,
      agentWritable,
      approveChange,
      onRequestFailed,
      onToast,
      onTitle,
      ...shared
    } = APP_OPTIONS;
    const appOnly = [
      requests,
      router,
      agentWritable,
      approveChange,
      onRequestFailed,
      onToast,
      onTitle,
    ];

    expect(() => checkedAppOptions(APP_OPTIONS)).not.toThrow();
    expect(() => checkedPageOptions({ ...shared, ...PAGE_ONLY })).not.toThrow();
    expect(appOnly).not.toContain(undefined);
  });

  it('gives each default', () => {
    const app = checkedAppOptions({ catalog: CATALOG, requests: { 'orders.add': { run } } });
    const page = checkedPageOptions(pageOptions());

    expect(app).toMatchObject({ name: '', validateOn: 'eager', devTools: false, limits: {} });
    expect(app.requests.get('orders.add')).toEqual({
      run: expect.any(Function),
      args: undefined,
      callers: new Set(['user']),
      readOnly: false,
      userGesture: false,
      invalidates: [],
    });
    expect(page).toMatchObject({ name: 'signup', values: {}, data: undefined });
  });

  it('names every fault in one error', () => {
    const options = {
      name: 3,
      devTools: 'yes',
      onSubmt: run,
      limits: { steps: 0, places: 2 },
      validateOn: 'click',
      localization: { lang: 'en', translate: run },
    } as Json;

    const check = () => checkedPageOptions(options);

    expect(check).toThrow(/^Invalid options of createPageRuntime\.\n- /);
    expect(faultsOf(check)).toEqual([
      '- The options object has the unknown key "onSubmt".',
      expect.stringMatching(/^- "catalog" is missing\. .*`guiCatalog`/),
      '- "name" must be a text, and it is the number 3.',
      '- "validateOn" must be "eager", "change", "blur", "submit" or a list of the last three, and ' +
        'it is the string "click".',
      '- "localization" must have the methods subscribe.',
      '- "limits" has the unknown key "places".',
      '- "limits.steps" must be a positive whole number, and it is the number 0.',
      '- "devTools" must be true or false, and it is the string "yes".',
    ]);
  });

  it.each([
    [undefined, 'nothing'],
    [null, 'null'],
    [[], 'an array of 0 items'],
    ['x', 'the string "x"'],
  ])('throws for the options %j', (options, words) => {
    expect(() => checkedAppOptions(options as Json)).toThrow(
      new TypeError(`createAppRuntime needs an object with the options, and it got ${words}.`),
    );
  });

  it('give each limit its default when the value of the host is undefined', () => {
    const { limits } = checkedPageOptions(pageOptions());

    expect(checkedPageOptions(pageOptions({ limits: { steps: undefined } })).limits).toEqual(
      limits,
    );
    expect(checkedPageOptions(pageOptions({ limits: { valuePlaces: 7 } })).limits).toEqual({
      ...limits,
      valuePlaces: 7,
    });
  });

  it('gives an error for a function that gives a promise, also for one that rejects', () => {
    const { functions } = checkedPageOptions(
      pageOptions({
        functions: {
          total: async () => 3,
          count: { run: () => Promise.reject(new Error('Confidential')), args: [] },
          sum: (first: number, second: number) => first + second,
        },
      }),
    );

    expect(() => functions['total']()).toThrow(
      new TypeError(
        'The function "total" gave a promise, and an expression cannot wait. Load the value ' +
          'first, and give it to the page as data.',
      ),
    );
    expect(() => functions['count']()).toThrow(/^The function "count" gave a promise/);
    expect(functions['sum'](1, 2)).toBe(3);
  });

  it('needs a name for a page body, and none for an app', () => {
    expect(pageFaults({ name: undefined })).toEqual([expect.stringContaining('"name" is missing')]);
    expect(pageFaults({ name: '' })).toEqual([expect.stringContaining('"name" is missing')]);
    expect(appFaults({})).toEqual([]);
  });

  it.each<[string, Json, string]>([
    [
      'an option of the other function',
      { data: {} },
      'The options object has the unknown key "data".',
    ],
    [
      'a list as `requests`',
      { requests: [] },
      '"requests" must be a plain object, and it is an array of 0 items.',
    ],
    [
      'a function as a request',
      { requests: { a: run } },
      'The request "a" must be an object with a function "run", and it is a function.',
    ],
    [
      'a request with no code',
      { requests: { a: null } },
      'The request "a" must be an object with a function "run", and it is null.',
    ],
    [
      'an unknown key of a request',
      { requests: { a: { run, readonly: true } } },
      'The request "a" has the unknown key "readonly". Did you mean "readOnly"?',
    ],
    [
      'an unknown caller',
      { requests: { a: { run, callers: ['user', 'bot'] } } },
      '"callers" of the request "a" must be a list with "user", "agent" or both, and it is an ' +
        'array of 2 items.',
    ],
    [
      'no caller',
      { requests: { a: { run, callers: [] } } },
      '"callers" of the request "a" must be a list with "user", "agent" or both, and it is an ' +
        'array of 0 items.',
    ],
    [
      'a text as `readOnly`',
      { requests: { a: { run, readOnly: 'yes' } } },
      '"readOnly" of the request "a" must be true or false, and it is the string "yes".',
    ],
    [
      'a text as `userGesture`',
      { requests: { a: { run, userGesture: 'yes' } } },
      '"userGesture" of the request "a" must be true or false, and it is the string "yes".',
    ],
    [
      'a text as `invalidates`',
      { requests: { a: { run, invalidates: 'a' } } },
      '"invalidates" of the request "a" must be a list of request ids, and it is the string "a".',
    ],
    [
      'an id in `invalidates` that is no request',
      { requests: { a: { run, invalidates: ['a', 'b'] } } },
      '"invalidates" of the request "a" names "b", which is no request.',
    ],
    [
      'a number in `invalidates`',
      { requests: { a: { run, invalidates: [7] } } },
      '"invalidates" of the request "a" names the number 7, which is no request.',
    ],
    [
      'a router with no method',
      { router: {} },
      '"router" must have the methods location, push, subscribe.',
    ],
    [
      'no object as the router',
      { router: null },
      '"router" must have the methods location, push, subscribe.',
    ],
    [
      'a translator with no method',
      { localization: {} },
      '"localization" must have the methods translate, subscribe.',
    ],
    [
      'a text as `agentWritable`',
      { agentWritable: 'filter' },
      '"agentWritable" must be a list of keys of "app".',
    ],
    [
      'a number in `agentWritable`',
      { agentWritable: ['a', 1] },
      '"agentWritable" must be a list of keys of "app".',
    ],
    ['a number as `limits`', { limits: 5 }, '"limits" must be an object, and it is the number 5.'],
    [
      'a limit that is a text',
      { limits: { builtSize: '5' } },
      '"limits.builtSize" must be a positive whole number, and it is the string "5".',
    ],
    [
      'a text as `functions`',
      { functions: 'x' },
      '"functions" must be an object, and it is the string "x".',
    ],
    [
      'a function with no code',
      { functions: { today: { args: [] } } },
      'The function "today" must be a function, or an object with a function "run".',
    ],
    [
      'no object as a function',
      { functions: { today: null } },
      'The function "today" must be a function, or an object with a function "run".',
    ],
    [
      'an unknown key of a function',
      { functions: { first: run, today: { run, params: [] } } },
      'The function "today" has the unknown key "params".',
    ],
    [
      'a wrong moment in a list',
      { validateOn: ['blur', 'click'] },
      '"validateOn" must be "eager", "change", "blur", "submit" or a list of the last three, and it ' +
        'is an array of 2 items.',
    ],
    [
      'a wrong list of images',
      { imageOrigins: 'all' },
      '"imageOrigins" must be a list of origins or "any", and it is the string "all".',
    ],
  ])('refuses %s', (_name, options, message) => {
    expect(appFaults(options)).toEqual([`- ${message}`]);
  });

  it.each(['onEvent', 'onHealth', 'onIssue', 'onWidgetErrors', 'validator'])(
    'refuses `%s` when it is no function, in both functions',
    (option) => {
      const fault = `- "${option}" must be a function, and it is the number 1.`;

      expect(appFaults({ [option]: 1 })).toEqual([fault]);
      expect(pageFaults({ [option]: 1 })).toEqual([fault]);
    },
  );

  it('refuses the callbacks of one function when they are no functions', () => {
    const wrong = (options: string[]) =>
      options.map((option) => `- "${option}" must be a function, and it is null.`);

    for (const option of ['approveChange', 'onRequestFailed', 'onToast', 'onTitle']) {
      expect(appFaults({ [option]: null })).toEqual(wrong([option]));
    }
    expect(pageFaults({ onSubmit: null })).toEqual(wrong(['onSubmit']));
  });

  it('refuses values of the page that are no object', () => {
    expect(pageFaults({ values: null })).toEqual(['- "values" must be an object, and it is null.']);
  });

  it('accepts `imageOrigins: "any"`', () => {
    expect(appFaults({ imageOrigins: 'any' })).toEqual([]);
  });

  it('says where a host finds a catalog, and why a page body needs a name', () => {
    expect(faultsOf(() => checkedPageOptions({} as Json))).toEqual([
      '- "catalog" is missing. It is the catalog of your widget set, such as `guiCatalog` from ' +
        '"@golemui/gui-shared/catalog".',
      '- "name" is missing. It is the start of each DOM id, because one web page can show two ' +
        'forms with an input of the same name.',
    ]);
  });

  it('gives each key of a request to the app', () => {
    const { requests, appCallbacks } = checkedAppOptions(APP_OPTIONS);

    expect(requests.get('customers.get')).toEqual({
      run: expect.any(Function),
      args: ARGS,
      callers: new Set(['user', 'agent']),
      readOnly: true,
      userGesture: false,
      invalidates: [],
    });
    expect(requests.get('customers.update')).toMatchObject({
      readOnly: false,
      userGesture: true,
      invalidates: ['customers.get'],
    });
    expect(Object.values(appCallbacks).map((callback) => typeof callback)).toEqual([
      'function',
      'function',
      'function',
      'function',
    ]);
  });

  it('accepts a request that is an object of a class', () => {
    class ListOrders {
      readonly readOnly = true;
      private readonly answer = 'orders';
      run() {
        return this.answer;
      }
    }

    const { requests } = checkedAppOptions({
      catalog: CATALOG,
      requests: { 'orders.list': new ListOrders() },
    });

    expect(requests.get('orders.list')?.run({}, {} as Json)).toBe('orders');
  });

  describe('for a request with `readOnly: true`', () => {
    it('refuses `userGesture: true`, because a source loads with no click', () => {
      const [fault, ...others] = appFaults({
        requests: { 'orders.list': { run, readOnly: true, userGesture: true } },
      });

      expect(fault).toBe(
        '- The request "orders.list" has "readOnly: true" and "userGesture: true". A source loads a ' +
          'request that is "readOnly" with no click, and "userGesture" needs a click. Remove one of ' +
          'the two keys.',
      );
      expect(others).toEqual([]);
    });

    it('refuses a request in `invalidates`, and accepts an empty list', () => {
      const requests = (invalidates: string[]) => ({
        'orders.list': { run, readOnly: true, invalidates },
      });

      expect(appFaults({ requests: requests(['orders.list']) })).toEqual([
        '- The request "orders.list" has "readOnly: true" and "invalidates". "invalidates" says ' +
          'that the request changes data, and "readOnly" says that it changes none. Remove one of ' +
          'the two keys.',
      ]);
      expect(appFaults({ requests: requests([]) })).toEqual([]);
    });

    it('accepts both keys on a request that is not `readOnly`', () => {
      const add = { run, readOnly: false, userGesture: true, invalidates: ['orders.list'] };

      expect(appFaults({ requests: { 'orders.list': { run }, 'orders.add': add } })).toEqual([]);
    });
  });

  it('calls each callback with the options as `this`, and reads them one time', () => {
    const host = {
      ...pageOptions(),
      calls: 0,
      onHealth() {
        this.calls += 1;
      },
    };
    const { calls: _calls, ...known } = host;
    const options = Object.assign(Object.create({ calls: 0 }), known);

    const { callbacks } = checkedPageOptions(options);
    options.onHealth = vi.fn();
    callbacks.onHealth?.({ status: 'ok' });

    expect(options.calls).toBe(1);
    expect(options.onHealth).not.toHaveBeenCalled();
  });
});
