import type { ExpressionNode } from '@golemui/core/expression-internals';

/** A place of a node that can hold a node. The parser leaves it empty for a missing operand. */
type Slot = ExpressionNode | null | undefined;

/** A node with its operator at index 0. */
type OperatorNode = [string, ...Slot[]];

/** One read of a name of the scope, with the keys that the expression writes out after it. */
export type ExpressionRead = {
  /** The name, such as `$app`. */
  name: string;
  /**
   * The keys after the name, up to the first key that the expression computes: `['user', 'name']`
   * for `$app.user.name` and for `$app['user']?.name`, and `['rows']` for `$app.rows[$index].id`.
   * The key of `[0]` is the number 0.
   */
  keys: readonly (string | number)[];
  /**
   * The args of the call, when the expression calls the value of the last key, or the name itself
   * for a read with no key. `undefined` for a read that is not called, and for a read with a
   * computed key.
   */
  callArgs: readonly Slot[] | undefined;
};

/** What one walk of a syntax tree gives. */
export type ExpressionFacts = {
  /** The reads in the order of the text. One name can have many reads. */
  reads: ExpressionRead[];
  /**
   * The words for the first form that the check of a form accepts and its compiler refuses, or
   * `undefined` for a tree with no such form.
   */
  compileFault: string | undefined;
  /**
   * The first sign with nothing after it, as in `$form.name;` and in `$form.vip ? 'VIP' :`. The
   * empty part gives `undefined`.
   */
  signWithNoPart: ';' | ':' | undefined;
};

const NO_PARAMETERS: ReadonlySet<string> = new Set();
const ARITHMETIC_OPERATORS: ReadonlySet<string> = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '**',
  '~',
  '&',
  '|',
  '^',
  '<<',
  '>>',
  '>>>',
  'typeof',
  'void',
]);
/** The operators whose result is one of their two last operands. */
const CHOICE_OPERATORS: ReadonlySet<string> = new Set(['?', '||', '??', '&&']);
const SEQUENCE_OPERATORS: ReadonlySet<string> = new Set([',', ';']);
const TEMPLATE_LITERAL = '`';
/** The parser gives this name for the value `undefined` before a `:`, as in `a ? undefined : 1`. */
const UNDEFINED_NAME = 'undefined';

/** Says if an operator has no operand at this place, such as after the `;` of `$form.name;`. */
function isEmptySlot(slot: Slot): slot is null | undefined {
  return slot === null || slot === undefined;
}

/**
 * The parser gives `[]` for `undefined`, and an array of two items with no first item for a
 * value.
 */
function isLiteral(node: readonly unknown[]): boolean {
  return node.length === 0 || (node.length === 2 && node[0] === undefined);
}

function isOperatorNode(node: Slot): node is OperatorNode {
  return Array.isArray(node) && !isLiteral(node);
}

function isGroup(node: Slot): node is OperatorNode {
  // A call is a `()` node too, with its args as the third item.
  return isOperatorNode(node) && node[0] === '()' && node.length === 2;
}

function withoutGroups(node: Slot): Slot {
  let current = node;
  while (isGroup(current)) {
    current = current[1];
  }
  return current;
}

/** Gives the items of call args, of a list or of an object. An item is empty between two commas. */
function listItems(list: Slot): readonly Slot[] {
  if (isEmptySlot(list)) {
    return [];
  }
  return isOperatorNode(list) && list[0] === ',' ? list.slice(1) : [list];
}

function isMemberRead(node: Slot): node is OperatorNode {
  if (!isOperatorNode(node)) {
    return false;
  }
  const [operator] = node;
  // A list such as `[1, 2]` is a `[]` node too, with two items.
  const isIndexRead = (operator === '[]' || operator === '?.[]') && node.length === 3;
  return operator === '.' || operator === '?.' || isIndexRead;
}

function isCall(node: OperatorNode): boolean {
  return (node[0] === '()' && node.length === 3) || node[0] === '?.()';
}

