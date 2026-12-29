import { parseAndCheckExpression } from '@golemui/core/expression-internals';
import { factsOfExpression } from '../../validate/expression-tree.js';
import { templatePartsOf } from '../../validate/template-parts.js';

/**
 * The first keys that expressions read below one name, such as `filter` for `$app.filter.city`.
 * `every` stands for a read whose key only the running app knows, such as `$app[$form.key]`.
 */
export type KeysRead = ReadonlySet<string> | 'every';

/**
 * Finds what the expressions in a value read below a name. The search looks at each text of the
 * value, because an expression can stand between `{{ }}`, in a condition with no braces and in a
 * param of a translation. A text that is no expression but looks like one can give one key too
 * many, and never one too few.
 *
 * @param value - A part of a document that the validator accepted.
 * @param name - The name with its `$`.
 * @returns The keys, or `every`.
 * @example
 * keysReadIn({ when: "$app.filter === 'open'", args: { id: '{{ $app.user.id }}' } }, '$app');
 * // A set with filter and user.
 */
export function keysReadIn(value: unknown, name: string): KeysRead {
  const keys = new Set<string>();
  let isEvery = false;

  /** Gives `false` for a text that is no expression. */
  function readExpression(text: string): boolean {
    const { tree, failure } = parseAndCheckExpression(text, 'strict');
    if (tree === undefined || failure !== undefined) {
      return false;
    }
    for (const read of factsOfExpression(tree).reads) {
      if (read.name === name && read.keys.length === 0) {
        isEvery = true;
      } else if (read.name === name) {
        keys.add(String(read.keys[0]));
      }
    }
    return true;
  }

  function visit(part: unknown): void {
    if (typeof part === 'string') {
      if (!part.includes(name)) {
        return;
      }
      // A condition can have a `{{` in one of its own texts, so the complete text is read too.
      readExpression(part);
      for (const { expression } of templatePartsOf(part)) {
        if (expression?.includes(name) === true && !readExpression(expression)) {
          isEvery = true;
        }
      }
    } else if (typeof part === 'object' && part !== null) {
      Object.values(part).forEach(visit);
    }
  }

  visit(value);
  return isEvery ? 'every' : keys;
}

/**
 * Says if `keysReadIn` found a read.
 *
 * @param keys - The result of `keysReadIn`.
 * @returns `false` when no expression reads the name.
 */
export function isRead(keys: KeysRead): boolean {
  return keys === 'every' || keys.size > 0;
}
