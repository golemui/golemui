import { unsafeName } from 'subscript/eval/access.js';
import { type AST, compile, type Evaluator, type Operator, operators } from 'subscript/justin';
import {
  type ExpressionIssueCode,
  type ExpressionPolicy,
  ExpressionRejectedError,
  expressionWarning,
} from './check-expression';
import { isDevMode } from './dev-mode';
import { isLiteral, listItems, withoutGroups } from './expression-ast';

/**
 * The limits of one evaluation of an expression. The `strict` policy stops an evaluation that
 * passes a limit. The `warn` policy prints one warning in dev mode, and the evaluation runs on.
 *
 * The limits bound the work of the expression engine. They do not bound the time or the memory
 * of a host function (`$fn.<name>`, `$log`).
 */
export const EXPRESSION_RUN_LIMITS = {
  /**
   * Steps of one evaluation.
   *
   * - A call counts 1, and so does each call of an arrow function.
   * - A text or a list whose content is read counts 1 for each 1000 characters or items: the
   *   value that a method is called on, a text that an operator compares, a text that is a
   *   property key.
   * - A text that is converted to a number counts 1 for each 100 characters.
   * - A search in a list (`includes`, `indexOf`) counts 1 for each 200 items. A search of a text
   *   counts also the length of the text for each item, divided by 1000.
   * - A search of a text in a text (`includes`, `indexOf`) counts the product of the two lengths,
   *   divided by 2000.
   * - A list that is converted to a text (by `join`, by an operator, as a property key) counts 1
   *   for each item that is not a text. Any other object that is converted counts 1.
   * - A spread counts 1 for each key, item or character that it copies.
   */
  maxSteps: 1_000_000,
  /**
   * What one evaluation builds, as one total: the characters of each text that `+`, a template,
   * `join` or a method of a text gives (a chain of `+` counts only the text of the whole chain),
   * the items of each list that `map`, `filter`, `slice` or a list literal gives, and the keys of
   * each object literal.
   */
  maxBuiltSize: 10_000_000,
} as const;

/** The limits that {@link compileWithRunLimits} applies to each evaluation. */
export type ExpressionRunLimits = {
  readonly maxSteps: number;
  readonly maxBuiltSize: number;
};

// The characters of a text, or the items of a list, that one step reads.
const SIZE_PER_STEP = 1000;

// JavaScript needs about 10 times longer for a character when it converts a text to a number.
const CHARACTERS_PER_STEP_OF_A_NUMBER = 100;

// A search compares the value with each item, which takes about 5 times longer than a read.
const ITEMS_PER_STEP_OF_A_SEARCH = 200;

// The methods of a list that call a function for each item. They convert no argument.
const METHODS_WITH_A_CALLBACK = new Set(['map', 'filter', 'reduce', 'find', 'some', 'every']);

const METHODS_THAT_SEARCH_A_LIST = new Set(['includes', 'indexOf', 'lastIndexOf']);

// The methods of a list that build a new list. `at`, `find` and `reduce` return a value that
// exists already: an item of the list, or a value of the callback.
const METHODS_THAT_BUILD_A_LIST = new Set(['map', 'filter', 'slice']);

// Three operators that exist only while this module compiles. The parser never writes them. Each
// one evaluates its operand, counts the value and returns it.
const TEXT_OPERAND = 'run limits: operand converted to a text';
const NUMBER_OPERAND = 'run limits: operand converted to a number';
const SPREAD_OPERAND = 'run limits: spread operand';

type ExpressionRunConfig = {
  expression: string;
  policy: ExpressionPolicy;
  limits: ExpressionRunLimits;
  /** True after the one warning of the `warn` policy. */
  warned: boolean;
};

/** The count of one evaluation. */
type ExpressionRun = {
  config: ExpressionRunConfig;
  stepsLeft: number;
  builtSizeLeft: number;
  /** The error of the first limit that the evaluation reached with the `strict` policy. */
  failure: ExpressionRejectedError | undefined;
};

