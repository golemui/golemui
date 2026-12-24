import { describeValue, quoteText } from '../decode/describe-value.js';
import type { AppPatchOperation } from './app-operation.js';
import { isReplacedByAdd } from './existing-target.js';
import type { KeyOfOperation } from './operation-fault.js';
import { OperationFault } from './operation-fault.js';
import { faultOfPointer, partsOfPointer, startsWithParts } from './parse-pointer.js';
import type { RoleOfPath } from './unknown-path.js';
import {
  END_OF_LIST,
  OLD_POSITIONS_HINT,
  SHIFT_HINT,
  unknownPath,
  wordsOfPlace,
} from './unknown-path.js';
import {
  copyOfValue,
  countPlaces,
  differenceOf,
  isContainer,
  positionOfPart,
  valueOfPart,
} from './walk-value.js';
import type { WorkingCopy } from './working-copy.js';
import {
  insertItem,
  noteBringerOfPart,
  noteBroughtValue,
  removeValue,
  writeValue,
} from './working-copy.js';
import type { UseOfPath } from './writable-paths.js';
import { refusalOfPath } from './writable-paths.js';

const REPLACE_HINT = 'Use the operation "replace" to change it.';
const OTHER_TARGET_HINT = 'Remove it first, or use another path.';
/** To read so many characters of a path costs as much time as one place. */
const CHARACTERS_OF_ONE_PLACE = 256;

type OperationOf<Name extends AppPatchOperation['op']> = Extract<AppPatchOperation, { op: Name }>;

/** The operation that adds a value. */
type AddingOperation = {
  op: 'add' | 'move' | 'copy';
  /** What a `move` says about the positions that it changed. */
  shiftHint?: string;
};

/** Reads `path` or `from` of an operation, and refuses a path that the operation cannot use. */
function checkedPartsOf(
  copy: WorkingCopy,
  pointer: string,
  key: KeyOfOperation,
  use: UseOfPath,
): readonly string[] {
  // A batch that code built can hold one long text many times, so its length is not enough.
  countPlaces(copy.work, Math.floor(pointer.length / CHARACTERS_OF_ONE_PLACE));
  const expected = faultOfPointer(pointer);
  if (expected !== undefined) {
    const message = `Invalid value of "${key}": expected ${expected}, got ${describeValue(pointer)}.`;
    throw new OperationFault('INVALID_POINTER', key, message);
  }
  const parts = partsOfPointer(pointer);
  countPlaces(copy.work, parts.length);
  const refusal = refusalOfPath(parts, use);
  if (refusal !== undefined) {
    throw new OperationFault('FORBIDDEN_PATH', key, refusal);
  }
  return parts;
}

/** Reads the value that the first parts of a path name. */
function existingValueAt(
  copy: WorkingCopy,
  parts: readonly string[],
  partCount: number,
  role: RoleOfPath,
): unknown {
  let value = copy.root.document;
  for (let index = 0; index < partCount; index += 1) {
    const valueInside = valueOfPart(value, parts[index]);
    if (valueInside === undefined) {
      throw unknownPath(value, parts, index, role);
    }
    value = valueInside;
  }
  return value;
}

/** Reads the value that a path names. */
function valueAt(
  copy: WorkingCopy,
  parts: readonly string[],
  key: KeyOfOperation,
  use: UseOfPath = 'write',
): unknown {
  return existingValueAt(copy, parts, parts.length, { key, use, isTarget: false });
}

/**
 * Writes a value over another one. An equal value writes nothing, so the old object stays. Another
 * order of the keys is a change: of two active states, the one that is declared later wins.
 */
function replaceValue(
  copy: WorkingCopy,
  parts: readonly string[],
  oldValue: unknown,
  value: unknown,
): void {
  if (differenceOf(copy.work, value, oldValue, 'compared') !== undefined) {
    writeValue(copy, parts, value);
  }
}

