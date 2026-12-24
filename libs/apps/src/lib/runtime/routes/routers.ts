import type { AppRouter } from '../app-router.js';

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
  const listeners = new Set<{ readonly call: () => void }>();
  let current = address;
  return {
    location: () => current,
    push(next) {
      current = next;
      for (const listener of [...listeners]) {
        // A listener can end another one during this loop.
        if (listeners.has(listener)) {
          listener.call();
        }
      }
    },
    subscribe(listener) {
      const entry = { call: listener };
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
  };
}

/**
 * Creates a router that keeps the address in the history of the browser.
 *
 * @param _options - `basePath` is the path below which the host serves the app, such as `/crm`.
 * @throws Error always, because this version of the package has no code for it.
 */
export function createHistoryRouter(_options: { basePath?: string } = {}): AppRouter {
  throw new Error(
    'createHistoryRouter does not work in this version of @golemui/apps. Use createMemoryRouter, or ' +
      'write an AppRouter for the router of your framework.',
  );
}