// The evaluation that runs now. Undefined between evaluations.
let currentRun: ExpressionRun | undefined;

/** A text, an array or a typed array: a value with a length and items. */
type List = ArrayLike<unknown>;

/** The text that JavaScript writes for a list, and the items that it converts to write it. */
type TextOfList = { length: number; conversions: number };

type OperatorLimit = (engineOperator: Operator, config: ExpressionRunConfig) => Operator;

/**
 * Compiles a syntax tree that the expression check accepted with the policy.
 *
 * @param ast - The syntax tree of `subscript/justin`.
 * @param expression - The expression as written, for the messages.
 * @param policy - `strict` compiles the run limits. `warn` compiles them only in dev mode,
 *   because it only prints a warning.
 * @returns The evaluator.
 */
export function compileAcceptedExpression(
  ast: unknown,
  expression: string,
  policy: ExpressionPolicy,
): Evaluator {
  if (policy !== 'strict' && !isDevMode()) {
    return compile(ast as AST);
  }
  return compileWithRunLimits(ast, expression, policy);
}

/**
 * Compiles a syntax tree into an evaluator that counts the work of each evaluation, see
 * {@link EXPRESSION_RUN_LIMITS}.
 *
 * It replaces operators of the expression engine only while this call compiles. An evaluator
 * that other code compiles with the engine does not change.
 *
 * @param ast - The syntax tree of `subscript/justin`, accepted by the expression check.
 * @param expression - The expression as written, for the messages.
 * @param policy - `strict` stops an evaluation at a limit. `warn` prints one warning for the
 *   compiled expression, and its evaluations run to the end.
 * @param limits - The limits of one evaluation.
 * @returns The evaluator. Each call is one evaluation with a count of its own.
 * @throws An error when the engine has no operator that this function replaces.
 *
 * @example
 * ```ts
 * const text = '$form.rows.map(row => row.id)';
 * const evaluate = compileWithRunLimits(parse(text), text, 'strict');
 * evaluate({ $form: { rows: [{ id: 1 }] } }); // [1]
 * // With 1000000 rows, the evaluator throws an ExpressionRejectedError:
 * // [EXPRESSION_TOO_MANY_STEPS] The evaluation used more than 1000000 steps. ...
 * ```
 */
export function compileWithRunLimits(
  ast: unknown,
  expression: string,
  policy: ExpressionPolicy,
  limits: ExpressionRunLimits = EXPRESSION_RUN_LIMITS,
): Evaluator {
  const config: ExpressionRunConfig = { expression, policy, limits, warned: false };
  const evaluate = compileWithLimitedOperators(ast as AST, config);
  return (scope?: unknown) => runWithLimits(config, evaluate, scope);
}

// -----------------------------------------------------------------------------
// The operators that count
// -----------------------------------------------------------------------------

const convertEachOperandToANumber: OperatorLimit =
  (engineOperator) =>
  (...operands: unknown[]) =>
    engineOperator(...operands.map(numberOperand));

