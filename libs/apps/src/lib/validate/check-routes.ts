import { TEMPLATE_HINT } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { ID_CHARACTERS, isId } from './check-ids.js';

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
/** Unicode counts some of these characters as letters or marks, such as U+3164 and U+FE0F. */
const INVISIBLE_CHARACTER = /\p{Default_Ignorable_Code_Point}/u;
const PARAMS = /:[A-Za-z0-9_]+/g;
const NO_PARAM =
  ` A param is ":" and a name of ${ID_CHARACTERS}, and the name is not "prototype" and not a ` +
  'member of every JavaScript object. A path has no optional param.';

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
  const invisibleCode = INVISIBLE_CHARACTER.exec(part)?.[0].codePointAt(0);
  if (invisibleCode !== undefined) {
    const code = invisibleCode.toString(16).toUpperCase().padStart(4, '0');
    return ` The part ${quoteText(part)} has the character U+${code}, which has no visible form.`;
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
 * of letters and digits of every language, `-`, `_`, `.` and `~`, or a param: `:` and a name with
 * the form of an id. No two params of a path have one name. A part has no character with no
 * visible form, because two paths that look the same would be two routes.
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
  // The path "/" alone is the root, and it has no part. The list of the parts of a very long path
  // needs much more memory than the path, so the loop reads one part after the other.
  let partStart = path === SEPARATOR ? path.length + 1 : SEPARATOR.length;
  while (partStart <= path.length) {
    const separatorIndex = path.indexOf(SEPARATOR, partStart);
    const partEnd = separatorIndex === -1 ? path.length : separatorIndex;
    const part = path.slice(partStart, partEnd);
    const fault = faultOfPart(part, paramNames);
    if (fault !== undefined) {
      return { fault };
    }
    if (part.startsWith(PARAM_START)) {
      const name = part.slice(PARAM_START.length);
      params.push(name);
      paramNames.add(name);
    }
    partStart = partEnd + SEPARATOR.length;
  }
  return { route: { params, paramNames, key: path.replace(PARAMS, PARAM_START) } };
}
