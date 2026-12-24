import type { AppDocument } from '../../format/app-document.js';
import type { AppRouter } from '../app-router.js';
import type { RuntimeCore } from '../runtime-core.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import type { PageAddresses, Target } from './page-addresses.js';

/** The app remembers no longer address. A page can write the text of an input into a link. */
const LONGEST_KNOWN_LINK = 2_000;

/** The two directions between an address of the app and the attribute `href` of a link. */
export type LinkAddresses = {
  /** As `hrefOf` of the part. */
  hrefOf(address: string): string;
  /**
   * Finds the page of a link.
   *
   * @param href - The attribute of the link.
   * @returns `undefined` when no page of the app has the address.
   */
  targetOf(href: string): Target | undefined;
  /** Reports the first fault of the router, when nobody reported it yet. */
  reportFault(): void;
};

/** The part of a page behind `#` belongs to the browser. No page has it in its path. */
function cutFragment(address: string): { main: string; fragment: string } {
  const cut = address.includes('#') ? address.indexOf('#') : address.length;
  return { main: address.slice(0, cut), fragment: address.slice(cut) };
}

/**
 * Creates the two directions between an address of the app and the address of a link.
 *
 * @param core - What the part gets from the runtime.
 * @param router - The router of the app.
 * @param addresses - The search for the page of an address.
 * @returns The two functions.
 */
export function createLinkAddresses(
  core: RuntimeCore,
  router: AppRouter,
  addresses: PageAddresses,
): LinkAddresses {
  let knownPages: AppDocument['pages'] | undefined;
  let knownLanguage: string | undefined;
  const knownLinks = new Map<string, string>();
  /** A form computes its links again and again, so the faults give one issue. */
  let fault: 'none' | 'new' | 'reported' = 'none';

  /** Asks the router. It has no text for the address when it throws. */
  function routerHrefOf(address: string): string | undefined {
    try {
      const href: unknown = router.hrefOf?.(address);
      return typeof href === 'string' ? href : undefined;
    } catch (cause) {
      if (fault === 'none') {
        fault = 'new';
        console.error(cause);
      }
      return undefined;
    }
  }

  function reportFault(): void {
    if (fault === 'new') {
      fault = 'reported';
      core.report({
        code: 'CALLBACK_FAILED',
        severity: 'error',
        message:
          'The function hrefOf of the router threw. A link keeps the address of the app. The ' +
          'cause is in the console.',
      });
    }
  }

  function pageOf(address: string): Target | undefined {
    const { route, fault } = addresses.find(core.getState().document, address);
    // The browser goes to the place behind `#`, and the app cannot.
    return fault === undefined && !address.includes('#') ? { address, route } : undefined;
  }

  /** Gives the address of the app that has this `href`. */
  function addressOfHref(href: string): string | undefined {
    const root = routerHrefOf('/') ?? '/';
    const start = root.endsWith('/') ? root.slice(0, -1) : root;
    if (!href.startsWith(start)) {
      return undefined;
    }
    const rest = href.slice(start.length);
    // Many routers write the page `/` below `/crm` as `/crm`.
    const address = rest.startsWith('/') ? rest : `/${rest}`;
    return routerHrefOf(address) === href ? address : undefined;
  }

  return {
    hrefOf(address) {
      if (router.hrefOf === undefined) {
        return address;
      }
      const { pages } = core.getState().document;
      // A router can write the language into its addresses.
      const language = core.options.localization?.lang;
      if (pages !== knownPages || language !== knownLanguage) {
        knownPages = pages;
        knownLanguage = language;
        knownLinks.clear();
      }
      const known = knownLinks.get(address);
      if (known !== undefined) {
        return known;
      }
      const { main, fragment } = cutFragment(address);
      const start = pageOf(main) === undefined ? main : routerHrefOf(main);
      if (start === undefined) {
        // The next computation asks the router again.
        return address;
      }
      const href = start + fragment;
      if (address.length > LONGEST_KNOWN_LINK) {
        return href;
      }
      // Each widget of a page can be a link, and the form computes all of them again.
      if (knownLinks.size >= MOST_WIDGETS) {
        knownLinks.clear();
      }
      knownLinks.set(address, href);
      return href;
    },
    targetOf(href) {
      const address = router.hrefOf === undefined ? undefined : addressOfHref(href);
      const target = address === undefined ? undefined : pageOf(address);
      reportFault();
      return target ?? pageOf(href);
    },
    reportFault,
  };
}