const OPERATOR_LIMITS: Record<string, OperatorLimit> = {
  '()': (engineOperator) => limitCall(engineOperator, false),
  '?.()': (engineOperator) => limitCall(engineOperator, true),
  '=>': limitArrowFunction,
  '[]': limitListOrMemberRead,
  '?.[]': (engineOperator) => (object: unknown, key: unknown) =>
    engineOperator(object, textOperand(key)),
  '{}': limitObject,
  // A key that is not a plain name becomes a property key when the object is built.
  ':': (engineOperator) => (key: unknown, value: unknown) =>
    engineOperator(Array.isArray(key) ? textOperand(key) : key, value),
  '...': (engineOperator) => (operand: unknown) =>
    engineOperator(operand === null || operand === undefined ? operand : [SPREAD_OPERAND, operand]),
  '`': limitTemplate,
  '+': limitPlus,
  '===': () => limitComparison((left, right) => left === right, chargeStrictEquality),
  '!==': () => limitComparison((left, right) => left !== right, chargeStrictEquality),
  // `==` and `!=` are on purpose here: they are these operators of an expression.
  '==': () => limitComparison((left, right) => left == right, chargeLooseEquality),
  '!=': () => limitComparison((left, right) => left != right, chargeLooseEquality),
  // JavaScript compares the two values as they are. The casts are only for the type check.
  '<': () => limitComparison((left, right) => (left as number) < (right as number), chargeOrder),
  '>': () => limitComparison((left, right) => (left as number) > (right as number), chargeOrder),
  '<=': () => limitComparison((left, right) => (left as number) <= (right as number), chargeOrder),
  '>=': () => limitComparison((left, right) => (left as number) >= (right as number), chargeOrder),
  '-': convertEachOperandToANumber,
  '*': convertEachOperandToANumber,
  '/': convertEachOperandToANumber,
  '%': convertEachOperandToANumber,
  '**': convertEachOperandToANumber,
  '|': convertEachOperandToANumber,
  '&': convertEachOperandToANumber,
  '^': convertEachOperandToANumber,
  '<<': convertEachOperandToANumber,
  '>>': convertEachOperandToANumber,
  '>>>': convertEachOperandToANumber,
  '~': convertEachOperandToANumber,
  // `key in object` converts only the key.
  in: (engineOperator) => (key: unknown, object: unknown) =>
    engineOperator(textOperand(key), object),
};

const COUNTING_OPERATORS: Record<string, Operator> = {
  [TEXT_OPERAND]: (operand: unknown) => countValueOf(operand, chargeValueAsText),
  [NUMBER_OPERAND]: (operand: unknown) => countValueOf(operand, chargeValueAsNumber),
  [SPREAD_OPERAND]: (operand: unknown) => countValueOf(operand, chargeSpread),
};

/** The operators of the expression engine that {@link compileWithRunLimits} replaces. */
export const LIMITED_OPERATOR_NAMES: readonly string[] = Object.keys(OPERATOR_LIMITS);

function compileWithLimitedOperators(ast: AST, config: ExpressionRunConfig): Evaluator {
  const engineOperators = new Map<string, Operator | undefined>();
  try {
    for (const name of LIMITED_OPERATOR_NAMES) {
      const engineOperator = operators[name];
      if (engineOperator === undefined) {
        // Without this stop, the operator would compile with no count.
        throw new Error(
          `The expression engine has no operator "${name}", so the run limits cannot be compiled.`,
        );
      }
      engineOperators.set(name, engineOperator);
      operators[name] = OPERATOR_LIMITS[name](engineOperator, config);
    }
    for (const [name, countingOperator] of Object.entries(COUNTING_OPERATORS)) {
      engineOperators.set(name, operators[name]);
      operators[name] = countingOperator;
    }
    return compile(ast);
  } finally {
    for (const [name, engineOperator] of engineOperators) {
      if (engineOperator === undefined) {
        delete operators[name];
      } else {
        operators[name] = engineOperator;
      }
    }
  }
}

// A property key or a part of a template: JavaScript converts its value to a text.
function textOperand(node: unknown): unknown {
  return countedOperand(TEXT_OPERAND, node);
}

function numberOperand(node: unknown): unknown {
  return countedOperand(NUMBER_OPERAND, node);
}

// The node as an operand whose value is counted when the operator converts it. A literal that
// is shorter than one step stays as it is.
function countedOperand(countingOperator: string, node: unknown): unknown {
  if (node === null || node === undefined) {
    return node;
  }
  if (Array.isArray(node) && isLiteral(node)) {
    const value: unknown = node[1];
    if (typeof value !== 'string' || value.length < CHARACTERS_PER_STEP_OF_A_NUMBER) {
      return node;
    }
  }
  return [countingOperator, node];
}

function countValueOf(
  operand: unknown,
  charge: (run: ExpressionRun, value: unknown) => void,
): Evaluator {
  const valueOf = compile(operand as AST);
  return (scope) => {
    const value: unknown = valueOf(scope);
    const run = currentRun;
    if (run !== undefined) {
      charge(run, value);
    }
    return value;
  };
}

