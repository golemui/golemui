import { errorMessage } from '../errors.js';
import { SCOPE_ROOTS } from './check-expression.js';

// The names that an expression can write without quotes, in ASCII only.
const PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const NOT_A_LIST_OF_NAMES = 'metaScopeRoots must be an array of names, for example ["route"].';

const CANNOT_BE_READ = 'metaScopeRoots cannot be read';

/** What a form reads from its config key `metaScopeRoots`. */
export type MetaScopeRootsReading = {
  /** The names of a valid list, each one time, in the order of the list. Empty otherwise. */
  names: readonly string[];
  /** The message of the first problem of the list. `undefined` for a valid list. */
  issue: string | undefined;
};

/**
 * Reads the `metaScopeRoots` key of a form config. The items are read one time each, from the
 * first to the last, and the first problem stops the read. So the names are the names that the
 * check accepted, also when a read of the same item could give another value later.
 *
 * The function never throws. A read of the list that throws is a problem of the list, with the
 * text of the error in its message.
 *
 * @param metaScopeRoots - The value of the key. A host written in JavaScript can pass any value.
 * @returns The names and the issue. `undefined` and `null` give no name and no issue.
 *
 * @example
 * ```ts
 * readMetaScopeRoots(['user', 'route', 'user']); // { names: ['user', 'route'], issue: undefined }
 * readMetaScopeRoots(['form']).issue; // 'metaScopeRoots has the name "form", but $form is ...'
 * ```
 */
export function readMetaScopeRoots(metaScopeRoots: unknown): MetaScopeRootsReading {
  try {
    return readListOfNames(metaScopeRoots);
  } catch (error) {
    // A host can pass a list whose read throws: a getter of an item, or a `Proxy` that is revoked.
    return { names: [], issue: unreadableListIssue(error) };
  }
}

/**
 * @param error - What a read of the list threw.
 * @returns The message for a list that cannot be read, with the text of the error.
 */
function unreadableListIssue(error: unknown): string {
  try {
    return `${CANNOT_BE_READ}: ${errorMessage(error)}`;
  } catch {
    // The thrown value has no text, for example an object without `toString`.
    return `${CANNOT_BE_READ}.`;
  }
}

function readListOfNames(metaScopeRoots: unknown): MetaScopeRootsReading {
  if (metaScopeRoots === undefined || metaScopeRoots === null) {
    return { names: [], issue: undefined };
  }
  if (!Array.isArray(metaScopeRoots)) {
    return { names: [], issue: NOT_A_LIST_OF_NAMES };
  }
  const items: readonly unknown[] = metaScopeRoots;
  // A repeated name has no effect, so it is kept one time.
  const names = new Set<string>();
  // A loop by index reads an empty place as `undefined`, and it does not call the iterator of a
  // list, which a host can replace.
  const count = items.length;
  for (let index = 0; index < count; index++) {
    const name = items[index];
    const issue = nameIssue(name);
    if (issue !== undefined) {
      return { names: [], issue };
    }
    names.add(name as string);
  }
  return { names: Array.from(names), issue: undefined };
}

/**
 * Checks the `metaScopeRoots` key of a form config. The items are read from the first to the
 * last, and the first problem gives the message.
 *
 * @param metaScopeRoots - The value of the key. A host written in JavaScript can pass any value.
 * @returns The message of the first problem. `undefined` for a valid list, for `undefined` and for
 *   `null`. A valid list is an array of plain names, and no name is a scope value of core such as
 *   `form`. An empty list and a repeated name are valid. A list whose read throws gives a message
 *   with the text of the error.
 *
 * @example
 * ```ts
 * metaScopeRootsIssue(['route']); // undefined
 * metaScopeRootsIssue(['$route']); // 'metaScopeRoots has the name "$route", which is not a plain name. ...'
 * ```
 */
export function metaScopeRootsIssue(metaScopeRoots: unknown): string | undefined {
  return readMetaScopeRoots(metaScopeRoots).issue;
}

function nameIssue(name: unknown): string | undefined {
  if (typeof name !== 'string') {
    return NOT_A_LIST_OF_NAMES;
  }
  if (!PLAIN_NAME.test(name)) {
    return `metaScopeRoots has the name "${name}", which is not a plain name. A name has only the letters a to z and A to Z, digits and "_", and it does not start with a digit. Write "route" for the scope value $route.`;
  }
  if (SCOPE_ROOTS.has(`$${name}`)) {
    return `metaScopeRoots has the name "${name}", but $${name} is already a scope value of the form. Choose another name.`;
  }
  return undefined;
}
