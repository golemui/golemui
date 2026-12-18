import { closestName } from '../decode/closest-name.js';
import {
  countInFullList,
  didYouMean,
  reportCostlyIssue,
  reportMissingKey,
  reportWrongValue,
  TEMPLATE_HINT,
  templateHint,
} from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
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
import { checkId } from './check-ids.js';
import {
  DOT_PATH_EXPECTED,
  dotPathFault,
  hasForbiddenPart,
  NO_FORBIDDEN_PART_EXPECTED,
} from './check-paths.js';
import type { ReferenceUse } from './check-references.js';
import { checkReference } from './check-references.js';
import type { Route } from './check-routes.js';
import type { DocumentRules } from './document-rules.js';
import { listedNamesSentence, MOST_LISTED_NAMES } from './validation.js';

/**
 * A step with the effect `formProp` is compared with at most this number of the pages and
 * dialogs that run its handler. So the time of the rule grows with the size of the document.
 */
const MOST_COMPARED_SURFACES = 100;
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
  for (const name of Object.keys(params)) {
    if (route.paramNames.has(name)) {
      continue;
    }
    reportCostlyIssue(context, 'UNKNOWN_KEY', childPointer(paramsPointer, name), () => {
      const listedParams = route.params.slice(0, MOST_LISTED_NAMES);
      const noParam = ` ${pathWordsOf()} has no param.`;
      const start = `${pathWordsOf()} has the params`;
      const declared = listedNamesSentence(start, listedParams, route.params.length, noParam);
      const hint = didYouMean(name, listedParams);
      return `Unknown key ${quoteText(name)} on ${owner}.${declared}${hint}`;
    });
  }
  for (const name of route.params) {
    if (!Object.hasOwn(params, name) && !countInFullList(context)) {
      reportMissingKey(context, paramsPointer, name, owner, ` ${pathWordsOf()} needs it.`);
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
    checkArgs({ args: placed.step.args, pointer, owner: placed.owner }, schema, rules.context);
  }
}

function checkSet(placed: PlacedStep<SetStep>, rules: DocumentRules): void {
  const { context } = rules;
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
  const app = rules.document.app ?? {};
  if (Object.hasOwn(app, key)) {
    return;
  }
  reportCostlyIssue(context, 'UNKNOWN_APP_KEY', pointer, () => {
    const keys = Object.keys(app);
    const listedKeys = keys.slice(0, MOST_LISTED_NAMES);
    const noKey = ' The document declares no key of "app".';
    const declared = listedNamesSentence('Keys of "app"', listedKeys, keys.length, noKey);
    const suggestion = closestName(key, listedKeys);
    const hint =
      suggestion === undefined ? '' : ` Did you mean ${quoteText(`${APP_PREFIX}${suggestion}`)}?`;
    const start = `Unknown key ${quoteText(key)} of "app" in ${placed.owner}.`;
    return `${start} A step writes only below a key that "app" declares.${declared}${hint}`;
  });
}

function checkFormData(placed: PlacedStep<FormDataStep>, rules: DocumentRules): void {
  const { path } = placed.step;
  const hasTemplate = path.includes('{{');
  const expected = hasTemplate ? DOT_PATH_EXPECTED : dotPathFault(path);
  if (expected === undefined) {
    return;
  }
  const pointer = childPointer(placed.pointer, 'path');
  const place = { pointer, name: `value of "path" on ${placed.owner}` };
  const hint = templateHint(path, TEMPLATE_HINT);
  reportWrongValue(rules.context, 'INVALID_VALUE', place, expected, describeValue(path), hint);
}

function checkFormErrors(placed: PlacedStep<FormErrorsStep>, rules: DocumentRules): void {
  const { issues } = placed.step;
  // One template gives the map when the app runs.
  if (typeof issues === 'string') {
    return;
  }
  const issuesPointer = childPointer(placed.pointer, 'issues');
  for (const path of Object.keys(issues)) {
    if (hasForbiddenPart(path) && !countInFullList(rules.context)) {
      const place = {
        pointer: childPointer(issuesPointer, path),
        name: `key of "issues" on ${placed.owner}`,
      };
      const got = describeValue(path);
      reportWrongValue(rules.context, 'INVALID_VALUE', place, NO_FORBIDDEN_PART_EXPECTED, got);
    }
  }
}

/** The first names of a page or dialog, for a hint. It can have a million of them. */
function firstKeysOf(names: ReadonlyMap<string, unknown>): string[] {
  const firstKeys: string[] = [];
  for (const name of names.keys()) {
    if (firstKeys.length === MOST_LISTED_NAMES) {
      break;
    }
    firstKeys.push(name);
  }
  return firstKeys;
}

function checkFormProp(placed: PlacedStep<FormPropStep>, rules: DocumentRules): void {
  const { uid } = placed.step;
  if (uid.includes('{{')) {
    const pointer = childPointer(placed.pointer, 'uid');
    const place = { pointer, name: `value of "uid" on ${placed.owner}` };
    const got = describeValue(uid);
    const expected = 'the name of a widget';
    reportWrongValue(rules.context, 'INVALID_VALUE', place, expected, got, TEMPLATE_HINT);
    return;
  }
  const surfaces = rules.scope.surfacesOfHandler.get(placed.handlerId) ?? [];
  const comparedCount = Math.min(surfaces.length, MOST_COMPARED_SURFACES);
  for (let index = 0; index < comparedCount; index += 1) {
    const surface = surfaces[index];
    const names = rules.namesOfSurface.get(surface);
    if (names === undefined || names.has(uid)) {
      continue;
    }
    reportCostlyIssue(rules.context, 'UNKNOWN_WIDGET', childPointer(placed.pointer, 'uid'), () => {
      const listedNames = firstKeysOf(names);
      const runner = `The ${surface.kind} ${quoteText(surface.id)} runs this handler`;
      const start = `Unknown widget ${quoteText(uid)} in ${placed.owner}.`;
      return (
        `${start} ${runner} and has no widget with that name. The name of a widget is its ` +
        `uid, and the name of an input with no uid is its path.${didYouMean(uid, listedNames)}`
      );
    });
    // One issue for the step, at the first page or dialog that lacks the widget.
    return;
  }
}

function checkEmit(placed: PlacedStep<EmitStep>, rules: DocumentRules): void {
  const { hostEvents } = rules;
  const { name } = placed.step;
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
 * - The `path` of a step `set` is below a key of `app`, and a path of a step `set`, `formData`
 *   or `formErrors` has no key that reaches the prototype of an object.
 * - The `uid` of a step `formProp` holds no `{{ }}`, and it names a widget of each page and
 *   dialog that runs the handler.
 * - The `name` of a step `emit` is an event of the host.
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
  steps.forEach((step, index) => {
    const pointer = childPointer(stepsPointer, index);
    checkStep({ step, pointer, owner: `step ${quoteText(step.effect)}`, handlerId }, rules);
    if (step.onError !== undefined) {
      checkSteps(step.onError, childPointer(pointer, 'onError'), handlerId, rules);
    }
  });
}
