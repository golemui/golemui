import type { AppDocument } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import type { RouteState, RuntimeCore } from '../runtime-core.js';
import { createMemoryRouter } from './routers.js';
import type { Routes } from './routes.js';

const PAGE_START = 'pages.';

/** Gives the page whose path is exactly the address, and else the page `start`. */
function pageOfPath(document: AppDocument, path: string): string {
  const found = Object.entries(document.pages).find(([, page]) => page.path === path);
  return found?.[0] ?? document.start.slice(PAGE_START.length);
}

function textsOf(values: JsonObject = {}): { [name: string]: string } {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)]));
}

/**
 * Creates the part that chooses the page. This version compares the complete path, so it finds no
 * page with a param, and it asks nothing when the user leaves a page.
 *
 * @param core - What the part gets from the runtime.
 * @returns The part.
 */
export function createRoutes(core: RuntimeCore): Routes {
  const router = core.options.router ?? createMemoryRouter();
  return {
    first(document): RouteState {
      const address = router.location();
      // A value of the query can have a second question mark.
      const cut = address.includes('?') ? address.indexOf('?') : address.length;
      const [path, query] = [address.slice(0, cut), address.slice(cut + 1)];
      return {
        page: pageOfPath(document, path),
        params: {},
        query: Object.fromEntries(new URLSearchParams(query)),
      };
    },
    start: () => undefined,
    stop: () => undefined,
    navigate(pageId, { params, query }) {
      if (!core.isStarted()) {
        return Promise.resolve(false);
      }
      const page = { key: core.newSurfaceKey(pageId), id: pageId };
      const route = { page: pageId, params: textsOf(params), query: textsOf(query) };
      core.update((state) => ({ ...state, page, route }));
      return Promise.resolve(true);
    },
    openAddress: () => false,
    hrefOf: (address) => address,
    answerLeave: () => undefined,
    requestSucceeded: () => undefined,
  };
}
