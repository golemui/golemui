import type { DecodeContext } from '../decode/decoders.js';
import { checkChildren } from './check-children.js';
import { checkDefaultValue } from './check-default-value.js';
import { checkEvents } from './check-events.js';
import type { WidgetNames } from './check-names.js';
import { checkNameOfWidget, checkStateNames } from './check-names.js';
import { checkPathOfInput } from './check-paths.js';
import { checkProps } from './check-props.js';
import { checkExpressionsOfStates } from './check-state-expressions.js';
import { checkStatesOfWidget, MOST_LISTED_STATES } from './check-states.js';
import { checkTextsOfWidget } from './check-texts.js';
import { entryOfWidget } from './check-type.js';
import { checkValidators } from './check-validators.js';
import type { CheckedOptions } from './checked-options.js';
import type { ExpressionScope } from './expression-scope.js';
import type { AppPageBody, PlacedWidget } from './page-body.js';
import { widgetsOf } from './page-body.js';
import type { DocumentScope, Surface, Validation } from './validation.js';

/** The part of the state of a call that is the same for each page and dialog. */
export type SharedRules = Omit<
  Validation,
  'surface' | 'expressions' | 'declaredStates' | 'listedStates'
>;

/**
 * Builds the part of the state of a call that is the same for each page and dialog.
 *
 * @param checkedOptions - The checked options of the call.
 * @param context - It holds the list of the issues.
 * @param document - The scope of the document. `undefined` for one page body.
 * @param wrongRegularExpressionIs - The severity of a rule that is no regular expression.
 * @returns The shared state.
 */
export function sharedRulesOf(
  checkedOptions: CheckedOptions,
  context: DecodeContext,
  document: DocumentScope | undefined,
  wrongRegularExpressionIs: Validation['wrongRegularExpressionIs'],
): SharedRules {
  const { checkedCatalog, allowedWidgets, hostEvents, validators } = checkedOptions;
  const allowedTypes = allowedWidgets ?? checkedCatalog.types;
  return {
    context,
    catalog: checkedCatalog.catalog,
    patterns: checkedCatalog.patterns,
    images: checkedOptions.images,
    allowedTypes,
    allowedTypeSet: allowedWidgets === undefined ? undefined : new Set(allowedWidgets),
    allowedLayoutTypes: allowedTypes.filter(
      (type) => checkedCatalog.catalog[type].kind === 'layout',
    ),
    hostEvents,
    validators,
    wrongRegularExpressionIs,
    document,
  };
}

function checkWidget(placed: PlacedWidget, validation: Validation, names: WidgetNames): void {
  const entry = entryOfWidget(placed, validation);
  const hasRightPath = checkPathOfInput(placed, validation);
  checkNameOfWidget(placed, hasRightPath, validation, names);
  checkStatesOfWidget(placed, validation);
  checkValidators(placed, validation);
  if (entry !== undefined) {
    checkProps(placed, entry, validation);
    checkDefaultValue(placed, entry, validation);
    checkChildren(placed, entry, validation);
  }
  checkEvents(placed, entry, validation);
  checkTextsOfWidget(placed, validation);
}

/**
 * Runs the rules of a page body on the states and the widgets of one page body, page or dialog.
 *
 * @param pageBody - The states and the widgets. The decoder accepted them.
 * @param surface - The place of the page body, and the words for it.
 * @param rules - The shared state of the call.
 * @param expressions - What the expressions of the states and of the widgets read.
 * @returns The widgets in the order of the document, and the names of the widgets.
 */
export function checkSurface(
  pageBody: AppPageBody,
  surface: Surface,
  rules: SharedRules,
  expressions: ExpressionScope,
): { widgets: PlacedWidget[]; names: WidgetNames } {
  const stateNames = Object.keys(pageBody.states ?? {});
  const validation: Validation = {
    ...rules,
    surface,
    expressions,
    declaredStates: new Set(stateNames),
    listedStates: stateNames.slice(0, MOST_LISTED_STATES),
  };
  checkStateNames(pageBody.states, validation);
  checkExpressionsOfStates(pageBody.states, validation);
  const names: WidgetNames = new Map();
  const widgets = widgetsOf(pageBody, surface.pointer);
  for (const placed of widgets) {
    checkWidget(placed, validation, names);
  }
  return { widgets, names };
}
