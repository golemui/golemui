import type { AppOperationsResult } from './operation-issue.js';
import type { Json, PlaceOfValue } from './operations.spec.utils.js';
import { placesOf } from './operations.spec.utils.js';

/** What happened to the batches of one kind. */
type CountOfKind = { accepted: number; refused: number };

const VALUES: readonly Json[] = [null, true, 0, '', 'pages.customers', [], {}];

/** The path for a new key or a new item inside a place. */
function pathOfNewPlace({ pointer, value }: PlaceOfValue): string {
  return Array.isArray(value) ? `${pointer}/-` : `${pointer}/newKey`;
}

/** Each batch that the loop tries for one place, with the name of its kind. */
function batchesFor(place: PlaceOfValue, neighbor: PlaceOfValue): [string, Json[]][] {
  const { pointer, value } = place;
  const newPlace = pathOfNewPlace(place);
  const operations: Json[] = [
    ...VALUES.flatMap((newValue) => [
      { op: 'add', path: newPlace, value: newValue },
      { op: 'replace', path: pointer, value: newValue },
      { op: 'test', path: pointer, value: newValue },
    ]),
    { op: 'remove', path: pointer },
    { op: 'test', path: pointer, value },
    { op: 'replace', path: pointer, value: neighbor.value },
    { op: 'move', from: pointer, path: '/app/newKey' },
    { op: 'move', from: neighbor.pointer, path: newPlace },
    { op: 'copy', from: pointer, path: '/app/newKey' },
    { op: 'copy', from: neighbor.pointer, path: newPlace },
  ];
  return operations.map((operation) => [operation.op, [operation]]);
}

/**
 * Applies every operation at every place of a document, one operation in each batch.
 *
 * @param document - A document that the validator accepts. It has `app`.
 * @param applyBatch - Applies one batch to the document.
 * @param check - Gets each result with its batch.
 * @returns The number of the accepted and of the refused batches of each operation.
 */
export function applyAtEveryPlace(
  document: Json,
  applyBatch: (batch: Json[]) => AppOperationsResult,
  check: (result: AppOperationsResult, batch: Json[]) => void,
): { [kind: string]: CountOfKind } {
  const places = placesOf(document);
  const counts: { [kind: string]: CountOfKind } = {};
  places.forEach((place, index) => {
    const neighbor = places[(index + 1) % places.length];
    for (const [kind, batch] of batchesFor(place, neighbor)) {
      const result = applyBatch(batch);
      counts[kind] ??= { accepted: 0, refused: 0 };
      counts[kind][result.ok ? 'accepted' : 'refused'] += 1;
      check(result, batch);
    }
  });
  return counts;
}
