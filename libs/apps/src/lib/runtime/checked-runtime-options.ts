import type { ExpressionFunctions, I18nTranslator, ValidateOn, ValidatorFn } from '@golemui/core';
import { DEFAULT_FORM_LIMITS } from '@golemui/core/expression-internals';
import type { AppCatalog } from '../catalog/app-catalog.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import type { JsonObject } from '../format/json-value.js';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';
import type { ValidatePageBodyOptions } from '../validate/validate-page-body.js';
import type { AppRequestContext } from './app-request.js';
import type { AppRouter } from './app-router.js';
import type { AppRuntimeOptions, PageRuntimeOptions } from './app-runtime-options.js';
import { isPromise } from './is-promise.js';

/** How a widget type writes a date with a time, see the key `dateTime` of a catalog entry. */
export type DateTimeForm = NonNullable<AppCatalog[string]['dateTime']>;

/** A request of the host with each default. */
export type CheckedRequest = {
  run(args: JsonObject, context: AppRequestContext): unknown;
  /** The JSON Schema of the args. */
  readonly args: object | undefined;
  readonly callers: ReadonlySet<'user' | 'agent'>;
  readonly readOnly: boolean;
  readonly userGesture: boolean;
  readonly invalidates: readonly string[];
};

/** The options that both runtimes read, checked, with each default. */
export type CheckedSharedOptions = {
  /** The start of each DOM id. The empty text for a host that gave none. */
  readonly name: string;
  readonly catalog: AppCatalog;
  /** The functions as an expression calls them. */
  readonly functions: ExpressionFunctions;
  readonly validator: ValidatorFn<any> | undefined;
  readonly validateOn: ValidateOn;
  readonly localization: I18nTranslator | undefined;
  /** The limits of the host. Each one that the host did not give has the default of a form. */
  readonly limits: {
    readonly steps: number;
    readonly builtSize: number;
    readonly valuePlaces: number;
  };
  readonly devTools: boolean;
  /** The callbacks of the host, read one time, each with the object of the options as `this`. */
  readonly callbacks: Pick<
    AppRuntimeOptions,
    'onEvent' | 'onHealth' | 'onIssue' | 'onWidgetErrors'
  >;
};

/** The options of a running app, checked, with each default. */
export type CheckedAppOptions = CheckedSharedOptions & {
  /** What the validator of a document gets. */
  readonly validation: ValidateAppDocumentOptions;
  readonly requests: ReadonlyMap<string, CheckedRequest>;
  readonly router: AppRouter | undefined;
  readonly agentWritable: ReadonlySet<string>;
  readonly appCallbacks: Pick<AppRuntimeOptions, 'approveChange' | 'onToast' | 'onTitle'>;
};

/** The options of a running page body, checked, with each default. */
export type CheckedPageOptions = CheckedSharedOptions & {
  /** What the validator of a page body gets. */
  readonly validation: ValidatePageBodyOptions;
  readonly states: unknown;
  readonly data: unknown;
  readonly values: { readonly [name: string]: unknown };
  readonly onSubmit: PageRuntimeOptions['onSubmit'];
};

const SHARED_KEYS = [
  'catalog',
  'name',
  'functions',
  'hostEvents',
  'validator',
  'validators',
  'allowedWidgets',
  'imageOrigins',
  'validateOn',
  'localization',
  'limits',
  'devTools',
  'onEvent',
  'onHealth',
  'onIssue',
  'onWidgetErrors',
];
const APP_KEYS = [
  ...SHARED_KEYS,
  'requests',
  'router',
  'agentWritable',
  'approveChange',
  'onToast',
  'onTitle',
];
const PAGE_KEYS = [...SHARED_KEYS, 'states', 'data', 'values', 'onSubmit'];
const REQUEST_KEYS = ['run', 'args', 'callers', 'readOnly', 'userGesture', 'invalidates'];
const LIMIT_KEYS = ['steps', 'builtSize', 'valuePlaces'];
const VALIDATE_ON = ['change', 'blur', 'submit'];
/** The name under which an expression of a page body reads the values of the host. */
const PAGE_SCOPE_ROOTS = ['meta'];

