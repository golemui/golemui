import type { AppCatalog } from '../catalog/app-catalog.js';
import { decodeDocument } from '../decode/decode-app-document.js';
import type { DecodeContext } from '../decode/decoders.js';
import { newDecodeContext, reportedIssues, ROOT_PLACE } from '../decode/decoders.js';
import type { AppDocument } from '../format/app-document.js';
import type { AppRequestDeclaration } from '../format/request-declaration.js';
import type { AppResult } from '../issues/app-issue.js';
import { checkDocument } from './check-document.js';
import {
  DIALOG_WORDS,
  documentCollection,
  HANDLER_WORDS,
  PAGE_WORDS,
  requestCollection,
  SOURCE_WORDS,
} from './check-references.js';
import { sharedRulesOf } from './check-surface.js';
import type { CheckedOptions, DeclaredRequests } from './checked-options.js';
import { checkedOptionsOf, checkedRequests } from './checked-options.js';
import type { DocumentRules } from './document-rules.js';
import type { DocumentScope } from './validation.js';

const FUNCTION_NAME = 'validateAppDocument';

/** A check that another function adds. It reports its issues to the state of the call. */
type CheckOfDocument = (context: DecodeContext) => void;

/**
 * The options of {@link validateAppDocument}. A key with another name is a fault, so the
 * function throws for a typing mistake such as `request`.
 *
 * The host declares its events, its validator types, its requests and its functions here. With
 * no list, the function does not check these names: with no `requests`, every request id passes.
 * Only the key `load` of a widget gets an issue with no `hostEvents`.
 */
