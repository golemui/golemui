import { widgetOwner } from '../decode/decode-widget.js';
import { countInFullList, reportWrongValue, TEMPLATE_HINT } from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { MEMBER_NAMES } from './member-names.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';

/** A write below one of these keys reaches the prototype of an object. */
const FORBIDDEN_PARTS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** The words for a dot path in the message of a path with an empty part. */
export const DOT_PATH_EXPECTED = 'keys joined by single dots, such as "address.city"';
/** The words for a dot path in the message of a path with a forbidden part. */
export const NO_FORBIDDEN_PART_EXPECTED =
  'a path with no part "__proto__", "constructor" or "prototype"';
const NAME_EXPECTED = 'a path that can be the name of the input';
const PATH_IS_NAME = ' An input with no uid has its path as its name,';
const WRITE_UID = ' Write a "uid" on this input.';
const ROW_HINT = ' An input in the row of a repeater has a path below the path of the repeater.';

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
  const parts = path.split('.');
  // The empty path has one empty part.
  if (parts.includes('')) {
    return DOT_PATH_EXPECTED;
  }
  return parts.some((part) => FORBIDDEN_PARTS.has(part)) ? NO_FORBIDDEN_PART_EXPECTED : undefined;
}

/**
 * Says if a dot path has a key that reaches the prototype of an object.
 *
 * @param path - The written path.
 * @returns `true` for a path with a part `__proto__`, `constructor` or `prototype`.
 */
export function hasForbiddenPart(path: string): boolean {
  return path.split('.').some((part) => FORBIDDEN_PARTS.has(part));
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

function rowHintOf(path: string, rowPathStart: string): string {
  const lastKey = path.slice(path.lastIndexOf('.') + 1);
  const suggestion = `${rowPathStart}${lastKey}`;
  return suggestion.length > LONGEST_QUOTED_TEXT
    ? ROW_HINT
    : `${ROW_HINT} For example ${quoteText(suggestion)}.`;
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/** Core refuses a name that ends like the uid of a widget in a row, such as `phone[0]`. */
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

function nameHintOf(path: string): string | undefined {
  if (MEMBER_NAMES.has(path)) {
    return `${PATH_IS_NAME} and a name is not a member of every JavaScript object.${WRITE_UID}`;
  }
  if (endsWithRowIndex(path)) {
    return `${PATH_IS_NAME} and a name does not end with an index such as "[0]".${WRITE_UID}`;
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
 * reaches the prototype of an object. An input in the row of a repeater has a path below the
 * path of the repeater. The path of an input with no uid can be a name.
 *
 * An input gets the issue of the first rule that its path breaks.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 */
export function checkPathOfInput(placed: PlacedWidget, validation: Validation): void {
  const { widget, pointer, rowPathStart } = placed;
  if (widget.kind !== 'input') {
    return;
  }
  const hasNoUid = widget.uid === undefined || widget.uid === '';
  const faultOf = faultOfInputPath(widget.path, rowPathStart, hasNoUid);
  if (faultOf === undefined || countInFullList(validation.context)) {
    return;
  }
  const { expected, hint } = faultOf();
  const owner = widgetOwner(widget, widget.kind);
  const place = { pointer: childPointer(pointer, 'path'), name: `value of "path" on ${owner}` };
  const got = describeValue(widget.path);
  reportWrongValue(validation.context, 'INVALID_VALUE', place, expected, got, hint);
}
