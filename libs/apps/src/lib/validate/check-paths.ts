import { closestName } from '../decode/closest-name.js';
import { widgetOwner } from '../decode/decode-widget.js';
import { countInFullList, reportWrongValue, TEMPLATE_HINT } from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { FORBIDDEN_NAMES } from '../decode/forbidden-names.js';
import { childPointer } from '../decode/json-pointer.js';
import { MEMBER_NAMES } from './member-names.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';

/** The key of the data of a repeater that represents each of its rows. */
export const ROWS_KEY = 'items';
/** A write below one of these keys reaches the prototype of an object. */
const FORBIDDEN_PART = new RegExp(`(?:^|\\.)(?:${FORBIDDEN_NAMES.join('|')})(?:\\.|$)`);

/** The words for a dot path in the message of a path with an empty part. */
export const DOT_PATH_EXPECTED = 'keys joined by single dots, such as "address.city"';
/** The words for a dot path in the message of a path with a forbidden part. */
export const NO_FORBIDDEN_PART_EXPECTED =
  'a path with no part "__proto__", "constructor" or "prototype"';
/** The words for a name with no dot that is one of the forbidden parts. */
export const NO_FORBIDDEN_NAME_EXPECTED =
  'a name that is not "__proto__", "constructor" or "prototype"';
const NAME_EXPECTED = 'a path that can be the name of the input';
const PATH_IS_NAME = ' An input with no uid has its path as its name,';
const WRITE_UID = ' Write a "uid" on this input.';
const ROW_HINT =
  ' An input in the row of a repeater has a path that starts with the path of the repeater and ' +
  `the key "${ROWS_KEY}".`;
const ROW_INDEX = /^[0-9]+$/;

/** The expected words and the hint of a wrong path. */
type PathFault = { expected: string; hint: string };

/**
 * Says what is wrong in a dot path: the path of a value in the data of a form.
 *
 * @param path - The written path.
 * @returns The words for what the format allows, or `undefined` for a path with no fault.
 * @example
 * dotPathFault('address.city'); // undefined
 * dotPathFault('address..city'); // 'keys joined by single dots, such as "address.city"'
 */
export function dotPathFault(path: string): string | undefined {
  // The parts of a very long path need much more memory than the path, so nothing splits it.
  const hasEmptyPart =
    path === '' || path.startsWith('.') || path.endsWith('.') || path.includes('..');
  if (hasEmptyPart) {
    return DOT_PATH_EXPECTED;
  }
  return hasForbiddenPart(path) ? NO_FORBIDDEN_PART_EXPECTED : undefined;
}

/**
 * Says if a dot path has a key that reaches the prototype of an object.
 *
 * @param path - The written path.
 * @returns `true` for a path with a part `__proto__`, `constructor` or `prototype`.
 */
export function hasForbiddenPart(path: string): boolean {
  return FORBIDDEN_PART.test(path);
}

/**
 * Says if a path is the path of a row of a repeater, or a path below it.
 *
 * @param path - The written path of an input.
 * @param rowPathStart - The path of the row with a dot at its end, such as `lines.items.`.
 * @returns `true` for `lines.items` and for each path that starts with `lines.items.`.
 */
export function isInRow(path: string, rowPathStart: string): boolean {
  // The path of the row itself is the start with no dot at its end.
  const isRowItself = path.length === rowPathStart.length - 1 && rowPathStart.startsWith(path);
  return isRowItself || path.startsWith(rowPathStart);
}

/**
 * Gives the last keys of a wrong path: the ones that name a value in the row. The keys before
 * them can repeat the path of the row or have the index of a row. The result is an empty list
 * when the path does not say where these keys start.
 */
function keysInRow(path: string, rowPathStart: string): string[] {
  const keys = path.split('.');
  const rowKeys = rowPathStart.slice(0, -1).split('.');
  const isOutsideRow = (key: string) => rowKeys.includes(key) || ROW_INDEX.test(key);
  let firstIndex = keys.lastIndexOf(ROWS_KEY) + 1;
  while (firstIndex < keys.length && isOutsideRow(keys[firstIndex])) {
    firstIndex += 1;
  }
  const lastKeys = keys.slice(firstIndex);
  if (lastKeys.length < 2) {
    return lastKeys;
  }
  // The first key can be a key of the row path with a typing mistake, or the name of a list.
  const [firstKey, secondKey] = lastKeys;
  const canBeOutsideRow = closestName(firstKey, rowKeys) !== undefined || ROW_INDEX.test(secondKey);
  return canBeOutsideRow ? [] : lastKeys;
}