/** Collects every fault of the options, so that a host corrects all of them at one time. */
type Faults = { readonly functionName: string; readonly messages: string[] };

type Written = { readonly [key: string]: unknown };

function throwFaults({ functionName, messages }: Faults): void {
  if (messages.length > 0) {
    const lines = messages.map((message) => `- ${message}`);
    throw new TypeError(`Invalid options of ${functionName}.\n${lines.join('\n')}`);
  }
}

function writtenOptionsOf(options: unknown, functionName: string): Written {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError(
      `${functionName} needs an object with the options, and it got ${describeValue(options)}.`,
    );
  }
  return options as Written;
}

function checkKeys(
  value: Written,
  allowedKeys: readonly string[],
  owner: string,
  { messages }: Faults,
): void {
  for (const key of Object.keys(value)) {
    if (!allowedKeys.includes(key) && value[key] !== undefined) {
      messages.push(`${owner} has the unknown key ${quoteText(key)}.`);
    }
  }
}

function checkFunction(value: Written, key: string, { messages }: Faults): void {
  if (value[key] !== undefined && typeof value[key] !== 'function') {
    messages.push(`"${key}" must be a function, and it is ${describeValue(value[key])}.`);
  }
}

/** Checks that an object of the host has these methods. */
function checkMethods(
  value: Written,
  key: string,
  methods: readonly string[],
  { messages }: Faults,
): void {
  const object = value[key] as Written | undefined;
  if (object === undefined) {
    return;
  }
  const missing = methods.filter((method) => typeof object?.[method] !== 'function');
  if (missing.length > 0) {
    messages.push(`"${key}" must have the methods ${missing.join(', ')}.`);
  }
}

function checkFlag(value: Written, key: string, owner: string, { messages }: Faults): void {
  if (value[key] !== undefined && typeof value[key] !== 'boolean') {
    messages.push(
      `"${key}"${owner} must be true or false, and it is ${describeValue(value[key])}.`,
    );
  }
}

function checkLimits({ limits }: Written, faults: Faults): void {
  if (limits === undefined) {
    return;
  }
  if (!isPlainObject(limits)) {
    faults.messages.push(`"limits" must be an object, and it is ${describeValue(limits)}.`);
    return;
  }
  checkKeys(limits, LIMIT_KEYS, '"limits"', faults);
  for (const key of LIMIT_KEYS) {
    const limit = limits[key];
    if (limit !== undefined && !(Number.isSafeInteger(limit) && (limit as number) > 0)) {
      faults.messages.push(
        `"limits.${key}" must be a positive whole number, and it is ${describeValue(limit)}.`,
      );
    }
  }
}

function checkValidateOn({ validateOn }: Written, { messages }: Faults): void {
  const isValid =
    validateOn === undefined ||
    validateOn === 'eager' ||
    (Array.isArray(validateOn) ? validateOn : [validateOn]).every((moment) =>
      VALIDATE_ON.includes(moment),
    );
  if (!isValid) {
    messages.push(
      '"validateOn" must be "eager", "change", "blur", "submit" or a list of the last three, and it ' +
        `is ${describeValue(validateOn)}.`,
    );
  }
}

function checkFunctions({ functions }: Written, faults: Faults): void {
  if (functions === undefined) {
    return;
  }
  if (typeof functions !== 'object' || functions === null) {
    faults.messages.push(`"functions" must be an object, and it is ${describeValue(functions)}.`);
    return;
  }
  for (const [name, written] of Object.entries(functions)) {
    if (typeof written === 'function') {
      continue;
    }
    if (!isPlainObject(written) || typeof written['run'] !== 'function') {
      faults.messages.push(
        `The function ${quoteText(name)} must be a function, or an object with a function "run".`,
      );
      continue;
    }
    checkKeys(written, ['run', 'args'], `The function ${quoteText(name)}`, faults);
  }
}

