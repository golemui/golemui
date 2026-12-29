import { widgetOwner } from '../decode/decode-widget.js';
import {
  countInFullList,
  reportCostlyIssue,
  reportWarning,
  reportWrongValue,
  TEMPLATE_HINT,
} from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppDialog, AppPage, AppSource } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';
import { checkItemOfPick } from './check-answer-reads.js';
import { checkArgs } from './check-args.js';
import type { Constant } from './check-constants.js';
import { checkConstant } from './check-constants.js';
import { LOAD_EVENT } from './check-events.js';
import { checkTemplate } from './check-expression.js';
import type { IdCollection } from './check-ids.js';
import { checkId, checkIdsOf, isId } from './check-ids.js';
import { hasForbiddenPart, NO_FORBIDDEN_NAME_EXPECTED } from './check-paths.js';
import { isKeyOfPick } from './check-reads.js';
import type { Collection, ReferenceUse } from './check-references.js';
import { checkReference } from './check-references.js';
import { checkedPathOf } from './check-routes.js';
import { checkSourceRequest } from './check-source-request.js';
import { checkSteps } from './check-steps.js';
import type { SharedRules } from './check-surface.js';
import { checkSurface } from './check-surface.js';
import { checkTemplatesOfValue } from './check-values.js';
import type { DocumentRules } from './document-rules.js';
import { pageDataScope, sourceScope, surfaceScope, titleScope } from './expression-scope.js';
import type { PlacedWidget } from './page-body.js';
import type { Surface } from './validation.js';
import { addSurfaceOfHandler, namesForHint, splitKeyInState, surfaceWords } from './validation.js';

const PATH_EXPECTED = 'a path such as "/customers/:id"';
const PICK_ITEM_EXPECTED = 'a key of the response with no dot, such as "name"';
const APP_VALUES: Constant = {
  pointer: childPointer('', 'app'),
  pointerInValue: '',
  ownerOf: () => '"app"',
  hint: ' Nothing evaluates a {{ }} in "app", which is data. Write a computed value with a step "set".',
};

/** The id of the first page for each route key. */
type PagesOfRoutes = Map<string, string>;

/** The pages that `start` can name, for a hint: each one has a path with no param. */
function possibleStartPages({ pages, routes }: DocumentRules): Collection {
  const hintIds = () => {
    return namesForHint(routes.keys()).filter((id) => {
      return isId(id) && routes.get(id)?.params.length === 0;
    });
  };
  return { ...pages, hintIds };
}

function checkStart(rules: DocumentRules): void {
  const { document, context } = rules;
  const use: ReferenceUse = {
    reference: document.start,
    pointer: childPointer('', 'start'),
    valueWords: 'value of "start" on the app document',
    usage: '"start" of the app document',
  };
  const pageId = checkReference(use, possibleStartPages(rules), context);
  const route = pageId === undefined ? undefined : rules.routes.get(pageId);
  if (pageId === undefined || route === undefined || route.params.length === 0) {
    return;
  }
  const place = { pointer: use.pointer, name: use.valueWords };
  const path = quoteText(document.pages[pageId].path);
  const got = `${quoteText(document.start)} with the path ${path}`;
  const hint =
    ' The app shows the start page when the address matches no page, so it has no value for ' +
    'a param.';
  reportWrongValue(context, 'INVALID_VALUE', place, 'a page whose path has no param', got, hint);
}

function checkPath(
  page: AppPage,
  surface: Surface,
  pagesOfRoutes: PagesOfRoutes,
  rules: DocumentRules,
): void {
  const { context } = rules;
  const pointer = childPointer(surface.pointer, 'path');
  const { route, fault } = checkedPathOf(page.path);
  if (route === undefined) {
    const place = { pointer, name: `value of "path" on ${surfaceWords(surface)}` };
    reportWrongValue(
      context,
      'INVALID_VALUE',
      place,
      PATH_EXPECTED,
      describeValue(page.path),
      fault,
    );
    return;
  }
  rules.routes.set(surface.id, route);
  const firstPageId = pagesOfRoutes.get(route.key);
  if (firstPageId === undefined) {
    pagesOfRoutes.set(route.key, surface.id);
    return;
  }
  reportCostlyIssue(context, 'DUPLICATE_ROUTE', pointer, () => {
    const firstPath = quoteText(rules.document.pages[firstPageId].path);
    return (
      `Duplicate route ${quoteText(page.path)}: page ${quoteText(firstPageId)} has the path ` +
      `${firstPath}, and both paths match the same addresses. Change one of the two paths.`
    );
  });
}