function rowHintOf(path: string, rowPathStart: string): string {
  if (path.length > LONGEST_QUOTED_TEXT || rowPathStart.length > LONGEST_QUOTED_TEXT) {
    return ROW_HINT;
  }
  const keys = keysInRow(path, rowPathStart);
  const suggestion = `${rowPathStart}${keys.join('.')}`;
  return keys.length === 0 || suggestion.length > LONGEST_QUOTED_TEXT
    ? ROW_HINT
    : `${ROW_HINT} For example ${quoteText(suggestion)}.`;
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/**
 * A name must also work as a written `uid`. Core refuses a `uid` that ends like the uid of a widget
 * in a row, such as `phone[0]`.
 */
function endsWithRowIndex(path: string): boolean {
  if (!path.endsWith(']')) {
    return false;
  }
  let index = path.length - 2;
  while (index >= 0 && isDigit(path.charCodeAt(index))) {
    index -= 1;
  }
  const hasDigits = index < path.length - 2;
  return hasDigits && index >= 0 && path[index] === '[';
}

/** Core names a widget that has no name by its position, such as `#0.1` or `#0.2.t`. */
function isNameOfPosition(path: string): boolean {
  return path === '#0' || path.startsWith('#0.');
}

function nameHintOf(path: string): string | undefined {
  if (MEMBER_NAMES.has(path)) {
    return `${PATH_IS_NAME} and a name is not a member of every JavaScript object.${WRITE_UID}`;
  }
  if (endsWithRowIndex(path)) {
    return `${PATH_IS_NAME} and a name does not end with an index such as "[0]".${WRITE_UID}`;
  }
  if (isNameOfPosition(path)) {
    const use = 'the form uses names such as "#0.1" for the widgets with no name';
    return `${PATH_IS_NAME} and ${use}.${WRITE_UID}`;
  }
  return undefined;
}

/** Finds the first rule that a path breaks. The result builds the texts of the issue. */
function faultOfInputPath(
  path: string,
  rowPathStart: string | undefined,
  isName: boolean,
): (() => PathFault) | undefined {
  if (path.includes('{{')) {
    return () => ({ expected: DOT_PATH_EXPECTED, hint: TEMPLATE_HINT });
  }
  const dotFault = dotPathFault(path);
  if (dotFault !== undefined) {
    return () => ({ expected: dotFault, hint: '' });
  }
  if (rowPathStart !== undefined && !isInRow(path, rowPathStart)) {
    return () => ({
      expected: `a path that starts with ${quoteText(rowPathStart)}`,
      hint: rowHintOf(path, rowPathStart),
    });
  }
  const nameHint = isName ? nameHintOf(path) : undefined;
  return nameHint === undefined ? undefined : () => ({ expected: NAME_EXPECTED, hint: nameHint });
}

/**
 * Checks the path of an input: keys joined by single dots, with no `{{ }}` and no key that
 * reaches the prototype of an object. The path of an input in the row of a repeater starts with
 * the path of the repeater and the key `items`. The path of an input with no uid can be a name.
 *
 * An input gets the issue of the first rule that its path breaks.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 * @returns `false` for an input whose path has a fault, and `true` for every other widget.
 */
export function checkPathOfInput(placed: PlacedWidget, validation: Validation): boolean {
  const { widget, pointer, rowPathStart } = placed;
  if (widget.kind !== 'input') {
    return true;
  }
  const hasNoUid = widget.uid === undefined || widget.uid === '';
  const faultOf = faultOfInputPath(widget.path, rowPathStart, hasNoUid);
  if (faultOf === undefined) {
    return true;
  }
  if (countInFullList(validation.context)) {
    return false;
  }
  const { expected, hint } = faultOf();
  const owner = widgetOwner(widget, widget.kind);
  const place = { pointer: childPointer(pointer, 'path'), name: `value of "path" on ${owner}` };
  const got = describeValue(widget.path);
  reportWrongValue(validation.context, 'INVALID_VALUE', place, expected, got, hint);
  return false;
}
