import type { AppRouter } from '../app-router.js';
import { callEach, createListeners, type Listener } from './listeners.js';

/** One entry of the browser history. */
type HistoryEntry = {
  /** The name that the browser gives the entry. `undefined` with no Navigation API. */
  readonly key: string | undefined;
  readonly href: string;
  readonly state: unknown;
};

type LeaveCheck = (next: string) => boolean | Promise<boolean>;

/** The part of the Navigation API that goes to a known entry. Older browsers do not have it. */
type BrowserNavigation = {
  readonly currentEntry?: { readonly key: string } | null;
  entries(): readonly { readonly key: string }[];
  traverseTo(key: string): {
    readonly committed: Promise<unknown>;
    readonly finished: Promise<unknown>;
  };
};

const ROOT = '/';
const NOTHING = () => undefined;
/** The wait for a host that removes its own entry, in milliseconds. */
const HOST_ENTRY_WAIT = 200;

/** Gives the path before each address of the app, with no slash at its end. */
function checkedBase(basePath: unknown): string {
  // A browser leaves out some control characters, and it reads a backslash as "/".
  const isPath =
    typeof basePath === 'string' && basePath.startsWith(ROOT) && !/[?#\\]|\p{Cc}/u.test(basePath);
  // The browser also changes a path with a part such as "..".
  const path = isPath ? new URL(`http://localhost${basePath}`).pathname : '';
  // Two slashes start the name of another server.
  if (path === '' || path.startsWith('//')) {
    throw new TypeError(
      'createHistoryRouter needs a "basePath" that is a path, such as "/crm". It starts with one ' +
        '"/", and it has no "?", no "#", no backslash and no control character.',
    );
  }
  return path.replace(/\/+$/, '');
}

/** A server or a link can write one letter of a path in more than one way. */
function readablePart(part: string): string {
  try {
    return decodeURIComponent(part).normalize('NFC');
  } catch {
    return part;
  }
}

const browserNavigation = () => (window as { navigation?: BrowserNavigation }).navigation;

function entryNow(): HistoryEntry {
  return {
    key: browserNavigation()?.currentEntry?.key,
    href: window.location.href,
    state: window.history.state,
  };
}

function isSameEntry(first: HistoryEntry, second: HistoryEntry): boolean {
  return first.key === second.key && (first.key !== undefined || first.href === second.href);
}

/**
 * Goes to an entry of a browser with the Navigation API. The event `popstate` comes later.
 * `history.go()` cannot do this, because it also counts the entries of an iframe in the page.
 *
 * @returns It rejects when the entry is gone, and when another navigation starts first.
 */
async function goTo(key: string): Promise<void> {
  const { committed, finished } = (browserNavigation() as BrowserNavigation).traverseTo(key);
  finished.catch(NOTHING);
  await committed;
}

/**
 * Asks one check after another. So the app opens no question after an earlier check refused.
 *
 * @returns `false` also for a check that throws, because the app can have unsaved changes.
 */
async function answerOfAll(
  first: Promise<boolean>,
  [asked, ...others]: readonly Listener<LeaveCheck>[],
  next: string,
): Promise<boolean> {
  try {
    // An app that ended during its question cannot send the user to another page.
    return (await first) && asked.isActive() && (await askAll(others, next));
  } catch (cause) {
    console.error(cause);
    return false;
  }
}

function askAll(checks: readonly Listener<LeaveCheck>[], next: string): boolean | Promise<boolean> {
  for (const [index, check] of checks.entries()) {
    try {
      const answer = !check.isActive() || check.call(next);
      if (answer !== true) {
        return answer && answerOfAll(answer, checks.slice(index), next);
      }
    } catch (cause) {
      console.error(cause);
      return false;
    }
  }
  return true;
}

/**
 * Creates a router that keeps the address in the history of the browser.
 *
 * The buttons "back" and "forward" ask about unsaved changes too. The browser goes to the other
 * entry before the page gets the event, so the router goes back to the page while the question is
 * open. In a browser with no Navigation API, this removes the entries after the page.
 *
 * A server has no history. There the address is always `/`. Use `createMemoryRouter` with the
 * address of the request.
 *
 * @param options - `basePath` is the path below which the host serves the app, such as `/crm`. The
 * app does not see it: the address `/crm/customers` of the browser is `/customers` in the app.
 * @returns The router for the option `router`.
 * @throws TypeError when `basePath` is no path.
 * @example
 * createAppRuntime(document, { catalog, router: createHistoryRouter({ basePath: '/crm' }) });
 */
export function createHistoryRouter({ basePath = ROOT }: { basePath?: string } = {}): AppRouter {
  const base = checkedBase(basePath);
  const baseParts = base.split(ROOT).map(readablePart);
  const listeners = createListeners<() => void>(followHistory);
  const checks = createListeners<LeaveCheck>(followHistory);
  let isFollowing = false;
  /** The entry of the page on the screen. */
  let shown: HistoryEntry | undefined;
  /** The entry of the page while the browser is at another one and the page stays. */
  let returning: HistoryEntry | undefined;
  /** The entry that the user can go to, because the answer was "leave". */
  let allowed: HistoryEntry | undefined;
  /** The last move to the allowed entry. An earlier one fails when a later one starts. */
  let leaving: Promise<void> | undefined;
  /**
   * The open question, or the navigation that waits for the way back. An object, because one can
   * end and another one can start.
   */
  let asking: object | undefined;
  /** The move of the browser back to the page. It gives `false` when the browser is not there. */
  let wayBack: Promise<boolean> | undefined;

  /** Gives the address of the app. `undefined` for a page of the host outside the base path. */
  function addressOf(href: string): string | undefined {
    const { pathname, search } = new URL(href);
    const parts = pathname.split(ROOT);
    const isInside =
      parts.length >= baseParts.length &&
      baseParts.every((part, index) => part === readablePart(parts[index]));
    return isInside ? ROOT + parts.slice(baseParts.length).join(ROOT) + search : undefined;
  }

  function followHistory(): void {
    const isNeeded = !listeners.isEmpty() || !checks.isEmpty();
    if (isNeeded === isFollowing) {
      return;
    }
    isFollowing = isNeeded;
    if (isNeeded) {
      shown = returning ?? entryNow();
      window.addEventListener('popstate', onPopState);
    } else {
      window.removeEventListener('popstate', onPopState);
      asking = undefined;
      allowed = undefined;
    }
  }

  /** The browser shows this entry now, and the app follows it. */
  function accept(): void {
    allowed = undefined;
    returning = undefined;
    shown = entryNow();
    if (addressOf(shown.href) !== undefined) {
      callEach(listeners);
    }
  }

  /** The browser left the page although the question is open, so it goes back to the page. */
  function returnToPage(now: HistoryEntry, page: HistoryEntry): void {
    if (now.key === undefined || page.key === undefined) {
      // Nobody knows if the page is before or after this entry, so the page gets a new entry.
      window.history.pushState(page.state, '', page.href);
      returning = undefined;
      return;
    }
    returning = page;
    const move = goTo(page.key).then(
      () => true,
      () => addAgain(page),
    );
    wayBack = move;
    void move.then(() => {
      if (wayBack === move) {
        wayBack = undefined;
        returning = undefined;
      }
    });
  }

  /**
   * Adds the entry of the page again, when the host removed it with an entry of its own.
   *
   * @returns Always `false`, because the way back did not end at the entry of before.
   */
  function addAgain(page: HistoryEntry): false {
    const entries = browserNavigation()?.entries() ?? [];
    if (isFollowing && shown === page && !entries.some(({ key }) => key === page.key)) {
      try {
        window.history.pushState(page.state, '', page.href);
        shown = entryNow();
      } catch (cause) {
        // Some browsers refuse too many calls. The next `push` has to work also then.
        console.error(cause);
      }
    }
    return false;
  }

  /** Opens the entry with a new one, because the browser has no way to it any more. */
  function openAgain(next: HistoryEntry): void {
    window.history.pushState(next.state, '', next.href);
    accept();
  }

  /** The answer was "leave". The browser can be at the page, at the entry or at another one. */
  function leaveFor(next: HistoryEntry): void {
    if (allowed !== next) {
      return;
    }
    if (isSameEntry(entryNow(), next)) {
      accept();
    } else if (next.key === undefined) {
      openAgain(next);
    } else {
      const move = goTo(next.key);
      leaving = move;
      move.catch(() => {
        if (allowed === next && leaving === move) {
          openAgain(next);
        }
      });
    }
  }

  function onPopState(): void {
    returning = undefined;
    if (allowed !== undefined) {
      leaveFor(allowed);
      return;
    }
    const now = entryNow();
    const page = shown ?? now;
    const isAtPage = now.key !== undefined && now.key === page.key;
    if (asking !== undefined) {
      if (!isAtPage) {
        returnToPage(now, page);
      }
      return;
    }
    if (!isAtPage) {
      // A host can start the app again in the moment when the question opens.
      returning = page;
    }
    const answer = isAtPage || askAll(checks.all(), addressOf(now.href) ?? now.href);
    if (shown !== undefined && shown !== page) {
      // A check opened another address.
      return;
    }
    if (answer === true) {
      accept();
      return;
    }
    returnToPage(now, page);
    if (answer !== false) {
      const question = {};
      asking = question;
      void waitForAnswer(answer, question, now);
    }
  }

  async function waitForAnswer(
    answer: Promise<boolean>,
    question: object,
    next: HistoryEntry,
  ): Promise<void> {
    const mayLeave = await answer;
    // The app can have opened another page during the question.
    if (asking !== question) {
      return;
    }
    asking = undefined;
    if (!mayLeave) {
      return;
    }
    allowed = next;
    // Two moves at one time can end at a wrong entry, so a move that is open ends first.
    if (next.key === undefined) {
      window.history.back();
    } else if (entryNow().key === shown?.key) {
      leaveFor(next);
    } else if (wayBack !== undefined) {
      // When the browser arrives at the page, `onPopState` goes on to the allowed entry.
      void wayBack.then((isAtPage) => {
        if (!isAtPage) {
          leaveFor(next);
        }
      });
    } else {
      // The host has an entry of its own for a dialog, and it can remove it now.
      setTimeout(() => leaveFor(next), HOST_ENTRY_WAIT);
    }
  }

  const hrefOf = (address: string) => base + address;

  function open(address: string, replace: boolean): void {
    if (replace) {
      window.history.replaceState(window.history.state, '', hrefOf(address));
    } else {
      window.history.pushState(null, '', hrefOf(address));
    }
    asking = undefined;
    accept();
  }

  return {
    location() {
      if (typeof window === 'undefined') {
        return ROOT;
      }
      return addressOf(returning?.href ?? window.location.href) ?? ROOT;
    },
    push(address, { replace = false } = {}) {
      if (wayBack === undefined) {
        open(address, replace);
        return undefined;
      }
      // The browser goes back to the page now, and it would also leave a new address. This
      // navigation takes the place of the question, so an earlier one opens nothing.
      const navigation = {};
      asking = navigation;
      allowed = undefined;
      return wayBack.then(() => {
        if (asking === navigation) {
          open(address, replace);
        }
      });
    },
    subscribe: listeners.add,
    onBeforeLeave: checks.add,
    onBeforeUnload(check) {
      const askBrowser = (event: BeforeUnloadEvent) => {
        if (check()) {
          event.preventDefault();
          // Older browsers read only this value.
          event.returnValue = true;
        }
      };
      window.addEventListener('beforeunload', askBrowser);
      return () => window.removeEventListener('beforeunload', askBrowser);
    },
    hrefOf,
  };
}
