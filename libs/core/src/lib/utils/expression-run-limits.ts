import { unsafeName } from 'subscript/eval/access.js';
import { type AST, compile, type Evaluator, type Operator, operators } from 'subscript/justin';
import {
  type ExpressionIssueCode,
  type ExpressionPolicy,
  ExpressionRejectedError,
  expressionWarning,
} from './check-expression.js';
import {
  chargeStepsOfForm,
  type ComputationBudget,
  type ComputationTooLargeError,
  currentBudget,
  stopComputation,
} from './computation-budget.js';
import { isDevMode } from './dev-mode.js';
import { isLiteral, listItems, withoutGroups } from './expression-ast.js';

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
   *   value that a method is called on, a text that is a property key.
   * - Two texts that an operator compares count 1 for each 500 characters: the characters of the
   *   shorter text for `<`, `>`, `<=` and `>=`, and only two texts of the same length for `===`,
   *   `!==`, `==` and `!=`.
   * - A text that is converted to a number counts 1 for each 100 characters, and 1 more for a
   *   text of 20 or more characters.
   * - A number that is not a safe integer counts 1 for each 2 characters of its text, each time
   *   JavaScript writes it as a text, and 1 for each character as an item of a list that is
   *   converted to a text.
   * - `trim` counts 1 for each 100 characters that it removes.
   * - A search in a list (`includes`, `indexOf`) counts 1 for each 200 items. A search for a text
   *   in an array counts 1 for each 10 items, not 1 for each 200, and the length of the text for
   *   each item, divided by 500.
   * - A search of a text in a text (`includes`, `indexOf`) counts the places where the searched
   *   text fits in the text: the length of the text minus the length of the searched text, plus
   *   1. A searched text that is not empty counts 1 for each 25 places. Every searched text counts
   *   the places times its length, divided by 500. A searched text that is longer than the text
   *   counts nothing. A searched value that is no text counts with the length of its text.
   * - A list that is converted to a text (by `join`, by an operator, as a property key) counts 1
   *   for each item, and 1 more for an item that is a list for each list around it. Any other
   *   object that is converted counts 1, and the value that its conversion gives counts as a
   *   value of that place.
   * - The result of an expression of a text with `{{ }}` and other text around it, or of the
   *   `label` of an input or of an action, is converted to a text, and it counts as such a list
   *   or object.
   * - A spread in an object literal counts 1 for each key, item or character that it copies. A
   *   spread in a list literal counts 1 for each 1000 items that it copies.
   *
   * Five counts add up over the evaluation, also when one operation counts less than 1: two
   * texts that an operator compares, a text that is converted to a number, a number that is
   * written as a text, a search for a text in a list, and a search of a text in a text. So 50
   * conversions of a text of 2 characters count 1.
   */
  maxSteps: 1_000_000,
  /**
   * What one evaluation builds, as one total: the characters of each text that `+`, a template,
   * `join` or a method of a text gives (a chain of `+` counts only the text of the whole chain),
   * the items of each list that `map`, `filter`, `slice` or a list literal gives, and the keys of
   * each object literal. The text of a list that is the result of an expression of a text with
   * `{{ }}` and other text around it, or of the `label` of an input or of an action, counts too.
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

// A comparison of two texts takes up to 0.44 nanoseconds for a character, when V8 stores the
// texts with different widths or one of them as a part of another text.
const COMPARED_CHARACTERS_PER_STEP = 500;

// JavaScript needs about 10 times longer for a character when it converts a text to a number.
const CHARACTERS_PER_STEP_OF_A_NUMBER = 100;

// V8 converts a text of 19 significant digits or fewer with a fast method. A text with more digits
// can need a comparison of big numbers, about 0.2 microseconds also for a short text.
const SHORTEST_TEXT_OF_A_SLOW_NUMBER = 20;

// V8 writes some numbers as a text with a comparison of big numbers, which takes up to 80
// nanoseconds for a character of the text. A safe integer is never written that way.
const CHARACTERS_PER_STEP_OF_THE_TEXT_OF_A_NUMBER = 2;

// A search compares the value with each item, which takes about 5 times longer than a read.
const ITEMS_PER_STEP_OF_A_SEARCH = 200;

// A search for a text in an array compares it with each item that is a text of the same length.
// For a text that V8 stores as a part of another text, that takes about 20 nanoseconds for an
// item, next to the time for the characters.
const ITEMS_PER_STEP_OF_A_SEARCH_FOR_A_TEXT = 10;

// A search can stop at each place where the searched text fits in the text, which takes up to 9.6
// nanoseconds for a place. V8 looks for one byte of the first character, and in a text with two
// bytes for each character that byte can be in each character, also for a searched text of 1
// character.
const PLACES_PER_STEP_OF_A_TEXT_SEARCH = 25;

// A search can compare each character of the searched text at each place. A pair of characters
// takes up to 0.5 nanoseconds in a long search, and up to 0.7 in a short one.
const CHARACTER_PAIRS_PER_STEP_OF_A_TEXT_SEARCH = 500;

// The count keeps the part of a step that an operation on a short text counts, in thousandths.
const THOUSANDTHS_OF_ONE_STEP = 1000;

// `trim` reads each character that it removes, which takes up to 2.9 nanoseconds.
const REMOVED_CHARACTERS_PER_STEP = 100;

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

// The methods of a text that remove the white space at its ends. `trimLeft` and `trimRight` are
// other names of `trimStart` and `trimEnd`.
const METHODS_THAT_TRIM = new Set(['trim', 'trimStart', 'trimEnd', 'trimLeft', 'trimRight']);

// The count of leading arguments that a method of a text, of a number or of a list converts to a
// number.
const NUMBER_ARGUMENTS_OF_METHOD = new Map([
  ['slice', 2],
  ['at', 1],
  ['toFixed', 1],
]);

// The characters that the form keeps of the message of an error with the `strict` policy.
const LONGEST_ERROR_MESSAGE = 1000;

// The prototype with the methods of every typed array.
const TYPED_ARRAY_PROTOTYPE: unknown = Object.getPrototypeOf(Uint8Array.prototype);

// The functions of an object that JavaScript calls to convert it, in the order of each hint.
const CONVERSIONS_TO_A_TEXT = ['toString', 'valueOf'];
const CONVERSIONS_TO_A_NUMBER = ['valueOf', 'toString'];

// Five operators that exist only while this module compiles. The parser never writes them. Each
// one evaluates its operand, counts the value and returns the value for the operator around it.
const TEXT_OPERAND = 'run limits: operand converted to a text';
const KEY_OPERAND = 'run limits: operand that is a property key';
const NUMBER_OPERAND = 'run limits: operand converted to a number';
const SPREAD_OPERAND = 'run limits: spread operand';
const LIST_SPREAD_OPERAND = 'run limits: spread operand of a list literal';

/** What the limit code of one policy does now. */
type CurrentRun = {
  /** The evaluation that runs now. Undefined between evaluations. */
  run: ExpressionRun | undefined;
  /**
   * The lists that the limit code measures now, the outer list first. V8 keeps one such stack for
   * every conversion of a list, so a measure inside the conversion of an item sees the lists of
   * an outer evaluation of the same policy too.
   */
  listsInConversion: List[];
};

type ExpressionRunConfig = {
  expression: string;
  policy: ExpressionPolicy;
  limits: ExpressionRunLimits;
  /** True after the one warning of the `warn` policy. */
  warned: boolean;
  /** The evaluation of this policy that runs now. */
  current: CurrentRun;
};