/** Gives the position that an operation adds at. It is `undefined` for no position of the list. */
function positionToAdd(list: readonly unknown[], part: string): number | undefined {
  const position = part === END_OF_LIST ? list.length : positionOfPart(part);
  return position === undefined || position > list.length ? undefined : position;
}

/** Says if a path names a place for a new value in the document as it is now. */
function isFreePlace(copy: WorkingCopy, parts: readonly string[]): boolean {
  const lastPart = parts[parts.length - 1];
  const parent = parts.slice(0, -1).reduce(valueOfPart, copy.root.document);
  return Array.isArray(parent)
    ? positionToAdd(parent, lastPart) !== undefined
    : isContainer(parent) && valueOfPart(parent, lastPart) === undefined;
}

/** Adds a value: an `add`, and the second half of a `move` and of a `copy`. */
function addValue(
  copy: WorkingCopy,
  parts: readonly string[],
  value: unknown,
  operation: AddingOperation,
): void {
  const lastIndex = parts.length - 1;
  const lastPart = parts[lastIndex];
  const { op, shiftHint } = operation;
  const role: RoleOfPath = { key: 'path', use: 'write', isTarget: true, shiftHint };
  const parent = existingValueAt(copy, parts, lastIndex, role);
  if (Array.isArray(parent)) {
    const position = positionToAdd(parent, lastPart);
    if (position === undefined) {
      throw unknownPath(parent, parts, lastIndex, role);
    }
    insertItem(copy, parts.slice(0, lastIndex), position, value);
    return;
  }
  if (!isContainer(parent)) {
    throw unknownPath(parent, parts, lastIndex, role);
  }
  const existingValue = valueOfPart(parent, lastPart);
  if (existingValue === undefined) {
    writeValue(copy, parts, value);
    return;
  }
  if (!isReplacedByAdd(parts, existingValue)) {
    const hint = op === 'add' ? REPLACE_HINT : OTHER_TARGET_HINT;
    const message = `${wordsOfPlace(parts)} exists already.${shiftHint ?? ` ${hint}`}`;
    throw new OperationFault('EXISTING_PATH', 'path', message);
  }
  if (op === 'move') {
    // A batch can move one large page very many times, and the count has only the first difference
    // of a comparison. A `move` changes the document in any case.
    writeValue(copy, parts, value);
    return;
  }
  replaceValue(copy, parts, existingValue, value);
}

/** Says if a `move` puts a value back to its place. The end of a list is the last position. */
function isOwnPlace(copy: WorkingCopy, from: readonly string[], path: readonly string[]): boolean {
  if (from.length !== path.length) {
    return false;
  }
  if (startsWithParts(path, from)) {
    return true;
  }
  const lastIndex = path.length - 1;
  if (path[lastIndex] !== END_OF_LIST || !startsWithParts(path, from.slice(0, lastIndex))) {
    return false;
  }
  const parent = valueAt(copy, from.slice(0, lastIndex), 'from');
  return Array.isArray(parent) && positionOfPart(from[lastIndex]) === parent.length - 1;
}

function applyAdd(copy: WorkingCopy, operation: OperationOf<'add'>): void {
  const parts = checkedPartsOf(copy, operation.path, 'path', 'write');
  noteBroughtValue(copy, operation.value);
  addValue(copy, parts, operation.value, { op: 'add' });
}

function applyReplace(copy: WorkingCopy, operation: OperationOf<'replace'>): void {
  const parts = checkedPartsOf(copy, operation.path, 'path', 'write');
  const oldValue = valueAt(copy, parts, 'path');
  noteBroughtValue(copy, operation.value);
  replaceValue(copy, parts, oldValue, operation.value);
}

function applyRemove(copy: WorkingCopy, operation: OperationOf<'remove'>): void {
  const parts = checkedPartsOf(copy, operation.path, 'path', 'write');
  valueAt(copy, parts, 'path');
  removeValue(copy, parts);
}

