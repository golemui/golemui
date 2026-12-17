import type { AppCatalog } from '../catalog/app-catalog.js';
import { newDecodeContext, reportedIssues, ROOT_PLACE } from '../decode/decoders.js';
import type { AppResult } from '../issues/app-issue.js';
import { checkEvents } from './check-events.js';
import type { WidgetNames } from './check-names.js';
import { checkNameOfWidget, checkStateNames } from './check-names.js';
import { checkProps } from './check-props.js';
import { checkStatesOfWidget, MOST_LISTED_STATES } from './check-states.js';
import { entryOfWidget } from './check-type.js';
import {
  checkedAllowedWidgets,
  checkedCatalogOf,
  checkedHostEvents,
  checkKeysOfOptions,
} from './checked-options.js';
import type { AppPageBody, PlacedWidget } from './page-body.js';
import { decodePageBody, widgetsOf } from './page-body.js';
import type { Validation } from './validation.js';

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
   * Write no chain of more than 20 shapes that each have other keywords beside their `$ref` or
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
};

function checkWidget(placed: PlacedWidget, validation: Validation, names: WidgetNames): void {
  const entry = entryOfWidget(placed, validation);
  checkNameOfWidget(placed, validation, names);
  checkStatesOfWidget(placed, validation);
  if (entry !== undefined) {
    checkProps(placed, entry, validation);
  }
  checkEvents(placed, entry, validation);
}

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
 * - A `uid` has letters, digits, `_` and `-`, with a letter first. It is not the name of a member
 *   of every JavaScript object, such as `toString`. The name of a widget is its uid, and the name
 *   of an input with no uid is its path. No two widgets have one name.
 * - The name of a state is one or more names of the form of a uid, joined by `:`.
 * - A state in the suffix of a key (`label.business`), in `include.in` or in `exclude.from` is a
 *   state of `states`.
 * - A key of `on` is an event of the entry, with or without a state suffix. Its value is a host
 *   event that can handle the event.
 *
 * The function does not check an expression and does not check a `{{ }}` template. A catalog says
 * nothing about the value of `defaultValue`, the rules in `validator` and the number of
 * `children`, so the function does not check them.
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
  checkKeysOfOptions(options);
  const checkedCatalog = checkedCatalogOf(options.catalog);
  const allowedWidgets = checkedAllowedWidgets(options.allowedWidgets, checkedCatalog);
  const hostEvents = checkedHostEvents(options.hostEvents, checkedCatalog);
  const context = newDecodeContext();
  const decodedPageBody = decodePageBody(pageBody, ROOT_PLACE, context);
  if (decodedPageBody === undefined) {
    return { ok: false, issues: reportedIssues(context) };
  }
  const stateNames = Object.keys(decodedPageBody.states ?? {});
  const validation: Validation = {
    context,
    catalog: checkedCatalog.catalog,
    patterns: checkedCatalog.patterns,
    allowedTypes: allowedWidgets ?? checkedCatalog.types,
    allowedTypeSet: allowedWidgets === undefined ? undefined : new Set(allowedWidgets),
    hostEvents,
    declaredStates: new Set(stateNames),
    listedStates: stateNames.slice(0, MOST_LISTED_STATES),
  };
  checkStateNames(decodedPageBody.states, validation);
  const names: WidgetNames = new Map();
  for (const placed of widgetsOf(decodedPageBody)) {
    checkWidget(placed, validation, names);
  }
  if (context.issueCount > 0) {
    return { ok: false, issues: reportedIssues(context, 'validator') };
  }
  return { ok: true, value: decodedPageBody, issues: [] };
}