/** The count of one evaluation. */
type ExpressionRun = {
  config: ExpressionRunConfig;
  stepsLeft: number;
  builtSizeLeft: number;
  /**
   * The counted work that is not yet a whole step, in thousandths of a step: 0 to 999. See
   * {@link countSizeThatAddsUp}.
   */
  thousandthsOfAStep: number;
  /** The error of the first limit that the evaluation reached with the `strict` policy. */
  failure: ExpressionRejectedError | ComputationTooLargeError | undefined;
  /** The part of a budget that the evaluation can use, in a computation with a budget. */
  share: BudgetShare | undefined;
};

/**
 * What one evaluation takes from the budget of its computation. `stepsLeft` and `builtSizeLeft` of
 * the evaluation never allow more than the budget. So the count of a step compares one number, also
 * in a computation with a budget.
 */
type BudgetShare = {
  budget: ComputationBudget;
  /** What the limits of the evaluation itself allow more than the budget. */
  stepsAboveBudget: number;
  builtSizeAboveBudget: number;
  /**
   * `stepsLeft` and `builtSizeLeft` after the last {@link limitToBudget}, so that
   * {@link chargeBudget} takes only what the evaluation used since then.
   */
  chargedStepsLeft: number;
  chargedBuiltSizeLeft: number;
};

// One current evaluation for each policy. A `warn` expression has limit code only in dev mode, so
// while a `strict` evaluation runs it has no count.
const CURRENT_STRICT_RUN: CurrentRun = { run: undefined, listsInConversion: [] };
const CURRENT_WARN_RUN: CurrentRun = { run: undefined, listsInConversion: [] };

// The arrow functions around the node that the engine compiles now.
let arrowFunctionsAround = 0;

// True while a `+` compiles an operand that is itself a `+` of two operands.
let compilesOperandOfPlus = false;

// V8 writes a text of fewer characters in one part.
const SHORTEST_TEXT_IN_PARTS = 13;

// The first character of the last text that the outermost `+` of a chain joined. V8 drops a read
// whose result no code uses, and then the parts stay.
const JOINED_TEXT = { firstCharacter: 0 };

/** A text, an array or a typed array: a value with a length and items. */
type List = ArrayLike<unknown>;

type OperatorLimit = (engineOperator: Operator, config: ExpressionRunConfig) => Operator;

/** How JavaScript converts an object to a value that is no object: the functions that it tries. */
type ConversionHint = 'number' | 'string' | 'default';

type BinaryOperation = (left: unknown, right: unknown) => unknown;

/**
 * Counts the two operand values of an operator, converts an operand that is an object, and
 * returns what the operation gives for the two values.
 */
type ComputeWithCount = (
  run: ExpressionRun,
  left: unknown,
  right: unknown,
  operation: BinaryOperation,
) => unknown;

/** Counts the value of an operand, and returns the value for the operator around it. */
type CountOfOperand = (run: ExpressionRun, value: unknown) => unknown;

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
  const config = createRunConfig(expression, policy, limits);
  const evaluate = compileWithLimitedOperators(ast as AST, config);
  return (scope?: unknown) => runWithLimits(config, evaluate, scope);
}

/**
 * Compiles a syntax tree that the expression check accepted with the policy, for an expression
 * of a text with `{{ }}`. The evaluator gives the result as the text that the form writes.
 *
 * @param ast - The syntax tree of `subscript/justin`.
 * @param expression - The expression as written, for the messages.
 * @param policy - `strict` compiles the run limits. `warn` compiles them only in dev mode,
 *   because it only prints a warning.
 * @returns The evaluator of the text. No text for `null` and `undefined`, and what `String`
 *   gives for any other result.
 */
export function compileAcceptedExpressionAsText(
  ast: unknown,
  expression: string,
  policy: ExpressionPolicy,
): (scope?: unknown) => string {
  if (policy !== 'strict' && !isDevMode()) {
    const evaluate = compile(ast as AST);
    return (scope?: unknown) => textOfResult(evaluate(scope));
  }
  return compileAsTextWithRunLimits(ast, expression, policy);
}

/**
 * Compiles a syntax tree as {@link compileWithRunLimits} does, into an evaluator that gives the
 * result as a text.
 *
 * The conversion of the result is a part of the evaluation. Its count comes before JavaScript
 * writes the text: a list counts as a list that an operator converts, and any other object
 * counts 1 step. A result that is no object counts nothing.
 *
 * As for a list that an operator converts, the count converts each item at any depth that is an
 * object and no list, to measure the text. JavaScript converts the item again when it writes the
 * text, so the `toString` function of such an item runs two times in one evaluation.
 *
 * @param ast - The syntax tree of `subscript/justin`, accepted by the expression check.
 * @param expression - The expression as written, for the messages.
 * @param policy - `strict` stops an evaluation at a limit. `warn` prints one warning for the
 *   compiled expression, and its evaluations run to the end.
 * @param limits - The limits of one evaluation.
 * @returns The evaluator of the text. Each call is one evaluation with a count of its own.
 *
 * @example
 * ```ts
 * const text = '$form.rows';
 * const evaluate = compileAsTextWithRunLimits(parse(text), text, 'strict');
 * evaluate({ $form: { rows: [1, [2, 3]] } }); // '1,2,3'
 * // The list counts 5 steps: its 2 items, 1 for the inner list, and the 2 items of that list.
 * // The 5 characters of the text count as built.
 * ```
 */
export function compileAsTextWithRunLimits(
  ast: unknown,
  expression: string,
  policy: ExpressionPolicy,
  limits: ExpressionRunLimits = EXPRESSION_RUN_LIMITS,
): (scope?: unknown) => string {
  const config = createRunConfig(expression, policy, limits);
  const evaluate = compileWithLimitedOperators(ast as AST, config);
  const evaluateAsText = (scope: unknown): string => {
    const result: unknown = evaluate(scope);
    const run = config.current.run;
    if (run !== undefined) {
      chargeConvertedObject(run, result);
    }
    return textOfResult(result);
  };
  return (scope?: unknown) => runWithLimits(config, evaluateAsText, scope);
}

function createRunConfig(
  expression: string,
  policy: ExpressionPolicy,
  limits: ExpressionRunLimits,
): ExpressionRunConfig {
  return {
    expression,
    policy,
    limits,
    warned: false,
    current: policy === 'strict' ? CURRENT_STRICT_RUN : CURRENT_WARN_RUN,
  };
}

// `String` accepts a symbol, and `'' + result` throws for one.
function textOfResult(result: unknown): string {
  return result === null || result === undefined ? '' : String(result);
}

// -----------------------------------------------------------------------------
// The operators that count
// -----------------------------------------------------------------------------