function checkSharedOptions(options: Written, faults: Faults): void {
  const { messages } = faults;
  if (options['catalog'] === undefined) {
    // The package knows no widget set, so the message says where a host finds one.
    messages.push(
      '"catalog" is missing. It is the catalog of your widget set, such as `guiCatalog` from ' +
        '"@golemui/gui-shared/catalog".',
    );
  }
  if (options['name'] !== undefined && typeof options['name'] !== 'string') {
    messages.push(`"name" must be a text, and it is ${describeValue(options['name'])}.`);
  }
  const { imageOrigins } = options;
  if (imageOrigins !== undefined && imageOrigins !== 'any' && !Array.isArray(imageOrigins)) {
    messages.push(
      `"imageOrigins" must be a list of origins or "any", and it is ${describeValue(imageOrigins)}.`,
    );
  }
  checkFunctions(options, faults);
  checkFunction(options, 'validator', faults);
  checkValidateOn(options, faults);
  checkMethods(options, 'localization', ['translate', 'subscribe'], faults);
  checkLimits(options, faults);
  checkFlag(options, 'devTools', '', faults);
  for (const callback of ['onEvent', 'onHealth', 'onIssue', 'onWidgetErrors']) {
    checkFunction(options, callback, faults);
  }
}

function checkCallers(id: string, { callers }: Written, { messages }: Faults): void {
  const isValid =
    callers === undefined ||
    (Array.isArray(callers) &&
      callers.length > 0 &&
      callers.every((caller) => caller === 'user' || caller === 'agent'));
  if (!isValid) {
    messages.push(
      `"callers" of the request ${quoteText(id)} must be a list with "user", "agent" or both.`,
    );
  }
}

function checkInvalidates(
  id: string,
  { invalidates }: Written,
  requestIds: ReadonlySet<string>,
  { messages }: Faults,
): void {
  if (invalidates === undefined) {
    return;
  }
  if (!Array.isArray(invalidates)) {
    messages.push(`"invalidates" of the request ${quoteText(id)} must be a list of request ids.`);
    return;
  }
  for (const invalidated of invalidates) {
    if (typeof invalidated !== 'string' || !requestIds.has(invalidated)) {
      const name =
        typeof invalidated === 'string' ? quoteText(invalidated) : describeValue(invalidated);
      messages.push(
        `"invalidates" of the request ${quoteText(id)} names ${name}, which is no request.`,
      );
    }
  }
}

/**
 * `readOnly` says that a source can load the request alone. Each of the two other keys says the
 * contrary, and only the host knows which one is wrong.
 */
function checkReadOnly(id: string, request: Written, { messages }: Faults): void {
  if (request['readOnly'] !== true) {
    return;
  }
  if (request['userGesture'] === true) {
    messages.push(
      `The request ${quoteText(id)} has "readOnly: true" and "userGesture: true". A source loads a ` +
        'request that is "readOnly" with no click, and "userGesture" needs a click. Remove one of ' +
        'the two keys.',
    );
  }
  const { invalidates } = request;
  if (Array.isArray(invalidates) && invalidates.length > 0) {
    messages.push(
      `The request ${quoteText(id)} has "readOnly: true" and "invalidates". "invalidates" says that ` +
        'the request changes data, and "readOnly" says that it changes none. Remove one of the two ' +
        'keys.',
    );
  }
}

function checkRequests({ requests }: Written, faults: Faults): void {
  if (requests === undefined) {
    return;
  }
  if (typeof requests !== 'object' || requests === null || Array.isArray(requests)) {
    faults.messages.push(`"requests" must be an object, and it is ${describeValue(requests)}.`);
    return;
  }
  const requestIds = new Set(Object.keys(requests));
  for (const [id, request] of Object.entries(requests)) {
    if (typeof request !== 'object' || request === null || typeof request.run !== 'function') {
      faults.messages.push(
        `The request ${quoteText(id)} must be an object with a function "run", and it is ` +
          `${describeValue(request)}.`,
      );
      continue;
    }
    const owner = ` of the request ${quoteText(id)}`;
    if (isPlainObject(request)) {
      checkKeys(request, REQUEST_KEYS, `The request ${quoteText(id)}`, faults);
    }
    checkCallers(id, request, faults);
    checkFlag(request, 'readOnly', owner, faults);
    checkFlag(request, 'userGesture', owner, faults);
    checkInvalidates(id, request, requestIds, faults);
    checkReadOnly(id, request, faults);
  }
}

