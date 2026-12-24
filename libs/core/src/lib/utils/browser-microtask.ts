/**
 * Runs a function in the next microtask of the browser: directly after the listener of an event
 * that the browser sends, and after the complete script when a script causes the event.
 *
 * zone.js replaces `queueMicrotask`, and its microtasks can run while the script still works. It
 * keeps the function of the browser under another name.
 *
 * @param callback - Runs outside each zone of zone.js.
 */
export function queueBrowserMicrotask(callback: () => void): void {
  const { Zone: zone } = globalThis as { Zone?: { __symbol__?: (name: string) => string } };
  const name = zone?.__symbol__?.('queueMicrotask');
  const original = name === undefined ? undefined : Reflect.get(globalThis, name);
  const queue: typeof queueMicrotask = original ?? queueMicrotask;
  queue.call(globalThis, callback);
}
