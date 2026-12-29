import { didYouMean } from '../decode/decoders.js';
import { LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { isIndex } from './answer-keys.js';
import { checkDataOfSource, checkResultOfStep } from './check-answer-reads.js';
import { isId } from './check-ids.js';
import { hasForbiddenPart } from './check-paths.js';
import type { Collection } from './check-references.js';
import type { DocumentRules, PickOfSource } from './document-rules.js';
import type { ExpressionScope, StepOfExpression } from './expression-scope.js';
import type { ExpressionRead } from './expression-tree.js';
import type { ExpressionUse } from './expression-use.js';
import { reportOnce } from './expression-use.js';
import type { Surface } from './validation.js';
import {
  firstNamesOf,
  listedNamesSentence,
  MOST_COMPARED_SURFACES,
  MOST_LISTED_NAMES,
  namesForHint,
  surfaceWords,
} from './validation.js';

const EVENT_KEYS = ['data', 'detail', 'row', 'widget'];
/** The keys of the two values of an event that have fixed keys. */
const KEYS_OF_EVENT_VALUES: { readonly [key: string]: readonly string[] } = {
  row: ['index', 'indexes', 'path'],
  widget: ['uid', 'type', 'path'],
};
const ALWAYS_UNDEFINED = 'so the value is always undefined';

/** Gives the first key of a read as a text, or `undefined` for a read with no written key. */
function firstKeyOf(read: ExpressionRead): string | undefined {
  return read.keys.length === 0 ? undefined : String(read.keys[0]);
}

function checkAppKey(read: ExpressionRead, use: ExpressionUse, rules: DocumentRules): void {
  const key = firstKeyOf(read);
  if (key === undefined || Object.hasOwn(rules.document.app ?? {}, key)) {
    return;
  }
  reportOnce(use, 'UNKNOWN_APP_KEY', [key], () => {
    const { appKeys } = rules;
    const listedKeys = appKeys.slice(0, MOST_LISTED_NAMES);
    const noKey = ' The document declares no key of "app".';
    const declared = listedNamesSentence('Keys of "app"', listedKeys, appKeys.length, noKey);
    const hint = didYouMean(key, namesForHint(appKeys).filter(isId));
    return `Unknown key ${quoteText(key)} of "app" in ${use.subjectOf()}.${declared}${hint}`;
  });
}

/** Checks that a collection has the entry that a read names. With `false`, it has not. */
function checkEntry(id: string, collection: Collection, use: ExpressionUse): boolean {
  if (collection.ids === undefined || collection.ids.has(id)) {
    return true;
  }
  reportOnce(use, collection.code, [id], () => {
    const hint = didYouMean(id, collection.hintIds());
    const start = `Unknown ${collection.noun} ${quoteText(id)} in ${use.subjectOf()}.`;
    return `${start}${collection.listSentence()}${hint}`;
  });
  return false;
}

/** Says if a page or dialog lists a source in `uses`, or names it in `draft.from`. */
function listsSource(surface: Surface, sourceId: string, rules: DocumentRules): boolean {
  const listed = rules.sourcesOfSurface.get(surface);
  // A wrong reference of the page or dialog can mean this source.
  return listed === undefined || listed.hasWrongReference || listed.ids.has(sourceId);
}

/**
 * Gives the pages and dialogs for the issue about a step that reads a source, or an empty list
 * for no issue.
 *
 * A step with no condition needs the source on each page and dialog that runs the handler, and
 * the issue names the first one that lacks it. The condition of a step can be false where the
 * source is missing. So a step with a condition needs the source on one of them.
 */
function surfacesWithNoSource(
  sourceId: string,
  { handlerId, hasCondition }: StepOfExpression,
  rules: DocumentRules,
): readonly Surface[] {
  // Many steps of one handler can read one source, so the call keeps each answer.
  const answers = hasCondition
    ? rules.surfacesWithNoSource.withCondition
    : rules.surfacesWithNoSource.withNoCondition;
  let answersOfHandler = answers.get(handlerId);
  if (answersOfHandler === undefined) {
    answersOfHandler = new Map();
    answers.set(handlerId, answersOfHandler);
  }
  const knownAnswer = answersOfHandler.get(sourceId);
  if (knownAnswer !== undefined) {
    return knownAnswer;
  }
  const surfaces = rules.scope.surfacesOfHandler.get(handlerId) ?? [];
  const compared = surfaces.slice(0, MOST_COMPARED_SURFACES);
  const hasSource = (surface: Surface) => listsSource(surface, sourceId, rules);
  let answer: readonly Surface[];
  if (hasCondition) {
    const isCompared = surfaces.length === compared.length;
    answer = isCompared && !compared.some(hasSource) ? compared : [];
  } else {
    const firstWithNoSource = compared.find((surface) => !hasSource(surface));
    answer = firstWithNoSource === undefined ? [] : [firstWithNoSource];
  }
  answersOfHandler.set(sourceId, answer);
  return answer;
}

function referenceWords(sourceId: string): string {
  return sourceId.length > LONGEST_QUOTED_TEXT
    ? 'its reference'
    : JSON.stringify(`sources.${sourceId}`);
}

/** Checks that the place of an expression loads the source that the expression reads. */
function checkSourceIsListed(
  sourceId: string,
  use: ExpressionUse,
  scope: ExpressionScope,
  rules: DocumentRules,
): void {
  const { surface, step } = scope;
  const start = () => `Unknown source ${quoteText(sourceId)} in ${use.subjectOf()}:`;
  if (surface !== undefined && !listsSource(surface, sourceId, rules)) {
    reportOnce(use, 'UNKNOWN_SOURCE', [sourceId], () => {
      const owner = surfaceWords(surface);
      return (
        `${start()} ${owner} does not list it in "uses", ${ALWAYS_UNDEFINED}. Write ` +
        `${referenceWords(sourceId)} into "uses" of the ${surface.kind}.`
      );
    });
  }
  if (step === undefined) {
    return;
  }
  const surfaces = surfacesWithNoSource(sourceId, step, rules);
  if (surfaces.length === 0) {
    return;
  }
  reportOnce(use, 'UNKNOWN_SOURCE', [sourceId], () => {
    const [first] = surfaces;
    const place =
      surfaces.length === 1
        ? `the ${first.kind} ${quoteText(first.id)} runs this handler and does not list it in "uses"`
        : 'no page and no dialog that runs this handler lists it in "uses"';
    const correction =
      surfaces.length === 1
        ? ` Write ${referenceWords(sourceId)} into "uses" of the ${first.kind}.`
        : '';
    return `${start()} ${place}.${correction}`;
  });
}

/**
 * Says if an item of the `pick` of a source names a key of the response.
 *
 * @param item - The written item.
 * @returns `false` for an empty text, and for a text with a dot, a `{{` or a name such as
 * `__proto__`.
 * @example
 * isKeyOfPick('name'); // true
 * isKeyOfPick('customer.name'); // false
 */
export function isKeyOfPick(item: string): boolean {
  return item !== '' && !item.includes('.') && !item.includes('{{') && !hasForbiddenPart(item);
}

/** Gives the `pick` of a source, or `undefined` for a source with none. */
function pickOf(sourceId: string, rules: DocumentRules): PickOfSource | undefined {
  const items = rules.document.sources?.[sourceId]?.pick;
  if (items === undefined) {
    return undefined;
  }
  const { picksOfSources } = rules;
  let pick = picksOfSources.get(sourceId);
  if (pick === undefined) {
    const keys = items.filter(isKeyOfPick);
    pick = { keys: new Set(keys), hasFault: keys.length < items.length || keys.length === 0 };
    picksOfSources.set(sourceId, pick);
  }
  return pick;
}

/**
 * Checks a read of `$sources.<id>.data.<key>` against the `pick` of the source.
 *
 * @returns `false` after an issue.
 */
function checkKeptKey(
  sourceId: string,
  read: ExpressionRead,
  pick: PickOfSource | undefined,
  use: ExpressionUse,
): boolean {
  const { keys } = read;
  if (keys[1] !== 'data' || pick === undefined || pick.hasFault) {
    return true;
  }
  const keptKeys = pick.keys;
  // For a list, `pick` names the keys of each item, so the rule skips an index. A `pick` can also
  // name a key such as "0" of an object.
  let keyIndex = 2;
  while (
    keyIndex < keys.length &&
    isIndex(keys[keyIndex]) &&
    !keptKeys.has(String(keys[keyIndex]))
  ) {
    keyIndex += 1;
  }
  if (keyIndex >= keys.length) {
    return true;
  }
  const key = String(keys[keyIndex]);
  const isCalled = keyIndex === keys.length - 1 && read.callArgs !== undefined;
  // The data can be a list: `data.length` and `data.filter(...)` read no key of an item.
  if (keptKeys.has(key) || key === 'length' || isCalled) {
    return true;
  }
  reportOnce(use, 'UNKNOWN_KEY', ['$sources', sourceId, key], () => {
    const listedKeys = firstNamesOf(keptKeys, MOST_LISTED_NAMES);
    const kept = listedNamesSentence('Keys of "pick"', listedKeys, keptKeys.size, '');
    const start = `Unknown key ${quoteText(key)} of the data of source ${quoteText(sourceId)}`;
    const cause = `the "pick" of the source does not keep that key, ${ALWAYS_UNDEFINED}`;
    const hint = didYouMean(key, namesForHint(keptKeys));
    return `${start} in ${use.subjectOf()}: ${cause}.${kept}${hint}`;
  });
  return false;
}

function checkSource(
  read: ExpressionRead,
  use: ExpressionUse,
  scope: ExpressionScope,
  rules: DocumentRules,
): void {
  const sourceId = firstKeyOf(read);
  if (sourceId === undefined || !checkEntry(sourceId, rules.sources, use)) {
    return;
  }
  checkSourceIsListed(sourceId, use, scope, rules);
  const pick = pickOf(sourceId, rules);
  if (checkKeptKey(sourceId, read, pick, use)) {
    checkDataOfSource(sourceId, read, pick?.keys, use, rules);
  }
}

function checkResult(
  read: ExpressionRead,
  use: ExpressionUse,
  { requestsOfStepsBefore }: StepOfExpression,
  rules: DocumentRules,
): void {
  const id = firstKeyOf(read);
  if (id === undefined) {
    return;
  }
  if (requestsOfStepsBefore.has(id)) {
    const requestId = requestsOfStepsBefore.get(id);
    if (requestId !== undefined) {
      checkResultOfStep(id, requestId, read, use, rules);
    }
    return;
  }
  reportOnce(use, 'UNKNOWN_KEY', ['$results', id], () => {
    const idCount = requestsOfStepsBefore.size;
    const listedIds = firstNamesOf(requestsOfStepsBefore.keys(), MOST_LISTED_NAMES);
    const noId = ' No step before it has an id.';
    const declared = listedNamesSentence('Ids of the steps before it', listedIds, idCount, noId);
    const hint = didYouMean(id, namesForHint(requestsOfStepsBefore.keys()).filter(isId));
    const start = `Unknown key ${quoteText(id)} of $results in ${use.subjectOf()}:`;
    return `${start} no step before this step has that id.${declared}${hint}`;
  });
}

/** Checks a read of `$route.params.<name>` in a page against the params of its path. */
function checkRouteParam(
  read: ExpressionRead,
  use: ExpressionUse,
  surface: Surface,
  rules: DocumentRules,
): void {
  const [firstKey, name] = read.keys;
  const route = surface.kind === 'page' ? rules.routes.get(surface.id) : undefined;
  // More than one page can show a dialog, and a page whose path has a fault has no known params.
  if (route === undefined || firstKey !== 'params' || typeof name !== 'string') {
    return;
  }
  if (route.paramNames.has(name)) {
    return;
  }
  reportOnce(use, 'UNKNOWN_KEY', ['$route', name], () => {
    const path = quoteText(rules.document.pages[surface.id].path);
    const pathWords = `The path ${path} of page ${quoteText(surface.id)}`;
    const listedParams = route.params.slice(0, MOST_LISTED_NAMES);
    const noParam = ` ${pathWords} has no param.`;
    const declared = listedNamesSentence(
      `${pathWords} has the params`,
      listedParams,
      route.params.length,
      noParam,
    );
    const hint = didYouMean(name, namesForHint(route.params));
    return `Unknown key ${quoteText(name)} of $route.params in ${use.subjectOf()}.${declared}${hint}`;
  });
}

function checkEventKey(read: ExpressionRead, use: ExpressionUse): void {
  const key = firstKeyOf(read);
  if (key === undefined) {
    return;
  }
  if (!EVENT_KEYS.includes(key)) {
    reportOnce(use, 'UNKNOWN_KEY', ['$event', key], () => {
      const start = `Unknown key ${quoteText(key)} of $event in ${use.subjectOf()}.`;
      return `${start} Allowed keys: ${EVENT_KEYS.join(', ')}.${didYouMean(key, EVENT_KEYS)}`;
    });
    return;
  }
  const keysOfValue = Object.hasOwn(KEYS_OF_EVENT_VALUES, key)
    ? KEYS_OF_EVENT_VALUES[key]
    : undefined;
  if (keysOfValue === undefined || read.keys.length < 2) {
    return;
  }
  const secondKey = String(read.keys[1]);
  if (keysOfValue.includes(secondKey)) {
    return;
  }
  reportOnce(use, 'UNKNOWN_KEY', ['$event', key, secondKey], () => {
    const start = `Unknown key ${quoteText(secondKey)} of $event.${key} in ${use.subjectOf()}.`;
    const hint = didYouMean(secondKey, keysOfValue);
    return `${start} Allowed keys: ${keysOfValue.join(', ')}.${hint}`;
  });
}

/**
 * Checks one read of an expression of a document against the document, for a read that is
 * always undefined when the app runs.
 *
 * - `$app.<key>`: the key is a key of `app`.
 * - `$sources.<id>`: the document has the source. A page or dialog lists it in `uses`, or a page
 *   names it in `draft.from`. For a step, each page and dialog that runs the handler lists it,
 *   and for a step with a condition one of them is enough. A key after `data` is a key that the
 *   `pick` of the source keeps, and that the `result` of its request declares.
 * - `$handlers.<id>`: the document has the handler.
 * - `$results.<id>`: a step that runs before the step has the id. A step of a list `onError` that
 *   has ended does not count. For a step `request`, a key after the id is a key that the `result`
 *   of the request declares.
 * - `$route.params.<name>` in a page: the path of the page has the param.
 * - `$event.<key>`: an event has the key, and so do its values `row` and `widget`.
 *
 * Only a key that the expression writes out counts, as in `$app.total` and `$app['total']`.
 *
 * @param read - The read. Its name is a name that the place reads.
 * @param use - The expression, for the issues.
 * @param scope - What the place of the expression reads.
 * @param rules - The state of the call.
 */
export function checkReadOfDocument(
  read: ExpressionRead,
  use: ExpressionUse,
  scope: ExpressionScope,
  rules: DocumentRules,
): void {
  switch (read.name) {
    case '$app':
      checkAppKey(read, use, rules);
      break;
    case '$sources':
      checkSource(read, use, scope, rules);
      break;
    case '$handlers': {
      const handlerId = firstKeyOf(read);
      if (handlerId !== undefined) {
        checkEntry(handlerId, rules.scope.handlers, use);
      }
      break;
    }
    case '$results':
      if (scope.step !== undefined) {
        checkResult(read, use, scope.step, rules);
      }
      break;
    case '$route':
      if (scope.surface !== undefined) {
        checkRouteParam(read, use, scope.surface, rules);
      }
      break;
    case '$event':
      checkEventKey(read, use);
      break;
    default:
      break;
  }
}
