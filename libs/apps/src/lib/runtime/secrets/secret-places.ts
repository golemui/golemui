import { isPlainObject } from '../../decode/describe-value.js';
import { isRowIndex, type ValueShape } from '../compile/surface-shape.js';

/** What stands in the place of a secret value. */
const REDACTED = '[redacted]';

/** The places of the secret values below one value of the data. */
export type SecretPlaces = {
  /** The value itself is secret, with everything inside it. */
  readonly isSecret: boolean;
  /** The values of an object that are secret or have a secret value inside, by key. */
  readonly keys: ReadonlyMap<string, SecretPlaces>;
  /** The same for each item of a list. */
  readonly item?: SecretPlaces;
};

function joinedPlaces(first: SecretPlaces, second: SecretPlaces): SecretPlaces {
  const keys = new Map(first.keys);
  second.keys.forEach((below, key) => {
    const known = keys.get(key);
    keys.set(key, known === undefined ? below : joinedPlaces(known, below));
  });
  const item =
    first.item !== undefined && second.item !== undefined
      ? joinedPlaces(first.item, second.item)
      : (first.item ?? second.item);
  return { isSecret: first.isSecret || second.isSecret, keys, item };
}

/**
 * Finds the places of the secret values in the data of a page.
 *
 * A row can move to another index, so an input at a fixed index, such as `cards.0.number`, makes
 * the value secret in each item of the list.
 *
 * @param shape - The shape of the data.
 * @param secretValues - The values that are secret since a step changed a prop of their input.
 * @returns `undefined` when nothing is secret.
 */
export function secretPlacesOf(
  shape: ValueShape,
  secretValues?: ReadonlySet<ValueShape>,
): SecretPlaces | undefined {
  const isSecret = shape.isSecret === true || secretValues?.has(shape) === true;
  const keys = new Map<string, SecretPlaces>();
  const items: SecretPlaces[] = [];
  for (const [key, below] of shape.keys) {
    const places = secretPlacesOf(below, secretValues);
    if (places !== undefined) {
      keys.set(key, places);
      if (isRowIndex(key)) {
        items.push(places);
      }
    }
  }
  const row = shape.row && secretPlacesOf(shape.row, secretValues);
  if (row !== undefined) {
    items.push(row);
  }
  if (!isSecret && keys.size === 0 && items.length === 0) {
    return undefined;
  }
  const item = items.length === 0 ? undefined : items.reduce(joinedPlaces);
  return { isSecret, keys, item };
}

/**
 * Copies a value of the data and replaces each secret value in it.
 *
 * @param value - The value of the form.
 * @param places - The places of the secret values in it.
 * @returns A copy in which each secret value is `'[redacted]'`. A secret value that is `undefined`,
 * `null` or an empty text stays, because it says only that the input is empty. An object of a
 * class, such as a `File`, stays the same object.
 */
export function withoutSecrets(value: unknown, places: SecretPlaces | undefined): unknown {
  if (places?.isSecret === true) {
    return value === undefined || value === null || value === '' ? value : REDACTED;
  }
  if (Array.isArray(value)) {
    return Array.from(value, (item) => withoutSecrets(item, places?.item));
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value).map(([key, item]) => [
      key,
      withoutSecrets(item, placesOfKey(places, key)),
    ]);
    return Object.fromEntries(entries);
  }
  return value;
}

function placesOfKey(places: SecretPlaces | undefined, key: string): SecretPlaces | undefined {
  // `item` has the places of each fixed index too, see `secretPlacesOf`.
  return isRowIndex(key) ? places?.item : places?.keys.get(key);
}

/** Gives the places below a path. A part of a secret value is secret too. */
function placesAt(places: SecretPlaces | undefined, path: string): SecretPlaces | undefined {
  let current = places;
  for (const key of path.split('.')) {
    if (current === undefined || current.isSecret) {
      break;
    }
    current = placesOfKey(current, key);
  }
  return current;
}

/**
 * Says if the value at a path is secret, has a secret value inside, or is a part of a secret value.
 *
 * @param places - The places of the secret values of the page.
 * @param path - The path of an input, with the index of each row, such as `cards.2.number`.
 * @returns `true` also for a repeater with a secret input in its rows.
 */
export function hasSecretAt(places: SecretPlaces | undefined, path: string): boolean {
  return placesAt(places, path) !== undefined;
}

function hasRedactedIn(value: unknown, places: SecretPlaces | undefined): boolean {
  if (places === undefined) {
    return false;
  }
  if (places.isSecret) {
    return value === REDACTED;
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasRedactedIn(item, places.item));
  }
  return (
    isPlainObject(value) &&
    Object.entries(value).some(([key, item]) => hasRedactedIn(item, placesOfKey(places, key)))
  );
}

/**
 * Says if a step or the `data` of a page would write the text `[redacted]` into a secret input. A
 * later request would send this text as the password.
 *
 * @param places - The places of the secret values of the page or dialog.
 * @param value - The value to write.
 * @param path - The place of the value. No path for the complete data.
 * @returns `false` for the same text in an input that is not secret, where the user sees it.
 */
export function writesRedactedText(
  places: SecretPlaces | undefined,
  value: unknown,
  path?: string,
): boolean {
  return hasRedactedIn(value, path === undefined ? places : placesAt(places, path));
}
