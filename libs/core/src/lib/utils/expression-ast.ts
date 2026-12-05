import { type AST } from 'subscript/justin';

/**
 * Returns the node inside any number of groups. `(a)` parses to `['()', a]`. A call is also
 * `'()'`, but it has a third element, its argument list.
 *
 * @param node - A node of the syntax tree, or an empty slot.
 * @returns The first node that is not a group.
 */
export function withoutGroups(node: AST | null | undefined): AST | null | undefined {
  let current = node;
  while (Array.isArray(current) && current[0] === '()' && current.length === 2) {
    current = current[1];
  }
  return current;
}

/**
 * Tells whether a node of the syntax tree is a literal: `[undefined, value]`, or `[]` for the
 * literal `undefined`.
 *
 * @param node - A node that is an array.
 * @returns True for a literal.
 */
export function isLiteral(node: unknown[]): boolean {
  return node.length === 0 || (node.length === 2 && node[0] === undefined);
}

/**
 * Returns the items of a comma list, such as call arguments, array items or object entries: one
 * item, or the operands of a `,` node. An empty slot gives no item.
 *
 * @param list - The list node.
 * @returns The items. An item is `null` for an empty slot between two commas.
 */
export function listItems(list: AST | null | undefined): (AST | null)[] {
  if (list === null || list === undefined) {
    return [];
  }
  if (Array.isArray(list) && list[0] === ',') {
    return list.slice(1) as (AST | null)[];
  }
  return [list];
}
