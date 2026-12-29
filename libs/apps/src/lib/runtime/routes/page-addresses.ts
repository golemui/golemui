import type { AppDocument, AppPage } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { RouteState, StepFailure } from '../runtime-core.js';
import { idOfReference } from '../state/app-scope.js';

/** The page of an address. */
type FoundPage = {
  readonly route: RouteState;
  /** Why the app opens the page `start`. It is `undefined` when a page has the address. */
  readonly fault?: 'noPage' | 'notDecodable';
};

/** An address with the route that it opens. */
export type Target = { readonly address: string; readonly route: RouteState };

/** A page with the parts of its path. The path `/` has one part, the empty text. */
type PagePath = {
  readonly id: string;
  readonly path: string;
  /** In the composed form, so that two ways to write one letter are equal. */
  readonly parts: readonly string[];
  readonly paramCount: number;
};

const SEPARATOR = '/';
const PARAM_START = ':';
/** A browser reads `\` as `/`, and it leaves out a tab and a line end. */
const CHANGED_BY_BROWSER = /[\\\t\n\r]/;

const isParam = (part: string) => part.startsWith(PARAM_START);
const nameOfParam = (part: string) => part.slice(PARAM_START.length);
const composedForm = (part: string) => part.normalize('NFC');

function partsOf(path: string): string[] {
  return path.split(SEPARATOR).slice(1);
}

/**
 * Sorts the page that wins to the front. The order never depends on the order of `pages`, because
 * two authors can add the same pages in another order.
 */
function compareForOneAddress(first: PagePath, second: PagePath): number {
  // Two pages with another number of parts never fit one address. Their order only has to be fixed.
  const byCounts = first.parts.length - second.parts.length || first.paramCount - second.paramCount;
  if (byCounts !== 0) {
    return byCounts;
  }
  const difference = first.parts.findIndex(
    (part, index) => isParam(part) !== isParam(second.parts[index]),
  );
  if (difference !== -1) {
    return isParam(first.parts[difference]) ? 1 : -1;
  }
  // Two paths can still be different in the writing of one letter, such as "e" with an accent.
  return first.path < second.path ? -1 : 1;
}

function pagePathsOf(pages: AppDocument['pages']): PagePath[] {
  return Object.entries(pages)
    .map(([id, { path }]) => {
      const parts = partsOf(path).map(composedForm);
      return { id, path, parts, paramCount: parts.filter(isParam).length };
    })
    .sort(compareForOneAddress);
}

/**
 * Finds the pages that take an address of one page: both paths have the address, and the app opens
 * the other page for it. See `compareForOneAddress` for the rule.
 *
 * @param pages - The pages of the document.
 * @param pageId - The id of one page of it.
 * @returns The id and the path of each such page, always in the same order.
 * @example
 * const pages = { order: { path: '/orders/:id' }, newOrder: { path: '/orders/new' } };
 * pathsThatWinAgainst(pages, 'order'); // [{ id: 'newOrder', path: '/orders/new' }]
 */
export function pathsThatWinAgainst(
  pages: AppDocument['pages'],
  pageId: string,
): { id: string; path: string }[] {
  const pagePaths = pagePathsOf(pages);
  const position = pagePaths.findIndex(({ id }) => id === pageId);
  const { parts } = pagePaths[position];
  return pagePaths
    .slice(0, position)
    .filter(
      (other) =>
        other.parts.length === parts.length &&
        other.parts.every(
          (part, index) => isParam(part) || isParam(parts[index]) || part === parts[index],
        ),
    )
    .map(({ id, path }) => ({ id, path }));
}

/** A browser opens another address for these texts. */
function isNoParamValue(text: string): boolean {
  return text === '' || text === '.' || text === '..';
}

/** The caller gives the texts in the composed form. Each page would compose a long text again. */
function fits({ parts }: PagePath, texts: readonly string[]): boolean {
  return (
    parts.length === texts.length &&
    parts.every((part, index) =>
      isParam(part) ? !isNoParamValue(texts[index]) : part === texts[index],
    )
  );
}

/**
 * Gives the decoded parts of the path of an address. It has no part when no page can have the path,
 * and it is `undefined` for a wrong `%`.
 */
function decodedPartsOf(path: string): string[] | undefined {
  // A browser reads the text after two separators as the name of another server.
  const isOnOtherServer = path.startsWith(SEPARATOR + SEPARATOR);
  if (!path.startsWith(SEPARATOR) || isOnOtherServer || CHANGED_BY_BROWSER.test(path)) {
    return [];
  }
  const parts = partsOf(path);
  // A web server often adds a separator at the end.
  if (parts.length > 1 && parts[parts.length - 1] === '') {
    parts.pop();
  }
  try {
    return parts.map((part) => decodeURIComponent(part));
  } catch {
    return undefined;
  }
}

/**
 * Cuts an address into its path and its query. The router of a framework can also give the part
 * after `#`, which is no part of the page.
 */
function cutAddress(address: string): { path: string; query: string } {
  const [main] = address.split('#', 1);
  // A value of the query can have a second question mark.
  const cut = main.includes('?') ? main.indexOf('?') : main.length;
  return { path: main.slice(0, cut), query: main.slice(cut + 1) };
}

/** The search for the page of an address. */
export type PageAddresses = {
  /**
   * Finds the page of an address.
   *
   * @param document - The document of now.
   * @param address - A path with an optional query, as the router gives it. A part after `#` does
   * not count.
   * @returns The page with its params and its query. For an address with no page it is `start`.
   */
  find(document: AppDocument, address: string): FoundPage;
};

