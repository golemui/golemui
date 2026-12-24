import { watch } from 'vue';
import type { VueFormContext } from './VueFormContext.js';

/**
 * Ends a subscription to a store that the host started when the server render is done. A server
 * render runs no `onUnmounted` and no `onScopeDispose`, so without this call the subscription stays
 * on the store, which the host can keep. After a render that throws it stays too, because Vue then
 * stops no watcher.
 *
 * In a browser, and in a form that created its own store, this function does nothing.
 *
 * Call it during the setup of a component.
 *
 * @param formContext - The context of the form.
 * @param subscription - The subscription to end.
 */
export function endWithServerRender(
  formContext: VueFormContext,
  subscription: { unsubscribe(): void },
): void {
  if (formContext.startedStore === undefined || typeof window !== 'undefined') {
    return;
  }
  // Vue stops each `sync` watcher at the end of the whole server render, and runs its cleanup then.
  watch(
    () => undefined,
    (_value, _previousValue, onCleanup) => onCleanup(() => subscription.unsubscribe()),
    { immediate: true, flush: 'sync' },
  );
}