/** Says what a `move` out of a list does to its own `path`. It reads the document before the `move`. */
function shiftHintOf(
  copy: WorkingCopy,
  from: readonly string[],
  path: readonly string[],
): string | undefined {
  const lastIndex = from.length - 1;
  const list = from.slice(0, lastIndex);
  if (path.length <= lastIndex || !startsWithParts(path, list)) {
    return undefined;
  }
  const position = positionOfPart(path[lastIndex]);
  // An item before the moved one keeps its position.
  const isBefore = position !== undefined && position < Number(from[lastIndex]);
  if (isBefore || !Array.isArray(valueAt(copy, list, 'from'))) {
    return undefined;
  }
  return isFreePlace(copy, path) ? `${SHIFT_HINT}${OLD_POSITIONS_HINT}` : SHIFT_HINT;
}

function applyMove(copy: WorkingCopy, operation: OperationOf<'move'>): void {
  const from = checkedPartsOf(copy, operation.from, 'from', 'write');
  const path = checkedPartsOf(copy, operation.path, 'path', 'write');
  const value = valueAt(copy, from, 'from');
  if (isOwnPlace(copy, from, path)) {
    return;
  }
  if (startsWithParts(path, from)) {
    const place = wordsOfPlace(from);
    const message = `${place} cannot move to a place inside itself. Use a path outside ${place}.`;
    throw new OperationFault('INVALID_VALUE', 'path', message);
  }
  const shiftHint = shiftHintOf(copy, from, path);
  noteBringerOfPart(copy, from);
  removeValue(copy, from);
  addValue(copy, path, value, { op: 'move', shiftHint });
}

function applyCopy(copy: WorkingCopy, operation: OperationOf<'copy'>): void {
  const from = checkedPartsOf(copy, operation.from, 'from', 'write');
  const path = checkedPartsOf(copy, operation.path, 'path', 'write');
  const value = copyOfValue(copy.work, valueAt(copy, from, 'from'));
  noteBroughtValue(copy, value);
  addValue(copy, path, value, { op: 'copy' });
}

/**
 * Says what a `test` expected and what it got. A message quotes only the start of a long text, so
 * two long texts with the same start are quoted from their first difference on.
 */
function wordsOfDifference(expected: unknown, got: unknown): string {
  const areTexts = typeof expected === 'string' && typeof got === 'string';
  if (!areTexts || quoteText(expected) !== quoteText(got)) {
    return `expected ${describeValue(expected)}, got ${describeValue(got)}`;
  }
  let equalCount = 0;
  while (expected[equalCount] === got[equalCount]) {
    equalCount += 1;
  }
  return (
    `after ${equalCount} equal characters, expected ${quoteText(expected.slice(equalCount))}, ` +
    `got ${quoteText(got.slice(equalCount))}`
  );
}

function applyTest(copy: WorkingCopy, operation: OperationOf<'test'>): void {
  const parts = checkedPartsOf(copy, operation.path, 'path', 'read');
  const value = valueAt(copy, parts, 'path', 'read');
  const difference = differenceOf(copy.work, operation.value, value, 'ignored');
  if (difference === undefined) {
    return;
  }
  const { place, expected, got } = difference;
  const where = place === '' ? '' : ` at ${quoteText(place)} in the value`;
  const message = `The test failed${where}: ${wordsOfDifference(expected, got)}.`;
  throw new OperationFault('TEST_FAILED', 'value', message);
}

/**
 * Applies one of the six operations of JSON Patch to the working copy.
 *
 * @param copy - The working copy. After a thrown fault, nobody uses it.
 * @param operation - An operation that `decodeOperations` accepted.
 * @throws An `OperationFault` when the operation cannot apply.
 */
export function applyPatchOperation(copy: WorkingCopy, operation: AppPatchOperation): void {
  switch (operation.op) {
    case 'add':
      return applyAdd(copy, operation);
    case 'replace':
      return applyReplace(copy, operation);
    case 'remove':
      return applyRemove(copy, operation);
    case 'move':
      return applyMove(copy, operation);
    case 'copy':
      return applyCopy(copy, operation);
    case 'test':
      return applyTest(copy, operation);
  }
}
