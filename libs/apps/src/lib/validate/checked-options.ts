import type { AppCatalog } from '../catalog/app-catalog.js';
import type { DecodeContext, Decoder, ObjectRules, Place } from '../decode/decoders.js';
import {
  arrayOf,
  decodeBoolean,
  decodeKeys,
  decodeString,
  didYouMean,
  mapOf,
  newDecodeContext,
  optional,
  rejectType,
  reportedIssues,
  reportWrongValue,
  required,
  ROOT_PLACE,
  strictObject,
} from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppRequestDeclaration } from '../format/request-declaration.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { ImageRules } from './check-image-urls.js';
import { imageShapesOf } from './check-image-urls.js';
import { faultsOfRequests } from './check-request-declarations.js';
import type { CompiledPatterns } from './check-shape.js';
import { decodeCatalog, decodeEventName } from './decode-catalog.js';
import { FORM_ROOTS } from './expression-scope.js';
import { canonicalOriginOf } from './image-address.js';
import type { HostEvents, ValidatorTypes } from './validation.js';

/** A catalog that passed its check, with what the validator keeps for it between two calls. */
export type CheckedCatalog = {
  /** A copy of the catalog of the host. */
  catalog: AppCatalog;
  /** The widget types of the catalog. */
  types: readonly string[];
  /** The names of the events of all entries, each one time. */
  events: readonly string[];
  /** The compiled `pattern` texts of the shapes that a call has used. */
  patterns: CompiledPatterns;
  /** The shapes that hold the address of an image. */
  imageShapes: ImageRules['imageShapes'];
};

/** What the rules of a document read of a request of the host. */
export type DeclaredRequest = {
  /** The JSON Schema of the args. */
  readonly args: PlainObject | undefined;
  /** The JSON Schema of the answer. */
  readonly result: PlainObject | undefined;
  /**
   * The key of the declaration that forbids the request for a source. `undefined` for a request
   * that a source can use.
   */
  readonly refusesSource: 'readOnly' | 'userGesture' | 'invalidates' | undefined;
  /** Who can cause a call. `undefined` for a host that says nothing about it. */
  readonly callers: AppRequestDeclaration['callers'];
};

/** The requests of the host. */
export type DeclaredRequests = { readonly [id: string]: DeclaredRequest };

/** One arg of a function of the host. */
export type DeclaredArg = {
  /** The name of the arg, for a message. */
  name: string;
  /** The JSON Schema of the arg. */
  schema: PlainObject;
  /** `true` for an arg that a call can leave out. */
  optional?: boolean;
};

/** The functions of the host. Each one can declare its args, in the order of a call. */
export type DeclaredFunctions = { readonly [name: string]: { readonly args?: DeclaredArg[] } };

/** The options that the validator of a page body and the validator of a document share. */
export type CheckedOptions = {
  checkedCatalog: CheckedCatalog;
  /** `undefined` when the host limits no widget type. */
  allowedWidgets: readonly string[] | undefined;
  /** `undefined` when the host gave no list of its events. */
  hostEvents: HostEvents | undefined;
  /** `undefined` when the host gave no list of its validator types. */
  validators: ValidatorTypes | undefined;
  /** `undefined` when the host gave no list of its functions. */
  functions: DeclaredFunctions | undefined;
  /** `undefined` when the host gave no list of the origins of images. */
  images: ImageRules | undefined;
};

/** The options of both functions, as a caller wrote them. */
type WrittenOptions = {
  catalog?: unknown;
  allowedWidgets?: unknown;
  hostEvents?: unknown;
  validators?: unknown;
  functions?: unknown;
  imageOrigins?: unknown;
  requests?: unknown;
  scopeRoots?: unknown;
};

