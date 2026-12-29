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
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type {
  AppEffectName,
  EmitStep,
  FormDataStep,
  FormErrorsStep,
  HandlerStep,
  NavigateStep,
  RequestStep,
  SetStep,
} from '../format/handler-steps.js';
import { requestIdOf } from './check-answer-reads.js';
import { checkArgs } from './check-args.js';
import { checkRule } from './check-expression.js';
import { checkFormProp } from './check-form-prop.js';
import { checkId, isId } from './check-ids.js';
import { DOT_PATH_EXPECTED, dotPathFault } from './check-paths.js';
import type { ReferenceUse } from './check-references.js';
import { checkReference } from './check-references.js';
import type { Route } from './check-routes.js';
import { checkTemplatesOfValue } from './check-values.js';
import type { DocumentRules } from './document-rules.js';
import { stepScope } from './expression-scope.js';
import type { PlacedStep } from './placed-step.js';
import { reportTemplateInName } from './placed-step.js';
import { listedNamesSentence, MOST_LISTED_NAMES, namesForHint } from './validation.js';

const APP_PREFIX = 'app.';
/** The words for a path to a value of `app` in the message of a wrong path. */
export const APP_PATH_EXPECTED =
  '"app." and keys joined by single dots, such as "app.filters.city"';
/** The keys of each effect whose value can hold a `{{ }}` in each of its texts. */
const VALUE_KEYS: { readonly [Effect in AppEffectName]: readonly string[] } = {
  navigate: ['params', 'query'],
  request: ['args'],
  reload: [],
  set: ['value'],
  validate: [],
  formData: ['value'],
  formErrors: ['issues'],
  formProp: ['value'],
  toast: ['text'],
  openDialog: ['context', 'data'],
  closeDialog: ['result'],
  emit: ['context'],
};

/** What a list of steps gives to each of its steps. */
type StepList = {
  handlerId: string;
  /** `true` for the list `onError` of a step that has a condition. */
  isBelowCondition: boolean;
  /** `true` for a list `onError`, at each depth. */
  isInOnError: boolean;
  /** `false` for a handler that only pages run. */
  canReadDialog: boolean;
  /**
   * The ids of the steps that run before the current step, each with the id of its request. The
   * walk of the handler changes it.
   */
  requestsOfStepsBefore: Map<string, string | undefined>;
};