function checkAgentWritable({ agentWritable }: Written, { messages }: Faults): void {
  const isValid =
    agentWritable === undefined ||
    (Array.isArray(agentWritable) && agentWritable.every((key) => typeof key === 'string'));
  if (!isValid) {
    messages.push('"agentWritable" must be a list of keys of "app".');
  }
}

/** Gives the keys `args` of the functions, because the validators refuse each other key. */
function declaredFunctionsOf({
  functions = {},
}: AppRuntimeOptions | PageRuntimeOptions): ValidateAppDocumentOptions['functions'] {
  return Object.fromEntries(
    Object.entries(functions).map(([name, written]) => [
      name,
      typeof written === 'function' || written.args === undefined ? {} : { args: written.args },
    ]),
  );
}

/** For the validators, no list means that each image passes. For a runtime, only 'any' does. */
function originsForValidatorsOf(
  imageOrigins: AppRuntimeOptions['imageOrigins'],
): readonly string[] | undefined {
  if (imageOrigins === 'any') {
    return undefined;
  }
  // The host can change its list later, and an issue must name the servers of the check.
  return [...(imageOrigins ?? [])];
}

/**
 * The part of the options that both validators get. A runtime knows all functions of the host, so
 * the validators get an empty list for a host that gave none.
 */
function sharedValidationOptionsOf(options: AppRuntimeOptions | PageRuntimeOptions) {
  const { catalog, allowedWidgets, hostEvents, validators, imageOrigins } = options;
  return {
    catalog,
    allowedWidgets,
    hostEvents,
    validators,
    functions: declaredFunctionsOf(options),
    imageOrigins: originsForValidatorsOf(imageOrigins),
  };
}

/**
 * Gives what `validateAppDocument` reads from the options of a running app.
 *
 * @param options - The checked options.
 * @returns The options of the validator. The callbacks, the limits and the code of the host are
 * not in it.
 * @example
 * validationOptionsOfApp({ catalog, requests: { 'orders.list': { readOnly: true, run } } });
 * // { catalog, requests: { 'orders.list': {} }, functions: {}, imageOrigins: [], ... }
 */
export function validationOptionsOfApp(options: AppRuntimeOptions): ValidateAppDocumentOptions {
  const requests = Object.entries(options.requests ?? {}).map(
    ([id, { args }]) => [id, args === undefined ? {} : { args }] as const,
  );
  return { ...sharedValidationOptionsOf(options), requests: Object.fromEntries(requests) };
}

/**
 * Gives what `validatePageBody` reads from the options of a running page body. An expression of the
 * page body can read `$meta`.
 *
 * @param options - The checked options.
 * @returns The options of the validator.
 */
export function validationOptionsOfPage(options: PageRuntimeOptions): ValidatePageBodyOptions {
  return { ...sharedValidationOptionsOf(options), scopeRoots: PAGE_SCOPE_ROOTS };
}

function runFunctionsOf({ functions = {} }: AppRuntimeOptions | PageRuntimeOptions) {
  return Object.fromEntries(
    Object.entries(functions).map(([name, written]) => [
      name,
      function (this: unknown, ...args: unknown[]) {
        const result =
          typeof written === 'function' ? written.apply(this, args) : written.run(...args);
        return resultOfFunction(name, result);
      },
    ]),
  );
}

/** An expression cannot wait, so it would write the promise itself as `[object Promise]`. */
function resultOfFunction(name: string, result: unknown): unknown {
  if (!isPromise(result)) {
    return result;
  }
  // The error below is the only one, also when the promise rejects.
  result.then(undefined, () => undefined);
  throw new TypeError(
    `The function ${quoteText(name)} gave a promise, and an expression cannot wait. Load the value ` +
      'first, and give it to the page as data.',
  );
}

function limitsOf({ limits = {} }: AppRuntimeOptions | PageRuntimeOptions) {
  const { steps, builtSize, valuePlaces } = DEFAULT_FORM_LIMITS;
  // A host can write `undefined` for a limit, for example from an environment variable.
  return {
    steps: limits.steps ?? steps,
    builtSize: limits.builtSize ?? builtSize,
    valuePlaces: limits.valuePlaces ?? valuePlaces,
  };
}