/** Checks each item of `uses` of a page or dialog, and gives the ids of the sources. */
function checkUses(
  uses: readonly string[] | undefined,
  surface: Surface,
  rules: DocumentRules,
): string[] {
  const usesPointer = childPointer(surface.pointer, 'uses');
  const owner = surfaceWords(surface);
  const sourceIds: string[] = [];
  (uses ?? []).forEach((reference, index) => {
    const use: ReferenceUse = {
      reference,
      pointer: childPointer(usesPointer, index),
      valueWords: `value at index ${index} of "uses" on ${owner}`,
      usage: `"uses" of ${owner}`,
    };
    const sourceId = checkReference(use, rules.sources, rules.context);
    if (sourceId !== undefined) {
      sourceIds.push(sourceId);
    }
  });
  return sourceIds;
}

/** Checks `draft.from` of a page, and gives the id of its source when the reference is right. */
function checkDraft(page: AppPage, surface: Surface, rules: DocumentRules): string | undefined {
  if (page.draft === undefined) {
    return undefined;
  }
  const owner = surfaceWords(surface);
  const use: ReferenceUse = {
    reference: page.draft.from,
    pointer: childPointer(childPointer(surface.pointer, 'draft'), 'from'),
    valueWords: `value of "from" on the draft of ${owner}`,
    usage: `"draft.from" of ${owner}`,
  };
  const sourceId = checkReference(use, rules.sources, rules.context);
  if (sourceId === undefined) {
    rules.hasWrongSourceOfPage = true;
  } else {
    rules.draftSources.add(sourceId);
  }
  return sourceId;
}

/** Checks the `title` of a page or dialog: a text that can hold `{{ }}` parts. */
function checkTitle(title: string | undefined, surface: Surface, rules: DocumentRules): void {
  if (title === undefined) {
    return;
  }
  const place = {
    pointer: childPointer(surface.pointer, 'title'),
    wordsOf: () => `"title" of ${surfaceWords(surface)}`,
    isInRow: false,
  };
  checkTemplate(title, place, titleScope(surface, rules));
}

/** Checks the `data` of a page. It does not compare a key with the inputs of the page. */
function checkFirstValues({ data }: AppPage, surface: Surface, rules: DocumentRules): void {
  if (data !== undefined) {
    const ownerOf = () => `"data" of ${surfaceWords(surface)}`;
    const pointer = childPointer(surface.pointer, 'data');
    checkTemplatesOfValue(data, pointer, ownerOf, pageDataScope(surface, rules));
  }
}

function isSubmitButton(widget: AppWidget): boolean {
  return widget.kind === 'action' && widget.actionType === 'submit';
}

/** Checks `on.submit` of a page. Each submit button of a page with no `on.submit` is a warning. */
function checkSubmit(
  page: AppPage,
  surface: Surface,
  widgets: readonly PlacedWidget[],
  rules: DocumentRules,
): void {
  const owner = surfaceWords(surface);
  const reference = page.on?.submit;
  if (reference !== undefined) {
    const use: ReferenceUse = {
      reference,
      pointer: childPointer(childPointer(surface.pointer, 'on'), 'submit'),
      valueWords: `value of "submit" on the events of ${owner}`,
      usage: `"on.submit" of ${owner}`,
    };
    const handlerId = checkReference(use, rules.scope.handlers, rules.context);
    if (handlerId !== undefined) {
      addSurfaceOfHandler(rules.scope, handlerId, surface);
    }
    return;
  }
  for (const { widget, pointer } of widgets) {
    if (isSubmitButton(widget)) {
      reportWarning(rules.context, 'SUBMIT_NOT_HANDLED', pointer, () => {
        const button = widgetOwner(widget, widget.kind);
        return (
          `The submit of ${button} runs no handler, because ${owner} has no "on.submit". Write ` +
          '"on": { "submit": "handlers.<id>" } on the page, or set "actionType" to "button".'
        );
      });
    }
  }
}

/**
 * A dialog has no `on.submit`, so only the events of the submit button can handle the submit. A
 * submit button with no event is a warning. The event `load` is no action of the user.
 */
function checkSubmitButtonsOfDialog(widgets: readonly PlacedWidget[], rules: DocumentRules): void {
  for (const { widget, pointer } of widgets) {
    const eventKeys = Object.keys(widget.on ?? {});
    const handlesAction = eventKeys.some((key) => splitKeyInState(key).name !== LOAD_EVENT);
    if (isSubmitButton(widget) && !handlesAction) {
      reportWarning(rules.context, 'SUBMIT_NOT_HANDLED', pointer, () => {
        const button = widgetOwner(widget, widget.kind);
        return (
          `The submit of ${button} runs no handler, because a dialog has no "on.submit". Write ` +
          '"on": { "click": "handlers.<id>" } on the button.'
        );
      });
    }
  }
}

