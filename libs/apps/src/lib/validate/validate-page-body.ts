import type { AppCatalog } from '../catalog/app-catalog.js';
import { newDecodeContext, reportedIssues, ROOT_PLACE } from '../decode/decoders.js';
import type { AppResult } from '../issues/app-issue.js';
import { checkSurface, sharedRulesOf } from './check-surface.js';
import { type CheckedOptions, checkedOptionsOf, checkedScopeRoots } from './checked-options.js';
import { pageBodyScope } from './expression-scope.js';
import type { AppPageBody } from './page-body.js';
import { decodePageBody } from './page-body.js';
import type { Surface, Validation } from './validation.js';

const FUNCTION_NAME = 'validatePageBody';
const PAGE_BODY: Surface = { pointer: ROOT_PLACE.pointer, kind: 'pageBody', id: '' };

/**
 * The options of {@link validatePageBody}. A key with another name is a fault, so the function
 * throws for a typing mistake such as `allowedWidget`.
 */
export type ValidatePageBodyOptions = {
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
   * The widget types that a page body can use. Each one is a type of the catalog. With no
   * list, a page body can use every type of the catalog.
   */
  allowedWidgets?: readonly string[];
  /**
   * The events of the host. A value of `on` of a widget is the name of one of them. A page body
   * has no handlers, so a reference such as `handlers.save` is an unknown host event.
   *
   * A host event with a list `events` handles only those widget events. A host event with no
   * list handles every widget event except `load`. With no `hostEvents`, the function checks
   * no name of a host event, and it reports each `load` key.
   *
   * An item of `events` is the name of an event of a catalog entry, with no state suffix. A
   * host event that lists `click` also handles `click.busy`.
   *
   * @example
   * // `saveStarted` can stand on `click` or `change`. Only `countriesNeeded` can stand on `load`.
   * const hostEvents = { saveStarted: {}, countriesNeeded: { events: ['load'] } };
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
   * // `{ type: 'custom', vat: true }` passes, and `{ type: 'custom', iban: true }` does not.
   * const validators = {
   *   // `{ type: 'string', pattern: '[a-' }` does not pass, because it is no regular expression.
   *   string: { regularExpressions: ['pattern'] },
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
   * The origins from which the images of a page body can load, such as `https://cdn.example.com`.
   * An origin is the scheme, the server and a port that is not the default one, with no path. The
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
   * has an origin with `https`. Also no rule checks the images inside a Markdown text, and the
   * addresses in the data of the form, such as in the `defaultValue` of a repeater. So a host that
   * shows a page body from a source that it does not trust also sets the `img-src` of its Content
   * Security Policy.
   *
   * @example
   * const imageOrigins = ['https://cdn.example.com', 'http://localhost:4200'];
   */
  imageOrigins?: readonly string[];
  /**
   * The names that the host adds to the scope of the form, each with no `$`. An expression reads
   * the name `meta` as `$meta`. With the list, an expression reads only `$form`, `$errors`,
   * `$formIsInvalid`, `$fn`, `$log`, the names of the list, and `$item` and `$index` in the row
   * template of a repeater. With no `scopeRoots`, the function checks no name that starts with
   * `$`, except `$item` and `$index` outside a row template. Pass an empty list for a form with
   * no added name. A name that each form has, such as `form`, is a fault.
   *
   * @example
   * // `{{ $meta.user }}` passes, and `{{ $app.user }}` is an issue.
   * const scopeRoots = ['meta'];
   */
  scopeRoots?: readonly string[];
  /**
   * Not an option of this function: a page body names no request. The function throws when this key
   * has a value. The type refuses the options of `validateAppDocument` that have it.
   */
  requests?: never;
};