const FINDER = 'check of the options';
const OPTIONS_OWNER = 'the options';
const ALLOWED_WIDGETS_PLACE: Place = { pointer: '', name: 'option "allowedWidgets"' };
const HOST_EVENTS_PLACE: Place = { pointer: '', name: 'option "hostEvents"' };
const VALIDATORS_PLACE: Place = { pointer: '', name: 'option "validators"' };
const FUNCTIONS_PLACE: Place = { pointer: '', name: 'option "functions"' };
const SCOPE_ROOTS_PLACE: Place = { pointer: '', name: 'option "scopeRoots"' };
const IMAGE_ORIGINS_PLACE: Place = { pointer: '', name: 'option "imageOrigins"' };
const SCOPE_ROOT_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SCOPE_ROOT_EXPECTED = 'a name with no "$", such as "meta"';
const ADDED_ROOT_EXPECTED = 'a name that the host adds to the form';
/** The keys of the options that both functions take. */
const SHARED_OPTIONS = [
  'catalog',
  'allowedWidgets',
  'hostEvents',
  'validators',
  'functions',
  'imageOrigins',
];
/** Each of these keys is an option of one function. The type of the other one forbids a value. */
const OPTIONS_OF_ONE_FUNCTION = ['requests', 'scopeRoots'];

// The key is the catalog object of the host, so a catalog that the host drops is not kept.
const checkedCatalogs = new WeakMap<object, CheckedCatalog>();

const acceptEachValue: Decoder<unknown> = (input) => input;

const decodeAllowedWidgets = arrayOf('allowed widget type', decodeString);

const decodeHostEvents = mapOf(
  'host event',
  strictObject<{ events?: string[]; description?: string }>({
    expected: 'an object',
    owner: 'a host event',
    shape: {
      events: optional(arrayOf('widget event', decodeEventName)),
      description: optional(decodeString),
    },
  }),
);

const decodeValidators = mapOf(
  'validator type',
  strictObject<{ rules?: string[]; regularExpressions?: string[] }>({
    expected: 'an object',
    owner: 'a validator type',
    shape: {
      rules: optional(arrayOf('rule', decodeString)),
      regularExpressions: optional(arrayOf('rule', decodeString)),
    },
  }),
);

/** The function keeps the schema of the host as it is, and reads it when it checks args. */
const decodeArgsSchema: Decoder<PlainObject> = (input, place, context) => {
  return isPlainObject(input) ? input : rejectType(context, place, 'a JSON Schema object', input);
};

const decodeDeclaredArg = strictObject<DeclaredArg>({
  expected: 'an object',
  owner: 'an arg',
  shape: {
    name: required(decodeString),
    schema: required(decodeArgsSchema),
    optional: optional(decodeBoolean),
  },
});

const decodeFunctions = mapOf(
  'function',
  strictObject<{ args?: DeclaredArg[]; description?: string }>({
    expected: 'an object',
    owner: 'a function',
    shape: {
      args: optional(arrayOf('arg', decodeDeclaredArg)),
      description: optional(decodeString),
    },
  }),
);

const decodeScopeRoots = arrayOf('scope root', decodeString);

const decodeImageOrigins = arrayOf('image origin', decodeString);

/** The place and the text of one fault. */
type Fault = Pick<AppIssue, 'path' | 'message'>;

function faultOf(subject: string, functionName: string, issues: readonly Fault[]): TypeError {
  const faults = issues.map((issue) => `- at "${issue.path}": ${issue.message}`);
  return new TypeError(`Invalid ${subject} of ${functionName}.\n${faults.join('\n')}`);
}

function faultOfOption(option: string, functionName: string, issues: readonly Fault[]): TypeError {
  return faultOf(`option "${option}"`, functionName, issues);
}

/**
 * Checks that the options are an object with no key beside the allowed ones. So a typing
 * mistake in the name of an option gets a message. The option of the other function can have the
 * value `undefined`.
 *
 * @param options - The options of the call.
 * @param allowedKeys - The keys that the function takes.
 * @param functionName - The name of the function, for the message.
 * @throws A `TypeError` when the options are no object, or one that lists each unknown key.
 */
