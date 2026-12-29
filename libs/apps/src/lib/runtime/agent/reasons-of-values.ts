import type { HandlerStep } from '../../format/handler-steps.js';
import type { AppLiveValue } from '../app-runtime-options.js';
import { isSameJson } from '../handlers/same-json.js';
import { idOfReference } from '../state/app-scope.js';
import { type ComparedDocuments, keyOfSurface, type ReasonToAsk } from './compare-documents.js';
import { type DecidingPart, decidingPartsOf } from './deciding-parts.js';
import { needsHost } from './document-reader.js';

/** The key of `app` that a path starts in. */
const keyOf = (path: string) => idOfReference(path).split('.')[0];

/**
 * Finds each part that a key of `app` decides. It visits each part one time and then follows the
 * reads backwards, so the time does not grow with the number of the requests that share a part.
 */
function partsDecidedBy(
  keys: readonly DecidingPart[],
  starts: readonly DecidingPart[],
): ReadonlySet<DecidingPart> {
  const readBy = new Map<DecidingPart, DecidingPart[]>(starts.map((part) => [part, []]));
  // A `Map` also visits the entries that the loop adds.
  for (const part of readBy.keys()) {
    for (const read of part.reads()) {
      const readers = readBy.get(read) ?? [];
      readers.push(part);
      readBy.set(read, readers);
    }
  }
  const decided = new Set(keys);
  for (const part of decided) {
    readBy.get(part)?.forEach((reader) => decided.add(reader));
  }
  return decided;
}

/**
 * Says why the host decides about new live values: a request that an agent cannot start itself
 * would read them, or the user would see them before the click that starts it.
 *
 * @param documents - The documents before and after the batch. Only the new one counts.
 * @param liveValues - Each written place.
 * @returns One reason with the ids of these requests, and one for each page or dialog that has only
 * an input for a secret value. The list is empty when the batch needs no answer.
 */
export function reasonsOfLiveValues(
  { after }: Pick<ComparedDocuments, 'after'>,
  liveValues: readonly AppLiveValue[],
): ReasonToAsk[] {
  const keys = new Set(
    liveValues
      .filter(({ before, value }) => !isSameJson(before, value))
      .map(({ path }) => keyOf(path)),
  );
  if (keys.size === 0) {
    return [];
  }
  const parts = decidingPartsOf(after);
  const isProtected = (request: string | undefined): request is string =>
    request !== undefined && after.isProtectedRequest(request);
  /** Lists the protected requests that a step starts, also the ones of the sources of a dialog. */
  function requestsOf(step: HandlerStep): string[] {
    if (step.effect === 'request') {
      return [step.request].filter(isProtected);
    }
    // `partsDecidedBy` finds the source of a step `reload`.
    const sourceIds = step.effect === 'openDialog' ? after.sourcesOf(step.dialog) : [];
    return sourceIds.flatMap((id) => after.source(id)?.request ?? []).filter(isProtected);
  }

  const partsOfStepsOf = (id: string) =>
    after.stepsOf(id).flatMap(({ step }) => parts.ofStep(step, id));
  const surfaces = after.surfaces.filter((reference) => needsHost(after.protectionOf(reference)));
  // Also a request that an agent can start can send the secret value, and the live value can decide
  // where it goes.
  const handlersWithSecret = new Map(
    surfaces
      .filter((reference) => after.protectionOf(reference).hasSecretInput)
      .map((reference) => [reference, after.handlersOf(reference)]),
  );
  const sources = Object.entries(after.document.sources ?? {}).filter(([, { request }]) =>
    isProtected(request),
  );
  const handlers = Object.entries(after.document.handlers ?? {}).filter(([id]) =>
    after.stepsOf(id).some(({ step }) => requestsOf(step).length > 0),
  );
  const decided = partsDecidedBy([...keys].map(parts.appKey), [
    ...surfaces.map(parts.shown),
    ...sources.map(([id]) => parts.source(id)),
    ...handlers.flatMap(([id]) => [...partsOfStepsOf(id), ...parts.formsOfSubmit(id)]),
    ...[...handlersWithSecret.values()].flat().flatMap(partsOfStepsOf),
  ]);

  /** Lists the protected requests of some steps. A step before a request decides if it starts. */
  function requestsIn(steps: readonly HandlerStep[], id: string, isDecidedBefore: boolean) {
    const requests: string[] = [];
    let isDecided = isDecidedBefore;
    for (const step of steps) {
      isDecided ||= parts.ofStep(step, id).some((part) => decided.has(part));
      requests.push(
        ...(isDecided ? requestsOf(step) : []),
        ...requestsIn(step.onError ?? [], id, isDecided),
      );
    }
    return requests;
  }

  const shownBy = surfaces
    .filter(
      (reference) =>
        decided.has(parts.shown(reference)) ||
        handlersWithSecret
          .get(reference)
          ?.some((id) => partsOfStepsOf(id).some((part) => decided.has(part))),
    )
    .map((reference) => ({ reference, requests: [...after.protectionOf(reference).requests] }));
  const requests = new Set([
    ...handlers
      .flatMap(([id, steps]) =>
        requestsIn(
          steps,
          id,
          parts.formsOfSubmit(id).some((part) => decided.has(part)),
        ),
      )
      .map(idOfReference),
    ...sources
      .filter(([id]) => decided.has(parts.source(id)))
      .map(([, { request }]) => idOfReference(request)),
    ...shownBy.flatMap(({ requests: ids }) => ids),
  ]);
  return [
    ...(requests.size === 0
      ? []
      : [{ kind: 'appValue' as const, changes: [], requests: [...requests] }]),
    ...shownBy
      .filter(({ requests: ids }) => ids.length === 0)
      .map(({ reference }) => ({
        kind: 'appValue' as const,
        ...keyOfSurface(after.starterOf(reference)),
        changes: [],
      })),
  ];
}