export type ValidateAppDocumentOptions = {
  /**
   * What each widget type accepts. A widget set exports the catalog of its widgets, and a host
   * adds the entries of its own widgets.
   *
   * The function checks a catalog object at its first use and keeps a copy of it. So a change
   * of the object after that use has no effect. Pass a new object for a changed catalog.
   *
   * Write no chain of more than 8 shapes that each have other keywords beside their `$ref` or
   * `anyOf`. For a value with many levels, such a chain can fill the call stack, and then the
   * function throws a `RangeError`.
   */
  catalog: AppCatalog;
  /**
   * The widget types that the document can use. Each one is a type of the catalog. With no
   * list, the document can use every type of the catalog.
   */
  allowedWidgets?: readonly string[];
  /**
   * The events of the host. A value of `on` of a widget that does not start with `handlers.` is
   * the name of one of them, and so is the `name` of a step with the effect `emit`.
   *
   * A host event with a list `events` handles only those widget events. A host event with no
   * list handles every widget event except `load`. A step `emit` can send each host event, and
   * only such a step can send a host event whose name starts with `handlers.`. With no
   * `hostEvents`, the function checks no name of a host event, and it reports each `load` key of
   * a widget.
   *
   * @example
   * // Only a step sends `orderSaved`. A widget sends `exportStarted` on `click`.
   * const hostEvents = { orderSaved: { events: [] }, exportStarted: { events: ['click'] } };
   */
  hostEvents?: {
    readonly [name: string]: {
      readonly events?: readonly string[];
      /** What the event does, for the author of a document. */
      readonly description?: string;
    };
  };
  /**
   * The validator types of the host. The `type` of a validator of an input is one of them. A
   * type with a list `rules` takes only those keys beside `type`, so the list has every key that
   * the type can have, also `required`. A type with no list takes every key.
   *
   * The list `regularExpressions` of a type names the rules whose text is a JavaScript regular
   * expression. The function compiles such a text as `new RegExp(text)`, with no flag. A wrong text
   * is an issue, and so is a value that is no text, except `null`, which is no rule. It does not
   * compile a text with a `{{ }}`. Each name of this list is also in `rules`, when the type has
   * that list.
   *
   * The function compares no other value of a rule, so it does not check a validator inside another
   * validator. With no `validators`, the function checks no name of a type and of a rule. It checks
   * the expressions of a validator in each case.
   *
   * @example
   * const validators = {
   *   string: { rules: ['required', 'pattern'], regularExpressions: ['pattern'] },
   *   number: {},
   *   custom: { rules: ['required', 'vat'] },
   * };
   */
  validators?: {
    readonly [type: string]: {
      readonly rules?: readonly string[];
      readonly regularExpressions?: readonly string[];
    };
  };
  /**
   * The requests of the host. The key is the id of a request, as in `requests.<id>`. With no
   * `requests`, the function compares no id, no args and no read with a request. A reference to a
   * request still holds no `{{ }}`, and the function still checks the expressions of the args.
   *
   * The requests of a running app fit here too. The function never calls `run`. It reads the args
   * of a request, its answer (`result`), and if a source can use it.
   *
   * A source loads with no action of the user, so its request must change nothing. When one request
   * of the list has the key `readOnly` or `run`, each source needs a request with `readOnly: true`.
   * In a list with neither key, only a request with `userGesture: true` or with an id in
   * `invalidates` is an issue in a source.
   *
   * @example
   * const requests = {
   *   'customers.list': { readOnly: true },
   *   'customers.get': {
   *     readOnly: true,
   *     args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
   *     result: { type: 'object', properties: { id: {}, name: {} } },
   *   },
   * };
   */
  requests?: { readonly [id: string]: AppRequestDeclaration };
  /**
   * The functions of the host, which an expression calls as `$fn.<name>(...)`. With the list,
   * each name after `$fn.` is one of them. With no `functions`, the function checks no name of a
   * function.
   *
   * The key `args` of a function lists its args in their order. A call gives one value for each
   * arg, and it can leave out optional args at the end. So an optional arg stands after the args
   * that are not optional. An arg that the expression writes out, such as `'EUR'` or `[1, 2]`,
   * fits the JSON Schema of the arg. The function checks the rules of `type`, `enum`,
   * `properties`, `required`, `items` and `additionalProperties`, and of `nullable` from OpenAPI
   * 3.0. An arg that the expression reads or computes passes. A function with no `args` gets no
   * check of its calls.
   *
   * @example
   * // `$fn.format($form.total, 'EUR')` passes. `$fn.format($form.total, 2)` and `$fn.format()`
   * // are issues, and so is `$fn.todays()`.
   * const functions = {
   *   today: {},
   *   format: {
   *     args: [
   *       { name: 'value', schema: { type: 'number' } },
   *       { name: 'currency', schema: { type: 'string' }, optional: true },
   *     ],
   *   },
   * };
   */
  functions?: {
    readonly [name: string]: {
      /** What the function gives, for the author of a document. */
      readonly description?: string;
      readonly args?: readonly {
        readonly name: string;
        readonly schema: object;
        readonly optional?: boolean;
      }[];
    };
  };
  /**
   * The origins from which the images of a document can load, such as `https://cdn.example.com`. An
   * origin is the scheme, the server and a port that is not the default one, with no path. The
   * catalog marks each text that is the address of an image with `format: 'image-url'`.
   *
   * With the list, an address with a server has one of these origins. An address of the page
   * itself, such as `/photo.png`, passes, and so does a `data:` address of an image. With an empty
   * list, each address with a server gets an issue. With no `imageOrigins`, the function checks no
   * address.
   *
   * The function does not know the result of an expression. It checks an address such as
   * `https://cdn.example.com/{{ $form.id }}.png`, because the text before the `{{` names the
   * server. `{{ $form.photo }}` passes, and `https://{{ $form.host }}/x.png` passes when the list
   * has an origin with `https`. Also no rule checks the images inside a Markdown text, the
   * addresses in the data of the form, such as in the `defaultValue` of a repeater, in the `data`
   * of a page or in a step `formData`, and what a step `formProp` sets after the first 100 pages
   * and dialogs of its handler. So a host that shows a document from a source that it does not
   * trust also sets the `img-src` of its Content Security Policy.
   *
   * @example
   * const imageOrigins = ['https://cdn.example.com', 'http://localhost:4200'];
   */
  imageOrigins?: readonly string[];
  /**
   * Not an option of this function: the document says which names each place reads. The function
   * throws when this key has a value. The type refuses the options of `validatePageBody` that have
   * it.
   */
  scopeRoots?: never;
};