function checkPages(sharedRules: SharedRules, rules: DocumentRules, ids: IdCollection): void {
  const { pages } = rules.document;
  const pagesPointer = childPointer('', 'pages');
  const pagesOfRoutes: PagesOfRoutes = new Map();
  for (const id of Object.keys(pages)) {
    const page = pages[id];
    const surface: Surface = { pointer: childPointer(pagesPointer, id), kind: 'page', id };
    checkId(id, { pointer: surface.pointer, name: 'id of a page' }, rules.context, ids);
    checkPath(page, surface, pagesOfRoutes, rules);
    const sourceIds = checkUses(page.uses, surface, rules);
    for (const sourceId of sourceIds) {
      rules.sourcesOfPages.add(sourceId);
    }
    const hasWrongUse = sourceIds.length < (page.uses ?? []).length;
    if (hasWrongUse) {
      rules.hasWrongSourceOfPage = true;
    }
    const draftSourceId = checkDraft(page, surface, rules);
    const hasWrongDraft = page.draft !== undefined && draftSourceId === undefined;
    const idsOfSources = new Set(sourceIds);
    if (draftSourceId !== undefined) {
      idsOfSources.add(draftSourceId);
    }
    rules.sourcesOfSurface.set(surface, {
      ids: idsOfSources,
      hasWrongReference: hasWrongUse || hasWrongDraft,
    });
    checkTitle(page.title, surface, rules);
    checkFirstValues(page, surface, rules);
    const expressions = surfaceScope(surface, rules);
    const { widgets, names } = checkSurface(page, surface, sharedRules, expressions);
    rules.namesOfSurface.set(surface, names);
    checkSubmit(page, surface, widgets, rules);
  }
}

/** An event of the app and the HTML ids of a form name a page or dialog by its id alone. */
function checkIdIsNoPage(id: string, surface: Surface, rules: DocumentRules): void {
  const { context, document } = rules;
  if (!isId(id) || !Object.hasOwn(document.pages, id) || countInFullList(context)) {
    return;
  }
  const place = { pointer: surface.pointer, name: 'id of a dialog' };
  const hint = ' The app names a page or a dialog by its id alone. Rename the dialog.';
  const got = describeValue(id);
  reportWrongValue(context, 'INVALID_VALUE', place, 'an id that no page has', got, hint);
}

function checkDialogs(sharedRules: SharedRules, rules: DocumentRules, ids: IdCollection): void {
  const dialogs: { [id: string]: AppDialog } = rules.document.dialogs ?? {};
  const dialogsPointer = childPointer('', 'dialogs');
  for (const id of Object.keys(dialogs)) {
    const dialog = dialogs[id];
    const surface: Surface = { pointer: childPointer(dialogsPointer, id), kind: 'dialog', id };
    checkId(id, { pointer: surface.pointer, name: 'id of a dialog' }, rules.context, ids);
    checkIdIsNoPage(id, surface, rules);
    const sourceIds = checkUses(dialog.uses, surface, rules);
    rules.sourcesOfSurface.set(surface, {
      ids: new Set(sourceIds),
      hasWrongReference: sourceIds.length < (dialog.uses ?? []).length,
    });
    checkTitle(dialog.title, surface, rules);
    const expressions = surfaceScope(surface, rules);
    const { widgets, names } = checkSurface(dialog, surface, sharedRules, expressions);
    rules.namesOfSurface.set(surface, names);
    checkSubmitButtonsOfDialog(widgets, rules);
  }
}

function checkPick(
  { id, requestId }: { id: string; requestId: string | undefined },
  source: AppSource,
  sourcePointer: string,
  owner: string,
  rules: DocumentRules,
): void {
  const { pick } = source;
  if (pick === undefined) {
    return;
  }
  const { context } = rules;
  const pickPointer = childPointer(sourcePointer, 'pick');
  if (pick.length === 0) {
    const place = { pointer: pickPointer, name: `value of "pick" on ${owner}` };
    const hint = ' A source with an empty list keeps no data. Remove "pick" to keep every key.';
    reportWrongValue(context, 'INVALID_VALUE', place, 'one key or more', 'an empty list', hint);
    return;
  }
  pick.forEach((key, index) => {
    if (isKeyOfPick(key)) {
      if (requestId !== undefined) {
        checkItemOfPick(id, requestId, key, childPointer(pickPointer, index), rules);
      }
      return;
    }
    if (countInFullList(context)) {
      return;
    }
    const dotIndex = key.indexOf('.');
    const hasTemplate = key.includes('{{');
    const place = {
      pointer: childPointer(pickPointer, index),
      name: `value at index ${index} of "pick" on ${owner}`,
    };
    const firstKey = key.slice(0, Math.max(dotIndex, 0));
    const canBeItem =
      firstKey !== '' && firstKey.length <= LONGEST_QUOTED_TEXT && !hasForbiddenPart(firstKey);
    const firstKeyHint = canBeItem ? ` Write ${quoteText(firstKey)}.` : '';
    const hint = hasTemplate ? TEMPLATE_HINT : firstKeyHint;
    const isForbiddenName = dotIndex === -1 && hasForbiddenPart(key);
    const expected = isForbiddenName ? NO_FORBIDDEN_NAME_EXPECTED : PICK_ITEM_EXPECTED;
    reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(key), hint);
  });
}

