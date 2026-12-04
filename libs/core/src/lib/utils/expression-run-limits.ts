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
   * - A call counts 1.
   * - Each call of an arrow function counts 1, and 1 more for each 8 units of the function. A
   *   parameter, a name, a literal, an operator, a call, a property read and a template are 1
   *   unit each. A group, a property name and a comma are no unit. A name that is not a parameter
   *   of the function counts 1 unit for each arrow function around it. A list literal and an
   *   object literal are 3 units, and each key of an object literal is 2 units more. An arrow
   *   function inside the function is 8 units.
   * - A list method that calls a function (`map`, `filter`, `reduce`, `find`, `some`, `every`)
   *   counts 1 for each item of the list, when the function is not an arrow function written in
   *   the call.
   * - A text or a list whose content is read counts 1 for each 1000 characters or items: the
   *   value that a method is called on, a text that an operator compares, a text that is a
   *   property key.
   * - A text that is converted to a number counts 1 for each 100 characters.
   * - A search in a list (`includes`, `indexOf`) counts 1 for each 200 items. A search of a text
   *   counts also the length of the text for each item, divided by 1000.
   * - A search of a text in a text (`includes`, `indexOf`) counts the product of the two lengths,
   *   divided by 2000, when the searched text is not longer than the text.
   * - A list that is converted to a text (by `join`, by an operator, as a property key) counts 1
   *   for each item, and 1 more for an item that is a list for each list around it. Any other
   *   object that is converted counts 1.
   * - A spread in an object literal counts 1 for each key, item or character that it copies. A
   *   spread in a list literal counts 1 for each 1000 items that it copies.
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

// Each 8 units of an arrow function add 1 step to each call. One unit takes 5 to 45 nanoseconds.
const UNITS_PER_STEP_OF_A_CALL = 8;

// The engine builds an entry for each key of an object literal, which takes as long as 2 units.
const UNITS_OF_A_KEY = 2;

// The engine allocates a list or an object. One that the evaluation keeps takes 100 to 150
// nanoseconds, about 3 times a unit.
const UNITS_OF_A_LIST_OR_AN_OBJECT = 3;

// An arrow function that a call creates keeps 320 to 660 bytes, as much as 40 to 80 list items.
// So its creation counts one step.
const UNITS_OF_AN_INNER_FUNCTION = UNITS_PER_STEP_OF_A_CALL;

// The methods of a list that call a function for each item. They convert no argument.
const METHODS_WITH_A_CALLBACK = new Set(['map', 'filter', 'reduce', 'find', 'some', 'every']);

// The methods of a text and of a list whose first argument is the searched value.
const METHODS_THAT_SEARCH = new Set(['includes', 'indexOf', 'lastIndexOf']);

// The methods of a list that build a new list. `at`, `find` and `reduce` return a value that
// exists already: an item of the list, or a value of the callback.
const METHODS_THAT_BUILD_A_LIST = new Set(['map', 'filter', 'slice']);

// Four operators that exist only while this module compiles. The parser never writes them. Each
// one evaluates its operand, counts the value and returns it.
const TEXT_OPERAND = 'run limits: operand converted to a text';
const NUMBER_OPERAND = 'run limits: operand converted to a number';
const SPREAD_OPERAND = 'run limits: spread operand';
const LIST_SPREAD_OPERAND = 'run limits: spread operand of a list literal';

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
  /**
   * The lists that the evaluation converts to a text now, the outer list first. It exists from
   * the first conversion of a list on.
   */
  listsInConversion: List[] | undefined;
  /** The error of the first limit that the evaluation reached with the `strict` policy. */
  failure: ExpressionRejectedError | undefined;
};

// The evaluation that runs now. Undefined between evaluations.
let currentRun: ExpressionRun | undefined;

// The arrow functions around the node that the engine compiles now.
let arrowFunctionsAround = 0;

/** A text, an array or a typed array: a value with a length and items. */
type List = ArrayLike<unknown>;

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
  [LIST_SPREAD_OPERAND]: (operand: unknown) => countValueOf(operand, chargeSpreadInList),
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
  const callbackIsArrowFunction = isArrowFunction(listItems(args as AST)[0]);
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
    chargeMethodCall(run, receiver, methodName, values, callbackIsArrowFunction);
    const result: unknown = Reflect.apply(method, receiver, values);
    countMethodResult(run, receiver, methodName, result);
    return result;
  };
}