// The casts of the operations below are only for the type check: JavaScript applies each
// operator to the two values as they are.
const OPERATOR_LIMITS: Record<string, OperatorLimit> = {
  '()': (engineOperator, config) => limitCall(engineOperator, config, false),
  '?.()': (engineOperator, config) => limitCall(engineOperator, config, true),
  '=>': limitArrowFunction,
  '[]': limitListOrMemberRead,
  '?.[]': (engineOperator) => (object: unknown, key: unknown) =>
    engineOperator(object, keyOperand(key)),
  '{}': limitObject,
  // A key that is not a plain name becomes a property key when the object is built. The engine
  // holds it as a list of one item, which JavaScript converts then.
  ':': (engineOperator) => (key: unknown, value: unknown) =>
    engineOperator(Array.isArray(key) ? textOperand(key) : key, value),
  '...': (engineOperator) => (operand: unknown) =>
    engineOperator(operand === null || operand === undefined ? operand : [SPREAD_OPERAND, operand]),
  '`': limitTemplate,
  '+': limitPlus,
  '===': limitBinaryOperator((left, right) => left === right, computeStrictEquality),
  '!==': limitBinaryOperator((left, right) => left !== right, computeStrictEquality),
  // `==` and `!=` are on purpose here: they are these operators of an expression.
  '==': limitBinaryOperator((left, right) => left == right, computeLooseEquality),
  '!=': limitBinaryOperator((left, right) => left != right, computeLooseEquality),
  '<': limitBinaryOperator((left, right) => (left as number) < (right as number), computeOrder),
  '>': limitBinaryOperator((left, right) => (left as number) > (right as number), computeOrder),
  '<=': limitBinaryOperator((left, right) => (left as number) <= (right as number), computeOrder),
  '>=': limitBinaryOperator((left, right) => (left as number) >= (right as number), computeOrder),
  '-': limitArithmetic((left, right) => (left as number) - (right as number)),
  '*': limitArithmetic((left, right) => (left as number) * (right as number)),
  '/': limitArithmetic((left, right) => (left as number) / (right as number)),
  '%': limitArithmetic((left, right) => (left as number) % (right as number)),
  '**': limitArithmetic((left, right) => (left as number) ** (right as number)),
  '|': limitArithmetic((left, right) => (left as number) | (right as number)),
  '&': limitArithmetic((left, right) => (left as number) & (right as number)),
  '^': limitArithmetic((left, right) => (left as number) ^ (right as number)),
  '<<': limitArithmetic((left, right) => (left as number) << (right as number)),
  '>>': limitArithmetic((left, right) => (left as number) >> (right as number)),
  '>>>': limitArithmetic((left, right) => (left as number) >>> (right as number)),
  '~': (engineOperator) => (operand: unknown) => engineOperator(numberOperand(operand)),
  in: limitIn,
};

