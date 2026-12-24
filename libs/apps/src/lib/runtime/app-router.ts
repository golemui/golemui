/**
 * The address of a running app. The package has a router that keeps the address in memory and one
 * for the history of the browser. A host with a router of its own writes this object for it.
 *
 * Every address here is an address of the app: a path with an optional query, such as
 * `/customers/42?tab=orders`. It does not have the path below which the host serves the app.
 *
 * @example
 * // An app inside a page that has its own router.
 * const router: AppRouter = {
 *   location: () => hostRouter.current.fullPath,
 *   push: (address, options) => hostRouter.go(address, { replace: options?.replace === true }),
 *   subscribe: (listener) => hostRouter.onNewAddress(listener),
 *   hrefOf: (address) => `/crm${address}`,
 * };
 */
export type AppRouter = {
  /** The address now. */
  location(): string;
  /**
   * Opens another address. `replace: true` replaces the entry of the browser history.
   *
   * @returns A promise when the router needs time or can refuse the address. It ends after the
   * change of the address or after the refusal, and the app keeps its page until then. With no
   * promise, the app opens the page at once.
   */
  push(address: string, options?: { replace?: boolean }): void | Promise<unknown>;
  /**
   * Calls the listener after each change of the address. The result ends it. After a navigation
   * that the router cancelled or refused, it calls nobody: the app would read the old address.
   */
  subscribe(listener: () => void): () => void;
  /**
   * Asks `check` before the address changes, for example with the button "back" of the browser. The
   * address stays when the answer is `false`. The result ends it. Without this function, a page
   * with unsaved changes asks only when the app itself opens another page. The routers of this
   * package do not ask at a call of `push`, because the app calls it after the answer.
   */
  onBeforeLeave?(check: (next: string) => boolean | Promise<boolean>): () => void;
  /**
   * Asks `check` before the tab closes. `true` lets the browser ask the user. The result ends it.
   */
  onBeforeUnload?(check: () => boolean): () => void;
  /**
   * Gives the address of the browser for an address of the app, such as `/crm/customers/42` for
   * `/customers/42`. A link to a page of the app gets it, so the link also works in a new tab.
   * Without this function a link keeps its address. A server calls it too, so it reads no
   * `window`. The app asks one time for each address, and again after a change of the language or of
   * the pages.
   */
  hrefOf?(address: string): string;
};
