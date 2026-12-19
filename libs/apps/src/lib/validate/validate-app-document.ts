import type { AppCatalog } from '../catalog/app-catalog.js';
import { decodeDocument } from '../decode/decode-app-document.js';
import { newDecodeContext, reportedIssues, ROOT_PLACE } from '../decode/decoders.js';
import type { AppDocument } from '../format/app-document.js';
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
import { checkedOptionsOf, checkedRequests } from './checked-options.js';
import type { DocumentRules } from './document-rules.js';
import type { DocumentScope } from './validation.js';

const FUNCTION_NAME = 'validateAppDocument';

/**
 * The options of {@link validateAppDocument}. A key with another name is a fault, so the
 * function throws for a typing mistake such as `request`.
 *
 * The host declares its events, its validator types and its requests here. With no list, the
 * function does not check these names: with no `requests`, every request id passes. Only the key
 * `load` of a widget gets an issue with no `hostEvents`.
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
  hostEvents?: { readonly [name: string]: { readonly events?: readonly string[] } };
  /**
   * The validator types of the host. The `type` of a validator of an input is one of them. A
   * type with a list `rules` takes only those keys beside `type`, so the list has every key that
   * the type can have, also `required`. A type with no list takes every key. The function does
   * not read the value of a rule, so it does not check a validator inside another validator. With
   * no `validators`, the function checks no validator.
   *
   * @example
   * const validators = { string: {}, number: {}, custom: { rules: ['required', 'vat'] } };
   */
  validators?: { readonly [type: string]: { readonly rules?: readonly string[] } };
  /**
   * The requests of the host. The key is the id of a request, as in `requests.<id>`. With no
   * `requests`, the function checks no id of a request and no args. A reference to a request
   * still holds no `{{ }}`.
   *
   * The key `args` of a request is the JSON Schema of its args. It can be the input schema of a
   * tool or of an operation that the host already has. The function checks the rules of `type`,
   * `enum`, `properties`, `required`, `items` and `additionalProperties`, and of `nullable` from
   * OpenAPI 3.0. It checks no rule of another keyword. An arg is a key of `properties` or a name
   * in `required`, unless `additionalProperties` is `true` or a schema, or another keyword can
   * declare more args, such as `allOf`. A request with no `args` gets no check of its args.
   *
   * @example
   * const requests = {
   *   'customers.list': {},
   *   'customers.get': {
   *     args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
   *   },
   * };
   */
  requests?: { readonly [id: string]: { readonly args?: object } };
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
 * - The args of a source and of a step `request` fit the schema of the request.
 * - A list `pick` of a source has one key or more, each with no dot and no `{{ }}`. No key is
 *   `__proto__`, `constructor` or `prototype`. A source with `ssr: true` is one that a page loads
 *   when it opens.
 * - The `path` of a step `set` names a key of `app` or a place below one. The `path` of a step
 *   `formData` and each key of `issues` of a step `formErrors` are keys joined by single dots.
 *   None of these paths holds a `{{ }}` or has a key `__proto__`, `constructor` or `prototype`.
 * - The `uid` and the `prop` of a step `formProp` hold no `{{ }}`. The `uid` names a widget of
 *   each page and dialog that runs the handler. For a step with `when`, one of them is enough.
 *   The function compares the first 100 pages and dialogs. The `prop` is the name of a prop with
 *   no state suffix. The function does not compare the `prop` and the `value` with the catalog.
 * - The `name` of a step `emit` holds no `{{ }}`, and it is an event of the host.
 *
 * A submit button on a page with no `on.submit` gets a warning, and the document stays valid. A
 * dialog has no `on.submit`, so a submit button of a dialog gets the warning when its `on` has no
 * event other than `load`.
 *
 * The function does not check an expression and does not check a `{{ }}` template.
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
  const checkedOptions = checkedOptionsOf(options, ['requests'], FUNCTION_NAME);
  const declaredRequests = checkedRequests(options.requests, FUNCTION_NAME);
  const decodeContext = newDecodeContext();
  const decodedDocument = decodeDocument(document, ROOT_PLACE, decodeContext);
  if (decodedDocument === undefined) {
    return { ok: false, issues: reportedIssues(decodeContext) };
  }
  const context = newDecodeContext();
  const scope: DocumentScope = {
    handlers: documentCollection(HANDLER_WORDS, decodedDocument.handlers),
    surfacesOfHandler: new Map(),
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
    hostEvents: checkedOptions.hostEvents,
    scope,
    routes: new Map(),
    namesOfSurface: new Map(),
    sourcesOfPages: new Set(),
    draftSources: new Set(),
    hasWrongSourceOfPage: false,
  };
  checkDocument(sharedRulesOf(checkedOptions, context, scope), rules);
  const issues = reportedIssues(context, 'validator');
  return context.errorCount > 0
    ? { ok: false, issues }
    : { ok: true, value: decodedDocument, issues };
}