function checkKeysOfOptions(
  options: unknown,
  allowedKeys: readonly string[],
  functionName: string,
): void {
  const context = newDecodeContext();
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    rejectType(context, ROOT_PLACE, 'an object', options);
  } else {
    const shape = Object.fromEntries(allowedKeys.map((key) => [key, optional(acceptEachValue)]));
    const rules = { shape } as ObjectRules<PlainObject>;
    // An object of a class is also accepted: only the keys that `Object.keys` lists are read.
    const keys = Object.entries(options).filter(([key, value]) => {
      // TypeScript accepts `undefined` for a key that a type forbids with `never`.
      return value !== undefined || !OPTIONS_OF_ONE_FUNCTION.includes(key);
    });
    decodeKeys(Object.fromEntries(keys), ROOT_PLACE, context, OPTIONS_OWNER, rules);
  }
  if (context.issueCount > 0) {
    throw faultOf('options', functionName, reportedIssues(context, FINDER));
  }
}

/**
 * Checks the catalog of the host at its first use, and gives the checked copy at each later use
 * of the same object.
 *
 * @param catalog - The option `catalog`.
 * @param functionName - The name of the function, for the message.
 * @returns The checked catalog.
 * @throws A `TypeError` that lists the faults of the catalog with their JSON Pointers.
 */
function checkedCatalogOf(catalog: unknown, functionName: string): CheckedCatalog {
  if (typeof catalog !== 'object' || catalog === null) {
    throw faultOfOption('catalog', functionName, decodeCatalog(catalog).issues);
  }
  const knownCatalog = checkedCatalogs.get(catalog);
  if (knownCatalog !== undefined) {
    return knownCatalog;
  }
  const result = decodeCatalog(catalog);
  if (!result.ok) {
    throw faultOfOption('catalog', functionName, result.issues);
  }
  const entries = Object.values(result.value);
  const checkedCatalog: CheckedCatalog = {
    catalog: result.value,
    types: Object.keys(result.value),
    events: [...new Set(entries.flatMap((entry) => entry.events))],
    patterns: new Map(),
    imageShapes: imageShapesOf(result.value),
  };
  checkedCatalogs.set(catalog, checkedCatalog);
  return checkedCatalog;
}

/**
 * Checks the option `allowedWidgets`: a list of widget types of the catalog.
 *
 * @param allowedWidgets - The option.
 * @param checkedCatalog - The checked catalog of the call.
 * @param functionName - The name of the function, for the message.
 * @returns The types, each one time, or `undefined` when the host gave no list.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedAllowedWidgets(
  allowedWidgets: unknown,
  checkedCatalog: CheckedCatalog,
  functionName: string,
): readonly string[] | undefined {
  if (allowedWidgets === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const types = decodeAllowedWidgets(allowedWidgets, ALLOWED_WIDGETS_PLACE, context);
  (types ?? []).forEach((type, index) => {
    if (!Object.hasOwn(checkedCatalog.catalog, type)) {
      const place = {
        pointer: childPointer(ALLOWED_WIDGETS_PLACE.pointer, index),
        name: `allowed widget type at index ${index}`,
      };
      const hint = didYouMean(type, checkedCatalog.types);
      const got = describeValue(type);
      reportWrongValue(context, 'INVALID_VALUE', place, 'a widget type of the catalog', got, hint);
    }
  });
  if (types === undefined || context.issueCount > 0) {
    throw faultOfOption('allowedWidgets', functionName, reportedIssues(context, FINDER));
  }
  return [...new Set(types)];
}

/** Reports each item of a list `events` that is the event of no entry of the catalog. */
function reportEventsOfNoEntry(
  hostEvents: HostEvents,
  checkedCatalog: CheckedCatalog,
  context: DecodeContext,
): void {
  for (const [hostEvent, { events: handledEvents }] of Object.entries(hostEvents)) {
    const hostEventPointer = childPointer(HOST_EVENTS_PLACE.pointer, hostEvent);
    const listPointer = childPointer(hostEventPointer, 'events');
    (handledEvents ?? []).forEach((event, index) => {
      if (checkedCatalog.events.includes(event)) {
        return;
      }
      const place = {
        pointer: childPointer(listPointer, index),
        name: `widget event at index ${index}`,
      };
      const hint = didYouMean(event, checkedCatalog.events);
      const got = describeValue(event);
      reportWrongValue(context, 'INVALID_VALUE', place, 'an event of a catalog entry', got, hint);
    });
  }
}