// An arrow function as the expression writes it, also in a group.
function isArrowFunction(node: unknown): boolean {
  const inner = withoutGroups(node as AST);
  return Array.isArray(inner) && inner[0] === '=>';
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
  callbackIsArrowFunction: boolean,
): void {
  if (typeof receiver === 'string') {
    chargeMethodOfText(run, receiver, methodName, values);
  } else if (typeof receiver === 'number') {
    chargeArgumentsAsNumbers(run, values, 0);
  } else if (isList(receiver)) {
    chargeMethodOfList(run, receiver, methodName, values, callbackIsArrowFunction);
  }
}

function chargeMethodOfText(
  run: ExpressionRun,
  text: string,
  methodName: string,
  values: unknown[],
): void {
  chargeRead(run, text.length);
  if (!METHODS_THAT_SEARCH.has(methodName)) {
    chargeArgumentsAsNumbers(run, values, 0);
    return;
  }
  // JavaScript converts the searched value to a text.
  const searched = values[0];
  const lengthOfSearched =
    typeof searched === 'string' ? searched.length : chargeConvertedObject(run, searched);
  // A search can compare each character of the text with each character of the searched text.
  // JavaScript does not search for a searched text that is longer than the text.
  if (lengthOfSearched <= text.length) {
    countSteps(run, Math.floor((text.length * lengthOfSearched) / (2 * SIZE_PER_STEP)));
  }
  chargeArgumentsAsNumbers(run, values, 1);
}

function chargeMethodOfList(
  run: ExpressionRun,
  list: List,
  methodName: string,
  values: unknown[],
  callbackIsArrowFunction: boolean,
): void {
  if (METHODS_THAT_SEARCH.has(methodName)) {
    countSteps(run, Math.floor(list.length / ITEMS_PER_STEP_OF_A_SEARCH));
    // JavaScript compares the searched value with each item, and converts neither.
    const searched = values[0];
    if (typeof searched === 'string') {
      // The comparison of two texts can read each character of the searched text.
      countSteps(run, Math.floor((list.length * searched.length) / SIZE_PER_STEP));
    }
    chargeArgumentsAsNumbers(run, values, 1);
    return;
  }
  chargeRead(run, list.length);
  if (METHODS_WITH_A_CALLBACK.has(methodName)) {
    if (!callbackIsArrowFunction) {
      // An arrow function counts each of its calls. The method calls any other function one
      // time for each item at most.
      countSteps(run, list.length);
    }
    return;
  }
  if (methodName === 'join') {
    chargeTextOfList(run, list, lengthOfSeparator(run, values[0]));
    return;
  }
  chargeArgumentsAsNumbers(run, values, 0);
}

// `slice`, `at` and `toFixed` convert each argument to a number. A search converts its start
// index, which comes after the searched value.
function chargeArgumentsAsNumbers(run: ExpressionRun, values: unknown[], first: number): void {
  for (let index = first; index < values.length; index += 1) {
    chargeValueAsNumber(run, values[index]);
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
  return isList(separator) ? chargeTextOfList(run, separator, 1) : lengthAsText(run, separator);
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
    const depth = arrowFunctionsAround + 1;
    const units = unitsOfArrowFunction(parameters, body, depth);
    const stepsOfOneCall = 1 + Math.floor(units / UNITS_PER_STEP_OF_A_CALL);
    let createFunction: Evaluator | undefined;
    arrowFunctionsAround = depth;
    try {
      // The engine compiles the body inside this call, so an inner arrow function reads the depth.
      createFunction = engineOperator(parameters, body);
    } finally {
      arrowFunctionsAround = depth - 1;
    }
    if (createFunction === undefined) {
      return undefined;
    }
    const functionOf = createFunction;
    const { policy } = config;
    return (scope) => {
      const arrowFunction = functionOf(scope) as (...args: unknown[]) => unknown;
      return (...args: unknown[]): unknown => {
        const run = currentRun;
        if (run === undefined || run.config.policy !== policy) {
          // No evaluation with the policy of this expression runs: a host, such as a widget,
          // calls the function later, or an evaluation with the other policy calls it. The call
          // gets a count of its own. A `warn` expression has no count outside dev mode, so this
          // gives the same result in dev mode.
          return runWithLimits(config, () => arrowFunction(...args), undefined);
        }
        countSteps(run, stepsOfOneCall);
        return arrowFunction(...args);
      };
    };
  };
}

