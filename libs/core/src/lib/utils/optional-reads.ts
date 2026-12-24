import { isLiteral } from './expression-ast.js';

/** The syntax tree of `[]`. */
const EMPTY_LIST = ['[]', null];

/**
 * Changes each member read of a syntax tree to an optional read: `a.b` to `a?.b`, and `a[b]` to
 * `a?.[b]`. A read through a missing value (`null` or `undefined`) then gives `undefined`, and a
 * method call on a missing value does too. A spread of a missing value adds nothing. A call of a
 * value that is no function still throws.
 *
 * The tree must be the one that the expression check accepted. So the check, its limits and its
 * messages are those of the text as written.
 *
 * @param node - The syntax tree of `subscript/justin`, or a part of it.
 * @returns A new tree. The nodes of `node` do not change.
 *
 * @example
 * ```ts
 * withOptionalReads(parseExpression('$form.user.name'));
 * // the tree of $form?.user?.name
 * ```
 */
export function withOptionalReads(node: unknown): unknown {
  if (!Array.isArray(node) || isLiteral(node)) {
    return node;
  }
  const [operator, ...operands] = node as unknown[];
  if (operator === '=>') {
    // The parameters are names. A rest parameter is written as a spread, and it reads nothing.
    const [parameters, body] = operands;
    return [operator, parameters, withOptionalReads(body)];
  }
  const changed = operands.map(withOptionalReads);
  if (operator === '.') {
    return ['?.', ...changed];
  }
  // With one operand, `[]` is a list literal or the computed key of an object literal. An empty
  // index, `a[]`, stays as it is, because only the plain read reports it.
  if (operator === '[]' && changed.length === 2 && changed[1] != null) {
    return ['?.[]', ...changed];
  }
  if (operator === '...') {
    return [operator, ['??', ...changed, EMPTY_LIST]];
  }
  return [operator, ...changed];
}
