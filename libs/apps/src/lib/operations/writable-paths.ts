import { quoteText } from '../decode/describe-value.js';
import { FORBIDDEN_NAMES } from '../decode/forbidden-names.js';

/** What an operation does with a path. The `path` of a `test` is the only one with `read`. */
export type UseOfPath = 'read' | 'write';

/** A place that no operation with a path writes. */
type UnwritablePlace = {
  /** Says if the parts of a path name the place. */
  isAt: (parts: readonly string[]) => boolean;
  /** `true` when a `test` can read the place. */
  isReadable: boolean;
  /** Says why no path can write the place, and what to do instead. */
  messageOf: (parts: readonly string[]) => string;
};

/** The parts of the list `body` in a path: `pages` or `dialogs`, the id and `body`. */
const BODY_PART_COUNT = 3;

/**
 * Says if a path names a widget of a page or of a dialog, or a place inside a widget.
 *
 * @param parts - The parts of the path.
 * @returns `true` for a path such as `/pages/customer/body/0`, and `false` for the list `body`.
 */
export function isBelowBody(parts: readonly string[]): boolean {
  const [collection, , key] = parts;
  const isInSurface = collection === 'pages' || collection === 'dialogs';
  return isInSurface && key === 'body' && parts.length > BODY_PART_COUNT;
}

function isTopLevelKey(parts: readonly string[], key: string): boolean {
  // A place below one of these keys names nothing, because their values are no objects.
  return parts.length === 1 && parts[0] === key;
}

/**
 * Every place that no operation with a path writes. The same list holds for the `from` of a `move`
 * and of a `copy`. A host can depend on each refusal, so never remove a place from this list.
 */
const UNWRITABLE_PLACES: readonly UnwritablePlace[] = [
  {
    isAt: (parts) => parts.some((part) => FORBIDDEN_NAMES.includes(part)),
    isReadable: false,
    messageOf: () =>
      'A path has no part "__proto__", "constructor" or "prototype", because these names reach ' +
      'the code of an object and not its data. Use another key.',
  },
  {
    isAt: (parts) => parts.length === 0,
    isReadable: true,
    messageOf: () =>
      'No operation writes, moves or copies the whole document. Name a part of it, such as ' +
      '"/pages/customer".',
  },
  {
    isAt: (parts) => isTopLevelKey(parts, '$schema'),
    isReadable: true,
    messageOf: () =>
      'No operation writes, moves or copies "/$schema", because an editor loads the address in ' +
      'it. Leave out this operation.',
  },
  {
    isAt: (parts) => isTopLevelKey(parts, 'formatVersion'),
    isReadable: true,
    messageOf: () =>
      'No operation writes, moves or copies "/formatVersion", because it says how to read the ' +
      'document. Leave out this operation.',
  },
  {
    isAt: isBelowBody,
    isReadable: true,
    messageOf: ([collection, id]) =>
      'No operation with a path writes, moves or copies a part of a "body", because a wrong ' +
      'position names another widget. Use "upsertWidget", "removeWidget" or "setProps" with the ' +
      `name of the widget, or the whole "body" of the ` +
      `${collection === 'pages' ? 'page' : 'dialog'} ${quoteText(id)}.`,
  },
];

/**
 * Says why an operation cannot use a path.
 *
 * @param parts - The parts of `path` or of `from`.
 * @param use - `read` for a `test`, and `write` for each other operation, also for `from`.
 * @returns The message, or `undefined` for a path that the operation can use.
 */
export function refusalOfPath(parts: readonly string[], use: UseOfPath): string | undefined {
  const place = UNWRITABLE_PLACES.find(({ isAt }) => isAt(parts));
  if (place === undefined || (use === 'read' && place.isReadable)) {
    return undefined;
  }
  return place.messageOf(parts);
}
