import type { AppOperationsResult } from './operation-issue.js';
import type { Json, PlaceOfValue } from './operations.spec.utils.js';
import { placesOf } from './operations.spec.utils.js';
import { plainPlacesOf } from './plain-widgets.spec.utils.js';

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

const nameOf = (widget: Json): string | undefined => widget.uid ?? widget.path;

/** The operations on each widget of a page, with the name of each widget of the document. */
function widgetOperationsFor(document: Json): Json[] {
  const surfaces = ['pages', 'dialogs'].flatMap((collection) =>
    Object.keys(document[collection]).map((id) => {
      const widgets = plainPlacesOf(document[collection][id].body).map(({ widget }) => widget);
      const named = widgets.filter((widget) => nameOf(widget) !== undefined);
      return { surface: { [collection.slice(0, -1)]: `${collection}.${id}` }, named };
    }),
  );
  const allNames = surfaces.flatMap(({ named }) => named.map(nameOf));
  const newWidget = { kind: 'display', type: 'heading', uid: 'newWidget' };
  return surfaces.flatMap(({ surface, named }) => [
    ...allNames.flatMap((name) => [
      { op: 'removeWidget', ...surface, uid: name },
      { op: 'setProps', ...surface, uid: name, props: {} },
      { op: 'setProps', ...surface, uid: name, props: { unknown: 'x' } },
      ...VALUES.map((text) => ({ op: 'setProps', ...surface, uid: name, props: { text } })),
      ...['after', 'before', 'parent'].flatMap((key) =>
        [newWidget, ...named].map((widget) => ({
          op: 'upsertWidget',
          ...surface,
          widget,
          [key]: name,
        })),
      ),
    ]),
    ...[newWidget, ...named].map((widget) => ({ op: 'upsertWidget', ...surface, widget })),
  ]);
}

/**
 * Applies every operation at every place of a document and at each of its widgets, one operation in
 * each batch.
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
  const batches = [
    ...places.flatMap((place, index) => batchesFor(place, places[(index + 1) % places.length])),
    ...widgetOperationsFor(document).map((operation): [string, Json[]] => [
      operation.op,
      [operation],
    ]),
  ];
  for (const [kind, batch] of batches) {
    const result = applyBatch(batch);
    counts[kind] ??= { accepted: 0, refused: 0 };
    counts[kind][result.ok ? 'accepted' : 'refused'] += 1;
    check(result, batch);
  }
  return counts;
}