/** The key of an index read that is a written text or number, such as `['name']` or `[0]`. */
function writtenKeyOf(key: Slot): string | number | undefined {
  if (!Array.isArray(key) || key.length !== 2 || key[0] !== undefined) {
    return undefined;
  }
  const value: unknown = key[1];
  return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

/**
 * Gives the name that the expression engine binds for a parameter of an arrow function: a plain
 * name, or the name of a rest parameter that is the last parameter.
 */
function nameThatParameterBinds(parameter: Slot, isLast: boolean): string | undefined {
  if (typeof parameter === 'string') {
    return parameter;
  }
  const isRest = isOperatorNode(parameter) && parameter[0] === '...';
  if (isLast && isRest && typeof parameter[1] === 'string') {
    return parameter[1];
  }
  return undefined;
}

function compileFaultOf(node: OperatorNode): string | undefined {
  const [operator] = node;
  if (isGroup(node) && isEmptySlot(node[1])) {
    return 'it has parentheses with nothing between them';
  }
  if (operator === '()' && node.length === 3) {
    const args = node[2];
    if (isOperatorNode(args) && args[0] === ',' && args.slice(1).some(isEmptySlot)) {
      return 'a call has an empty place between two commas';
    }
  }
  if (operator === '[]' && node.length === 3 && isEmptySlot(node[2])) {
    return 'a read with brackets has no key';
  }
  return undefined;
}

/** Gives the node inside any number of groups, and notes an empty group. */
function insideGroups(node: Slot, facts: ExpressionFacts): Slot {
  let current = node;
  while (isGroup(current)) {
    facts.compileFault ??= compileFaultOf(current);
    current = current[1];
  }
  return current;
}

/**
 * Reads a chain of member reads, such as `$app.user['name']`, from its last key to its start.
 * A chain that starts at a name of the scope gives one read. A parameter of an arrow function
 * is no name of the scope.
 */
function readChain(
  chain: Slot,
  callArgs: readonly Slot[] | undefined,
  parameters: ReadonlySet<string>,
  facts: ExpressionFacts,
): void {
  // The keys from the last one to the first one. `undefined` stands for a computed key.
  const keysFromEnd: (string | number | undefined)[] = [];
  const computedKeys: Slot[] = [];
  let current = insideGroups(chain, facts);
  while (isMemberRead(current)) {
    const [operator, object, key] = current;
    if (operator === '.' || operator === '?.') {
      keysFromEnd.push(typeof key === 'string' ? key : undefined);
    } else {
      const writtenKey = writtenKeyOf(key);
      keysFromEnd.push(writtenKey);
      if (writtenKey === undefined) {
        computedKeys.push(key);
      }
      facts.compileFault ??= compileFaultOf(current);
    }
    current = insideGroups(object, facts);
  }
  if (typeof current !== 'string') {
    readNode(current, parameters, facts);
  } else if (current !== '' && current !== UNDEFINED_NAME && !parameters.has(current)) {
    const keysFromStart = keysFromEnd.reverse();
    const computedIndex = keysFromStart.indexOf(undefined);
    const hasComputedKey = computedIndex !== -1;
    const keys = (hasComputedKey ? keysFromStart.slice(0, computedIndex) : keysFromStart) as (
      | string
      | number
    )[];
    facts.reads.push({ name: current, keys, callArgs: hasComputedKey ? undefined : callArgs });
  }
  // The reads of the keys stand after the read of the chain, in the order of the text.
  for (const key of computedKeys.reverse()) {
    readNode(key, parameters, facts);
  }
}

function readArrowFunction(
  node: OperatorNode,
  parameters: ReadonlySet<string>,
  facts: ExpressionFacts,
): void {
  const [, parameterList, body] = node;
  // The empty parameter list `()` is no empty group.
  const list = isGroup(parameterList) ? listItems(parameterList[1]) : [parameterList];
  const boundInBody = new Set(parameters);
  list.forEach((parameter, position) => {
    const boundName = nameThatParameterBinds(parameter, position === list.length - 1);
    if (boundName !== undefined) {
      boundInBody.add(boundName);
    } else {
      // The engine binds no name for this parameter, so the body reads its names from the scope.
      readNode(parameter, parameters, facts);
    }
  });
  readNode(body, boundInBody, facts);
}

function readObject(
  node: OperatorNode,
  parameters: ReadonlySet<string>,
  facts: ExpressionFacts,
): void {
  for (const entry of listItems(node[1])) {
    if (isOperatorNode(entry) && entry[0] === ':') {
      const [, key, value] = entry;
      // Only a computed key, `{ [name]: value }`, reads a name.
      if (isOperatorNode(key) && key[0] === '[]') {
        readNode(key[1], parameters, facts);
      }
      readNode(value, parameters, facts);
    } else {
      // The short form `{ name }` and the spread `{ ...name }` read the name.
      readNode(entry, parameters, facts);
    }
  }
}

/** The check of a form limits the depth of a tree, so the depth of these calls has a limit. */
function readNode(node: Slot, parameters: ReadonlySet<string>, facts: ExpressionFacts): void {
  if (typeof node === 'string' || isMemberRead(node)) {
    readChain(node, undefined, parameters, facts);
    return;
  }
  if (!isOperatorNode(node)) {
    return;
  }
  facts.compileFault ??= compileFaultOf(node);
  const [operator, ...operands]: OperatorNode = node;
  if (isCall(node)) {
    const args = listItems(operands[1]);
    const callee = insideGroups(operands[0], facts);
    if (typeof callee === 'string' || isMemberRead(callee)) {
      readChain(callee, args, parameters, facts);
    } else {
      readNode(callee, parameters, facts);
    }
    for (const arg of args) {
      readNode(arg, parameters, facts);
    }
    return;
  }
  if (operator === '=>') {
    readArrowFunction(node, parameters, facts);
    return;
  }
  if (operator === '{}') {
    readObject(node, parameters, facts);
    return;
  }
  if ((operator === ';' || operator === '?') && isEmptySlot(operands[operands.length - 1])) {
    facts.signWithNoPart ??= operator === ';' ? ';' : ':';
  }
  for (const operand of operands) {
    readNode(operand, parameters, facts);
  }
}

/**
 * Reads the syntax tree of an expression one time: the names that the expression reads from its
 * scope, each with the keys after it, a form that the compiler of a form refuses, and a `;` or a
 * `:` with nothing after it.
 *
 * A property name, a plain key of an object, `undefined` and a parameter of an arrow function
 * inside its function are no reads. A parameter that the expression engine does not bind, such as
 * `({ a }) => a`, counts as a read of its names.
 *
 * @param tree - The tree that the strict check of a form accepted. That check limits its depth.
 * @returns The reads in the order of the text, and the two faults.
 * @example
 * factsOfExpression(treeOf("$app.user['name'] + $fn.sumOf($form.lines, 1)")).reads;
 * // $app with the keys user and name, $fn with the key sumOf and two args, $form with lines.
 */
export function factsOfExpression(tree: ExpressionNode): ExpressionFacts {
  const facts: ExpressionFacts = {
    reads: [],
    compileFault: undefined,
    signWithNoPart: undefined,
  };
  readNode(tree, NO_PARAMETERS, facts);
  return facts;
}

/**
 * Says if an expression can never give `true` or `false`, from the form of its top node.
 *
 * It is so for a written text, number or `null`, for `undefined`, a list, an object, an arrow
 * function and a template text, for an empty place, for arithmetic and `typeof`, and for
 * `a ? b : c`, `a || b`, `a ?? b`, `a && b`, `a, b` and `a; b` when each operand that can be the
 * result is of that kind. A read, a call, a comparison, `!a`, `true` and `false` can give a
 * boolean.
 *
 * @param tree - The tree of the expression.
 * @returns `true` when no evaluation gives a boolean.
 * @example
 * neverGivesBoolean(treeOf("$form.type ? 'a' : 'b'")); // true
 * neverGivesBoolean(treeOf("$form.type === 'a'")); // false
 */
export function neverGivesBoolean(tree: Slot): boolean {
  const node = withoutGroups(tree);
  // An operand that is missing gives `undefined`, as after the `:` of `$form.a ? 'x' :`.
  if (isEmptySlot(node)) {
    return true;
  }
  if (!Array.isArray(node)) {
    return node === UNDEFINED_NAME;
  }
  if (isLiteral(node)) {
    return typeof node[1] !== 'boolean';
  }
  const [operator, ...operands] = node as OperatorNode;
  if (SEQUENCE_OPERATORS.has(operator)) {
    return neverGivesBoolean(operands[operands.length - 1]);
  }
  if (CHOICE_OPERATORS.has(operator)) {
    const results = operator === '?' ? operands.slice(1) : operands;
    return results.length === 2 && results.every((result) => neverGivesBoolean(result));
  }
  const isListOrObject = (operator === '[]' && node.length === 2) || operator === '{}';
  return (
    isListOrObject ||
    operator === '=>' ||
    operator === TEMPLATE_LITERAL ||
    ARITHMETIC_OPERATORS.has(operator)
  );
}

/** A value that an expression writes out, or nothing for a value that it computes. */
export type WrittenValue = { value: unknown } | undefined;

function writtenEntriesOf(body: Slot): WrittenValue {
  const object: { [key: string]: unknown } = {};
  for (const entry of listItems(body)) {
    if (!isOperatorNode(entry) || entry[0] !== ':') {
      return undefined;
    }
    const [, key, valueNode] = entry;
    const name = typeof key === 'string' ? key : writtenKeyOf(key);
    const written = writtenValueOf(valueNode);
    if (name === undefined || name === '__proto__' || written === undefined) {
      return undefined;
    }
    object[String(name)] = written.value;
  }
  return { value: object };
}

/**
 * Gives the JSON value that a node writes out: a text, a number, `true`, `false`, `null`, or a
 * list or an object of such values.
 *
 * @param slot - A node, such as one arg of a call.
 * @returns The value in an object, or `undefined` for a node that reads or computes a value, and
 * for a value that JSON cannot hold, such as `undefined` or `NaN`.
 * @example
 * writtenValueOf(treeOf("{ id: 1, tags: ['a'] }")); // { value: { id: 1, tags: ['a'] } }
 * writtenValueOf(treeOf('$form.id')); // undefined
 */
export function writtenValueOf(slot: Slot): WrittenValue {
  const node = withoutGroups(slot);
  if (!Array.isArray(node)) {
    return undefined;
  }
  if (isLiteral(node)) {
    const value: unknown = node[1];
    const isJson =
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value));
    return node.length === 2 && isJson ? { value } : undefined;
  }
  const [operator, ...operands] = node as OperatorNode;
  if (operator === '-' && operands.length === 1) {
    const written = writtenValueOf(operands[0]);
    const isNumber = written !== undefined && typeof written.value === 'number';
    return isNumber ? { value: -(written.value as number) } : undefined;
  }
  if (operator === '[]' && node.length === 2) {
    const items: unknown[] = [];
    for (const item of listItems(operands[0])) {
      const written = writtenValueOf(item);
      if (written === undefined) {
        return undefined;
      }
      items.push(written.value);
    }
    return { value: items };
  }
  return operator === '{}' ? writtenEntriesOf(operands[0]) : undefined;
}
