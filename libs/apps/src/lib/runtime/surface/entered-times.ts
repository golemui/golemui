import type { DateTimeForm } from '../checked-runtime-options.js';
import { isPlainObject } from '../../decode/describe-value.js';
import { isEmpty } from './compare-values.js';
import { isSameLocalTime, localTimeKey, localTimeOf, withTimeZone } from './local-time.js';

/** A time that entered with a zone, and the local text that the input shows for it. */
type EnteredTime = { readonly local: string; readonly entered: string };
/** The times of one range. The value of an input for one time has only a `start`. */
type EnteredRange = { readonly start?: EnteredTime; readonly end?: EnteredTime };
/** The texts of the times of one input. */
export type TextsOfTimes = readonly EnteredRange[];

/**
 * The texts of the times that entered a form, by the path of the input. A time that the user did
 * not change leaves with this text. Without it, the second 02:30 of the night in October would
 * leave as the first one.
 */
export type EnteredTimes = Map<string, TextsOfTimes>;

type Range = { [key: string]: unknown };

function enteredTimeOf(value: unknown): EnteredTime | undefined {
  const local = typeof value === 'string' ? localTimeOf(value) : undefined;
  return local === undefined ? undefined : { local, entered: value as string };
}

function rangesOf(value: unknown, form: DateTimeForm): Range[] {
  if (form === 'value') {
    return [{ start: value }];
  }
  const ranges = form === 'range' ? [value] : Array.isArray(value) ? value : [];
  return ranges.map((range) => (isPlainObject(range) ? range : {}));
}

/** Changes the times of a value and keeps each other part of it. */
function withTimes(
  value: unknown,
  form: DateTimeForm,
  change: (time: unknown, key: 'start' | 'end', index: number) => unknown,
): unknown {
  if (form === 'value') {
    return change(value, 'start', 0);
  }
  const changedRange = (range: unknown, index: number) =>
    isPlainObject(range)
      ? {
          ...range,
          start: change(range['start'], 'start', index),
          end: change(range['end'], 'end', index),
        }
      : range;
  if (form === 'range') {
    return changedRange(value, 0);
  }
  return Array.isArray(value) ? value.map(changedRange) : value;
}

/**
 * Changes each time with a zone to the local text, and keeps the text that entered.
 *
 * @param value - The value of an input that has a date with a time.
 * @param form - The form of the value.
 * @param path - The path of the input, with the index of each row.
 * @param times - The function writes the texts of this input into it.
 * @returns The value as the input writes it.
 */
export function withLocalTimes(
  value: unknown,
  form: DateTimeForm,
  path: string,
  times: EnteredTimes,
): unknown {
  const entered = rangesOf(value, form).map(({ start, end }) => ({
    start: enteredTimeOf(start),
    end: enteredTimeOf(end),
  }));
  if (entered.some(({ start, end }) => start !== undefined || end !== undefined)) {
    times.set(path, entered);
  }
  return withTimes(value, form, (time) => enteredTimeOf(time)?.local ?? time);
}

/** Two times with one key are the same time. `null` is a part with no time. */
type TimeKey = string | null;

function keyOfTime(time: unknown): TimeKey | undefined {
  if (isEmpty(time)) {
    return null;
  }
  return typeof time === 'string' ? localTimeKey(time) : undefined;
}

/**
 * Finds the entered range of each range. An input for many ranges writes all of them at each
 * change and can sort them, so the index says nothing. An unchanged range comes first, because two
 * ranges can start at the same local time.
 */
function matchRanges(
  ranges: readonly Range[],
  entered: readonly EnteredRange[],
): (EnteredRange | undefined)[] {
  // One list for each kind of key, so that many ranges need no search through all of them.
  const waiting = new Map<string, EnteredRange[]>();
  const taken = new Set<EnteredRange>();
  const keysOf = (start: TimeKey | undefined, end: TimeKey | undefined) => ({
    both: JSON.stringify([start, end]),
    parts: [
      ...(typeof start === 'string' ? [`start ${start}`] : []),
      ...(typeof end === 'string' ? [`end ${end}`] : []),
    ],
  });
  for (const range of entered) {
    const { both, parts } = keysOf(keyOfTime(range.start?.local), keyOfTime(range.end?.local));
    for (const key of [both, ...parts]) {
      const list = waiting.get(key);
      if (list === undefined) {
        waiting.set(key, [range]);
      } else {
        list.push(range);
      }
    }
  }
  const take = (key: string): EnteredRange | undefined => {
    const list = waiting.get(key) ?? [];
    while (list.length > 0) {
      const range = list.shift() as EnteredRange;
      if (!taken.has(range)) {
        taken.add(range);
        return range;
      }
    }
    return undefined;
  };
  const keys = ranges.map(({ start, end }) => keysOf(keyOfTime(start), keyOfTime(end)));
  const unchanged = keys.map(({ both }) => take(both));
  return keys.map(({ parts }, index) => {
    if (unchanged[index] !== undefined) {
      return unchanged[index];
    }
    for (const key of parts) {
      const range = take(key);
      if (range !== undefined) {
        return range;
      }
    }
    return undefined;
  });
}

/**
 * Gives each time of a value its zone.
 *
 * @param value - The value as the input writes it.
 * @param form - The form of the value.
 * @param entered - The texts that entered at the path of the input.
 * @returns A copy. A time that the user did not change is the text that entered, and an empty part
 * of a range is `null`. A value that is no text, such as a number, stays as it is.
 */
export function withZonedTimes(
  value: unknown,
  form: DateTimeForm,
  entered: readonly EnteredRange[] = [],
): unknown {
  const matches = matchRanges(rangesOf(value, form), entered);
  return withTimes(value, form, (time, key, index) => {
    const known = matches[index]?.[key];
    if (isEmpty(time)) {
      return null;
    }
    if (typeof time !== 'string') {
      return time;
    }
    return known !== undefined && isSameLocalTime(time, known.local)
      ? known.entered
      : withTimeZone(time);
  });
}

/**
 * Removes the texts of a value that gets another one.
 *
 * @param times - The texts of the form.
 * @param path - The path of the value. The texts of the values below it go too.
 */
export function removeTimesAt(times: EnteredTimes, path: string): void {
  for (const timePath of [...times.keys()]) {
    if (timePath === path || timePath.startsWith(`${path}.`)) {
      times.delete(timePath);
    }
  }
}

/**
 * Moves the texts of the rows below a removed row, so that each one stays with its row.
 *
 * @param times - The texts of the form.
 * @param listPath - The path of the repeater.
 * @param removedIndex - The index of the row before the removal.
 */
export function removeRowTimes(times: EnteredTimes, listPath: string, removedIndex: number): void {
  const start = `${listPath}.`;
  const ofRows = [...times].filter(([path]) => path.startsWith(start));
  for (const [path] of ofRows) {
    times.delete(path);
  }
  for (const [path, entered] of ofRows) {
    const [index, ...rest] = path.slice(start.length).split('.');
    const row = Number(index);
    if (row !== removedIndex) {
      times.set([listPath, row > removedIndex ? row - 1 : row, ...rest].join('.'), entered);
    }
  }
}