/**
 * Checks the option `hostEvents`: an object with one object for each host event. An item of a
 * list `events` is the name of an event of a catalog entry, with no state suffix.
 *
 * @param hostEvents - The option.
 * @param checkedCatalog - The checked catalog of the call.
 * @param functionName - The name of the function, for the message.
 * @returns A copy of the host events, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedHostEvents(
  hostEvents: unknown,
  checkedCatalog: CheckedCatalog,
  functionName: string,
): HostEvents | undefined {
  if (hostEvents === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const events = decodeHostEvents(hostEvents, HOST_EVENTS_PLACE, context);
  if (events !== undefined) {
    reportEventsOfNoEntry(events, checkedCatalog, context);
  }
  if (events === undefined || context.issueCount > 0) {
    throw faultOfOption('hostEvents', functionName, reportedIssues(context, FINDER));
  }
  return events;
}

/** Reports each regular expression of a validator type that is no rule of its list `rules`. */
function reportRegularExpressionsOfNoRule(
  validators: ValidatorTypes,
  context: DecodeContext,
): void {
  for (const [type, { rules, regularExpressions = [] }] of Object.entries(validators)) {
    if (rules === undefined) {
      continue;
    }
    const typePointer = childPointer(VALIDATORS_PLACE.pointer, type);
    const listPointer = childPointer(typePointer, 'regularExpressions');
    regularExpressions.forEach((rule, index) => {
      if (rules.includes(rule)) {
        return;
      }
      const place = { pointer: childPointer(listPointer, index), name: `rule at index ${index}` };
      const expected = 'a name of the list "rules"';
      const hint = didYouMean(rule, rules);
      reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(rule), hint);
    });
  }
}

/**
 * Checks the option `validators`: an object with one object for each validator type. An item of a
 * list `regularExpressions` is a name of the list `rules` of the type, when the type has that list.
 *
 * @param validators - The option.
 * @param functionName - The name of the function, for the message.
 * @returns A copy of the validator types, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedValidators(validators: unknown, functionName: string): ValidatorTypes | undefined {
  if (validators === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const types = decodeValidators(validators, VALIDATORS_PLACE, context);
  if (types !== undefined) {
    reportRegularExpressionsOfNoRule(types, context);
  }
  if (types === undefined || context.issueCount > 0) {
    throw faultOfOption('validators', functionName, reportedIssues(context, FINDER));
  }
  return types;
}

/** A call gives its args by their position, so it cannot leave out an arg before another arg. */
function reportArgsAfterOptionalArg(functions: DeclaredFunctions, context: DecodeContext): void {
  for (const [name, { args }] of Object.entries(functions)) {
    const argsPointer = childPointer(childPointer(FUNCTIONS_PLACE.pointer, name), 'args');
    let hasOptionalArg = false;
    (args ?? []).forEach((arg, index) => {
      if (arg.optional === true) {
        hasOptionalArg = true;
        return;
      }
      if (hasOptionalArg) {
        const place = { pointer: childPointer(argsPointer, index), name: `arg at index ${index}` };
        const hint = ' A call cannot leave out an arg that stands before another arg.';
        const got = 'an arg that is not optional';
        const expected = 'an optional arg, because an arg before it is optional';
        reportWrongValue(context, 'INVALID_VALUE', place, expected, got, hint);
      }
    });
  }
}

/**
 * Checks the option `functions`: an object with one object for each function of the host. The
 * key `args` of a function lists its args in the order of a call. The key `schema` of an arg is
 * a JSON Schema object, which the function does not copy.
 *
 * @param functions - The option.
 * @param functionName - The name of the function of the validator, for the message.
 * @returns A copy of the functions, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedFunctions(functions: unknown, functionName: string): DeclaredFunctions | undefined {
  if (functions === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const declared = decodeFunctions(functions, FUNCTIONS_PLACE, context);
  if (declared !== undefined) {
    reportArgsAfterOptionalArg(declared, context);
  }
  if (declared === undefined || context.issueCount > 0) {
    throw faultOfOption('functions', functionName, reportedIssues(context, FINDER));
  }
  return declared;
}

/** Gives the sentence about an origin with a wrong form. It starts with a space, or it is empty. */
function hintOfOrigin(origin: string, canonicalOrigin: string | undefined): string {
  if (origin.includes('*')) {
    return ' The list has no wildcard. Write each origin.';
  }
  if (canonicalOrigin === undefined) {
    return '';
  }
  const start = ` Write ${JSON.stringify(canonicalOrigin)}`;
  if (/^\s*https?:/i.test(origin)) {
    return `${start}.`;
  }
  // The text has no scheme, and a server for development often has no TLS.
  const originWithHttp = canonicalOriginOf(canonicalOrigin.replace('https:', 'http:'));
  return `${start}, or ${JSON.stringify(originWithHttp)} for a server with no TLS.`;
}