function sharedOptionsOf(options: AppRuntimeOptions | PageRuntimeOptions): CheckedSharedOptions {
  return {
    name: options.name ?? '',
    catalog: options.catalog,
    functions: runFunctionsOf(options),
    validator: options.validator,
    validateOn: options.validateOn ?? 'eager',
    localization: options.localization,
    limits: limitsOf(options),
    devTools: options.devTools === true,
    callbacks: {
      onEvent: options.onEvent?.bind(options),
      onHealth: options.onHealth?.bind(options),
      onIssue: options.onIssue?.bind(options),
      onWidgetErrors: options.onWidgetErrors?.bind(options),
    },
  };
}

function checkedRequestsOf({ requests = {} }: AppRuntimeOptions): Map<string, CheckedRequest> {
  return new Map(
    Object.entries(requests).map(([id, request]) => [
      id,
      {
        run: (args, context) => request.run(args, context),
        args: request.args,
        callers: new Set(request.callers ?? ['user']),
        readOnly: request.readOnly === true,
        userGesture: request.userGesture === true,
        invalidates: [...(request.invalidates ?? [])],
      },
    ]),
  );
}

/**
 * Checks the options of a running app and reads them one time, so a later change of the object of
 * the host changes nothing. Only the method `run` of a request or of a function is read at each
 * call, because it can be a method of an object of the host.
 *
 * @param options - The options as the host wrote them.
 * @returns The options with each default.
 * @throws A `TypeError` that lists every fault. The validator of the document checks the catalog,
 * `allowedWidgets`, `hostEvents`, `validators` and `imageOrigins` later.
 */
export function checkedAppOptions(options: AppRuntimeOptions): CheckedAppOptions {
  const faults: Faults = { functionName: 'createAppRuntime', messages: [] };
  const written = writtenOptionsOf(options, faults.functionName);
  checkKeys(written, APP_KEYS, 'The options object', faults);
  checkSharedOptions(written, faults);
  checkRequests(written, faults);
  checkMethods(written, 'router', ['location', 'push', 'subscribe'], faults);
  checkAgentWritable(written, faults);
  for (const callback of ['approveChange', 'onToast', 'onTitle']) {
    checkFunction(written, callback, faults);
  }
  throwFaults(faults);
  return {
    ...sharedOptionsOf(options),
    validation: validationOptionsOfApp(options),
    requests: checkedRequestsOf(options),
    router: options.router,
    agentWritable: new Set(options.agentWritable),
    appCallbacks: {
      approveChange: options.approveChange?.bind(options),
      onToast: options.onToast?.bind(options),
      onTitle: options.onTitle?.bind(options),
    },
  };
}

/**
 * Checks the options of a running page body and reads them one time, as `checkedAppOptions`.
 *
 * @param options - The options as the host wrote them.
 * @returns The options with each default.
 * @throws A `TypeError` that lists every fault, except the ones that the validator of the document
 * finds later, see `checkedAppOptions`.
 */
export function checkedPageOptions(options: PageRuntimeOptions): CheckedPageOptions {
  const faults: Faults = { functionName: 'createPageRuntime', messages: [] };
  const written = writtenOptionsOf(options, faults.functionName);
  checkKeys(written, PAGE_KEYS, 'The options object', faults);
  checkSharedOptions(written, faults);
  if (written['name'] === undefined || written['name'] === '') {
    faults.messages.push(
      '"name" is missing. It is the start of each DOM id, because one web page can show two forms ' +
        'with an input of the same name.',
    );
  }
  const { values } = written;
  if (values !== undefined && !isPlainObject(values)) {
    faults.messages.push(`"values" must be an object, and it is ${describeValue(values)}.`);
  }
  checkFunction(written, 'onSubmit', faults);
  throwFaults(faults);
  return {
    ...sharedOptionsOf(options),
    validation: validationOptionsOfPage(options),
    states: options.states,
    data: options.data,
    values: options.values ?? {},
    onSubmit: options.onSubmit?.bind(options),
  };
}
