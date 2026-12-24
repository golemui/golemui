import { isPlainObject, valueOfKey } from '../decode/describe-value.js';

/**
 * Says if an `add`, a `move` or a `copy` replaces the value that its `path` names already. Each
 * other key that exists is refused.
 *
 * Only a page with an empty `body` is replaced. A new app has an empty start page, and a model
 * writes that page with an `add`. No widget is lost.
 *
 * @param parts - The parts of the path.
 * @param value - The value at the path before the operation.
 * @returns `true` for a page whose `body` is a list with no item.
 */
export function isReplacedByAdd(parts: readonly string[], value: unknown): boolean {
  const isPathOfPage = parts.length === 2 && parts[0] === 'pages';
  if (!isPathOfPage || !isPlainObject(value)) {
    return false;
  }
  const body = valueOfKey(value, 'body');
  return Array.isArray(body) && body.length === 0;
}