/**
 * Creates the search for the page of an address.
 *
 * @returns The search. It keeps the sorted paths until the document has other pages.
 * @example
 * const addresses = createPageAddresses();
 * addresses.find(document, '/customers/42?tab=orders').route;
 * // { page: 'customer', params: { id: '42' }, query: { tab: 'orders' } }
 */
export function createPageAddresses(): PageAddresses {
  let knownPages: AppDocument['pages'] | undefined;
  let pagePaths: readonly PagePath[] = [];

  return {
    find(document, address) {
      if (document.pages !== knownPages) {
        knownPages = document.pages;
        pagePaths = pagePathsOf(document.pages);
      }
      const { path, query } = cutAddress(address);
      const values = Object.fromEntries(new URLSearchParams(query));
      const texts = decodedPartsOf(path);
      const composedTexts = texts?.map(composedForm) ?? [];
      const found = pagePaths.find((page) => fits(page, composedTexts));
      if (texts === undefined || found === undefined) {
        const page = idOfReference(document.start);
        return {
          route: { page, params: {}, query: values },
          fault: texts === undefined ? 'notDecodable' : 'noPage',
        };
      }
      const params = Object.fromEntries(
        found.parts.flatMap((part, index) =>
          isParam(part) ? [[nameOfParam(part), texts[index]]] : [],
        ),
      );
      return { route: { page: found.id, params, query: values } };
    },
  };
}

/**
 * Makes the failure of a step `navigate`.
 *
 * @param message - The page can show it, and it has no value of the step.
 * @returns The value to throw.
 */
export function stepFailure(message: string): StepFailure {
  return { kind: 'stepFailure', code: 'STEP_FAILED', error: { message } };
}

function textOfValue(value: JsonValue | undefined): string | undefined {
  const isText = typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
  return isText ? String(value) : undefined;
}

function encodedParam(value: JsonValue | undefined, name: string, pageId: string): string {
  const text = textOfValue(value);
  if (text !== undefined && !isNoParamValue(text)) {
    try {
      return encodeURIComponent(text);
    } catch {
      // Half of a character that needs two code units.
    }
  }
  throw stepFailure(
    `The param "${name}" of the page "${pageId}" needs a text or a number. It cannot be empty, "." ` +
      'or "..", and no character of it can be cut.',
  );
}

function queryTextOf(query: JsonObject): string {
  const texts = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === null || value === undefined) {
      continue;
    }
    const text = typeof value === 'boolean' ? String(value) : textOfValue(value);
    if (text === undefined) {
      throw stepFailure(`The value "${name}" of the query needs a text, a number or a boolean.`);
    }
    texts.append(name, text);
  }
  const text = String(texts);
  return text === '' ? '' : `?${text}`;
}

/**
 * Writes the address of a page.
 *
 * @param pageId - The id of the page, for the message of a failure.
 * @param page - The page of the document.
 * @param params - The value of each param of its path. Another key counts for nothing.
 * @param query - The values after the question mark. A key with `null` is left out.
 * @returns The encoded address, such as `/customers/42?tab=orders`.
 * @throws StepFailure for a value that an address cannot have. The message has no such value.
 * @example
 * addressOfPage('customer', { path: '/customers/:id', body: [] }, { id: 42 }); // '/customers/42'
 */
export function addressOfPage(
  pageId: string,
  { path }: Pick<AppPage, 'path'>,
  params: JsonObject = {},
  query: JsonObject = {},
): string {
  const parts = partsOf(path).map((part) => {
    if (!isParam(part)) {
      return encodeURIComponent(part);
    }
    const name = nameOfParam(part);
    return encodedParam(Object.hasOwn(params, name) ? params[name] : undefined, name, pageId);
  });
  return `${SEPARATOR}${parts.join(SEPARATOR)}${queryTextOf(query)}`;
}

function isSameRecord(
  first: { readonly [name: string]: string },
  second: { readonly [name: string]: string },
): boolean {
  const names = Object.keys(first);
  return (
    names.length === Object.keys(second).length &&
    names.every((name) => Object.hasOwn(second, name) && first[name] === second[name])
  );
}

/**
 * Compares two routes without their query. Another query keeps the page and its form.
 *
 * @param first - A route.
 * @param second - Another route.
 * @returns `true` for the same page with the same params.
 */
export function isSamePage(first: RouteState, second: RouteState): boolean {
  return first.page === second.page && isSameRecord(first.params, second.params);
}

/**
 * Compares two routes.
 *
 * @param first - A route.
 * @param second - Another route.
 * @returns `true` for the same page with the same params and the same query, in every order.
 */
export function isSameRoute(first: RouteState, second: RouteState): boolean {
  return isSamePage(first, second) && isSameRecord(first.query, second.query);
}

/**
 * Says if the open page needs a new form after a change of the document. The form of a draft has a
 * lock until its source gives the data, so another source, a new draft and a removed one need a
 * new form.
 *
 * @param before - The document that the page shows.
 * @param after - The new document.
 * @param pageId - The id of the open page.
 * @returns `true` also for a page that is gone.
 */
export function needsNewForm(before: AppDocument, after: AppDocument, pageId: string): boolean {
  return (
    !Object.hasOwn(after.pages, pageId) ||
    before.pages[pageId].draft?.from !== after.pages[pageId].draft?.from
  );
}
