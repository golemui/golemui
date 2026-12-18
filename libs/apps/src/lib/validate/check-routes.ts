import { TEMPLATE_HINT } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { isId } from './check-ids.js';

/** The route of a page whose path has no fault. */
export type Route = {
  /** The names of the params of the path, in their order. */
  params: readonly string[];
  paramNames: ReadonlySet<string>;
  /**
   * The path with each param name left out, such as `/customers/:`. Two paths with one key
   * match the same addresses.
   */
  key: string;
};

/** The result of the check of a path: its route, or the sentence about its fault. */
export type CheckedPath =
  | { route: Route; fault?: undefined }
  | { route?: undefined; fault: string };

const PARAM_START = ':';
const SEPARATOR = '/';
/** The letters, marks and digits of every language, and the four other characters of a path. */
const STATIC_PART = /^[\p{L}\p{M}\p{N}._~-]+$/u;
const NO_PARAM =
  ' A param is ":" and a name of letters, digits and "_" with a letter first, and the name ' +
  'is not a member of every JavaScript object. A path has no optional param.';

function faultOfPart(part: string, paramNames: ReadonlySet<string>): string | undefined {
  if (part === '') {
    return ' A path has no empty part and no "/" at the end.';
  }
  if (part.includes('*')) {
    return ' A path has no wildcard.';
  }
  if (part.startsWith(PARAM_START)) {
    const name = part.slice(PARAM_START.length);
    if (!isId(name)) {
      return ` The part ${quoteText(part)} is no param.${NO_PARAM}`;
    }
    return paramNames.has(name) ? ` The param ${quoteText(part)} stands two times.` : undefined;
  }
  if (part.includes('?') || part.includes('#')) {
    return ' A path has no "?" and no "#".';
  }
  if (part === '.' || part === '..') {
    return ' A path has no part "." and no part "..".';
  }
  if (!STATIC_PART.test(part)) {
    return (
      ` The part ${quoteText(part)} has a character that a path does not allow. A part has ` +
      'letters, digits, "-", "_", "." and "~".'
    );
  }
  return undefined;
}

/**
 * Checks the path of a page and reads its params.
 *
 * A path starts with `/`. Its parts are joined by one `/`, with no empty part. A part is a text
 * of letters, digits, `-`, `_`, `.` and `~`, or a param: `:` and a name with the form of an id.
 * A param name stands one time.
 *
 * @param path - The written path.
 * @returns The route of the path, or the sentence about the first fault of the path. The
 * sentence starts with a space.
 * @example
 * checkedPathOf('/customers/:id'); // { route: { params: ['id'], key: '/customers/:', ... } }
 * checkedPathOf('customers'); // { fault: ' A path starts with "/".' }
 */
export function checkedPathOf(path: string): CheckedPath {
  if (path.includes('{{')) {
    return { fault: TEMPLATE_HINT };
  }
  if (!path.startsWith(SEPARATOR)) {
    return { fault: ' A path starts with "/".' };
  }
  const params: string[] = [];
  const paramNames = new Set<string>();
  const keyParts: string[] = [];
  // The path "/" alone is the root, and it has no part.
  const parts = path === SEPARATOR ? [] : path.slice(SEPARATOR.length).split(SEPARATOR);
  for (const part of parts) {
    const fault = faultOfPart(part, paramNames);
    if (fault !== undefined) {
      return { fault };
    }
    if (part.startsWith(PARAM_START)) {
      const name = part.slice(PARAM_START.length);
      params.push(name);
      paramNames.add(name);
      keyParts.push(PARAM_START);
    } else {
      keyParts.push(part);
    }
  }
  return { route: { params, paramNames, key: `${SEPARATOR}${keyParts.join(SEPARATOR)}` } };
}