// -----------------------------------------------------------------------------
// Calls
// -----------------------------------------------------------------------------

function limitCall(engineOperator: Operator, isOptionalCall: boolean): Operator {
  return (callee: unknown, args: unknown) => {
    // `(a)` is a group, not a call.
    if (!isOptionalCall && args === undefined) {
      return engineOperator(callee, args);
    }
    // The engine takes a callee out of its group for a call, and not for an optional call.
    const member = isOptionalCall ? callee : withoutGroups(callee as AST);
    if (isMethodRead(member)) {
      return compileMethodCall(member, args, isOptionalCall);
    }
    const evaluate = engineOperator(callee, args);
    if (evaluate === undefined) {
      return evaluate;
    }
    return (scope) => {
      const run = currentRun;
      if (run !== undefined) {
        countSteps(run, 1);
      }
      return evaluate(scope);
    };
  };
}

// `a.name` or `a?.name`, with a name that the engine reads.
function isMethodRead(node: unknown): node is [string, AST, string] {
  return (
    Array.isArray(node) &&
    (node[0] === '.' || node[0] === '?.') &&
    typeof node[2] === 'string' &&
    !unsafeName(node[2])
  );
}

/**
 * Compiles `receiver.name(...)`, `receiver?.name(...)` and their optional calls `?.(...)` as the
 * engine does. The engine reads the receiver and calls the method in one step, and the count
 * needs the receiver and the arguments before the call.
 */
function compileMethodCall(
  member: [string, AST, string],
  args: unknown,
  isOptionalCall: boolean,
): Evaluator {
  // The engine checks this for a call, and not for an optional call.
  if (!isOptionalCall && hasEmptyArgument(args)) {
    throw new Error('Empty argument');
  }
  const isOptionalReceiver = member[0] === '?.';
  const methodName = member[2];
  const receiverOf = compile(member[1]);
  const argumentsOf = compileArguments(args);
  return (scope) => {
    const receiver = receiverOf(scope);
    if (isOptionalReceiver && (receiver === null || receiver === undefined)) {
      return undefined;
    }
    // As in the engine, the method is read before the arguments run.
    const method: unknown = receiver[methodName];
    if (isOptionalCall && (method === null || method === undefined)) {
      return undefined;
    }
    const values = argumentsOf(scope);
    if (typeof method !== 'function') {
      // As in the engine, the error comes after the arguments ran.
      throw new TypeError(`${methodName} is not a function`);
    }
    const run = currentRun;
    if (run === undefined) {
      return Reflect.apply(method, receiver, values);
    }
    countSteps(run, 1);
    chargeMethodCall(run, receiver, methodName, values);
    const result: unknown = Reflect.apply(method, receiver, values);
    countMethodResult(run, receiver, methodName, result);
    return result;
  };
}

function hasEmptyArgument(args: unknown): boolean {
  return (
    Array.isArray(args) &&
    args[0] === ',' &&
    args.slice(1).some((item) => item === null || item === undefined || hasEmptyArgument(item))
  );
}

// The argument list as the engine compiles it: none, one, or the operands of a `,` node.
function compileArguments(args: unknown): (scope: unknown) => unknown[] {
  if (args === null || args === undefined) {
    return () => [];
  }
  if (Array.isArray(args) && args[0] === ',') {
    const each = args.slice(1).map((item) => compile(item as AST));
    return (scope) => each.map((valueOf) => valueOf(scope) as unknown);
  }
  const single = compile(args as AST);
  return (scope) => [single(scope)];
}

function chargeMethodCall(
  run: ExpressionRun,
  receiver: unknown,
  methodName: string,
  values: unknown[],
): void {
  if (typeof receiver === 'string') {
    chargeMethodOfText(run, receiver, values);
  } else if (typeof receiver === 'number') {
    for (const value of values) {
      chargeValueAsNumber(run, value);
    }
  } else if (isList(receiver)) {
    chargeMethodOfList(run, receiver, methodName, values);
  }
}