/**
 * The size of an arrow function in units, as a measure of the time of one call. A parameter is 1
 * unit, and so is each node of the body.
 *
 * @param parameters - The parameter node of the arrow function.
 * @param body - The body node.
 * @param depth - The count of arrow functions around the body, with this one.
 * @returns The units.
 */
function unitsOfArrowFunction(parameters: unknown, body: unknown, depth: number): number {
  // The parameters as the engine reads them: none, one, or the operands of a `,` node.
  const isGroup = Array.isArray(parameters) && parameters[0] === '()';
  const list = listItems((isGroup ? parameters[1] : parameters) as AST | null);
  const names = new Set<string>();
  for (let position = 0; position < list.length; position += 1) {
    const parameter = list[position];
    if (typeof parameter === 'string') {
      names.add(parameter);
    } else if (
      position === list.length - 1 &&
      isSpread(parameter) &&
      typeof parameter[1] === 'string'
    ) {
      // The engine binds a rest parameter only in the last place.
      names.add(parameter[1]);
    }
  }
  return list.length + unitsOf(body, names, depth);
}

function unitsOf(node: unknown, parameters: ReadonlySet<string>, depth: number): number {
  const current = withoutGroups(node as AST);
  if (current === null || current === undefined) {
    return 0;
  }
  if (typeof current === 'string') {
    // The engine looks for any other name in the scope of each arrow function around the read.
    return parameters.has(current) ? 1 : depth;
  }
  if (!Array.isArray(current) || isLiteral(current)) {
    return 1;
  }
  const [operator, ...operands] = current as unknown[];
  if (operator === '=>') {
    // The body of an inner function counts when that function is called.
    return UNITS_OF_AN_INNER_FUNCTION;
  }
  if (operator === '.' || operator === '?.') {
    // The name after the dot is no read of a name.
    return 1 + unitsOf(operands[0], parameters, depth);
  }
  if (operator === '{}') {
    let unitsOfObject = UNITS_OF_A_LIST_OR_AN_OBJECT;
    for (const entry of listItems(operands[0] as AST | null)) {
      // The short form `{ a }` writes a key, and reads the name as its value.
      const unitsOfKey = typeof entry === 'string' ? UNITS_OF_A_KEY : 0;
      unitsOfObject += unitsOfKey + unitsOf(entry, parameters, depth);
    }
    return unitsOfObject;
  }
  if (operator === ':') {
    const [key, value] = operands;
    // A key that is written as a name, in quotes or as a number is no read. The engine holds a
    // computed key `[key]` as a list literal.
    const isWrittenKey = typeof key === 'string' || (Array.isArray(key) && isLiteral(key));
    const unitsOfComputedKey = isWrittenKey ? 0 : unitsOf(key, parameters, depth);
    return UNITS_OF_A_KEY + unitsOfComputedKey + unitsOf(value, parameters, depth);
  }
  // The commas of a sequence, of a list and of arguments are no work.
  let units = operator === ',' ? 0 : 1;
  if (operator === '[]' && operands.length === 1) {
    // A list literal. A member read `a[b]` has two operands.
    units = UNITS_OF_A_LIST_OR_AN_OBJECT;
  }
  for (const operand of operands) {
    units += unitsOf(operand, parameters, depth);
  }
  return units;
}

// `...operand` in a list literal, in an object literal or as a parameter.
function isSpread(node: unknown): node is [string, AST] {
  return Array.isArray(node) && node[0] === '...';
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
    const items = listItems(first as AST | null);
    const listOf = engineOperator([',', ...items.map(countedListItem)], second);
    const writtenItems = items.filter((item) => !isSpread(item)).length;
    if (listOf === undefined || writtenItems === 0) {
      return listOf;
    }
    return (scope) => {
      const run = currentRun;
      if (run !== undefined) {
        // Before the engine builds the list.
        countBuiltSize(run, writtenItems);
      }
      return listOf(scope) as unknown;
    };
  };
}

// The engine copies a spread of a list literal itself, without the operator `...`. So the operand
// of the spread gets an operator that counts its value before the copy.
function countedListItem(item: AST | null): unknown {
  return isSpread(item) ? ['...', [LIST_SPREAD_OPERAND, item[1]]] : item;
}

