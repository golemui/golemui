import { isPlainObject } from '../../decode/describe-value.js';
import type { JsonObject } from '../../format/json-value.js';
import { itemShapeOf, type ValueShape } from '../compile/surface-shape.js';
import { rowsOf } from './compare-values.js';
import type { SentPaths } from './surface.js';

/** The result for a value that the request did not send. */
const NOT_SENT = Symbol('not sent');

/**
 * Takes the values that a request sent out of the data of a form.
 *
 * @param data - The data before the request.
 * @param paths - What the request sent of it.
 * @param shape - What the widgets say about the data.
 * @returns The data with a key only for each sent value. A list whose rows were not all sent has no
 * key. A row also has each value that no input edits, such as its `id`, because it says which row
 * it is.
 */
export function sentValuesOf(data: JsonObject, paths: SentPaths, shape: ValueShape): JsonObject {
  const values = new Set(paths.values);
  const lists = new Set(paths.lists);

  function sentOf(
    value: unknown,
    path: string,
    valueShape: ValueShape | undefined,
    isInRow: boolean,
  ): unknown {
    if (values.has(path)) {
      return value;
    }
    if (valueShape === undefined) {
      return isInRow ? value : NOT_SENT;
    }
    if (valueShape.row !== undefined) {
      return lists.has(path)
        ? rowsOf(value).map((row, index) => {
            const sent = sentOf(row, `${path}.${index}`, itemShapeOf(valueShape, index), true);
            return sent === NOT_SENT ? {} : sent;
          })
        : NOT_SENT;
    }
    if (valueShape.keys.size === 0 || typeof value !== 'object' || value === null) {
      // A part of the value of one input, such as the start of a period, does not save the input.
      return NOT_SENT;
    }
    const entries = Object.entries(value).flatMap(([key, child]) => {
      const childPath = path === '' ? key : `${path}.${key}`;
      const sent = sentOf(child, childPath, valueShape.keys.get(key), isInRow);
      return sent === NOT_SENT ? [] : [[key, sent] as const];
    });
    if (entries.length === 0 && path !== '') {
      return NOT_SENT;
    }
    return isPlainObject(value) ? Object.fromEntries(entries) : listOf(entries);
  }

  return sentOf(data, '', shape, false) as JsonObject;
}

/** Makes the list of inputs with an index in their paths. A value that was not sent has no item. */
function listOf(entries: readonly (readonly [string, unknown])[]): unknown[] {
  const list: unknown[] = [];
  entries.forEach(([key, item]) => {
    list[Number(key)] = item;
  });
  return list;
}
