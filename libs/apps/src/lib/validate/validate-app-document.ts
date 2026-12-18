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
 * The host declares its things here. The function does not check a kind of name whose option
 * is missing: with no `requests`, every request id passes.
 */
export type ValidateAppDocumentOptions = {
  /**
   * What each widget type accepts. A widget set exports the catalog of its widgets, and a host
   * adds the entries of its own widgets.
   *
   * The function checks a catalog object at its first use and keeps a copy of it. So a change
   * of the object after that use has no effect. Pass a new object for a changed catalog.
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
   * A host event with a list `events` stands only on those widget events. A host event with no
   * list stands on every widget event except `load`. A step `emit` can send each host event.
   * With no `hostEvents`, the function checks no name of a host event, and it reports each
   * `load` key of a widget.
   *
   * @example
   * // Only a step sends `orderSaved`. A widget sends `exportStarted` on `click`.
   * const hostEvents = { orderSaved: { events: [] }, exportStarted: { events: ['click'] } };
   */
  hostEvents?: { readonly [name: string]: { readonly events?: readonly string[] } };
  /**
   * The validator types of the host. The `type` of a validator of an input is one of them. A
   * type with a list `rules` takes only those keys beside `type`. A type with no list takes
   * every key. With no `validators`, the function checks no validator.
   *
   * @example
   * const validators = { string: {}, number: {}, custom: { rules: ['vat'] } };
   */
  validators?: { readonly [type: string]: { readonly rules?: readonly string[] } };
  /**
   * The requests of the host. The key is the id of a request, as in `requests.<id>`. With no
   * `requests`, the function checks no request.
   *
   * The key `args` of a request is the JSON Schema of its args. The function reads the keywords
   * `type`, `enum`, `properties`, `required`, `items` and `additionalProperties`, and no other
   * keyword. So the schema can be the input schema of a tool or of an operation that the host
   * already has. An arg is a key of `properties`, unless `additionalProperties` is `true` or a
   * schema. A request with no `args` gets no check of its args.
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
 *   handler stands on the widget event `load`.
 * - An id of a page, a dialog, a source, a handler or a step, and a key of `app`, has letters,
 *   digits and `_`, with a letter first. It is not the name of a member of every JavaScript
 *   object, such as `toString`.
 * - A reference holds no `{{ }}`, and it names a page, a dialog, a source or a handler of the
 *   document, or a request of the host.
 * - The `path` of a page starts with `/`. Its parts are joined by one `/`. A part is a text of
 *   letters, digits, `-`, `_`, `.` and `~`, or a param such as `:id`. No two pages have paths
 *   that match the same addresses. The path of the `start` page has no param.
 * - The `params` of a step `navigate` are the params of the path of its page.
 * - The args of a source and of a step `request` fit the schema of the request.
 * - A list `pick` of a source has one key or more, each with no dot. A source with `ssr: true`
 *   is one that a page loads when it opens.
 * - The `path` of a step `set` is below a key of `app`. No path of a step has a key
 *   `__proto__`, `constructor` or `prototype`.
 * - The `uid` of a step `formProp` holds no `{{ }}`, and it names a widget of each page and
 *   dialog that runs the handler. The function compares the first 100 of them.
 * - The `name` of a step `emit` is an event of the host.
 *
 * A submit button on a page with no `on.submit` gets a warning, and the document stays valid.
 *
 * The function does not check an expression and does not check a `{{ }}` template.
 *
 * @param document - JSON that nobody checked.
 * @param options - The catalog and the declarations of the host.
 * @returns The checked copy of the document with `ok: true`, or the issues with `ok: false`.
 * With `ok: true`, the list `issues` holds warnings only. The path of an issue is a JSON
 * Pointer that starts at the document.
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
    document: decodedDocument,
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
  };
  checkDocument(sharedRulesOf(checkedOptions, context, scope), rules);
  const issues = reportedIssues(context, 'validator');
  return context.errorCount > 0
    ? { ok: false, issues }
    : { ok: true, value: decodedDocument, issues };
}
