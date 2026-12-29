import { closestName } from '../decode/closest-name.js';
import { fixedKeysAt } from '../decode/decode-app-document.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { FORBIDDEN_NAMES } from '../decode/forbidden-names.js';
import { childPointer } from '../decode/json-pointer.js';
import { namesForHint } from '../validate/validation.js';
import type { KeyOfOperation } from './operation-fault.js';
import { OperationFault } from './operation-fault.js';
import { isContainer, keysWithValue } from './walk-value.js';
import type { UseOfPath } from './writable-paths.js';
import { refusalOfPath } from './writable-paths.js';

/** The part of a path that names the end of a list. */
export const END_OF_LIST = '-';

/** How an operation uses the path that it reads. */
export type RoleOfPath = {
  /** The key of the operation with the path. */
  key: KeyOfOperation;
  use: UseOfPath;
  /** `true` for the `path` of an `add`, a `move` or a `copy`. Its last part can be new. */
  isTarget: boolean;
  /** What a `move` says about the positions that it changed. */
  shiftHint?: string;
};

/**
 * Names a place in a message.
 *
 * @param parts - The parts of the path.
 * @returns The quoted pointer, with at most 40 characters of it. No parts give `The document`.
 */
export function wordsOfPlace(parts: readonly string[]): string {
  return parts.length === 0 ? 'The document' : quoteText(parts.reduce(childPointer, ''));
}

/** Writes a key as a path needs it, with `~1` for `/`. */
function partOfKey(key: string): string {
  return childPointer('', key).slice(1);
}

/** For a `move` in one list. The message then describes the list without the moved value. */
export const SHIFT_HINT =
  ' The "move" first takes its value out of a list, so the positions change.';

/** For a path that was right until the `move` took its value out. */
export const OLD_POSITIONS_HINT = ' Use a "copy" and then a "remove" to name the old positions.';

function messageOfList(
  list: readonly unknown[],
  parts: readonly string[],
  index: number,
  { isTarget }: RoleOfPath,
): string {
  const owner = wordsOfPlace(parts.slice(0, index));
  const part = quoteText(partOfKey(parts[index]));
  const canBeEnd = isTarget && index === parts.length - 1;
  if (list.length === 0 && !canBeEnd) {
    return `${owner} is an empty list, so it has no position ${part}.`;
  }
  const itemCount = `${list.length} ${list.length === 1 ? 'item' : 'items'}`;
  const lastPosition = canBeEnd ? list.length : list.length - 1;
  const positions = lastPosition === 0 ? 'the position 0' : `a position from 0 to ${lastPosition}`;
  const end = canBeEnd ? `, or "${END_OF_LIST}" for the end` : '';
  return (
    `${owner} is a list of ${itemCount}, and it has no position ${part}. ` +
    `Use ${positions}${end}.`
  );
}

/** Finds the key that the author probably means. An operation that adds can also name a new key. */
function nearKeyOf(
  object: PlainObject,
  parts: readonly string[],
  index: number,
  { isTarget }: RoleOfPath,
): string | undefined {
  const fixedKeys = fixedKeysAt(parts.slice(0, index));
  const isLastPart = index === parts.length - 1;
  const existingKeys = keysWithValue(object);
  const newKeys = isTarget && fixedKeys !== undefined ? fixedKeys.names : [];
  const keys = namesForHint([
    // A path cannot go through a text or a number.
    ...existingKeys.filter((key) => isLastPart || isContainer(object[key])),
    ...newKeys.filter((key) => !existingKeys.includes(key)),
  ]).filter((key) => !FORBIDDEN_NAMES.includes(key));
  const written = parts[index];
  const otherNames = fixedKeys?.otherNames ?? {};
  if (Object.hasOwn(otherNames, written)) {
    // The author means this key and no other one, also when it is missing.
    return keys.includes(otherNames[written]) ? otherNames[written] : undefined;
  }
  return closestName(written, keys);
}

/**
 * Says if an object can get a key. A step, a draft and the events of a page have fixed keys too, and
 * this function does not know them.
 */
function takesKey(ownerParts: readonly string[], key: string): boolean {
  const fixedKeys = fixedKeysAt(ownerParts);
  const [kind, , surfaceKey] = ownerParts;
  const isFirstValues = kind === 'pages' && surfaceKey === 'data';
  const isMap = kind === 'app' || ownerParts.length === 1 || isFirstValues;
  return fixedKeys === undefined ? isMap : fixedKeys.names.includes(key);
}

/** Says what the author can do about a key that an object does not have. */
function hintOfKey(
  object: PlainObject,
  parts: readonly string[],
  index: number,
  role: RoleOfPath,
): string {
  const ownerParts = parts.slice(0, index);
  const part = parts[index];
  const isFixedKey = fixedKeysAt(ownerParts)?.names.includes(part) === true;
  const canAddKey =
    role.isTarget &&
    takesKey(ownerParts, part) &&
    refusalOfPath(parts.slice(0, index + 1), 'write') === undefined;
  const nearKey = isFixedKey ? undefined : nearKeyOf(object, parts, index, role);
  if (nearKey === undefined) {
    return canAddKey ? ' Add this key first.' : '';
  }
  const refusal = refusalOfPath([...ownerParts, nearKey, ...parts.slice(index + 1)], role.use);
  const question = ` Did you mean ${JSON.stringify(partOfKey(nearKey))}?`;
  const addHint = canAddKey ? ` If ${quoteText(partOfKey(part))} is new, add it first.` : '';
  return `${question}${refusal === undefined ? '' : ` ${refusal}`}${addHint}`;
}

/** Says why a part of a path names nothing in a value. */
function messageOf(
  value: unknown,
  parts: readonly string[],
  index: number,
  role: RoleOfPath,
): string {
  const { shiftHint = '' } = role;
  if (Array.isArray(value)) {
    return `${messageOfList(value, parts, index, role)}${shiftHint}`;
  }
  const owner = wordsOfPlace(parts.slice(0, index));
  if (!isPlainObject(value)) {
    return `${owner} is ${describeValue(value)}, so nothing can be below it.${shiftHint}`;
  }
  // After a `move`, a key of this object can be the key of another item than the author means.
  const hint = shiftHint === '' ? hintOfKey(value, parts, index, role) : shiftHint;
  return `${owner} has no key ${quoteText(partOfKey(parts[index]))}.${hint}`;
}

/**
 * Makes the fault of a path that names nothing.
 *
 * @param value - The value above the part that names nothing.
 * @param parts - The path.
 * @param index - The index of that part.
 * @param role - How the operation uses the path.
 * @returns The fault, with a hint for the author of the batch.
 */
export function unknownPath(
  value: unknown,
  parts: readonly string[],
  index: number,
  role: RoleOfPath,
): OperationFault {
  return new OperationFault('UNKNOWN_PATH', role.key, messageOf(value, parts, index, role));
}
