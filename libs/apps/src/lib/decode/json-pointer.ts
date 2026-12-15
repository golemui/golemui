/**
 * Adds one key or index to a JSON Pointer (RFC 6901).
 *
 * @param pointer The pointer of the parent. The root is `""`.
 * @param segment The key of an object or the index of an array.
 * @returns The pointer of the child.
 *
 * @example
 * ```ts
 * childPointer('/pages', 'a/b'); // '/pages/a~1b'
 * ```
 */
export function childPointer(pointer: string, segment: string | number): string {
  // `~` first: the `~1` that stands for `/` must not be escaped a second time.
  const escapedSegment = String(segment).replaceAll('~', '~0').replaceAll('/', '~1');
  return `${pointer}/${escapedSegment}`;
}
