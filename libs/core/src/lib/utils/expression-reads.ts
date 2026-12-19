import { type AST } from 'subscript/justin';
import { isLiteral, listItems } from './expression-ast.js';

/**
 * Lists the names that an expression reads from its scope, such as `$form` or `$sources`.
 *
 * A property name, a plain key of an object literal and a parameter of an arrow function inside
 * its function are no reads. Every other name is a read, also a name that is no value of the
 * scope, because the expression engine looks for every name in the scope.
 *
 * The list can hold a name that the evaluation does not read, and it never misses one. The
 * expression engine binds only a plain parameter name and a rest parameter that is the last
 * parameter. So the names of any other parameter count as reads.
 *
 * @param tree - The syntax tree that the parser gives for the expression.
 * @returns The names, each one time, in the order of their first read.
 *
 * @example
 * ```ts
 * readsOfExpression(parse('$form.items.filter(item => item.id === $meta.id)'));
 * // ['$form', '$meta']
 * ```
 */
export function readsOfExpression(tree: unknown): string[] {
  const names = new Set<string>();
  collectReads(tree as AST, NO_PARAMETERS, names);
  return [...names];
}

const NO_PARAMETERS: ReadonlySet<string> = new Set();

/**
 * @param parameters - The names that the arrow functions around the node bind.
 * @param names - The reads that were found. The function adds to it.
 */
function collectReads(
  node: AST | null | undefined,
  parameters: ReadonlySet<string>,
  names: Set<string>,
): void {
  if (typeof node === 'string') {
    // The parser gives an empty text for an expression with no content.
    if (node !== '' && !parameters.has(node)) {
      names.add(node);
    }
    return;
  }
  if (!Array.isArray(node) || isLiteral(node)) {
    return;
  }
  const [operator, ...operands] = node as [string, ...AST[]];
  if (operator === '.' || operator === '?.') {
    // The second operand is the property name.
    collectReads(operands[0], parameters, names);
    return;
  }
  if (operator === '=>') {
    collectReadsOfArrowFunction(operands[0], operands[1], parameters, names);
    return;
  }
  if (operator === '{}') {
    collectReadsOfObjectLiteral(operands[0], parameters, names);
    return;
  }
  for (const operand of operands) {
    collectReads(operand, parameters, names);
  }
}

function collectReadsOfArrowFunction(
  parameterList: AST,
  body: AST,
  parameters: ReadonlySet<string>,
  names: Set<string>,
): void {
  const isGroup =
    Array.isArray(parameterList) && parameterList[0] === '()' && parameterList.length === 2;
  const list = isGroup ? listItems(parameterList[1]) : [parameterList];
  const boundInBody = new Set(parameters);
  list.forEach((parameter, position) => {
    const boundName = nameThatParameterBinds(parameter, position === list.length - 1);
    if (boundName !== undefined) {
      boundInBody.add(boundName);
    } else {
      // The engine binds no name for this parameter, so the body reads its names from the scope.
      collectReads(parameter, parameters, names);
    }
  });
  collectReads(body, boundInBody, names);
}

/**
 * @param isLast - True for the last parameter of the function.
 * @returns The name that the expression engine binds for the parameter: a plain name, or the
 *   name of a rest parameter that is the last one. `undefined` for every other parameter.
 */
function nameThatParameterBinds(parameter: AST | null, isLast: boolean): string | undefined {
  if (typeof parameter === 'string') {
    return parameter;
  }
  const isRest = Array.isArray(parameter) && parameter[0] === '...';
  if (isLast && isRest && typeof parameter[1] === 'string') {
    return parameter[1];
  }
  return undefined;
}

function collectReadsOfObjectLiteral(
  body: AST | null | undefined,
  parameters: ReadonlySet<string>,
  names: Set<string>,
): void {
  for (const entry of listItems(body)) {
    if (Array.isArray(entry) && entry[0] === ':') {
      const key = entry[1] as AST;
      // Only a computed key, `{ [name]: value }`, reads a name.
      if (Array.isArray(key) && key[0] === '[]') {
        collectReads(key[1] as AST, parameters, names);
      }
      collectReads(entry[2] as AST, parameters, names);
    } else {
      // The short form `{ name }` and the spread `{ ...name }` read the name.
      collectReads(entry, parameters, names);
    }
  }
}