function chargeMethodOfText(run: ExpressionRun, text: string, values: unknown[]): void {
  chargeRead(run, text.length);
  for (const value of values) {
    // `slice` and `at` convert an argument to a number.
    const lengthOfArgument = chargeValueAsNumber(run, value);
    // A search can compare each character of the text with each character of the argument.
    countSteps(run, Math.floor((text.length * lengthOfArgument) / (2 * SIZE_PER_STEP)));
  }
}

function chargeMethodOfList(
  run: ExpressionRun,
  list: List,
  methodName: string,
  values: unknown[],
): void {
  if (METHODS_THAT_SEARCH_A_LIST.has(methodName)) {
    countSteps(run, Math.floor(list.length / ITEMS_PER_STEP_OF_A_SEARCH));
  } else {
    chargeRead(run, list.length);
  }
  if (METHODS_WITH_A_CALLBACK.has(methodName)) {
    return;
  }
  if (methodName === 'join') {
    chargeTextOfList(run, list, lengthOfSeparator(run, values[0]));
    return;
  }
  for (const value of values) {
    // `slice` and `at` convert an argument to a number.
    chargeValueAsNumber(run, value);
    if (typeof value === 'string') {
      // A search can compare the text with each item of the list.
      countSteps(run, Math.floor((list.length * value.length) / SIZE_PER_STEP));
    }
  }
}

// The length of the separator as `join` writes it. Without a separator, it writes a comma.
function lengthOfSeparator(run: ExpressionRun, separator: unknown): number {
  if (separator === undefined) {
    return 1;
  }
  if (typeof separator === 'string') {
    return separator.length;
  }
  return isList(separator) ? chargeTextOfList(run, separator, 1) : lengthAsText(separator);
}

function countMethodResult(
  run: ExpressionRun,
  receiver: unknown,
  methodName: string,
  result: unknown,
): void {
  if (typeof receiver === 'string' || typeof receiver === 'number') {
    if (typeof result === 'string' || isList(result)) {
      countBuiltSize(run, result.length);
    }
  } else if (isList(receiver) && METHODS_THAT_BUILD_A_LIST.has(methodName) && isList(result)) {
    // The text of `join` is counted before the call.
    countBuiltSize(run, result.length);
  }
}

// -----------------------------------------------------------------------------
// Arrow functions
// -----------------------------------------------------------------------------

function limitArrowFunction(engineOperator: Operator, config: ExpressionRunConfig): Operator {
  return (parameters: unknown, body: unknown) => {
    const createFunction = engineOperator(parameters, body);
    if (createFunction === undefined) {
      return undefined;
    }
    return (scope) => {
      const arrowFunction = createFunction(scope) as (...args: unknown[]) => unknown;
      return (...args: unknown[]): unknown => {
        const run = currentRun;
        if (run === undefined) {
          // No evaluation runs: a host, such as a widget, calls the function later. The call
          // gets a count of its own.
          return runWithLimits(config, () => arrowFunction(...args), undefined);
        }
        countSteps(run, 1);
        return arrowFunction(...args);
      };
    };
  };
}

// -----------------------------------------------------------------------------
// Lists, objects and texts that an expression builds
// -----------------------------------------------------------------------------

function limitListOrMemberRead(engineOperator: Operator): Operator {
  return (first: unknown, second: unknown) => {
    if (second !== undefined) {
      // `object[key]`
      return engineOperator(first, textOperand(second));
    }
    const listOf = engineOperator(first, second);
    if (listOf === undefined) {
      return undefined;
    }
    return (scope) => {
      const list = listOf(scope) as unknown[];
      const run = currentRun;
      if (run !== undefined) {
        // A spread copies each item of its list.
        chargeRead(run, list.length);
        countBuiltSize(run, list.length);
      }
      return list;
    };
  };
}

