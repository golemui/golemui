import type { AppRouter } from '../app-router.js';
import { callEach, createListeners } from './listeners.js';

export { createHistoryRouter } from './history-router.js';

/**
 * Creates a router that keeps the address in memory. A server uses it with the address of the
 * request. A browser app uses it when the address of the browser does not change.
 *
 * @param address - The first address, such as `/customers/42?tab=orders`. With none, the address
 * is `/`, so the app opens the page with the path `/`, or its page `start` when no page has it.
 * @returns The router for the option `router`.
 * @example
 * createAppRuntime(document, { catalog, router: createMemoryRouter('/customers/42') });
 */
export function createMemoryRouter(address = '/'): AppRouter {
  const listeners = createListeners<() => void>();
  let current = address;
  return {
    location: () => current,
    push(next) {
      current = next;
      callEach(listeners);
    },
    subscribe: listeners.add,
  };
}