/**
 * Checks the states and the widgets of one page against a catalog.
 *
 * The function first checks the form of the page body, as the decoder of a document does. A
 * page body with a wrong form gets the issues of its form, and no other rule runs. Then these
 * rules run:
 *
 * - The type of a widget is a type of the catalog, and one of `allowedWidgets`. Its kind is the
 *   kind of its catalog entry.
 * - A key of `props` is a prop of the entry, and its value fits the shape of the prop. A text
 *   that is exactly one `{{ }}` passes for every shape. A prop that the entry needs is there.
 * - The `defaultValue` of an input fits the shape that the entry gives for it, also inside a list
 *   or an object. `null` is a value like each other one, so leave the key out for an input with no
 *   first value.
 * - A layout with children has at least `minChildren` and at most `maxChildren` of them. Each
 *   written child counts, also one that `include` or `exclude` hides.
 * - With `imageOrigins`, the address of an image has an origin of the list, or no server, or it is
 *   a `data:` address of an image. An address whose server comes from an expression passes when
 *   the list has an origin with its scheme.
 * - A `uid` has only the characters A-Z, a-z, 0-9, `_` and `-`, with a letter first. It is not
 *   the name of a member of every JavaScript object, such as `toString`. The name of a widget is
 *   its uid, and the name of an input with no uid is its path. No two widgets have one name.
 * - The name of a state is one or more names of the form of a uid, joined by `:`.
 * - A state in the suffix of a key (`label.business`), in `include.in` or in `exclude.from` is a
 *   state of `states`.
 * - A key of `on` is an event of the entry, with or without a state suffix. Its value holds no
 *   `{{ }}`, and it is a host event that can handle the event.
 * - The `path` of an input is keys joined by single dots, such as `address.city`. It has no
 *   `{{ }}` and no key `__proto__`, `constructor` or `prototype`. In the row of a repeater with
 *   the path `lines`, it is `lines.items` or a path below it. The path of an input with no uid is
 *   its name, so it is not a name such as `toString`, it does not end with an index such as
 *   `[0]`, and it is not a name such as `#0.1`, which a form gives to a widget with no name.
 * - The `type` of a validator is a validator type of the host, and each other key of the
 *   validator is a rule of that type. A rule that the host names in `regularExpressions` is the
 *   text of a JavaScript regular expression (`INVALID_VALUE`, or `INVALID_TYPE` for a value that
 *   is no text). A `type` that is exactly one `{{ }}` gets no check, and neither do its rules.
 * - An expression passes the check of a form in its strict policy. It parses, it has at most 400
 *   characters, 80 nodes and a depth of 30, and it calls only `$fn.<name>(...)`, `$log(...)` and
 *   the allowed methods. It is not empty, and each `{{` has its `}}`. Nothing after a `;`, or
 *   after the `:` of `a ? b :`, is an issue, because the empty part is always `undefined`.
 * - An expression stands in a `{{ }}` of `label` and of a text of `props`, in a `validator` or a
 *   first-level value of one that is exactly one `{{ }}`, and in a first-level param of a
 *   translation that starts with a scope root. The `when` of `include`, `exclude`, `disabled` and
 *   `readonly` and a value of `states` are one expression with no braces that can give `true` or
 *   `false`.
 * - A form reads the expression of a state in parentheses, and it joins a state such as
 *   `register:adult` with the state `register` as `(...) && (...)`. That text passes the check of
 *   a form too, so a state has at most 398 characters.
 * - In the row template of a repeater, a form writes the index of the row into a `when`, as in
 *   `$form.lines[0].qty` for `$form.lines.items.qty`. That text passes the check of a form too.
 * - Each other text of a widget holds no `{{`, because a form does not evaluate it: a text inside
 *   a list or an object of a prop, `defaultValue`, and the other texts of a validator and of a
 *   translation. A form gives the `default` of a translation unchanged to the translator of the
 *   host. So `default` can hold a `{{ }}` with no name that starts with `$`, such as `{{name}}`.
 * - An expression reads only names that start with `$`, and the parameters of its arrow
 *   functions. Only a widget in the row template of a repeater reads `$item` and `$index`. With
 *   `scopeRoots`, each name is a scope root of the form.
 * - With `functions`, a name after `$fn.` is a function of the host, and a call gives the args
 *   that the function declares.
 *
 * The function does not evaluate an expression. When an entry has no key `defaultValue`, the
 * function does not check the shape of the first value. With no `minChildren` and no `maxChildren`,
 * it does not check the number of children. The function does not compare the `defaultValue` of a
 * repeater with the inputs of its row.
 *
 * @param pageBody - JSON that nobody checked: an object with `body` and an optional `states`.
 * @param options - The catalog and what the host allows.
 * @returns The checked copy of the page body with `ok: true`, or the issues with `ok: false`.
 * The path of an issue is a JSON Pointer that starts at the page body.
 * @throws A `TypeError` when an option has a fault, such as a shape of the catalog with an
 * unknown keyword, or when the options have an unknown key. Its message lists the faults. The
 * issues of the result are only about the page body.
 * @example
 * const result = validatePageBody(
 *   { body: [{ kind: 'input', type: 'textinput', path: 'name', props: { rows: 3 } }] },
 *   { catalog },
 * );
 * // { ok: false, issues: [{ code: 'UNKNOWN_KEY', path: '/body/0/props/rows', ... }] }
 */
export function validatePageBody(
  pageBody: unknown,
  options: ValidatePageBodyOptions,
): AppResult<AppPageBody> {
  return pageBodyValidatorOf(options, FUNCTION_NAME)(pageBody);
}

/**
 * Checks the options of a call, and gives the function that checks a page body with them.
 *
 * @param options - The options of the call.
 * @param functionName - The name of the function that the host called, for the message of a fault.
 * @param wrongRegularExpressionIs - The severity of a rule that is no regular expression.
 * @returns The check of one page body. It has the result of {@link validatePageBody}.
 * @throws A `TypeError` when an option has a fault.
 */
export function pageBodyValidatorOf(
  options: ValidatePageBodyOptions,
  functionName: string,
  wrongRegularExpressionIs: Validation['wrongRegularExpressionIs'] = 'error',
): (pageBody: unknown) => AppResult<AppPageBody> {
  const checkedOptions = checkedOptionsOf(options, ['scopeRoots'], functionName);
  const scopeRoots = checkedScopeRoots(options.scopeRoots, functionName);
  return (pageBody) =>
    checkWithOptions(pageBody, checkedOptions, scopeRoots, wrongRegularExpressionIs);
}

function checkWithOptions(
  pageBody: unknown,
  checkedOptions: CheckedOptions,
  scopeRoots: ReturnType<typeof checkedScopeRoots>,
  wrongRegularExpressionIs: Validation['wrongRegularExpressionIs'],
): AppResult<AppPageBody> {
  const context = newDecodeContext();
  const decodedPageBody = decodePageBody(pageBody, ROOT_PLACE, context);
  if (decodedPageBody === undefined) {
    return { ok: false, issues: reportedIssues(context) };
  }
  const expressions = pageBodyScope(context, checkedOptions.functions, scopeRoots);
  const sharedRules = sharedRulesOf(checkedOptions, context, undefined, wrongRegularExpressionIs);
  checkSurface(decodedPageBody, PAGE_BODY, sharedRules, expressions);
  const issues = reportedIssues(context, 'validator');
  return context.errorCount > 0
    ? { ok: false, issues }
    : { ok: true, value: decodedPageBody, issues };
}