function limitObject(engineOperator: Operator): Operator {
  return (body: unknown, second: unknown) => {
    const objectOf = engineOperator(body, second);
    // A spread counts its keys when it runs.
    const writtenKeys = listItems(body as AST).filter(
      (entry) => !(Array.isArray(entry) && entry[0] === '...'),
    ).length;
    if (objectOf === undefined || second !== undefined || writtenKeys === 0) {
      return objectOf;
    }
    return (scope) => {
      const run = currentRun;
      if (run !== undefined) {
        countBuiltSize(run, writtenKeys);
      }
      return objectOf(scope);
    };
  };
}

function limitTemplate(engineOperator: Operator): Operator {
  return (...parts: unknown[]) => {
    const textOf = engineOperator(...parts.map(textOperand));
    if (textOf === undefined) {
      return undefined;
    }
    return (scope) => {
      const text = textOf(scope) as string;
      const run = currentRun;
      if (run !== undefined) {
        chargeRead(run, text.length);
        countBuiltSize(run, text.length);
      }
      return text;
    };
  };
}

function limitPlus(engineOperator: Operator): Operator {
  return (leftNode: unknown, rightNode: unknown) => {
    if (rightNode === undefined) {
      // `+a` converts its operand to a number.
      return engineOperator(numberOperand(leftNode), rightNode);
    }
    const leftOf = compile(leftNode as AST);
    const rightOf = compile(rightNode as AST);
    const leftIsCounted = buildsText(leftNode);
    const rightIsCounted = buildsText(rightNode);
    return (scope) => {
      const left = leftOf(scope);
      const right = rightOf(scope);
      const run = currentRun;
      if (run === undefined || (typeof left === 'number' && typeof right === 'number')) {
        return left + right;
      }
      chargeConvertedObject(run, left);
      chargeConvertedObject(run, right);
      const sum: unknown = left + right;
      if (typeof sum === 'string') {
        // An operand that is itself a `+` or a template is already counted. Its text stays in
        // memory only as a part of this text.
        let builtSize = sum.length;
        if (leftIsCounted && typeof left === 'string') {
          builtSize -= left.length;
        }
        if (rightIsCounted && typeof right === 'string') {
          builtSize -= right.length;
        }
        countBuiltSize(run, builtSize);
      }
      return sum;
    };
  };
}

// A `+` of two operands or a template, also in a group.
function buildsText(node: unknown): boolean {
  const inner = withoutGroups(node as AST);
  return Array.isArray(inner) && ((inner[0] === '+' && inner.length === 3) || inner[0] === '`');
}

// -----------------------------------------------------------------------------
// Comparisons
// -----------------------------------------------------------------------------

function limitComparison(
  compare: (left: unknown, right: unknown) => boolean,
  charge: (run: ExpressionRun, left: unknown, right: unknown) => void,
): Operator {
  return (leftNode: unknown, rightNode: unknown) => {
    const leftOf = compile(leftNode as AST);
    const rightOf = compile(rightNode as AST);
    return (scope) => {
      const left: unknown = leftOf(scope);
      const right: unknown = rightOf(scope);
      const run = currentRun;
      if (run !== undefined) {
        charge(run, left, right);
      }
      return compare(left, right);
    };
  };
}

// `===` and `!==` read characters only for two texts of the same length.
function chargeStrictEquality(run: ExpressionRun, left: unknown, right: unknown): void {
  if (typeof left === 'string' && typeof right === 'string' && left.length === right.length) {
    chargeRead(run, left.length);
  }
}

function chargeLooseEquality(run: ExpressionRun, left: unknown, right: unknown): void {
  if (left === null || left === undefined || right === null || right === undefined) {
    return;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    chargeStrictEquality(run, left, right);
    return;
  }
  chargeLooselyComparedValue(run, left, right);
  chargeLooselyComparedValue(run, right, left);
}