/**
 * Checks the option `imageOrigins`: a list of origins such as `https://cdn.example.com`. An origin
 * has small letters and no default port, so an address is right or wrong by a comparison of two
 * texts.
 *
 * @param imageOrigins - The option.
 * @param checkedCatalog - The checked catalog of the call.
 * @param functionName - The name of the function, for the message.
 * @returns The rules for the addresses of images, or `undefined` when the host gave no list.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedImageOrigins(
  imageOrigins: unknown,
  checkedCatalog: CheckedCatalog,
  functionName: string,
): ImageRules | undefined {
  if (imageOrigins === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const origins = decodeImageOrigins(imageOrigins, IMAGE_ORIGINS_PLACE, context);
  (origins ?? []).forEach((origin, index) => {
    const canonicalOrigin = canonicalOriginOf(origin);
    if (canonicalOrigin === origin) {
      return;
    }
    const place = {
      pointer: childPointer(IMAGE_ORIGINS_PLACE.pointer, index),
      name: `image origin at index ${index}`,
    };
    const hint = hintOfOrigin(origin, canonicalOrigin);
    const expected = 'an origin such as "https://cdn.example.com"';
    reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(origin), hint);
  });
  if (origins === undefined || context.issueCount > 0) {
    throw faultOfOption('imageOrigins', functionName, reportedIssues(context, FINDER));
  }
  return { allowedOrigins: new Set(origins), imageShapes: checkedCatalog.imageShapes };
}

/**
 * Checks the options that the validator of a page body and the validator of a document share:
 * the keys of the options, then `catalog`, `allowedWidgets`, `hostEvents`, `validators`,
 * `functions` and `imageOrigins`.
 *
 * @param options - The options of the call.
 * @param otherKeys - The keys that the function takes beside the shared ones.
 * @param functionName - The name of the function, for the message.
 * @returns The checked options.
 * @throws A `TypeError` that lists the faults of the first option with a fault.
 * @example
 * const checkedOptions = checkedOptionsOf(options, ['requests'], 'validateAppDocument');
 */
export function checkedOptionsOf(
  options: unknown,
  otherKeys: readonly string[],
  functionName: string,
): CheckedOptions {
  checkKeysOfOptions(options, [...SHARED_OPTIONS, ...otherKeys], functionName);
  const written = options as WrittenOptions;
  const checkedCatalog = checkedCatalogOf(written.catalog, functionName);
  return {
    checkedCatalog,
    allowedWidgets: checkedAllowedWidgets(written.allowedWidgets, checkedCatalog, functionName),
    hostEvents: checkedHostEvents(written.hostEvents, checkedCatalog, functionName),
    validators: checkedValidators(written.validators, functionName),
    functions: checkedFunctions(written.functions, functionName),
    images: checkedImageOrigins(written.imageOrigins, checkedCatalog, functionName),
  };
}

/** Gives the words for a wrong name of a scope root, or `undefined` for a right one. */
function faultOfScopeRoot(name: string): { expected: string; hint: string } | undefined {
  const nameWithNoSign = name.replace(/^\$+/, '');
  if (FORM_ROOTS.includes(`$${nameWithNoSign}`)) {
    const hint = ` Each form already has $${nameWithNoSign}, so leave this name out of the list.`;
    return { expected: ADDED_ROOT_EXPECTED, hint };
  }
  if (SCOPE_ROOT_PATTERN.test(name)) {
    return undefined;
  }
  const hint = SCOPE_ROOT_PATTERN.test(nameWithNoSign)
    ? ` Write ${JSON.stringify(nameWithNoSign)}.`
    : '';
  return { expected: SCOPE_ROOT_EXPECTED, hint };
}

