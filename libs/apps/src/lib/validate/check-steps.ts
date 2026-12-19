import { closestName } from '../decode/closest-name.js';
import type { Place } from '../decode/decoders.js';
import {
  countInFullList,
  didYouMean,
  reportCostlyIssue,
  reportMissingKey,
  reportWrongValue,
  TEMPLATE_HINT,
  templateHint,
} from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type {
  EmitStep,
  FormDataStep,
  FormErrorsStep,
  FormPropStep,
  HandlerStep,
  NavigateStep,
  RequestStep,
  SetStep,
} from '../format/handler-steps.js';
import { checkArgs } from './check-args.js';
import { checkId, isId } from './check-ids.js';
import {
  DOT_PATH_EXPECTED,
  dotPathFault,
  hasForbiddenPart,
  NO_FORBIDDEN_NAME_EXPECTED,
} from './check-paths.js';
import type { ReferenceUse } from './check-references.js';
import { checkReference } from './check-references.js';
import type { Route } from './check-routes.js';
import type { DocumentRules } from './document-rules.js';
import type { Surface } from './validation.js';
import { listedNamesSentence, MOST_LISTED_NAMES, namesForHint } from './validation.js';

/**
 * A step with the effect `formProp` is compared with at most this number of the pages and
 * dialogs that run its handler. With no limit, the time of the rule is the number of the steps
 * multiplied by the number of the pages.
 */
const MOST_COMPARED_SURFACES = 100;
const PROP_EXPECTED = 'the name of a prop with no dot, such as "options"';
const APP_PREFIX = 'app.';
const APP_PATH_EXPECTED = '"app." and keys joined by single dots, such as "app.filters.city"';

/** One step with its place, for the issues about it. */
type PlacedStep<Step extends HandlerStep = HandlerStep> = {
  step: Step;
  /** The JSON Pointer of the step. */
  pointer: string;
  /** The words for the step in a message, such as `step "navigate"`. */
  owner: string;
  /** The id of the handler of the step. */
  handlerId: string;
  /** `true` for a step with `when`, and for each step of the list `onError` of such a step. */
  hasCondition: boolean;
};

function referenceUseOf(placed: PlacedStep, key: string, reference: string): ReferenceUse {
  return {
    reference,
    pointer: childPointer(placed.pointer, key),
    valueWords: `value of ${quoteText(key)} on ${placed.owner}`,
    usage: placed.owner,
  };
}

/** Reports a name of a step with a `{{ }}`. With `false`, the name holds none. */
function reportTemplateInName(
  placed: PlacedStep,
  key: string,
  name: string,
  expected: string,
  rules: DocumentRules,
): boolean {
  if (!name.includes('{{')) {
    return false;
  }
  const pointer = childPointer(placed.pointer, key);
  const place = { pointer, name: `value of ${quoteText(key)} on ${placed.owner}` };
  const got = describeValue(name);
  reportWrongValue(rules.context, 'INVALID_VALUE', place, expected, got, TEMPLATE_HINT);
  return true;
}

function checkParams(
  placed: PlacedStep<NavigateStep>,
  pageId: string,
  route: Route,
  rules: DocumentRules,
): void {
  const { context } = rules;
  const params = placed.step.params ?? {};
  const paramsPointer = childPointer(placed.pointer, 'params');
  const owner = `the params of ${placed.owner}`;
  const pathWordsOf = () => {
    const path = quoteText(rules.document.pages[pageId].path);
    return `The path ${path} of page ${quoteText(pageId)}`;
  };
  let missingCount = route.params.length;
  for (const name of Object.keys(params)) {
    if (route.paramNames.has(name)) {
      missingCount -= 1;
      continue;
    }
    reportCostlyIssue(context, 'UNKNOWN_KEY', childPointer(paramsPointer, name), () => {
      const listedParams = route.params.slice(0, MOST_LISTED_NAMES);
      const noParam = ` ${pathWordsOf()} has no param.`;
      const start = `${pathWordsOf()} has the params`;
      const declared = listedNamesSentence(start, listedParams, route.params.length, noParam);
      const hint = didYouMean(name, namesForHint(route.params));
      return `Unknown key ${quoteText(name)} on ${owner}.${declared}${hint}`;
    });
  }
  for (const name of route.params) {
    // Many steps can show a page with many params. So a full list ends the loop.
    if (missingCount === 0 || countInFullList(context, missingCount)) {
      return;
    }
    if (!Object.hasOwn(params, name)) {
      reportMissingKey(context, paramsPointer, name, owner, ` ${pathWordsOf()} needs it.`);
      missingCount -= 1;
    }
  }
}

