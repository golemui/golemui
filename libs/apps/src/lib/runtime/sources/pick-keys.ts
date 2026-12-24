import { isPlainObject } from '../../decode/describe-value.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';

/**
 * Keeps only some keys of an answer: of the object, or of each row of a list.
 *
 * @param answer - The copy of the answer.
 * @param keys - The key `pick` of the source. With none, the answer stays as it is.
 * @returns The answer with these keys. A row or an answer that is no object stays as it is.
 * @example
 * pickKeys([{ id: 1, name: 'Ada', notes: '...' }], ['id', 'name']); // [{ id: 1, name: 'Ada' }]
 */
export function pickKeys(answer: JsonValue, keys: readonly string[] | undefined): JsonValue {
  if (keys === undefined) {
    return answer;
  }
  const picked = (value: JsonValue): JsonValue =>
    isPlainObject(value)
      ? Object.fromEntries(
          keys
            .filter((key) => Object.hasOwn(value, key))
            .map((key) => [key, (value as JsonObject)[key]]),
        )
      : value;
  return Array.isArray(answer) ? answer.map(picked) : picked(answer);
}