function chargeLooselyComparedValue(run: ExpressionRun, value: unknown, other: unknown): void {
  const otherIsObject = typeof other === 'object' || typeof other === 'function';
  if (typeof value !== 'string') {
    if (!otherIsObject) {
      // JavaScript converts an object only for a comparison with a value that is not an object.
      chargeConvertedObject(run, value);
    }
  } else if (otherIsObject) {
    // The object becomes a text, and JavaScript compares two texts.
    chargeRead(run, value.length);
  } else {
    chargeTextAsNumber(run, value);
  }
}

// `<`, `>`, `<=` and `>=` compare two texts character by character. They convert any other
// operand to a number.
function chargeOrder(run: ExpressionRun, left: unknown, right: unknown): void {
  if (typeof left === 'string' && typeof right === 'string') {
    chargeRead(run, Math.min(left.length, right.length));
    return;
  }
  chargeValueAsNumber(run, left);
  chargeValueAsNumber(run, right);
}

// -----------------------------------------------------------------------------
// Values
// -----------------------------------------------------------------------------

function isList(value: unknown): value is List {
  return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView));
}

// A value that JavaScript converts to a text: a text is only read.
function chargeValueAsText(run: ExpressionRun, value: unknown): void {
  if (typeof value === 'string') {
    chargeRead(run, value.length);
  } else {
    chargeConvertedObject(run, value);
  }
}

/**
 * Counts a value that JavaScript converts to a number.
 *
 * @returns The length of the text of the value, when the value is a text or a list. If not, 0.
 */
function chargeValueAsNumber(run: ExpressionRun, value: unknown): number {
  if (typeof value === 'string') {
    chargeTextAsNumber(run, value);
    return value.length;
  }
  return chargeConvertedObject(run, value);
}

function chargeTextAsNumber(run: ExpressionRun, text: string): void {
  if (text.length >= CHARACTERS_PER_STEP_OF_A_NUMBER) {
    countSteps(run, Math.floor(text.length / CHARACTERS_PER_STEP_OF_A_NUMBER));
  }
}

// JavaScript converts a list item by item. Any other object, such as a Date, is one conversion.
function chargeConvertedObject(run: ExpressionRun, value: unknown): number {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) {
    return 0;
  }
  if (isList(value)) {
    return chargeTextOfList(run, value, 1);
  }
  countSteps(run, 1);
  return 0;
}

// The engine reads the keys of the value. A text or a list has one key for each character or
// item, so its count comes before the read of its keys.
function chargeSpread(run: ExpressionRun, value: unknown): void {
  let keys = 0;
  if (typeof value === 'string' || isList(value)) {
    keys = value.length;
  } else if (value !== null && value !== undefined) {
    keys = Object.keys(value).length;
  }
  countSteps(run, keys);
  countBuiltSize(run, keys);
}

/**
 * Counts the text that JavaScript writes for a list (`String(list)`, `list.join(separator)`)
 * before JavaScript writes it.
 *
 * @returns The length of the text.
 */
function chargeTextOfList(run: ExpressionRun, list: List, separatorLength: number): number {
  const { length } = measureTextOfList(run, { measured: undefined }, list, separatorLength);
  chargeRead(run, length);
  countBuiltSize(run, length);
  return length;
}

const EMPTY_TEXT: TextOfList = { length: 0, conversions: 0 };

function measureTextOfList(
  run: ExpressionRun,
  // The lists inside the first list, each with its text. It exists from the first inner list on.
  memo: { measured: Map<List, TextOfList> | undefined },
  list: List,
  separatorLength: number,
): TextOfList {
  chargeRead(run, list.length);
  let length = separatorLength * Math.max(list.length - 1, 0);
  let conversions = 0;
  let isMeasuring = false;
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (item === null || item === undefined) {
      continue;
    }
    if (typeof item === 'string') {
      length += item.length;
      continue;
    }
    if (typeof item === 'object' && isList(item)) {
      memo.measured ??= new Map<List, TextOfList>();
      const measured = memo.measured;
      if (!isMeasuring) {
        // JavaScript writes a list inside itself as an empty text.
        measured.set(list, EMPTY_TEXT);
        isMeasuring = true;
      }
      let textOfItem = measured.get(item);
      if (textOfItem === undefined) {
        textOfItem = measureTextOfList(run, memo, item, 1);
      } else {
        // JavaScript converts the items of the inner list again.
        countSteps(run, textOfItem.conversions);
      }
      length += textOfItem.length;
      conversions += textOfItem.conversions;
      continue;
    }
    countSteps(run, 1);
    conversions += 1;
    length += lengthAsText(item);
  }
  const text: TextOfList = { length, conversions };
  memo.measured?.set(list, text);
  return text;
}