function checkNavigate(placed: PlacedStep<NavigateStep>, rules: DocumentRules): void {
  const use = referenceUseOf(placed, 'page', placed.step.page);
  const pageId = checkReference(use, rules.pages, rules.context);
  const route = pageId === undefined ? undefined : rules.routes.get(pageId);
  // A page whose path has a fault has no known params.
  if (pageId !== undefined && route !== undefined) {
    checkParams(placed, pageId, route, rules);
  }
}

function checkRequest(placed: PlacedStep<RequestStep>, rules: DocumentRules): void {
  const use = referenceUseOf(placed, 'request', placed.step.request);
  const requestId = checkReference(use, rules.requests, rules.context);
  const schema = requestId === undefined ? undefined : rules.declaredRequests?.[requestId]?.args;
  if (schema !== undefined) {
    const pointer = childPointer(placed.pointer, 'args');
    checkArgs({ args: placed.step.args, pointer, owner: placed.owner }, schema, rules);
  }
}

function checkSet(placed: PlacedStep<SetStep>, rules: DocumentRules): void {
  const { context, appKeys } = rules;
  const { path } = placed.step;
  const pointer = childPointer(placed.pointer, 'path');
  const place = { pointer, name: `value of "path" on ${placed.owner}` };
  if (path.includes('{{')) {
    const expected = 'a reference such as "app.<key>"';
    const got = describeValue(path);
    reportWrongValue(context, 'INVALID_REFERENCE', place, expected, got, TEMPLATE_HINT);
    return;
  }
  const dotPath = path.slice(APP_PREFIX.length);
  const fault = dotPathFault(dotPath);
  if (fault !== undefined) {
    const expected = fault === DOT_PATH_EXPECTED ? APP_PATH_EXPECTED : fault;
    reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(path));
    return;
  }
  const dotIndex = dotPath.indexOf('.');
  const key = dotIndex === -1 ? dotPath : dotPath.slice(0, dotIndex);
  if (Object.hasOwn(rules.document.app ?? {}, key)) {
    return;
  }
  reportCostlyIssue(context, 'UNKNOWN_APP_KEY', pointer, () => {
    const listedKeys = appKeys.slice(0, MOST_LISTED_NAMES);
    const noKey = ' The document declares no key of "app".';
    const declared = listedNamesSentence('Keys of "app"', listedKeys, appKeys.length, noKey);
    const pathBelowKey = dotPath.slice(key.length);
    const suggestion =
      pathBelowKey.length > LONGEST_QUOTED_TEXT
        ? undefined
        : closestName(key, namesForHint(appKeys).filter(isId));
    const hint =
      suggestion === undefined
        ? ''
        : ` Did you mean ${JSON.stringify(`${APP_PREFIX}${suggestion}${pathBelowKey}`)}?`;
    const start = `Unknown key ${quoteText(key)} of "app" in ${placed.owner}.`;
    const rule = ' A step writes only to a key that "app" declares, or below one.';
    return `${start}${rule}${declared}${hint}`;
  });
}

/** Checks a path that names an input of the form or a place of its data. */
function checkFormPath(path: string, placeOf: () => Place, rules: DocumentRules): void {
  const expected = path.includes('{{') ? DOT_PATH_EXPECTED : dotPathFault(path);
  if (expected === undefined || countInFullList(rules.context)) {
    return;
  }
  const hint = templateHint(path, TEMPLATE_HINT);
  const got = describeValue(path);
  reportWrongValue(rules.context, 'INVALID_VALUE', placeOf(), expected, got, hint);
}