function referenceUseOf(placed: PlacedStep, key: string, reference: string): ReferenceUse {
  return {
    reference,
    pointer: childPointer(placed.pointer, key),
    valueWords: `value of ${quoteText(key)} on ${placed.owner}`,
    usage: placed.owner,
  };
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

/** Checks the expressions of a step: its `when`, and each text of the values of its effect. */
function checkExpressionsOfStep({ step, pointer, owner, expressions }: PlacedStep): void {
  if (step.when !== undefined) {
    const place = {
      pointer: childPointer(pointer, 'when'),
      wordsOf: () => `"when" of ${owner}`,
      isInRow: false,
    };
    checkRule(step.when, place, expressions);
  }
  const keysOfStep: PlainObject = step;
  for (const key of VALUE_KEYS[step.effect]) {
    const value = keysOfStep[key];
    if (value !== undefined) {
      const ownerOf = () => `${quoteText(key)} of ${owner}`;
      checkTemplatesOfValue(value, childPointer(pointer, key), ownerOf, expressions);
    }
  }
}

function checkStep(placed: PlacedStep, rules: DocumentRules): void {
  const { step, pointer, owner } = placed;
  if (step.id !== undefined) {
    const place = { pointer: childPointer(pointer, 'id'), name: `value of "id" on ${owner}` };
    checkId(step.id, place, rules.context);
  }
  checkEffectOfStep(placed, rules);
  checkExpressionsOfStep(placed);
}

function checkEffectOfStep(placed: PlacedStep, rules: DocumentRules): void {
  const { step } = placed;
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

function checkStepList(
  steps: readonly HandlerStep[],
  stepsPointer: string,
  list: StepList,
  rules: DocumentRules,
): void {
  const { handlerId, isInOnError, canReadDialog, requestsOfStepsBefore } = list;
  /** What the map had for each id before a step of this list changed it. */
  const changedIds: { id: string; wasKnown: boolean; requestId: string | undefined }[] = [];
  steps.forEach((step, index) => {
    const pointer = childPointer(stepsPointer, index);
    const owner = `step ${quoteText(step.effect)}`;
    const hasCondition = list.isBelowCondition || step.when !== undefined;
    const expressions = stepScope(
      { handlerId, hasCondition, isInOnError, canReadDialog, requestsOfStepsBefore },
      rules,
    );
    checkStep({ step, pointer, owner, handlerId, hasCondition, expressions }, rules);
    // A step of the list `onError` stands after its step, so it reads the result of the step.
    if (step.id !== undefined) {
      const { id } = step;
      const wasKnown = requestsOfStepsBefore.has(id);
      changedIds.push({ id, wasKnown, requestId: requestsOfStepsBefore.get(id) });
      // A step with a condition can leave the result of an earlier step with its id.
      const hasOneRequest = step.effect === 'request' && !wasKnown;
      requestsOfStepsBefore.set(id, hasOneRequest ? requestIdOf(step.request) : undefined);
    }
    if (step.onError !== undefined) {
      const onErrorPointer = childPointer(pointer, 'onError');
      const onErrorList = { ...list, isBelowCondition: hasCondition, isInOnError: true };
      checkStepList(step.onError, onErrorPointer, onErrorList, rules);
    }
  });
  // The handler stops after a list `onError`, so a step after the list never has its results.
  for (const { id, wasKnown, requestId } of changedIds.reverse()) {
    if (wasKnown) {
      requestsOfStepsBefore.set(id, requestId);
    } else {
      requestsOfStepsBefore.delete(id);
    }
  }
}

/**
 * Checks the steps of a handler, and the steps of each list `onError` inside them.
 *
 * - The `id` of a step has the form of an id.
 * - A reference of a step holds no `{{ }}`, and it names an entry that exists.
 * - The `params` of a step `navigate` are the params of the path of its page.
 * - The args of a step `request` fit the schema that the host declared for the request.
 * - The `path` of a step `set` names a key of `app` or a place below one.
 * - A path of a step `set`, `formData` or `formErrors` holds no `{{ }}`. It is keys joined by
 *   single dots, with no key that reaches the prototype of an object.
 * - A step `formProp` follows the rules of {@link checkFormProp}.
 * - The `name` of a step `emit` holds no `{{ }}`, and it is an event of the host.
 * - The `when` of a step is one whole expression that gives a boolean. Each text of the values
 *   of a step can hold `{{ }}` parts. An expression of a step reads only the names of a handler.
 *   Only a step of a list `onError` reads `$error`. A step of a handler that only pages run does
 *   not read `$dialog`. A step reads `$results.<id>` only for the id of a step that stands before
 *   it, and only inside the list for a step of a list `onError`.
 *
 * @param steps - The steps. The decoder accepted them, so their nesting has a limit.
 * @param stepsPointer - The JSON Pointer of the list.
 * @param handlerId - The id of the handler.
 * @param rules - The state of the call.
 */
export function checkSteps(
  steps: readonly HandlerStep[],
  stepsPointer: string,
  handlerId: string,
  rules: DocumentRules,
): void {
  const surfaces = rules.scope.surfacesOfHandler.get(handlerId) ?? [];
  const list: StepList = {
    handlerId,
    isBelowCondition: false,
    isInOnError: false,
    // Nothing is known about a handler that nothing runs, or when an event of a dialog has a fault.
    canReadDialog:
      surfaces.length === 0 ||
      rules.scope.hasWrongEventOfDialog ||
      surfaces.some(({ kind }) => kind === 'dialog'),
    requestsOfStepsBefore: new Map(),
  };
  checkStepList(steps, stepsPointer, list, rules);
}
