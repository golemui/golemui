import type { AppCatalog } from '../catalog/app-catalog.js';
import { newDecodeContext, reportedIssues, ROOT_PLACE } from '../decode/decoders.js';
import type { AppResult } from '../issues/app-issue.js';
import { checkSurface, sharedRulesOf } from './check-surface.js';
import { checkedOptionsOf } from './checked-options.js';
import type { AppPageBody } from './page-body.js';
import { decodePageBody } from './page-body.js';
import type { Surface } from './validation.js';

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
  hostEvents?: { readonly [name: string]: { readonly events?: readonly string[] } };
  /**
   * The validator types of the host. The `type` of a validator of an input is one of them. A
   * type with a list `rules` takes only those keys beside `type`, so the list has every key that
   * the type can have, also `required`. A type with no list takes every key. The function does
   * not read the value of a rule, so it does not check a validator inside another validator. With
   * no `validators`, the function checks no validator.
   *
   * @example
   * // `{ type: 'custom', vat: true }` passes, and `{ type: 'custom', iban: true }` does not.
   * const validators = { string: {}, number: {}, custom: { rules: ['required', 'vat'] } };
   */
  validators?: { readonly [type: string]: { readonly rules?: readonly string[] } };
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
 *   validator is a rule of that type. A `type` that is exactly one `{{ }}` gets no check, and
 *   neither do its rules.
 *
 * The function does not check an expression and does not check a `{{ }}` template. A catalog says
 * nothing about the value of `defaultValue` and the number of `children`, so the function does
 * not check them.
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
  const checkedOptions = checkedOptionsOf(options, [], FUNCTION_NAME);
  const context = newDecodeContext();
  const decodedPageBody = decodePageBody(pageBody, ROOT_PLACE, context);
  if (decodedPageBody === undefined) {
    return { ok: false, issues: reportedIssues(context) };
  }
  checkSurface(decodedPageBody, PAGE_BODY, sharedRulesOf(checkedOptions, context, undefined));
  const issues = reportedIssues(context, 'validator');
  return context.errorCount > 0
    ? { ok: false, issues }
    : { ok: true, value: decodedPageBody, issues };
}