function limitObject(engineOperator: Operator): Operator {
  return (body: unknown, second: unknown) => {
    const objectOf = engineOperator(body, second);
    // A spread counts its keys when it runs.
    const writtenKeys = listItems(body as AST).filter((entry) => !isSpread(entry)).length;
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

// The engine reads every part and then writes the text with `join('')`. This operator does the
// same, and it counts the text before the join writes it. So it does not use the engine operator.
function limitTemplate(): Operator {
  return (...parts: unknown[]) => {
    const valueOfEachPart = parts.map((part) => compile(textOperand(part) as AST));
    return (scope) => {
      const values = valueOfEachPart.map((valueOf) => valueOf(scope) as unknown);
      const run = currentRun;
      if (run === undefined) {
        return values.join('');
      }
      const texts = values.map(textOfTemplatePart);
      let length = 0;
      for (const text of texts) {
        length += text.length;
      }
      // The built size first: it is the limit that a long text passes.
      countBuiltSize(run, length);
      chargeRead(run, length);
      return texts.join('');
    };
  };
}

// The text that `join` writes for one value: no text for `null` and `undefined`.
function textOfTemplatePart(value: unknown): string {
  // A template literal converts as `join` does. `String(value)` accepts a symbol, and `'' + value`
  // reads `valueOf` first.
  return value === null || value === undefined ? '' : `${value}`;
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

// A spread in a list literal: the engine copies the items of an array, and it writes any other
// value as one item.
function chargeSpreadInList(run: ExpressionRun, value: unknown): void {
  const items = Array.isArray(value) ? value.length : 1;
  chargeRead(run, items);
  countBuiltSize(run, items);
}

/**
 * Counts the text that JavaScript writes for a list (`String(list)`, `list.join(separator)`)
 * before JavaScript writes it.
 *
 * @returns The length of the text.
 */
function chargeTextOfList(run: ExpressionRun, list: List, separatorLength: number): number {
  const length = measureTextOfList(run, list, separatorLength);
  // The built size first: it is the limit that a long text passes.
  countBuiltSize(run, length);
  chargeRead(run, length);
  return length;
}

/**
 * Counts the items that JavaScript reads to write the text of a list, and measures that text.
 * JavaScript converts an inner list again each time it meets the list, so no text is kept.
 *
 * @returns The length of the text.
 */
function measureTextOfList(run: ExpressionRun, list: List, separatorLength: number): number {
  const listsAround = (run.listsInConversion ??= []);
  if (listsAround.length > 0) {
    // JavaScript compares the list with each list that it converts now, also when the `toString`
    // of an item starts this conversion. A list inside its own conversion is an empty text.
    countSteps(run, listsAround.length);
    if (listsAround.includes(list)) {
      return 0;
    }
  }
  // Before the read of the items: a list with more items than the steps that are left stops.
  countSteps(run, list.length);
  let length = separatorLength * Math.max(list.length - 1, 0);
  listsAround.push(list);
  try {
    for (let index = 0; index < list.length; index += 1) {
      const item = list[index];
      if (item === null || item === undefined) {
        continue;
      }
      if (typeof item === 'string') {
        length += item.length;
      } else if (typeof item === 'object' && isList(item)) {
        length += measureTextOfList(run, item, 1);
      } else {
        length += lengthAsText(run, item);
      }
      if (length > run.builtSizeLeft) {
        // The text passes the limit already. A read of the other items would only cost time.
        reachLimit(run, 'EXPRESSION_BUILDS_TOO_MUCH');
      }
    }
  } finally {
    // A host function can catch an error of the measure, and the evaluation goes on.
    listsAround.pop();
  }
  return length;
}

function lengthAsText(run: ExpressionRun, value: unknown): number {
  try {
    return String(value).length;
  } catch {
    if (run.failure !== undefined) {
      // A function of the expression reached a limit in the conversion.
      throw run.failure;
    }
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
        listsInConversion: undefined,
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
      ? `The evaluation used more than ${maxSteps} steps. A call counts 1 step. Each call of an arrow function counts 1 step, and about 1 more for each ${UNITS_PER_STEP_OF_A_CALL} names, operators and literals of the function. A text or a list whose content is read counts 1 step or more for each ${SIZE_PER_STEP} characters or items, and a list that is converted to a text counts 1 step for each item. Do less work in one expression, or move the work into a host function called with $fn.<name>(...).`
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