const COUNTING_OPERATORS: Record<string, CountOfOperand> = {
  [TEXT_OPERAND]: unchanged(chargeValueAsText),
  [KEY_OPERAND]: countAsPropertyKey,
  [NUMBER_OPERAND]: countAsNumber,
  [SPREAD_OPERAND]: unchanged(chargeSpread),
  [LIST_SPREAD_OPERAND]: unchanged(chargeSpreadInList),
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
    for (const [name, count] of Object.entries(COUNTING_OPERATORS)) {
      engineOperators.set(name, operators[name]);
      operators[name] = (operand: unknown) => countValueOf(operand, config, count);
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

// A part of a template, or the computed key of an object literal: JavaScript converts its value
// to a text when the template or the object is built.
function textOperand(node: unknown): unknown {
  return countedOperand(TEXT_OPERAND, node, SIZE_PER_STEP);
}

// The key of `object[key]`: JavaScript converts its value to a property key.
function keyOperand(node: unknown): unknown {
  return countedOperand(KEY_OPERAND, node, SIZE_PER_STEP);
}

// The operand of a unary `+`, `-` or `~`: JavaScript converts its value to a number. A text
// counts from its first character.
function numberOperand(node: unknown): unknown {
  return countedOperand(NUMBER_OPERAND, node, 1);
}

/**
 * The node as an operand whose value is counted when the operator converts it.
 *
 * @param shortestCountedText - The length from which a text counts in this place. A literal that
 *   counts nothing stays as it is: a value that is no text, or a shorter text.
 */
function countedOperand(
  countingOperator: string,
  node: unknown,
  shortestCountedText: number,
): unknown {
  if (node === null || node === undefined) {
    return node;
  }
  if (Array.isArray(node) && isLiteral(node)) {
    const value: unknown = node[1];
    if (typeof value !== 'string' || value.length < shortestCountedText) {
      return node;
    }
  }
  return [countingOperator, node];
}

function countValueOf(
  operand: unknown,
  config: ExpressionRunConfig,
  count: CountOfOperand,
): Evaluator {
  const valueOf = compile(operand as AST);
  const { current } = config;
  return (scope) => {
    const value: unknown = valueOf(scope);
    const run = current.run;
    return run === undefined ? value : count(run, value);
  };
}

// A count that leaves the value as it is.
function unchanged(charge: (run: ExpressionRun, value: unknown) => void): CountOfOperand {
  return (run, value) => {
    charge(run, value);
    return value;
  };
}

// -----------------------------------------------------------------------------
// Calls
// -----------------------------------------------------------------------------

function limitCall(
  engineOperator: Operator,
  config: ExpressionRunConfig,
  isOptionalCall: boolean,
): Operator {
  const { current } = config;
  return (callee: unknown, args: unknown) => {
    // `(a)` is a group, not a call.
    if (!isOptionalCall && args === undefined) {
      return engineOperator(callee, args);
    }
    // The engine takes a callee out of its group for a call, and not for an optional call.
    const member = isOptionalCall ? callee : withoutGroups(callee as AST);
    if (isMethodRead(member)) {
      return compileMethodCall(member, args, isOptionalCall, current);
    }
    const evaluate = engineOperator(callee, args);
    if (evaluate === undefined) {
      return evaluate;
    }
    return (scope) => {
      const run = current.run;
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
  current: CurrentRun,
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
    const run = current.run;
    if (run === undefined) {
      return Reflect.apply(method, receiver, values);
    }
    countSteps(run, 1);
    // The count can replace an argument that is an object in `values`.
    chargeMethodCall(run, receiver, methodName, method, values, callbackIsArrowFunction);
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

/**
 * Counts a method call before it runs.
 *
 * It converts an argument that is an object when the method converts that argument, in the order
 * of the method, and writes the value into `values`. So JavaScript does not convert the object a
 * second time, and the count is the count of the value that the method reads. A built-in method
 * of a list reads the length of the list before it converts an argument, and the conversion can
 * change the list. So such a method gets an object that it converts itself, and the count and
 * the conversion run in that place.
 */
function chargeMethodCall(
  run: ExpressionRun,
  receiver: unknown,
  methodName: string,
  method: unknown,
  values: unknown[],
  callbackIsArrowFunction: boolean,
): void {
  if (typeof receiver === 'string') {
    chargeMethodOfText(run, receiver, methodName, values);
  } else if (typeof receiver === 'number') {
    convertNumberArguments(run, methodName, values, countAsNumberArgument);
  } else if (isList(receiver)) {
    chargeMethodOfList(run, receiver, methodName, method, values, callbackIsArrowFunction);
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
    convertNumberArguments(run, methodName, values, countAsNumberArgument);
    return;
  }
  const searched = searchedTextOf(run, methodName, values);
  if (searched === undefined) {
    // `includes` throws its TypeError for a regular expression before it reads the start index.
    return;
  }
  chargeSearchInText(run, text.length, searched.length);
  if (values.length > 1) {
    values[1] = countAsNumberArgument(run, values[1]);
  }
  chargeArgumentsThatStay(run, values, 2);
}

/**
 * The text that a search method of a text searches for: JavaScript converts the searched value,
 * which is the first argument, to a text. This function writes that text into `values`.
 *
 * @returns The text, or undefined for a regular expression, which `includes` throws a
 *   `TypeError` for.
 */
function searchedTextOf(
  run: ExpressionRun,
  methodName: string,
  values: unknown[],
): string | undefined {
  const searched = values[0];
  if (typeof searched === 'string') {
    return searched;
  }
  if (methodName === 'includes' && isRegularExpression(searched)) {
    // `includes` reads `Symbol.match` of the value one time, and this check has read it. The
    // object in its place makes `includes` throw its TypeError with no second read.
    values[0] = A_REGULAR_EXPRESSION;
    return undefined;
  }
  // A value that is no object has one text, such as "1e-7" for a number.
  const text = convertToText(run, searched);
  values[0] = text;
  return text;
}

// A value that `includes` of a text reads as a regular expression.
const A_REGULAR_EXPRESSION = Object.freeze({ [Symbol.match]: true });

// The check of `includes` of a text, which accepts no regular expression as the searched value.
function isRegularExpression(value: unknown): boolean {
  if (!isObject(value)) {
    return false;
  }
  const matcher: unknown = (value as Record<symbol, unknown>)[Symbol.match];
  if (matcher !== undefined) {
    return Boolean(matcher);
  }
  // JavaScript checks what the object is, and not its prototype: a regular expression with
  // another prototype or from another realm is one too.
  if (value === RegExp.prototype) {
    return false;
  }
  try {
    // The getter of `source` throws for an object that JavaScript did not create as a regular
    // expression, except for `RegExp.prototype`.
    Reflect.get(RegExp.prototype, 'source', value);
    return true;
  } catch {
    return false;
  }
}

// The steps of a search of a text in a text, counted before the search runs.
function chargeSearchInText(run: ExpressionRun, textLength: number, searchedLength: number): void {
  // JavaScript does not search for a searched text that is longer than the text.
  if (searchedLength > textLength) {
    return;
  }
  // The searched text fits only at these places, and the search compares at no other place.
  const places = textLength - searchedLength + 1;
  if (searchedLength >= 1) {
    // An empty searched text is found at once.
    countSizeThatAddsUp(run, places, PLACES_PER_STEP_OF_A_TEXT_SEARCH);
  }
  countSizeThatAddsUp(run, places * searchedLength, CHARACTER_PAIRS_PER_STEP_OF_A_TEXT_SEARCH);
}

function chargeMethodOfList(
  run: ExpressionRun,
  list: List,
  methodName: string,
  method: unknown,
  values: unknown[],
  callbackIsArrowFunction: boolean,
): void {
  // A method with this name that a host wrote for its own list gets each argument as it is.
  const isBuiltIn = isBuiltInMethodOfList(list, methodName, method);
  if (METHODS_THAT_SEARCH.has(methodName)) {
    // JavaScript compares the searched value with each item, and converts neither.
    const searched = values[0];
    if (typeof searched === 'string' && Array.isArray(list)) {
      // The comparison with an item that is a text of the same length can be slow, and it can
      // read each character of the searched text. A typed array holds no text.
      countSizeThatAddsUp(run, list.length, ITEMS_PER_STEP_OF_A_SEARCH_FOR_A_TEXT);
      countSizeThatAddsUp(run, list.length * searched.length, COMPARED_CHARACTERS_PER_STEP);
    } else {
      countSteps(run, Math.floor(list.length / ITEMS_PER_STEP_OF_A_SEARCH));
    }
    if (isBuiltIn && values.length > 1) {
      // JavaScript converts the start index only when the list has items.
      values[1] = numberArgumentOfList(run, values[1]);
      chargeArgumentsThatStay(run, values, 2);
    } else {
      chargeArgumentsThatStay(run, values, 1);
    }
    return;
  }
  chargeRead(run, list.length);
  if (METHODS_WITH_A_CALLBACK.has(methodName)) {
    if (!callbackIsArrowFunction) {
      // An arrow function counts each of its calls. The method calls any other function one
      // time for each item at most.
      countSteps(run, list.length);
    }
    if (isBuiltIn && methodName === 'map' && !Array.isArray(list)) {
      countEachValueOfCallback(run, values);
    }
    return;
  }
  if (methodName === 'join') {
    chargeJoin(run, list, values, isBuiltIn);
    return;
  }
  if (isBuiltIn) {
    convertNumberArguments(run, methodName, values, numberArgumentOfList);
  } else {
    chargeArgumentsThatStay(run, values, 0);
  }
}

/**
 * Counts `join` of a list. The built-in `join` reads the length of the list, converts the
 * separator to a text, and then converts the items. The `join` of a host gets the separator as
 * it is, so the count runs no conversion for it.
 */
function chargeJoin(run: ExpressionRun, list: List, values: unknown[], isBuiltIn: boolean): void {
  const separator = values[0];
  if (!isBuiltIn) {
    chargeTextOfList(run, list, lengthOfSeparatorOfHost(run, separator), false);
    return;
  }
  if (typeof separator === 'symbol') {
    // `join` throws its TypeError when it converts the separator, before it reads an item.
    return;
  }
  if (isObject(separator)) {
    // The conversion of the separator can change the list, so it runs in the place of
    // JavaScript, and the measure of the items after it.
    values[0] = convertedByTheMethod(() => {
      const converted = convertObject(run, separator, 'string');
      if (typeof converted !== 'symbol') {
        chargeTextOfList(run, list, String(converted).length, true);
      }
      // `join` writes this value as a text, and throws its TypeError for a symbol.
      return converted;
    });
    return;
  }
  if (separator === undefined) {
    // Without a separator, `join` writes a comma.
    chargeTextOfList(run, list, 1, true);
    return;
  }
  // A value that is no object has one text, such as "1e-7" for a number. `join` gets that text, so
  // V8 writes it one time.
  const separatorText = String(separator);
  chargeNumberAsText(run, separator, separatorText);
  values[0] = separatorText;
  chargeTextOfList(run, list, separatorText.length, true);
}

/**
 * An argument that the method converts itself. The method calls its `Symbol.toPrimitive`, so the
 * count and the conversion of the value run in the place of JavaScript.
 *
 * @param convert - Counts the value and converts it to a value that is no object.
 * @returns The object for the method.
 */
function convertedByTheMethod(convert: () => unknown): object {
  return { [Symbol.toPrimitive]: convert };
}

/**
 * Counts an argument that a built-in method of a list converts to a number. The method reads the
 * length of the list first, and the conversion of an object can change the list. A search in a
 * list without items converts no start index.
 *
 * @returns The argument for the method: the value itself, or for an object or a text an object
 *   that runs the count and the conversion when the method converts it.
 */
function numberArgumentOfList(run: ExpressionRun, value: unknown): unknown {
  if (isObject(value) || typeof value === 'string') {
    return convertedByTheMethod(() => countAsNumber(run, value));
  }
  // The method converts any other value, and throws its TypeError for a symbol or a `BigInt`.
  return value;
}

// True for the method that JavaScript gives an array or a typed array.
function isBuiltInMethodOfList(list: List, methodName: string, method: unknown): boolean {
  const prototype = Array.isArray(list) ? Array.prototype : TYPED_ARRAY_PROTOTYPE;
  return method === (prototype as Record<string, unknown>)[methodName];
}

// `map` of a typed array converts each value of its function to a number, between two calls of
// the function. So `map` gets a function that counts each value and converts an object.
function countEachValueOfCallback(run: ExpressionRun, values: unknown[]): void {
  const callback = values[0];
  if (typeof callback !== 'function') {
    // `map` throws its TypeError.
    return;
  }
  values[0] = function (this: unknown, ...args: unknown[]): unknown {
    return countAsNumber(run, Reflect.apply(callback, this, args));
  };
}

// `slice`, `at` and `toFixed` convert their first arguments to numbers, in their order.
function convertNumberArguments(
  run: ExpressionRun,
  methodName: string,
  values: unknown[],
  convertArgument: (run: ExpressionRun, value: unknown) => unknown,
): void {
  const converted = Math.min(NUMBER_ARGUMENTS_OF_METHOD.get(methodName) ?? 0, values.length);
  for (let index = 0; index < converted; index += 1) {
    values[index] = convertArgument(run, values[index]);
  }
  chargeArgumentsThatStay(run, values, converted);
}

/**
 * Counts an argument that a method converts to a number, and converts an object.
 *
 * @returns The argument for the method. For an object it is the number, and not the value that
 *   the conversion of the object gives: that value can be `undefined`, which a method reads as an
 *   argument that is not given, such as the end of `slice`.
 */
function countAsNumberArgument(run: ExpressionRun, value: unknown): unknown {
  const converted = countAsNumber(run, value);
  if (typeof converted === 'bigint') {
    // The method throws here, before it converts the next argument.
    throw new TypeError('Cannot convert a BigInt value to a number');
  }
  return isObject(value) ? Number(converted) : converted;
}

// The limit code does not know whether the method reads these arguments. Each one counts as a
// value that is converted to a number, and the method gets it as it is. JavaScript may never
// convert such a value, so the count runs no conversion of an object.
function chargeArgumentsThatStay(run: ExpressionRun, values: unknown[], first: number): void {
  for (let index = first; index < values.length; index += 1) {
    const value = values[index];
    if (typeof value === 'string') {
      chargeTextAsNumber(run, value);
    } else if (isList(value)) {
      chargeTextOfList(run, value, 1, false);
    } else if (isObject(value)) {
      countSteps(run, 1);
    }
  }
}

// The length of the separator of the `join` of a host, which gets the separator as it is. Only
// a conversion gives the text of an object other than a list, so such an object counts 1 step
// and no characters.
function lengthOfSeparatorOfHost(run: ExpressionRun, separator: unknown): number {
  if (separator === undefined) {
    return 1;
  }
  if (isList(separator)) {
    return chargeTextOfList(run, separator, 1, false);
  }
  if (isObject(separator)) {
    countSteps(run, 1);
    return 0;
  }
  const separatorText = String(separator);
  chargeNumberAsText(run, separator, separatorText);
  return separatorText.length;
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
    if (typeof receiver === 'number' && typeof result === 'string') {
      // `toFixed` writes the number as a text.
      chargeNumberAsText(run, receiver, result);
    }
    if (
      typeof receiver === 'string' &&
      typeof result === 'string' &&
      METHODS_THAT_TRIM.has(methodName)
    ) {
      // `trim` reads each character that it removes, and only its result gives their count.
      countSteps(run, Math.floor((receiver.length - result.length) / REMOVED_CHARACTERS_PER_STEP));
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
    const { current } = config;
    return (scope) => {
      const arrowFunction = functionOf(scope) as (...args: unknown[]) => unknown;
      return (...args: unknown[]): unknown => {
        const run = current.run;
        if (run === undefined || isInOuterComputation(run)) {
          // No evaluation with the policy of this expression runs: a host, such as a widget,
          // calls the function later, or only an evaluation with the other policy runs. Or the
          // evaluation that runs belongs to another form, which called this one. The call gets a
          // count of its own, and the call counts in it.
          return runWithLimits(
            config,
            () => {
              const ownRun = current.run;
              if (ownRun !== undefined) {
                countSteps(ownRun, stepsOfOneCall);
              }
              return arrowFunction(...args);
            },
            undefined,
          );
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

function limitListOrMemberRead(engineOperator: Operator, config: ExpressionRunConfig): Operator {
  const { current } = config;
  return (first: unknown, second: unknown) => {
    if (second !== undefined) {
      // `object[key]`. The engine evaluates and converts the key before it evaluates the object.
      return engineOperator(first, keyOperand(second));
    }
    const items = listItems(first as AST | null);
    const listOf = engineOperator([',', ...items.map(countedListItem)], second);
    const writtenItems = items.filter((item) => !isSpread(item)).length;
    if (listOf === undefined || writtenItems === 0) {
      return listOf;
    }
    return (scope) => {
      const run = current.run;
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

function limitObject(engineOperator: Operator, config: ExpressionRunConfig): Operator {
  const { current } = config;
  return (body: unknown, second: unknown) => {
    const objectOf = engineOperator(body, second);
    // A spread counts its keys when it runs.
    const writtenKeys = listItems(body as AST).filter((entry) => !isSpread(entry)).length;
    if (objectOf === undefined || second !== undefined || writtenKeys === 0) {
      return objectOf;
    }
    return (scope) => {
      const run = current.run;
      if (run !== undefined) {
        countBuiltSize(run, writtenKeys);
      }
      return objectOf(scope);
    };
  };
}

// The engine reads every part and then writes the text with `join('')`. This operator does the
// same, and it counts the text before the join writes it. So it does not use the engine operator.
function limitTemplate(_engineOperator: Operator, config: ExpressionRunConfig): Operator {
  const { current } = config;
  return (...parts: unknown[]) => {
    const valueOfEachPart = parts.map((part) => compile(textOperand(part) as AST));
    return (scope) => {
      const values = valueOfEachPart.map((valueOf) => valueOf(scope) as unknown);
      const run = current.run;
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
      for (let index = 0; index < values.length; index += 1) {
        chargeNumberAsText(run, values[index], texts[index]);
      }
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

function limitPlus(engineOperator: Operator, config: ExpressionRunConfig): Operator {
  const { current } = config;
  return (leftNode: unknown, rightNode: unknown) => {
    if (rightNode === undefined) {
      // `+a` converts its operand to a number.
      return engineOperator(numberOperand(leftNode), rightNode);
    }
    // Only the text of the outermost `+` of a chain leaves the chain.
    const isOutermost = !compilesOperandOfPlus;
    const leftOf = compileOperandOfPlus(leftNode);
    const rightOf = compileOperandOfPlus(rightNode);
    const leftIsCounted = buildsText(leftNode);
    const rightIsCounted = buildsText(rightNode);
    return (scope) => {
      const left = leftOf(scope);
      const right = rightOf(scope);
      const run = current.run;
      if (run === undefined || (typeof left === 'number' && typeof right === 'number')) {
        return left + right;
      }
      // JavaScript converts an object one time here, and the text that `+` builds is counted.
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
        // V8 keeps the text of a number that it wrote, so this second conversion is a read.
        chargeNumberAsText(run, left);
        chargeNumberAsText(run, right);
        if (isOutermost && sum.length >= SHORTEST_TEXT_IN_PARTS) {
          // V8 keeps the text of a `+` as a pair of its two parts. A comparison that ends at the
          // first character reads all the pairs each time, and this read joins them.
          JOINED_TEXT.firstCharacter = sum.charCodeAt(0);
        }
      }
      return sum;
    };
  };
}

function compileOperandOfPlus(node: unknown): Evaluator {
  const outer = compilesOperandOfPlus;
  compilesOperandOfPlus = isPlusOfTwoOperands(node);
  try {
    return compile(node as AST);
  } finally {
    compilesOperandOfPlus = outer;
  }
}

// A `+` of two operands or a template, also in a group.
function buildsText(node: unknown): boolean {
  const inner = withoutGroups(node as AST);
  return isPlusOfTwoOperands(inner) || (Array.isArray(inner) && inner[0] === '`');
}

// `a + b`, also in a group, and not `+a`.
function isPlusOfTwoOperands(node: unknown): boolean {
  const inner = withoutGroups(node as AST);
  return Array.isArray(inner) && inner[0] === '+' && inner.length === 3;
}

// -----------------------------------------------------------------------------
// Operators of two operands
// -----------------------------------------------------------------------------

/**
 * An operator that this module evaluates in place of the engine. The engine has no other code for
 * it than the operator of JavaScript.
 *
 * JavaScript evaluates both operands before it converts one. So the count and the conversion of
 * an operand that is an object come after both evaluations, the left operand first.
 */
function limitBinaryOperator(
  operation: BinaryOperation,
  computeWithCount: ComputeWithCount,
): OperatorLimit {
  return (_engineOperator, config) => {
    const { current } = config;
    return (leftNode: unknown, rightNode: unknown) => {
      const leftOf = compile(leftNode as AST);
      const rightOf = compile(rightNode as AST);
      return (scope) => {
        const left: unknown = leftOf(scope);
        const right: unknown = rightOf(scope);
        const run = current.run;
        // Two numbers have no content to count.
        if (run === undefined || (typeof left === 'number' && typeof right === 'number')) {
          return operation(left, right);
        }
        return computeWithCount(run, left, right, operation);
      };
    };
  };
}

// `-`, `*`, `/`, `%`, `**` and the bit operators convert each operand to a number.
function limitArithmetic(operation: BinaryOperation): OperatorLimit {
  const limitBinary = limitBinaryOperator(operation, computeArithmetic);
  return (engineOperator, config) => {
    const binaryOperator = limitBinary(engineOperator, config);
    return (leftNode: unknown, rightNode: unknown) =>
      rightNode === undefined
        ? // `-a` has one operand, which the engine applies its operator to.
          engineOperator(numberOperand(leftNode), rightNode)
        : binaryOperator(leftNode, rightNode);
  };
}

function computeArithmetic(
  run: ExpressionRun,
  left: unknown,
  right: unknown,
  operation: BinaryOperation,
): unknown {
  const convertedLeft = countAsNumber(run, left);
  return operation(convertedLeft, countAsNumber(run, right));
}

// `===` and `!==` convert no operand.
function computeStrictEquality(
  run: ExpressionRun,
  left: unknown,
  right: unknown,
  operation: BinaryOperation,
): unknown {
  chargeStrictEquality(run, left, right);
  return operation(left, right);
}

// `===` and `!==` read characters only for two texts of the same length.
function chargeStrictEquality(run: ExpressionRun, left: unknown, right: unknown): void {
  if (typeof left === 'string' && typeof right === 'string' && left.length === right.length) {
    countSizeThatAddsUp(run, left.length, COMPARED_CHARACTERS_PER_STEP);
  }
}

// `==` and `!=` convert an object only for a comparison with a value that is no object, and not
// with `null` or `undefined`.
function computeLooseEquality(
  run: ExpressionRun,
  left: unknown,
  right: unknown,
  operation: BinaryOperation,
): unknown {
  if (left === null || left === undefined || right === null || right === undefined) {
    return operation(left, right);
  }
  const convertedLeft = isObject(right) ? left : convertObject(run, left, 'default');
  const convertedRight = isObject(left) ? right : convertObject(run, right, 'default');
  if (typeof convertedLeft === 'string' && typeof convertedRight === 'string') {
    chargeStrictEquality(run, convertedLeft, convertedRight);
  } else {
    chargeTextComparedAsNumber(run, convertedLeft, left);
    chargeTextComparedAsNumber(run, convertedRight, right);
  }
  return operation(convertedLeft, convertedRight);
}

// `<`, `>`, `<=` and `>=` convert an object to a number or to a text. They compare two texts
// character by character, and they convert any other operand to a number.
function computeOrder(
  run: ExpressionRun,
  left: unknown,
  right: unknown,
  operation: BinaryOperation,
): unknown {
  const convertedLeft = convertObject(run, left, 'number');
  const convertedRight = convertObject(run, right, 'number');
  if (typeof convertedLeft === 'string' && typeof convertedRight === 'string') {
    countSizeThatAddsUp(
      run,
      Math.min(convertedLeft.length, convertedRight.length),
      COMPARED_CHARACTERS_PER_STEP,
    );
  } else {
    chargeTextComparedAsNumber(run, convertedLeft, left);
    chargeTextComparedAsNumber(run, convertedRight, right);
  }
  return operation(convertedLeft, convertedRight);
}

// One operand of a comparison with a value that is no text: JavaScript converts a text to a
// number. The text of a list is counted when the list is measured.
function chargeTextComparedAsNumber(
  run: ExpressionRun,
  converted: unknown,
  operand: unknown,
): void {
  if (typeof converted === 'string' && !isList(operand)) {
    chargeTextAsNumber(run, converted);
  }
}

// `key in object` converts the key to a property key, and only when the right operand is an
// object. So the conversion comes after both evaluations.
function limitIn(_engineOperator: Operator, config: ExpressionRunConfig): Operator {
  const { current } = config;
  return (keyNode: unknown, objectNode: unknown) => {
    const keyOf = compile(keyNode as AST);
    const objectOf = compile(objectNode as AST);
    return (scope) => {
      const key: unknown = keyOf(scope);
      const object: unknown = objectOf(scope);
      const run = current.run;
      if (run === undefined || !isObject(object)) {
        // Without an object, JavaScript throws its TypeError here.
        return (key as PropertyKey) in (object as object);
      }
      return (countAsPropertyKey(run, key) as PropertyKey) in object;
    };
  };
}

// -----------------------------------------------------------------------------
// Values
// -----------------------------------------------------------------------------

function isList(value: unknown): value is List {
  try {
    return Array.isArray(value) || (ArrayBuffer.isView(value) && !(value instanceof DataView));
  } catch {
    // `Array.isArray` throws for a revoked `Proxy`. The engine throws its own error only where
    // it reads the value, and a method can ignore an argument.
    return false;
  }
}

function isObject(value: unknown): value is object {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

// A value that JavaScript converts to a text later: a text is only read.
function chargeValueAsText(run: ExpressionRun, value: unknown): void {
  if (typeof value === 'string') {
    chargeRead(run, value.length);
  } else {
    chargeConvertedObject(run, value);
  }
}

/**
 * Counts a value that JavaScript converts to a number in this place, and converts an object.
 *
 * @returns The value for the operator or the method: the value itself, or the value that the
 *   conversion of an object gives.
 */
function countAsNumber(run: ExpressionRun, value: unknown): unknown {
  if (typeof value === 'string') {
    chargeTextAsNumber(run, value);
    return value;
  }
  const converted = convertObject(run, value, 'number');
  if (typeof converted === 'symbol') {
    // JavaScript throws here, before it converts the next operand or argument.
    throw new TypeError('Cannot convert a Symbol value to a number');
  }
  // The text of a list is counted when the list is measured.
  if (typeof converted === 'string' && !isList(value)) {
    chargeTextAsNumber(run, converted);
  }
  return converted;
}

/**
 * Counts a value that JavaScript converts to a property key in this place, and converts an
 * object.
 *
 * @returns The key: the value itself, or the value that the conversion of an object gives.
 */
function countAsPropertyKey(run: ExpressionRun, value: unknown): unknown {
  if (typeof value === 'string') {
    chargeRead(run, value.length);
    return value;
  }
  const converted = convertObject(run, value, 'string');
  if (typeof converted === 'number' && !Number.isSafeInteger(converted)) {
    // JavaScript writes such a key as a text. With the text as the key, V8 writes it one time.
    const text = String(converted);
    chargeNumberAsText(run, converted, text);
    return text;
  }
  // The text of a list is counted when the list is measured.
  if (typeof converted === 'string' && !isList(value)) {
    chargeRead(run, converted.length);
  }
  return converted;
}

/**
 * Counts a value that a method converts to a text in this place, and converts it.
 *
 * @returns The text that the method reads.
 */
function convertToText(run: ExpressionRun, value: unknown): string {
  const converted = convertObject(run, value, 'string');
  if (typeof converted === 'symbol') {
    // The method throws here, before it converts the next argument.
    throw new TypeError('Cannot convert a Symbol value to a string');
  }
  const text = String(converted);
  chargeNumberAsText(run, converted, text);
  return text;
}

function chargeTextAsNumber(run: ExpressionRun, text: string): void {
  countSizeThatAddsUp(run, text.length, CHARACTERS_PER_STEP_OF_A_NUMBER);
  if (text.length >= SHORTEST_TEXT_OF_A_SLOW_NUMBER) {
    countSteps(run, 1);
  }
}

/**
 * Counts the text that JavaScript writes for a value that is a number and no safe integer.
 *
 * @param text - That text, when the caller has it already.
 * @param conversions - How many times the text is written.
 */
function chargeNumberAsText(
  run: ExpressionRun,
  value: unknown,
  text?: string,
  conversions = 1,
): void {
  if (typeof value !== 'number' || Number.isSafeInteger(value)) {
    return;
  }
  const length = (text ?? String(value)).length;
  countSizeThatAddsUp(run, length * conversions, CHARACTERS_PER_STEP_OF_THE_TEXT_OF_A_NUMBER);
}

// An object that JavaScript converts later, in a place where the text that it builds is counted
// or where a method gets the object as it is. JavaScript converts a list item by item. Any other
// object, such as a Date, is one conversion.
function chargeConvertedObject(run: ExpressionRun, value: unknown): void {
  if (!isObject(value)) {
    return;
  }
  if (isList(value)) {
    chargeTextOfList(run, value, 1, true);
  } else {
    countSteps(run, 1);
  }
}

/**
 * Counts an object that JavaScript converts in this place, and runs the conversion. The operator
 * or the method then gets a value that is no object, so JavaScript does not convert the object a
 * second time, and the caller can count the value that the conversion gives.
 *
 * @param value - The value of the operand or the argument.
 * @param hint - The kind of value that JavaScript asks the object for in this place.
 * @returns The value itself when it is no object. If not, the value of the conversion.
 */
function convertObject(run: ExpressionRun, value: unknown, hint: ConversionHint): unknown {
  if (!isObject(value)) {
    return value;
  }
  // The same count as for an object that JavaScript converts later.
  chargeConvertedObject(run, value);
  return primitiveOf(value, hint);
}

/**
 * Converts an object to a value that is no object, with the steps of JavaScript: the function
 * `Symbol.toPrimitive` of the object, or its `valueOf` and its `toString` in the order of the
 * hint.
 *
 * @throws A `TypeError` when no function gives a value that is no object, as JavaScript does.
 */
function primitiveOf(value: object, hint: ConversionHint): unknown {
  const convert: unknown = (value as Record<symbol, unknown>)[Symbol.toPrimitive];
  if (convert !== undefined && convert !== null) {
    if (typeof convert !== 'function') {
      throw new TypeError('Symbol.toPrimitive is not a function');
    }
    const converted: unknown = Reflect.apply(convert, value, [hint]);
    if (isObject(converted)) {
      throw new TypeError('Cannot convert object to primitive value');
    }
    return converted;
  }
  const names = hint === 'string' ? CONVERSIONS_TO_A_TEXT : CONVERSIONS_TO_A_NUMBER;
  for (const name of names) {
    const method: unknown = (value as Record<string, unknown>)[name];
    if (typeof method === 'function') {
      const converted: unknown = Reflect.apply(method, value, []);
      if (!isObject(converted)) {
        return converted;
      }
    }
  }
  throw new TypeError('Cannot convert object to primitive value');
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
 * @param convertsItems - False for a list that a method gets as it is and may never convert. The
 *   measure then runs no conversion of an item, and an object item counts no characters.
 * @returns The length of the text, or 0 when the measure of a `warn` expression ends at an error.
 */
function chargeTextOfList(
  run: ExpressionRun,
  list: List,
  separatorLength: number,
  convertsItems: boolean,
): number {
  let length: number;
  try {
    length = measureTextOfList(run, list, separatorLength, convertsItems);
  } catch (error) {
    if (run.config.policy === 'strict') {
      throw error;
    }
    // Outside dev mode a `warn` expression has no measure. JavaScript converts the list next, as
    // there, and throws its own error.
    return 0;
  }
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
function measureTextOfList(
  run: ExpressionRun,
  list: List,
  separatorLength: number,
  convertsItems: boolean,
): number {
  const { listsInConversion } = run.config.current;
  if (listsInConversion.length > 0) {
    // JavaScript compares the list with each list that it converts now, also when the `toString`
    // of an item starts this conversion. A list inside its own conversion is an empty text.
    countSteps(run, listsInConversion.length);
    if (listsInConversion.includes(list)) {
      return 0;
    }
  }
  // JavaScript reads the length one time, so it reads no item that the read of an item adds.
  const itemCount = list.length;
  // Before the read of the items: a list with more items than the steps that are left stops.
  countSteps(run, itemCount);
  let length = separatorLength * Math.max(itemCount - 1, 0);
  listsInConversion.push(list);
  try {
    for (let index = 0; index < itemCount; index += 1) {
      const item = list[index];
      if (item === null || item === undefined) {
        continue;
      }
      if (typeof item === 'string') {
        length += item.length;
      } else if (typeof item === 'object' && isList(item)) {
        length += measureTextOfList(run, item, 1, convertsItems);
      } else if (convertsItems || !isObject(item)) {
        length += lengthAsText(run, item);
      }
      if (length > run.builtSizeLeft) {
        // The text passes the limit already. A read of the other items would only cost time.
        countBuiltSize(run, length);
      }
    }
  } finally {
    // A host function can catch an error of the measure, and the evaluation goes on.
    listsInConversion.pop();
  }
  return length;
}

// The measure converts the items in the order of JavaScript, so the error of a conversion is the
// error that JavaScript throws for the list, and no later item is converted.
function lengthAsText(run: ExpressionRun, value: unknown): number {
  let text: string;
  try {
    text = String(value);
  } catch (error) {
    // A host function can catch the error of a limit in the conversion and throw another error.
    throw run.failure ?? error;
  }
  // The measure writes the text of a number, and JavaScript writes it again.
  chargeNumberAsText(run, value, text, 2);
  return text.length;
}

// -----------------------------------------------------------------------------
// The count
// -----------------------------------------------------------------------------

// One evaluation with a count of its own. The count of an outer evaluation of the same policy
// goes on after it. The two use one budget when they are in one computation.
function runWithLimits<Argument, Result>(
  config: ExpressionRunConfig,
  evaluate: (argument: Argument) => Result,
  argument: Argument,
): Result {
  const { current } = config;
  const outerRun = current.run;
  const isStrict = config.policy === 'strict';
  const budget = isStrict ? currentBudget() : undefined;
  if (budget !== undefined) {
    // It throws after a limit.
    chargeStepsOfForm(1);
  }
  // A `warn` expression prints one warning. After it, a count has no use. Outside dev mode it has
  // no count, so it has none while a `strict` evaluation runs.
  const hasCount = !config.warned && (isStrict || CURRENT_STRICT_RUN.run === undefined);
  const run: ExpressionRun | undefined = hasCount
    ? {
        config,
        stepsLeft: config.limits.maxSteps,
        builtSizeLeft: config.limits.maxBuiltSize,
        thousandthsOfAStep: 0,
        failure: undefined,
        share: undefined,
      }
    : undefined;
  const outerShare = outerRun?.share?.budget === budget ? outerRun?.share : undefined;
  if (budget !== undefined && run !== undefined) {
    if (outerRun !== undefined && outerShare !== undefined) {
      chargeBudget(outerRun, outerShare);
    }
    run.share = {
      budget,
      stepsAboveBudget: 0,
      builtSizeAboveBudget: 0,
      chargedStepsLeft: 0,
      chargedBuiltSizeLeft: 0,
    };
    limitToBudget(run, run.share);
  }
  // A `strict` evaluation hides the `warn` evaluation that runs, until it ends.
  const outerWarnRun = CURRENT_WARN_RUN.run;
  if (isStrict) {
    CURRENT_WARN_RUN.run = undefined;
  }
  current.run = run;
  let result: Result;
  try {
    result = evaluate(argument);
  } catch (error) {
    // A host function can catch the error of a limit and throw another error.
    throw run?.failure ?? budget?.failure ?? (isStrict ? withShortMessage(error) : error);
  } finally {
    if (run?.share !== undefined) {
      chargeBudget(run, run.share);
      if (outerRun !== undefined && outerShare !== undefined) {
        limitToBudget(outerRun, outerShare);
      }
    }
    current.run = outerRun;
    if (isStrict) {
      CURRENT_WARN_RUN.run = outerWarnRun;
    }
  }
  if (run?.failure !== undefined) {
    // A host function caught the error of a limit and returned a value.
    throw run.failure;
  }
  if (budget?.failure !== undefined) {
    // A host function ran another evaluation, and it caught the error of the budget.
    throw budget.failure;
  }
  return result;
}

/** True when a host function of the evaluation started the computation that runs now. */
function isInOuterComputation(run: ExpressionRun): boolean {
  return run.share !== undefined && run.share.budget !== currentBudget();
}

/**
 * JavaScript writes a property key into the message of an error, and the key can be a long text of
 * the data. Each widget with an error keeps its message.
 */
function withShortMessage(error: unknown): unknown {
  if (error instanceof ExpressionRejectedError) {
    // The form reads the code of this error. Its message quotes the definition and not the data.
    return error;
  }
  try {
    if (error instanceof Error && error.message.length > LONGEST_ERROR_MESSAGE) {
      // `join` writes a new text. The text of `slice` alone keeps the complete message in memory.
      const start = Array.from(error.message.slice(0, LONGEST_ERROR_MESSAGE)).join('');
      return new Error(`${start}...`);
    }
  } catch {
    // Code of the host can throw a value whose reads throw.
  }
  return error;
}

/** Takes from the budget what the evaluation used since the last charge. */
function chargeBudget(run: ExpressionRun, share: BudgetShare): void {
  const { budget } = share;
  budget.stepsLeft -= share.chargedStepsLeft - countThatIsLeft(run.stepsLeft);
  budget.builtSizeLeft -= share.chargedBuiltSizeLeft - countThatIsLeft(run.builtSizeLeft);
}

/**
 * An evaluation that a limit stopped has used all that it had, and not the work that it did not
 * start. Its count is below zero, -Infinity or `NaN`.
 */
function countThatIsLeft(count: number): number {
  return count >= 0 ? count : 0;
}

/** Lowers what the evaluation can still use to what the budget has. */
function limitToBudget(run: ExpressionRun, share: BudgetShare): void {
  const { budget } = share;
  const ownStepsLeft = run.stepsLeft + share.stepsAboveBudget;
  const ownBuiltSizeLeft = run.builtSizeLeft + share.builtSizeAboveBudget;
  run.stepsLeft = Math.min(ownStepsLeft, budget.stepsLeft);
  run.builtSizeLeft = Math.min(ownBuiltSizeLeft, budget.builtSizeLeft);
  share.stepsAboveBudget = ownStepsLeft - run.stepsLeft;
  share.builtSizeAboveBudget = ownBuiltSizeLeft - run.builtSizeLeft;
  share.chargedStepsLeft = countThatIsLeft(run.stepsLeft);
  share.chargedBuiltSizeLeft = countThatIsLeft(run.builtSizeLeft);
}

// The steps of a read of `size` characters or items.
function chargeRead(run: ExpressionRun, size: number): void {
  if (size >= SIZE_PER_STEP) {
    countSteps(run, Math.floor(size / SIZE_PER_STEP));
  }
}

/**
 * Counts `size` characters, items, places or pairs of characters at a rate of `sizePerStep` for
 * one step, and keeps the part below one step for the next count. So an arrow function cannot
 * repeat an operation on a short text with no count. Each rate divides 1000, so the count is a
 * whole number of thousandths.
 */
function countSizeThatAddsUp(run: ExpressionRun, size: number, sizePerStep: number): void {
  const thousandths = run.thousandthsOfAStep + size * (THOUSANDTHS_OF_ONE_STEP / sizePerStep);
  if (!Number.isFinite(thousandths)) {
    // The length of a host list can be Infinity or no number. No count can bound that work.
    run.thousandthsOfAStep = 0;
    countSteps(run, Infinity);
    return;
  }
  const lessThanOneStep = thousandths % THOUSANDTHS_OF_ONE_STEP;
  run.thousandthsOfAStep = lessThanOneStep;
  countSteps(run, (thousandths - lessThanOneStep) / THOUSANDTHS_OF_ONE_STEP);
}

// A count of a length of the host that is no number makes `NaN`, which stops the evaluation too.
function countSteps(run: ExpressionRun, steps: number): void {
  run.stepsLeft -= steps;
  if (!(run.stepsLeft >= 0)) {
    reachLimit(run, 'EXPRESSION_TOO_MANY_STEPS');
  }
}

function countBuiltSize(run: ExpressionRun, size: number): void {
  run.builtSizeLeft -= size;
  if (!(run.builtSizeLeft >= 0)) {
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
  const { share } = run;
  if (share !== undefined && !isOverOwnLimit(run, share)) {
    const limit = code === 'EXPRESSION_TOO_MANY_STEPS' ? 'steps' : 'builtSize';
    run.failure = stopComputation(share.budget, limit);
    throw run.failure;
  }
  const { maxSteps, maxBuiltSize } = config.limits;
  const message =
    code === 'EXPRESSION_TOO_MANY_STEPS'
      ? `The evaluation used more than ${maxSteps} steps. A call counts 1 step. Each call of an arrow function counts 1 step, and about 1 more for each ${UNITS_PER_STEP_OF_A_CALL} names, operators and literals of the function. A text or a list whose content is read counts 1 step or more for each ${SIZE_PER_STEP} characters or items, and a list that is converted to a text counts 1 step for each item. A number that is not a safe integer, such as 19.99, counts up to 1 step for each character of its text where it is written as a text. Do less work in one expression, or move the work into a host function called with $fn.<name>(...).`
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

/** False when the evaluation used only the rest of the budget, and no limit of its own. */
function isOverOwnLimit(run: ExpressionRun, share: BudgetShare): boolean {
  return !(
    run.stepsLeft + share.stepsAboveBudget >= 0 &&
    run.builtSizeLeft + share.builtSizeAboveBudget >= 0
  );
}