/**
 * Checks the option `scopeRoots`: a list of the names of the scope roots that the host gives to
 * a page body, each with no `$`. A name that each form has, such as `form`, is a fault.
 *
 * @param scopeRoots - The option.
 * @param functionName - The name of the function, for the message.
 * @returns The names, or `undefined` when the host gave no list.
 * @throws A `TypeError` that lists the faults of the option.
 * @example
 * checkedScopeRoots(['meta'], 'validatePageBody'); // ['meta']
 */
export function checkedScopeRoots(
  scopeRoots: unknown,
  functionName: string,
): readonly string[] | undefined {
  if (scopeRoots === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const names = decodeScopeRoots(scopeRoots, SCOPE_ROOTS_PLACE, context);
  (names ?? []).forEach((name, index) => {
    const fault = faultOfScopeRoot(name);
    if (fault === undefined) {
      return;
    }
    const place = {
      pointer: childPointer(SCOPE_ROOTS_PLACE.pointer, index),
      name: `scope root at index ${index}`,
    };
    const got = describeValue(name);
    reportWrongValue(context, 'INVALID_VALUE', place, fault.expected, got, fault.hint);
  });
  if (names === undefined || context.issueCount > 0) {
    throw faultOfOption('scopeRoots', functionName, reportedIssues(context, FINDER));
  }
  return names;
}

/**
 * Says if a list of requests is the one of a running app. Then each request with no
 * `readOnly: true` changes data. Another list can come from a host that knows only the args.
 *
 * @param requests - The checked option `requests`.
 * @returns `true` when one request of the list has the key `readOnly` or `run`.
 */
export function saysWhatChangesData(requests: {
  readonly [id: string]: AppRequestDeclaration;
}): boolean {
  return Object.values(requests).some(
    ({ readOnly, run }) => readOnly !== undefined || run !== undefined,
  );
}

/** Gives the key that forbids a request for a source, or `undefined`. */
function keyAgainstSource(
  { readOnly, userGesture, invalidates = [] }: AppRequestDeclaration,
  isListOfRunningApp: boolean,
): DeclaredRequest['refusesSource'] {
  if (isListOfRunningApp) {
    return readOnly === true ? undefined : 'readOnly';
  }
  if (userGesture === true) {
    return 'userGesture';
  }
  return invalidates.length > 0 ? 'invalidates' : undefined;
}

/**
 * Checks the option `requests`: an object with one {@link AppRequestDeclaration} for each request
 * of the host. The function never calls `run`, and it does not copy a JSON Schema.
 *
 * A list where one request has the key `readOnly` or `run` is the list of a running app. There, a
 * source can use only a request with `readOnly: true`. A list with neither key can come from a host
 * that knows only the args of its requests. There, only `userGesture: true` and a request in
 * `invalidates` forbid a request for a source.
 *
 * @param requests - The option.
 * @param functionName - The name of the function, for the message.
 * @returns What the rules read of each request, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
export function checkedRequests(
  requests: unknown,
  functionName: string,
): DeclaredRequests | undefined {
  if (requests === undefined) {
    return undefined;
  }
  const faults = faultsOfRequests(requests, { run: false });
  if (faults.length > 0) {
    throw faultOfOption('requests', functionName, faults);
  }
  const declarations = requests as { [id: string]: AppRequestDeclaration };
  const isListOfRunningApp = saysWhatChangesData(declarations);
  return Object.fromEntries(
    Object.entries(declarations).map(([id, declaration]): [string, DeclaredRequest] => [
      id,
      {
        args: declaration.args as PlainObject | undefined,
        result: declaration.result as PlainObject | undefined,
        refusesSource: keyAgainstSource(declaration, isListOfRunningApp),
        callers: declaration.callers,
      },
    ]),
  );
}
