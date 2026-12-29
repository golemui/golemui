import { quoteText } from '../../../decode/describe-value.js';
import type { JsonObject, JsonValue } from '../../../format/json-value.js';
import { isRowIndex } from '../../compile/surface-shape.js';
import { idOfReference } from '../../state/app-scope.js';
import { jsonOf, stepFailed } from '../step-failure.js';
import { afterCall, DONE, type Effect } from './step-work.js';

/**
 * Writes a value at a path. It copies the lists and objects on the path, and changes none.
 *
 * @param container - The value that the path starts in.
 * @param keys - The keys of the path.
 * @param value - The new value.
 * @returns The new container. `undefined` when the path has no place, such as a key below a text.
 */
export function withValueAt(
  container: JsonValue | undefined,
  [key, ...keysBelow]: readonly string[],
  value: JsonValue,
): JsonValue | undefined {
  if (key === undefined) {
    return value;
  }
  if (Array.isArray(container)) {
    // A list can get one more item. An empty place in it is no JSON.
    if (!isRowIndex(key) || Number(key) > container.length) {
      return undefined;
    }
    const item = withValueAt(container[Number(key)], keysBelow, value);
    return item === undefined
      ? undefined
      : [...container.slice(0, Number(key)), item, ...container.slice(Number(key) + 1)];
  }
  if ((container === undefined || container === null) && isRowIndex(key)) {
    // A step `formData` makes a list here too.
    return withValueAt([], [key, ...keysBelow], value);
  }
  if (typeof (container ?? {}) !== 'object') {
    return undefined;
  }
  const known: JsonObject = (container as JsonObject | null | undefined) ?? {};
  const item = withValueAt(Object.hasOwn(known, key) ? known[key] : undefined, keysBelow, value);
  return item === undefined ? undefined : { ...known, [key]: item };
}

/** Writes a value into the state of the app. */
export const set: Effect<'set'> = async ({ path, value }, { core, place, compute }) => {
  const keys = idOfReference(path).split('.');
  const endChange = place.startChange();
  let failure: unknown;
  core.update((state) => {
    try {
      // Two events of one moment wait in the queue, and the second one must read what the first one
      // wrote. So the value is computed here.
      const newValue = jsonOf(compute(value));
      // A batch can remove a key while the handler runs.
      const app = Object.hasOwn(state.app, keys[0])
        ? (withValueAt(state.app, keys, newValue) as JsonObject | undefined)
        : undefined;
      if (app === undefined) {
        throw stepFailed(`The app has no place for a value at ${quoteText(path)}.`);
      }
      return { ...state, app };
    } catch (reason) {
      failure = reason;
      return state;
    }
  });
  await afterCall();
  if (failure !== undefined) {
    throw failure;
  }
  endChange();
  return DONE;
};