function lengthAsText(value: unknown): number {
  try {
    return String(value).length;
  } catch {
    // The conversion of the engine throws the same error when it runs.
    return 0;
  }
}

// -----------------------------------------------------------------------------
// The count
// -----------------------------------------------------------------------------

// One evaluation with a count of its own. The count of an outer evaluation goes on after it.
function runWithLimits<Argument>(
  config: ExpressionRunConfig,
  evaluate: (argument: Argument) => unknown,
  argument: Argument,
): unknown {
  const outerRun = currentRun;
  // A `warn` expression prints one warning. After it, a count has no use.
  const run: ExpressionRun | undefined = config.warned
    ? undefined
    : {
        config,
        stepsLeft: config.limits.maxSteps,
        builtSizeLeft: config.limits.maxBuiltSize,
        failure: undefined,
      };
  currentRun = run;
  let result: unknown;
  try {
    result = evaluate(argument);
  } catch (error) {
    // A host function can catch the error of a limit and throw another error.
    throw run?.failure ?? error;
  } finally {
    currentRun = outerRun;
  }
  if (run?.failure !== undefined) {
    // A host function caught the error of a limit and returned a value.
    throw run.failure;
  }
  return result;
}

// The steps of a read of `size` characters or items.
function chargeRead(run: ExpressionRun, size: number): void {
  if (size >= SIZE_PER_STEP) {
    countSteps(run, Math.floor(size / SIZE_PER_STEP));
  }
}

function countSteps(run: ExpressionRun, steps: number): void {
  run.stepsLeft -= steps;
  if (run.stepsLeft < 0) {
    reachLimit(run, 'EXPRESSION_TOO_MANY_STEPS');
  }
}

function countBuiltSize(run: ExpressionRun, size: number): void {
  run.builtSizeLeft -= size;
  if (run.builtSizeLeft < 0) {
    reachLimit(run, 'EXPRESSION_BUILDS_TOO_MUCH');
  }
}

function reachLimit(
  run: ExpressionRun,
  code: Extract<ExpressionIssueCode, 'EXPRESSION_TOO_MANY_STEPS' | 'EXPRESSION_BUILDS_TOO_MUCH'>,
): void {
  const { config } = run;
  if (config.policy !== 'strict' && config.warned) {
    return;
  }
  if (run.failure !== undefined) {
    throw run.failure;
  }
  const { maxSteps, maxBuiltSize } = config.limits;
  const message =
    code === 'EXPRESSION_TOO_MANY_STEPS'
      ? `The evaluation used more than ${maxSteps} steps. A call counts 1 step, and so does each call of an arrow function. A text or a list whose content is read counts 1 step or more for each ${SIZE_PER_STEP} characters or items. Do less work in one expression, or move the work into a host function called with $fn.<name>(...).`
      : `The evaluation built more than ${maxBuiltSize} characters, list items and object keys. Each text, list and object that the expression builds counts, also one that it builds only to build the next one. A chain of + counts only the text of the whole chain. Build less in one expression, or move the work into a host function called with $fn.<name>(...).`;
  const issue = { code, expression: config.expression, message, failsIn: 'strict-policy' } as const;
  if (config.policy !== 'strict') {
    config.warned = true;
    console.warn(expressionWarning(config.expression, [issue]));
    return;
  }
  run.failure = new ExpressionRejectedError(issue);
  throw run.failure;
}