function checkFormData(placed: PlacedStep<FormDataStep>, rules: DocumentRules): void {
  const placeOf = () => ({
    pointer: childPointer(placed.pointer, 'path'),
    name: `value of "path" on ${placed.owner}`,
  });
  checkFormPath(placed.step.path, placeOf, rules);
}

function checkFormErrors(placed: PlacedStep<FormErrorsStep>, rules: DocumentRules): void {
  const { issues } = placed.step;
  // One template gives the map when the app runs.
  if (typeof issues === 'string') {
    return;
  }
  const issuesPointer = childPointer(placed.pointer, 'issues');
  for (const path of Object.keys(issues)) {
    const placeOf = () => ({
      pointer: childPointer(issuesPointer, path),
      name: `key of "issues" on ${placed.owner}`,
    });
    checkFormPath(path, placeOf, rules);
  }
}

/** The form sets a prop by its name alone, so a name with a state suffix has no effect. */
function checkNameOfProp(placed: PlacedStep<FormPropStep>, rules: DocumentRules): void {
  const { prop } = placed.step;
  if (reportTemplateInName(placed, 'prop', prop, PROP_EXPECTED, rules)) {
    return;
  }
  const hasNoName = prop === '' || prop.includes('.');
  if (!hasNoName && !hasForbiddenPart(prop)) {
    return;
  }
  const pointer = childPointer(placed.pointer, 'prop');
  const place = { pointer, name: `value of "prop" on ${placed.owner}` };
  const expected = hasNoName ? PROP_EXPECTED : NO_FORBIDDEN_NAME_EXPECTED;
  reportWrongValue(rules.context, 'INVALID_VALUE', place, expected, describeValue(prop));
}

/**
 * Gives the pages and dialogs for the issue about a step whose widget is missing, or an empty
 * list for no issue.
 *
 * A step with no condition needs its widget on each page and dialog that runs the handler, and
 * the issue names the first one that lacks it. The condition of a step can be false where the
 * widget is missing. So a step with a condition needs its widget on one of them.
 */
function surfacesWithNoWidget(
  { step, handlerId, hasCondition }: PlacedStep<FormPropStep>,
  rules: DocumentRules,
): readonly Surface[] {
  const surfaces = rules.scope.surfacesOfHandler.get(handlerId) ?? [];
  const compared = surfaces.slice(0, MOST_COMPARED_SURFACES);
  const hasWidget = (surface: Surface) => rules.namesOfSurface.get(surface)?.has(step.uid) === true;
  if (!hasCondition) {
    const firstWithNoWidget = compared.find((surface) => !hasWidget(surface));
    return firstWithNoWidget === undefined ? [] : [firstWithNoWidget];
  }
  const isCompared = surfaces.length === compared.length;
  return isCompared && !compared.some(hasWidget) ? compared : [];
}

/** Gives the names of the widgets that a hint can give. Another issue refuses the other names. */
function* rightNamesOf(surfaces: readonly Surface[], rules: DocumentRules): Iterable<string> {
  for (const surface of surfaces) {
    for (const [name, { isRight }] of rules.namesOfSurface.get(surface) ?? []) {
      if (isRight) {
        yield name;
      }
    }
  }
}

function checkFormProp(placed: PlacedStep<FormPropStep>, rules: DocumentRules): void {
  const { uid } = placed.step;
  const hasTemplate = reportTemplateInName(placed, 'uid', uid, 'the name of a widget', rules);
  checkNameOfProp(placed, rules);
  if (hasTemplate) {
    return;
  }
  const surfaces = surfacesWithNoWidget(placed, rules);
  if (surfaces.length === 0) {
    return;
  }
  reportCostlyIssue(rules.context, 'UNKNOWN_WIDGET', childPointer(placed.pointer, 'uid'), () => {
    const start = `Unknown widget ${quoteText(uid)} in ${placed.owner}.`;
    const [{ kind, id }] = surfaces;
    const place =
      surfaces.length === 1
        ? `The ${kind} ${quoteText(id)} runs this handler and has no widget with that name.`
        : 'No page and no dialog that runs this handler has a widget with that name.';
    const rule =
      ' The name of a widget is its uid, and the name of an input with no uid is its path.';
    const hint = didYouMean(uid, namesForHint(rightNamesOf(surfaces, rules)));
    return `${start} ${place}${rule}${hint}`;
  });
}

