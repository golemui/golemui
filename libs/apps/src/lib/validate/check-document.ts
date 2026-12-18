import { widgetOwner } from '../decode/decode-widget.js';
import {
  countInFullList,
  reportCostlyIssue,
  reportWarning,
  reportWrongValue,
} from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppDialog, AppPage, AppSource } from '../format/app-document.js';
import { checkArgs } from './check-args.js';
import { checkId, checkIdsOf } from './check-ids.js';
import type { ReferenceUse } from './check-references.js';
import { checkReference } from './check-references.js';
import { checkedPathOf } from './check-routes.js';
import { checkSteps } from './check-steps.js';
import type { SharedRules } from './check-surface.js';
import { checkSurface } from './check-surface.js';
import type { DocumentRules } from './document-rules.js';
import type { PlacedWidget } from './page-body.js';
import type { Surface } from './validation.js';
import { addSurfaceOfHandler, surfaceWords } from './validation.js';

const PATH_EXPECTED = 'a path such as "/customers/:id"';
const PICK_ITEM_EXPECTED = 'a key of the response with no dot, such as "name"';

/** The pages that the walk has seen, by the key of their route. */
type PagesOfRoutes = Map<string, string>;

function checkStart(rules: DocumentRules): void {
  const { document, context } = rules;
  const use: ReferenceUse = {
    reference: document.start,
    pointer: childPointer('', 'start'),
    valueWords: 'value of "start" on the app document',
    usage: '"start" of the app document',
  };
  const pageId = checkReference(use, rules.pages, context);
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

function checkDraft(page: AppPage, surface: Surface, rules: DocumentRules): void {
  if (page.draft === undefined) {
    return;
  }
  const owner = surfaceWords(surface);
  const use: ReferenceUse = {
    reference: page.draft.from,
    pointer: childPointer(childPointer(surface.pointer, 'draft'), 'from'),
    valueWords: `value of "from" on the draft of ${owner}`,
    usage: `"draft.from" of ${owner}`,
  };
  const sourceId = checkReference(use, rules.sources, rules.context);
  if (sourceId !== undefined) {
    rules.draftSources.add(sourceId);
  }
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
    if (widget.kind === 'action' && widget.actionType === 'submit') {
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

function checkPages(sharedRules: SharedRules, rules: DocumentRules): void {
  const { pages } = rules.document;
  const pagesPointer = childPointer('', 'pages');
  const pagesOfRoutes: PagesOfRoutes = new Map();
  for (const id of Object.keys(pages)) {
    const page = pages[id];
    const surface: Surface = { pointer: childPointer(pagesPointer, id), kind: 'page', id };
    checkId(id, { pointer: surface.pointer, name: 'id of a page' }, rules.context);
    checkPath(page, surface, pagesOfRoutes, rules);
    for (const sourceId of checkUses(page.uses, surface, rules)) {
      rules.sourcesOfPages.add(sourceId);
    }
    checkDraft(page, surface, rules);
    const { widgets, names } = checkSurface(page, surface, sharedRules);
    rules.namesOfSurface.set(surface, names);
    checkSubmit(page, surface, widgets, rules);
  }
}

function checkDialogs(sharedRules: SharedRules, rules: DocumentRules): void {
  const dialogs: { [id: string]: AppDialog } = rules.document.dialogs ?? {};
  const dialogsPointer = childPointer('', 'dialogs');
  for (const id of Object.keys(dialogs)) {
    const dialog = dialogs[id];
    const surface: Surface = { pointer: childPointer(dialogsPointer, id), kind: 'dialog', id };
    checkId(id, { pointer: surface.pointer, name: 'id of a dialog' }, rules.context);
    checkUses(dialog.uses, surface, rules);
    const { names } = checkSurface(dialog, surface, sharedRules);
    rules.namesOfSurface.set(surface, names);
  }
}

function checkPick(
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
    const dotIndex = key.indexOf('.');
    if ((key !== '' && dotIndex === -1) || countInFullList(context)) {
      return;
    }
    const place = {
      pointer: childPointer(pickPointer, index),
      name: `value at index ${index} of "pick" on ${owner}`,
    };
    const hint = dotIndex > 0 ? ` Write ${quoteText(key.slice(0, dotIndex))}.` : '';
    reportWrongValue(context, 'INVALID_VALUE', place, PICK_ITEM_EXPECTED, describeValue(key), hint);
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
  if (source.ssr !== true) {
    return;
  }
  const isLoadedByUses = source.auto === true && rules.sourcesOfPages.has(id);
  if (isLoadedByUses || rules.draftSources.has(id)) {
    return;
  }
  reportCostlyIssue(rules.context, 'INVALID_VALUE', childPointer(sourcePointer, 'ssr'), () => {
    const reference = quoteText(`sources.${id}`);
    return (
      `Invalid value of "ssr" on ${owner}: no page loads this source when it opens, so the ` +
      `server never loads it. Set "auto" to true and write ${reference} into "uses" of a ` +
      'page, or remove "ssr".'
    );
  });
}

function checkSources(rules: DocumentRules): void {
  const sources: { [id: string]: AppSource } = rules.document.sources ?? {};
  const sourcesPointer = childPointer('', 'sources');
  for (const id of Object.keys(sources)) {
    const source = sources[id];
    const pointer = childPointer(sourcesPointer, id);
    const owner = `source ${quoteText(id)}`;
    checkId(id, { pointer, name: 'id of a source' }, rules.context);
    const use: ReferenceUse = {
      reference: source.request,
      pointer: childPointer(pointer, 'request'),
      valueWords: `value of "request" on ${owner}`,
      usage: owner,
    };
    const requestId = checkReference(use, rules.requests, rules.context);
    const schema = requestId === undefined ? undefined : rules.declaredRequests?.[requestId]?.args;
    if (schema !== undefined) {
      const argsPointer = childPointer(pointer, 'args');
      checkArgs({ args: source.args, pointer: argsPointer, owner }, schema, rules.context);
    }
    checkPick(source, pointer, owner, rules);
    checkServerLoad(id, source, pointer, owner, rules);
  }
}

function checkHandlers(rules: DocumentRules): void {
  const handlers = rules.document.handlers ?? {};
  const handlersPointer = childPointer('', 'handlers');
  for (const id of Object.keys(handlers)) {
    const pointer = childPointer(handlersPointer, id);
    checkId(id, { pointer, name: 'id of a handler' }, rules.context);
    checkSteps(handlers[id], pointer, id, rules);
  }
}

/**
 * Runs the rules of a document, in this order: the keys of `app`, the pages, the dialogs,
 * `start`, the sources and the handlers.
 *
 * The pages and dialogs come first, because a rule of a source reads which pages use the
 * source, and a rule of a step reads which pages and dialogs run its handler.
 *
 * @param sharedRules - The state of the call for the rules of a page body.
 * @param rules - The state of the call for the rules of a document.
 */
export function checkDocument(sharedRules: SharedRules, rules: DocumentRules): void {
  const { document, context } = rules;
  checkIdsOf(document.app, childPointer('', 'app'), 'key of "app"', context);
  checkPages(sharedRules, rules);
  checkDialogs(sharedRules, rules);
  checkStart(rules);
  checkSources(rules);
  checkHandlers(rules);
}
