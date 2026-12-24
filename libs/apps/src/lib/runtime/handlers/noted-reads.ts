import { isPlainObject } from '../../decode/describe-value.js';
import { FORBIDDEN_NAMES } from '../../decode/forbidden-names.js';
import type { JsonObject } from '../../format/json-value.js';
import type { SentPaths } from '../surface/surface.js';

/** A copy of the data of a form that notes which values were read. */
export type NotedReads = {
  /** Each key gives the value of the data, and notes that it was read. */
  readonly data: JsonObject;
  /** Notes that a value goes to the host. A list of the data in it is sent with all its rows. */
  noteSent(value: object): void;
  /** What was read and sent until now. */
  sent(): SentPaths;
};

/** A key that a path cannot name. No input has it. */
function isInNoPath(key: string): boolean {
  return key.includes('.') || FORBIDDEN_NAMES.includes(key);
}

/** These methods of a list only decide something, so what they read is not sent. */
const DECIDING_METHODS = [
  'every',
  'findIndex',
  'findLastIndex',
  'includes',
  'indexOf',
  'lastIndexOf',
  'some',
] as const;

function childPath(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

function hasKeys(value: unknown): value is { readonly [key: string]: unknown } {
  return (Array.isArray(value) || isPlainObject(value)) && Object.keys(value).length > 0;
}

/**
 * Notes the values of a form that the args of a request read, because only a sent value is saved.
 * An expression can rename a value or give it to a function, so the args do not say it themselves.
 * The condition of a `filter` or a `find` reads values that nobody sends, so it notes nothing.
 *
 * @param data - The data of the event.
 * @param rowPath - The place of the row of the event. When its list has no other row, an expression
 * that reads this row does not say that the request sent the list.
 * @returns The copy for the expressions, and what they read until now.
 * @example
 * const reads = noteReads({ name: 'Ada', notes: 'long' });
 * reads.data['name'];
 * reads.sent(); // { values: ['name'], lists: [] }
 */
export function noteReads(data: JsonObject, rowPath = ''): NotedReads {
  const known = new Set<string>();
  const pathOfCopy = new WeakMap<object, string>();
  let isDeciding = false;

  function decide<Result>(work: () => Result): Result {
    const wasDeciding = isDeciding;
    isDeciding = true;
    try {
      return work();
    } finally {
      isDeciding = wasDeciding;
    }
  }

  /** The class of the lists. The result of a `map` or a `slice` is such a list too. */
  class NotedList extends Array<unknown> {}

  function addMethod(name: string, method: (this: NotedList, ...args: never[]) => unknown): void {
    Object.defineProperty(NotedList.prototype, name, { value: method });
  }

  for (const name of DECIDING_METHODS) {
    addMethod(name, function (...args) {
      const method = Reflect.get(Array.prototype, name) as (...values: unknown[]) => unknown;
      return decide(() => Reflect.apply(method, this, args));
    });
  }
  // The item of the result is read again, so it counts when it is no object.
  addMethod('filter', function (isKept: (...args: unknown[]) => unknown, thisValue: unknown) {
    const indexes = decide(() =>
      [...this.keys()].filter((index) => isKept.call(thisValue, this[index], index, this)),
    );
    return NotedList.from(indexes, (index) => this[index]);
  });
  addMethod('find', function (...args) {
    return this[Reflect.apply(this.findIndex, this, args) as number];
  });
  addMethod('findLast', function (...args) {
    return this[Reflect.apply(Reflect.get(this, 'findLastIndex'), this, args) as number];
  });

  function noted(value: unknown, path: string): unknown {
    if (!hasKeys(value)) {
      if (!isDeciding) {
        known.add(path);
      }
      return value;
    }
    const copy: object = Array.isArray(value) ? new NotedList() : {};
    pathOfCopy.set(copy, path);
    for (const [key, child] of Object.entries(value)) {
      let childCopy: unknown;
      Object.defineProperty(copy, key, {
        enumerable: true,
        configurable: true,
        get() {
          if (hasKeys(childCopy)) {
            return childCopy;
          }
          childCopy = noted(child, childPath(path, key));
          return childCopy;
        },
        // A function of the host can sort the list that it got.
        set(newValue: unknown) {
          Object.defineProperty(copy, key, { value: newValue, writable: true });
        },
      });
    }
    return copy;
  }

  function isOnlyRowOfEvent(list: readonly unknown[], path: string): boolean {
    return list.length === 1 && `${rowPath}.`.startsWith(`${path}.0.`);
  }

  function sent(): SentPaths {
    const lists: string[] = [];

    function valuesBelow(value: unknown, path: string): readonly string[] {
      if (known.has(path)) {
        return [path];
      }
      if (!hasKeys(value)) {
        return [];
      }
      const children = Object.entries(value).filter(([key]) => !isInNoPath(key));
      const values = children.map(([key, child]) => valuesBelow(child, childPath(path, key)));
      if (Array.isArray(value)) {
        const isEachRowRead = values.every((paths) => paths.length > 0);
        if (!isEachRowRead || isOnlyRowOfEvent(value, path)) {
          return values.flat();
        }
        lists.push(path);
      }
      const isComplete =
        children.length > 0 &&
        children.every(([key], index) => values[index][0] === childPath(path, key));
      return isComplete ? [path] : values.flat();
    }

    return { values: valuesBelow(data, ''), lists };
  }

  return {
    data: noted(data, '') as JsonObject,
    noteSent(value) {
      const path = pathOfCopy.get(value);
      if (path !== undefined) {
        known.add(path);
      }
    },
    sent,
  };
}
