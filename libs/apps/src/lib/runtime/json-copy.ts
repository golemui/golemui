import { childPointer } from '../decode/json-pointer.js';
import { describeValue, isPlainObject } from '../decode/describe-value.js';
import { MOST_NESTING_LEVELS } from '../decode/decoders.js';
import type { JsonValue } from '../format/json-value.js';

/** The copy of a value, or the reasons why the value is no JSON. */
export type JsonCopy =
  | { ok: true; value: JsonValue }
  | { ok: false; faults: { path: string; found: string }[] };

/**
 * The most values in one copy. An object that is two times in the value counts two times, because
 * each reader of the copy reads it two times.
 */
const MOST_VALUES = 10_000_000;

type CopyWork = {
  readonly leavesOutUndefined: boolean;
  readonly faults: { path: string; found: string }[];
  /** The lists and objects around the value of now. One of them inside itself has no end. */
  readonly open: Set<object>;
  /** The finished copies, so that no object is copied two times. */
  readonly finished: Map<object, FinishedCopy>;
  /** The number of all values until now. */
  count: number;
  /** The deepest level since the start of the open list or object. */
  deepestLevel: number;
};

type FinishedCopy = {
  readonly copy: JsonValue;
  readonly count: number;
  /** The levels below the object. */
  readonly height: number;
};

function copyOf(value: unknown, path: string, level: number, work: CopyWork): JsonValue {
  work.count += 1;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (Array.isArray(value) || isPlainObject(value)) {
    return copyOfContainer(value, path, level, work);
  }
  // A date has a form in JSON, so this fault also says how to write it.
  const advice = value instanceof Date ? ', write an ISO text such as "2026-12-23"' : '';
  work.faults.push({ path, found: `${describeValue(value)}${advice}` });
  return null;
}

function copyOfContainer(value: object, path: string, level: number, work: CopyWork): JsonValue {
  if (work.open.has(value)) {
    work.faults.push({ path, found: 'an object that contains itself' });
    return null;
  }
  const known = work.finished.get(value);
  const { deepestLevel, count } = work;
  work.deepestLevel = Math.max(deepestLevel, level + (known?.height ?? 0));
  if (level + (known?.height ?? 0) > MOST_NESTING_LEVELS) {
    work.faults.push({ path, found: `more than ${MOST_NESTING_LEVELS} levels` });
    return null;
  }
  if (known !== undefined) {
    work.count += known.count;
    return known.copy;
  }
  work.deepestLevel = level;
  work.open.add(value);
  // `Array.from` also visits an empty place, which is no JSON.
  const copy = Array.isArray(value)
    ? Array.from(value, (item, index) => copyOf(item, childPointer(path, index), level + 1, work))
    : Object.fromEntries(
        Object.entries(value)
          .filter(([, item]) => item !== undefined || !work.leavesOutUndefined)
          .map(([key, item]) => [key, copyOf(item, childPointer(path, key), level + 1, work)]),
      );
  work.open.delete(value);
  work.finished.set(value, {
    copy,
    count: work.count - count,
    height: work.deepestLevel - level,
  });
  work.deepestLevel = Math.max(work.deepestLevel, deepestLevel);
  return copy;
}

/**
 * Copies a value of the host, so that a later change of its object changes nothing in the
 * runtime.
 *
 * @param value - Any value.
 * @param undefinedKeys - `leaveOut` copies an object with no key for a value `undefined`. With
 * `refuse`, such a key is a fault.
 * @returns The copy, or each place that is no JSON with its JSON Pointer.
 * @example
 * jsonCopyOf({ name: 'Ada', born: undefined }, 'leaveOut'); // { ok: true, value: { name: 'Ada' } }
 * jsonCopyOf({ size: Number.NaN }, 'refuse');
 * // { ok: false, faults: [{ path: '/size', found: 'the number NaN' }] }
 */
export function jsonCopyOf(value: unknown, undefinedKeys: 'leaveOut' | 'refuse'): JsonCopy {
  const work: CopyWork = {
    leavesOutUndefined: undefinedKeys === 'leaveOut',
    faults: [],
    open: new Set(),
    finished: new Map(),
    count: 0,
    deepestLevel: 0,
  };
  const copy = copyOf(value, '', 0, work);
  if (work.count > MOST_VALUES) {
    work.faults.push({ path: '', found: `more than ${MOST_VALUES} values` });
  }
  return work.faults.length === 0 ? { ok: true, value: copy } : { ok: false, faults: work.faults };
}
