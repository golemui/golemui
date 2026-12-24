/**
 * Says if code of the host gave a promise. A promise of another library or of another frame counts
 * too.
 *
 * @param value - The result of a function of the host.
 * @returns `true` for an object or a function with a method `then`.
 */
export function isPromise(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}