/** The server loads a source only for a page that loads the source when it opens. */
function checkServerLoad(
  id: string,
  source: AppSource,
  sourcePointer: string,
  owner: string,
  rules: DocumentRules,
): void {
  // A page with a wrong reference can mean this source, and that reference has its own issue.
  if (source.ssr !== true || rules.hasWrongSourceOfPage) {
    return;
  }
  const isAuto = source.auto === true;
  const isUsed = rules.sourcesOfPages.has(id);
  if ((isAuto && isUsed) || rules.draftSources.has(id)) {
    return;
  }
  reportCostlyIssue(rules.context, 'INVALID_VALUE', childPointer(sourcePointer, 'ssr'), () => {
    const reference =
      id.length > LONGEST_QUOTED_TEXT ? 'its reference' : JSON.stringify(`sources.${id}`);
    const corrections = [
      ...(isAuto ? [] : ['set "auto" to true']),
      ...(isUsed ? [] : [`write ${reference} into "uses" of a page`]),
    ];
    return (
      `Invalid value of "ssr" on ${owner}: no page loads this source when it opens, so the ` +
      `server never loads it. To load it, ${corrections.join(' and ')}. Or remove "ssr".`
    );
  });
}

function checkSources(rules: DocumentRules): void {
  const sources: { [id: string]: AppSource } = rules.document.sources ?? {};
  const sourcesPointer = childPointer('', 'sources');
  const collection: IdCollection = { entries: [sources], examples: new Set() };
  const expressions = sourceScope(rules);
  for (const id of Object.keys(sources)) {
    const source = sources[id];
    const pointer = childPointer(sourcesPointer, id);
    const owner = `source ${quoteText(id)}`;
    checkId(id, { pointer, name: 'id of a source' }, rules.context, collection);
    const use: ReferenceUse = {
      reference: source.request,
      pointer: childPointer(pointer, 'request'),
      valueWords: `value of "request" on ${owner}`,
      usage: owner,
    };
    const requestId = checkReference(use, rules.requests, rules.context);
    if (requestId !== undefined) {
      checkSourceRequest(id, requestId, use.pointer, rules);
    }
    const schema = requestId === undefined ? undefined : rules.declaredRequests?.[requestId]?.args;
    const argsPointer = childPointer(pointer, 'args');
    if (schema !== undefined) {
      checkArgs({ args: source.args, pointer: argsPointer, owner }, schema, rules);
    }
    if (source.args !== undefined) {
      checkTemplatesOfValue(source.args, argsPointer, () => `"args" of ${owner}`, expressions);
    }
    checkPick({ id, requestId }, source, pointer, owner, rules);
    checkServerLoad(id, source, pointer, owner, rules);
  }
}

function checkHandlers(rules: DocumentRules): void {
  const handlers = rules.document.handlers ?? {};
  const handlersPointer = childPointer('', 'handlers');
  const collection: IdCollection = { entries: [handlers], examples: new Set() };
  for (const id of Object.keys(handlers)) {
    const pointer = childPointer(handlersPointer, id);
    checkId(id, { pointer, name: 'id of a handler' }, rules.context, collection);
    checkSteps(handlers[id], pointer, id, rules);
  }
}

/**
 * Runs the rules of a document, in this order: the keys and the values of `app`, the pages, the
 * dialogs, `start`, the sources and the handlers.
 *
 * The pages and dialogs come first, because a rule of a source reads which pages use the
 * source, and a rule of a step reads which pages and dialogs run its handler. Each expression
 * of the document is checked with the rule of its place.
 *
 * @param sharedRules - The state of the call for the rules of a page body.
 * @param rules - The state of the call for the rules of a document.
 */
export function checkDocument(sharedRules: SharedRules, rules: DocumentRules): void {
  const { document, context } = rules;
  // A dialog cannot have the id of a page, so the pages and the dialogs have one collection.
  const idsOfSurfaces: IdCollection = {
    entries: [document.pages, document.dialogs ?? {}],
    examples: new Set(),
  };
  checkIdsOf(document.app, APP_VALUES.pointer, 'key of "app"', context);
  checkConstant(document.app, APP_VALUES, context);
  checkPages(sharedRules, rules, idsOfSurfaces);
  checkDialogs(sharedRules, rules, idsOfSurfaces);
  checkStart(rules);
  checkSources(rules);
  checkHandlers(rules);
}
