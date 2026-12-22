import { type AST, err, parse } from 'subscript/justin';
import { normalizeArrayIndexes } from './normalize-array-indexes.js';

const QUESTION_MARK = '?'.charCodeAt(0);
// The precedence of `a ? b : c` and of `??=` in subscript. `??` and `?.` have a higher one.
const LOWEST_PRECEDENCE_AT_A_QUESTION_MARK = 20;

// When no operator can read a `?`, such as one with no `:`, subscript reads the text after it again
// for each operator around it. So the time doubles with each `?` of `a=b?a=b?a=b?`. No operator
// around it can read the `?` either, so the parser can stop with its error at the first try.
const parseStep = parse.step;
parse.step = (left, precedence, character, parseRight) => {
  const node = parseStep(left, precedence, character, parseRight);
  const triedEveryOperator = precedence < LOWEST_PRECEDENCE_AT_A_QUESTION_MARK;
  if (!node && left && character === QUESTION_MARK && triedEveryOperator) {
    err();
  }
  return node;
};

/**
 * Parses a reactive expression. Every module of core parses an expression with this function, so
 * that a text that does not parse has an error in a time that is linear in its length.
 *
 * @param expression - The expression, without `{{ }}`. A dot index such as `$form.items.0` is a
 *   bracket index in the tree.
 * @returns The syntax tree.
 * @throws The `SyntaxError` of the parser when the expression does not parse.
 * @example
 * parseExpression('$form.age >= 18'); // ['>=', ['.', '$form', 'age'], [undefined, 18]]
 * parseExpression('$form.age ? 1'); // SyntaxError: Unexpected token at 1:11
 */
export function parseExpression(expression: string): AST {
  return parse(normalizeArrayIndexes(expression));
}