function checkEmit(placed: PlacedStep<EmitStep>, rules: DocumentRules): void {
  const { hostEvents } = rules;
  const { name } = placed.step;
  if (reportTemplateInName(placed, 'name', name, 'the name of a host event', rules)) {
    return;
  }
  if (hostEvents === undefined || Object.hasOwn(hostEvents, name)) {
    return;
  }
  reportCostlyIssue(
    rules.context,
    'UNKNOWN_HOST_EVENT',
    childPointer(placed.pointer, 'name'),
    () => {
      const names = Object.keys(hostEvents);
      const declared =
        names.length === 0 ? ' The host has no events.' : ` Host events: ${names.join(', ')}.`;
      const start = `Unknown host event ${quoteText(name)} in ${placed.owner}.`;
      return `${start}${declared}${didYouMean(name, names)}`;
    },
  );
}

function checkStep(placed: PlacedStep, rules: DocumentRules): void {
  const { step, pointer, owner } = placed;
  if (step.id !== undefined) {
    const place = { pointer: childPointer(pointer, 'id'), name: `value of "id" on ${owner}` };
    checkId(step.id, place, rules.context);
  }
  switch (step.effect) {
    case 'navigate':
      checkNavigate({ ...placed, step }, rules);
      break;
    case 'request':
      checkRequest({ ...placed, step }, rules);
      break;
    case 'reload': {
      const use = referenceUseOf(placed, 'source', step.source);
      checkReference(use, rules.sources, rules.context);
      break;
    }
    case 'set':
      checkSet({ ...placed, step }, rules);
      break;
    case 'formData':
      checkFormData({ ...placed, step }, rules);
      break;
    case 'formErrors':
      checkFormErrors({ ...placed, step }, rules);
      break;
    case 'formProp':
      checkFormProp({ ...placed, step }, rules);
      break;
    case 'openDialog': {
      const use = referenceUseOf(placed, 'dialog', step.dialog);
      checkReference(use, rules.dialogs, rules.context);
      break;
    }
    case 'emit':
      checkEmit({ ...placed, step }, rules);
      break;
    default:
      break;
  }
}

/**
 * Checks the steps of a handler or of an `onError` list, and the steps inside them.
 *
 * - The `id` of a step has the form of an id.
 * - A reference of a step holds no `{{ }}`, and it names an entry that exists.
 * - The `params` of a step `navigate` are the params of the path of its page.
 * - The args of a step `request` fit the schema that the host declared for the request.
 * - The `path` of a step `set` names a key of `app` or a place below one.
 * - A path of a step `set`, `formData` or `formErrors` holds no `{{ }}`. It is keys joined by
 *   single dots, with no key that reaches the prototype of an object.
 * - The `uid` and the `prop` of a step `formProp` hold no `{{ }}`. The `uid` names a widget of
 *   each page and dialog that runs the handler. For a step with `when`, one of them is enough.
 *   The `prop` is a name with no dot. The function does not compare `prop` and `value` with the
 *   catalog.
 * - The `name` of a step `emit` holds no `{{ }}`, and it is an event of the host.
 *
 * @param steps - The steps. The decoder accepted them, so their nesting has a limit.
 * @param stepsPointer - The JSON Pointer of the list.
 * @param handlerId - The id of the handler.
 * @param rules - The state of the call.
 * @param isBelowCondition - `true` for the list `onError` of a step that has a condition.
 */
export function checkSteps(
  steps: readonly HandlerStep[],
  stepsPointer: string,
  handlerId: string,
  rules: DocumentRules,
  isBelowCondition = false,
): void {
  steps.forEach((step, index) => {
    const pointer = childPointer(stepsPointer, index);
    const owner = `step ${quoteText(step.effect)}`;
    const hasCondition = isBelowCondition || step.when !== undefined;
    checkStep({ step, pointer, owner, handlerId, hasCondition }, rules);
    if (step.onError !== undefined) {
      const onErrorPointer = childPointer(pointer, 'onError');
      checkSteps(step.onError, onErrorPointer, handlerId, rules, hasCondition);
    }
  });
}