/**
 * Checks an app document: its form, and then the rules that need the whole document, the
 * catalog of the widgets and the declarations of the host.
 *
 * The function first checks the form of the document, as `decodeAppDocument` does. A document
 * with a wrong form gets the issues of its form, and no other rule runs. Then these rules run:
 *
 * - The states and the widgets of each page and dialog follow the rules of `validatePageBody`.
 *   A value of `on` that starts with `handlers.` names a handler of the document, and no
 *   handler handles the widget event `load`.
 * - An id of a page, a dialog, a source, a handler or a step, and a key of `app`, has only the
 *   characters A-Z, a-z, 0-9 and `_`, with a letter first. It is not `prototype`, and not the
 *   name of a member of every JavaScript object, such as `toString`. No page and dialog have one
 *   id.
 * - A reference holds no `{{ }}`, and it names a page, a dialog, a source or a handler of the
 *   document, or a request of the host.
 * - The `path` of a page starts with `/`. Its parts are joined by one `/`. A part is a text of
 *   letters and digits of every language, `-`, `_`, `.` and `~`, or a param such as `:id`, whose
 *   name has the form of an id. No part has a character with no visible form. No two pages have
 *   paths that match the same addresses. The path of the `start` page has no param.
 * - The `params` of a step `navigate` are the params of the path of its page.
 * - The args of a source and of a step `request` fit the schema of the request. The request of a
 *   source changes nothing.
 * - A list `pick` of a source has one key or more, each with no dot and no `{{ }}`. No key is
 *   `__proto__`, `constructor` or `prototype`. A source with `ssr: true` is one that a page loads
 *   when it opens.
 * - The `path` of a step `set` names a key of `app` or a place below one. The `path` of a step
 *   `formData` and each key of `issues` of a step `formErrors` are keys joined by single dots.
 *   None of these paths holds a `{{ }}` or has a key `__proto__`, `constructor` or `prototype`.
 * - The `uid` and the `prop` of a step `formProp` hold no `{{ }}`. The `uid` names a widget of
 *   each page and dialog that runs the handler. The `prop` is the name of a prop with no state
 *   suffix. The type of that widget has the prop, and a written `value` fits the shape of the
 *   prop. A value that is exactly one `{{ }}`, and a list or an object that holds a `{{ }}`, pass
 *   for every shape. A text with a `{{ }}` and other characters passes for each shape that allows
 *   a text. For a step with `when`, one page or dialog with such a widget is enough. With
 *   `imageOrigins`, the host allows each address of an image in the `value`, for each widget with
 *   that name, also when the step has a `when`. The function compares the first 100 pages and
 *   dialogs.
 * - The `name` of a step `emit` holds no `{{ }}`, and it is an event of the host.
 * - An expression follows the rules of `validatePageBody`. It also stands in each `{{ }}` of the
 *   `title` of a page or dialog, of the `data` of a page, of the args of a source and of the
 *   values of a step, at each depth. The `when` of a step is one expression with no braces that can
 *   give `true` or `false`. No text in the values of `app` holds a `{{`, because nothing evaluates
 *   it.
 * - Each place reads only its own names. The body and the states of a page read `$form`,
 *   `$errors`, `$formIsInvalid`, `$fn`, `$log`, `$sources`, `$route`, `$app` and `$handlers`, and
 *   the ones of a dialog also `$dialog`. The title of a page reads `$sources`, `$route`, `$app`,
 *   `$handlers` and `$fn`, and the title of a dialog also `$dialog`. The `data` of a page and a
 *   source read `$route`, `$app` and `$fn`. A step reads `$sources`, `$route`, `$app`,
 *   `$handlers`, `$event`, `$results`, `$fn` and `$log`. A step of a list `onError` also reads
 *   `$error`, and a step of a handler that a dialog runs also `$dialog`.
 * - A read with a written key names something that exists. `$app.<key>` names a key of `app`,
 *   and `$handlers.<id>` a handler. `$sources.<id>` names a source that the page or dialog lists
 *   in `uses` or in `draft.from`, and `$sources.<id>.data.<key>` a key that the `pick` of the
 *   source keeps. `$results.<id>` names a step that stands before the step. A step of a list
 *   `onError` counts only for the steps of that list and of the lists inside it. In a page,
 *   `$route.params.<name>` names a param of its path. `$event.<key>` is `data`, `detail`, `row`
 *   or `widget`.
 * - A read of the data of a source, a read of the result of a step `request` and an item of `pick`
 *   name keys that the `result` of the request declares, at each depth. A place that the function
 *   cannot decide gives no issue, such as a key below a `$ref` or after a computed key.
 * - A step that reads `$sources.<id>` follows the rule of the `uid` of a step `formProp`: each
 *   page and dialog that runs the handler lists the source, and for a step with `when` one of
 *   them is enough.
 *
 * The function does not compare the keys of the `data` of a page and of a step `openDialog` with
 * the inputs of the page and of the dialog.
 *
 * A submit button on a page with no `on.submit` gets a warning, and the document stays valid. A
 * dialog has no `on.submit`, so a submit button of a dialog gets the warning when its `on` has no
 * event other than `load`.
 *
 * The function does not evaluate an expression.
 *
 * @param document - JSON that nobody checked.
 * @param options - The catalog and the declarations of the host.
 * @returns The checked copy of the document with `ok: true`, or the issues with `ok: false`.
 * With `ok: true`, the list `issues` holds warnings only. With `ok: false`, it holds the errors
 * before the warnings. The issue `TOO_MANY_ISSUES` is always the last one. The path of an issue is
 * a JSON Pointer that starts at the document.
 * @throws A `TypeError` when an option has a fault, such as a shape of the catalog with an
 * unknown keyword, or when the options have an unknown key. Its message lists the faults. The
 * issues of the result are only about the document.
 * @example
 * const result = validateAppDocument(JSON.parse(text), { catalog, requests });
 * if (!result.ok) {
 *   console.log(result.issues.map((issue) => `${issue.path}: ${issue.message}`));
 * }
 */
export function validateAppDocument(
  document: unknown,
  options: ValidateAppDocumentOptions,
): AppResult<AppDocument> {
  return documentValidatorOf(options, FUNCTION_NAME)(document);
}

/**
 * Checks the options of a call, and gives the function that checks a document with them. So a
 * function that does other work before the check of the document reports wrong options first.
 *
 * @param options - The options of the call.
 * @param functionName - The name of the function that the host called, for the message of a fault.
 * @param laterFaultIs - The severity of a fault that a right document can get later: a read of an
 * answer that the host changed, or a regular expression that an older browser does not know.
 * @returns The check of one document. It has the result of {@link validateAppDocument}. The
 * function `checkMore` can report more issues about the document, which stand in the same list.
 * @throws A `TypeError` when an option has a fault.
 */
export function documentValidatorOf(
  options: ValidateAppDocumentOptions,
  functionName: string,
  laterFaultIs: DocumentRules['wrongAnswerReadIs'] = 'error',
): (document: unknown, checkMore?: CheckOfDocument) => AppResult<AppDocument> {
  const checkedOptions = checkedOptionsOf(options, ['requests'], functionName);
  const declaredRequests = checkedRequests(options.requests, functionName);
  return (document, checkMore = () => undefined) =>
    checkWithOptions(document, checkedOptions, declaredRequests, laterFaultIs, checkMore);
}

function checkWithOptions(
  document: unknown,
  checkedOptions: CheckedOptions,
  declaredRequests: DeclaredRequests | undefined,
  laterFaultIs: DocumentRules['wrongAnswerReadIs'],
  checkMore: CheckOfDocument,
): AppResult<AppDocument> {
  const decodeContext = newDecodeContext();
  const decodedDocument = decodeDocument(document, ROOT_PLACE, decodeContext);
  if (decodedDocument === undefined) {
    checkMore(decodeContext);
    return { ok: false, issues: reportedIssues(decodeContext) };
  }
  const context = newDecodeContext();
  const scope: DocumentScope = {
    handlers: documentCollection(HANDLER_WORDS, decodedDocument.handlers),
    surfacesOfHandler: new Map(),
    hasWrongEventOfDialog: false,
  };
  const rules: DocumentRules = {
    context,
    listsOfSchemas: new Map(),
    document: decodedDocument,
    appKeys: Object.keys(decodedDocument.app ?? {}),
    pages: documentCollection(PAGE_WORDS, decodedDocument.pages),
    dialogs: documentCollection(DIALOG_WORDS, decodedDocument.dialogs),
    sources: documentCollection(SOURCE_WORDS, decodedDocument.sources),
    requests: requestCollection(declaredRequests),
    declaredRequests,
    answerSchemas: new Map(),
    wrongAnswerReadIs: laterFaultIs,
    hostEvents: checkedOptions.hostEvents,
    functions: checkedOptions.functions,
    catalog: checkedOptions.checkedCatalog.catalog,
    patterns: checkedOptions.checkedCatalog.patterns,
    images: checkedOptions.images,
    scope,
    routes: new Map(),
    namesOfSurface: new Map(),
    sourcesOfPages: new Set(),
    draftSources: new Set(),
    hasWrongSourceOfPage: false,
    sourcesOfSurface: new Map(),
    picksOfSources: new Map(),
    surfacesWithNoSource: { withCondition: new Map(), withNoCondition: new Map() },
  };
  checkDocument(sharedRulesOf(checkedOptions, context, scope, laterFaultIs), rules);
  checkMore(context);
  const issues = reportedIssues(context, 'validator');
  return context.errorCount > 0
    ? { ok: false, issues }
    : { ok: true, value: decodedDocument, issues };
}
