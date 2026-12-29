import { type AST } from 'subscript/justin';
import { errorCodes } from '../errors.js';
import { isLiteral, listItems, withoutGroups } from './expression-ast.js';
import { parseExpression } from './parse-expression.js';

/**
 * How the runtime treats the issues {@link checkExpression} finds, and an evaluation that passes
 * a run limit (`EXPRESSION_RUN_LIMITS`).
 *
 * - `warn` (the default): an issue that can run code or write data makes the expression fail.
 *   Any other issue, and an evaluation that passes a run limit, prints one warning in dev mode,
 *   and the expression runs.
 * - `strict`: every issue makes the expression fail, and an evaluation stops at a run limit.
 */
export type ExpressionPolicy = 'strict' | 'warn';

/**
 * The kind of an {@link ExpressionIssue}.
 *
 * - `EXPRESSION_REJECTED`: the expression uses syntax that the check does not allow.
 * - `EXPRESSION_PARSE_ERROR`: the expression does not parse.
 * - `EXPRESSION_TOO_LARGE`: the expression is over one of the {@link EXPRESSION_LIMITS}.
 * - `EXPRESSION_TOO_MANY_STEPS`: one evaluation used more steps than
 *   `EXPRESSION_RUN_LIMITS.maxSteps`. Only an evaluation reports it, never the check.
 * - `EXPRESSION_BUILDS_TOO_MUCH`: one evaluation built more characters, list items and object
 *   keys than `EXPRESSION_RUN_LIMITS.maxBuiltSize`. Only an evaluation reports it, never the
 *   check.
 */
export type ExpressionIssueCode =
  | 'EXPRESSION_REJECTED'
  | 'EXPRESSION_PARSE_ERROR'
  | 'EXPRESSION_TOO_LARGE'
  | 'EXPRESSION_TOO_MANY_STEPS'
  | 'EXPRESSION_BUILDS_TOO_MUCH';

/** One problem that {@link checkExpression} found in an expression. */
export type ExpressionIssue = {
  code: ExpressionIssueCode;
  /** The expression as written. */
  expression: string;
  /** Names the rejected node and the reason. */
  message: string;
  /**
   * `every-policy`: the expression fails with both policies, because the node can run code or
   * write data. `strict-policy`: the expression fails with the `strict` policy, and the `warn`
   * policy prints a warning and runs it.
   */
  failsIn: 'every-policy' | 'strict-policy';
};

/**
 * Thrown when an expression fails with the policy of the form: at the compile when the
 * expression check rejects it, and by an evaluation that passes a run limit with the `strict`
 * policy. The derive turns it into an error of its widget with the `code` of this error. For an
 * expression of `states` it turns it into an errored `formHealth` with that code.
 */
export class ExpressionRejectedError extends Error {
  readonly code = errorCodes.expressionRejectedError;
  override name = 'ExpressionRejectedError';
  readonly issue: ExpressionIssue;

  constructor(issue: ExpressionIssue) {
    super(`Rejected expression "${issue.expression}": [${issue.code}] ${issue.message}`);
    this.issue = issue;
  }
}

/**
 * The developer warning for an expression that runs with the `warn` policy and has issues.
 *
 * @param expression - The expression as written.
 * @param issues - The issues of the expression. None of them fails with the `warn` policy.
 * @returns The text for the console.
 */
export function expressionWarning(expression: string, issues: ExpressionIssue[]): string {
  const messages = issues.map((issue) => issue.message).join(' ');
  return `[GolemUI] Expression "${expression}" fails with expressionPolicy 'strict': ${messages}`;
}

/**
 * Size limits for one expression. Each limit is twice the largest value measured in the
 * repository mocks, rounded up to one significant digit. `check-expression.spec.ts` measures
 * the mocks again on every run.
 */
export const EXPRESSION_LIMITS = {
  /** Characters of the expression as written. */
  maxLength: 400,
  /** AST nodes. Groups `( )` and property names do not count. */
  maxNodes: 80,
  /** Nesting depth of the AST. The root node has depth 1. */
  maxDepth: 30,
} as const;

/** The size of one expression, counted the same way as {@link EXPRESSION_LIMITS}. */
export type ExpressionSize = {
  length: number;
  nodes: number;
  depth: number;
};

/** The methods an expression can call on any value. Each one reads a value and returns a new one. */
export const ALLOWED_EXPRESSION_METHODS: readonly string[] = [
  'map',
  'filter',
  'reduce',
  'find',
  'some',
  'every',
  'includes',
  'indexOf',
  'join',
  'slice',
  'at',
  'toFixed',
  'toUpperCase',
  'toLowerCase',
  'trim',
];
const ALLOWED_METHOD_SET = new Set(ALLOWED_EXPRESSION_METHODS);

// Methods that change the value they are called on, so a call writes into the data.
const ARRAY_WRITE_METHODS = new Set([
  'push',
  'pop',
  'shift',
  'unshift',
  'splice',
  'sort',
  'reverse',
  'fill',
  'copyWithin',
]);

// Map, Set, WeakMap and WeakSet. Immutable libraries use some of these names for reads (dayjs
// `add`, Immutable.js `set`), but the check sees only the name, not the type of the value.
const COLLECTION_WRITE_METHODS = new Set([
  'set',
  'add',
  'delete',
  'clear',
  'getOrInsert',
  'getOrInsertComputed',
]);

const DATE_WRITE_METHODS = new Set([
  'setFullYear',
  'setMonth',
  'setDate',
  'setHours',
  'setMinutes',
  'setSeconds',
  'setMilliseconds',
  'setTime',
  'setYear',
  'setUTCFullYear',
  'setUTCMonth',
  'setUTCDate',
  'setUTCHours',
  'setUTCMinutes',
  'setUTCSeconds',
  'setUTCMilliseconds',
]);

// Names that reach the Function constructor or an object prototype.
const FORBIDDEN_NAMES = new Set([
  'constructor',
  'prototype',
  '__proto__',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

// An arrow parameter with one of these names hides the scope value inside the function body,
// and then `$fn.name(...)` could call any function.
/** The scope values that core gives every expression. A name of `metaScopeRoots` is none of them. */
export const SCOPE_ROOTS: ReadonlySet<string> = new Set([
  '$form',
  '$meta',
  '$errors',
  '$formIsInvalid',
  '$fn',
  '$item',
  '$index',
  '$log',
]);

/** The operators with two operands that the check accepts. Each one only reads its operands. */
export const READ_BINARY_OPERATORS: ReadonlySet<string> = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  '**',
  '===',
  '!==',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  '&&',
  '||',
  '??',
  '&',
  '|',
  '^',
  '<<',
  '>>',
  '>>>',
  'in',
]);

/** The operators with one operand that the check accepts. */
export const READ_UNARY_OPERATORS: ReadonlySet<string> = new Set([
  '!',
  '-',
  '+',
  '~',
  'typeof',
  'void',
]);

const ASSIGNMENT_OPERATORS = new Set([
  '=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '**=',
  '|=',
  '&=',
  '^=',
  '<<=',
  '>>=',
  '>>>=',
  '||=',
  '&&=',
  '??=',
]);

type CheckContext = {
  expression: string;
  issues: ExpressionIssue[];
  nodes: number;
  depth: number;
};

/**
 * Checks a reactive expression against the allowlist, without evaluating it.
 *
 * Only reads are allowed. A call is allowed when the callee is `$fn.<name>`, `$log` or one of
 * the listed methods that return a new value (`map`, `filter`, `reduce`, ...). The check rejects
 * every node kind it does not know.
 *
 * @param expression - The expression as written in the form definition, without `{{ }}`.
 * @returns The issues found. An empty array means the expression is allowed.
 * @example
 * checkExpression('$form.items.map(x => x.price)'); // []
 * checkExpression("(x => x)['constr' + 'uctor']('return 1')()");
 * // [{ code: 'EXPRESSION_REJECTED', failsIn: 'every-policy', message: 'Rejected call: ...', ... }]
 */
export function checkExpression(expression: string): ExpressionIssue[] {
  let ast: AST;
  try {
    ast = parseExpression(expression);
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
    return [
      {
        code: 'EXPRESSION_PARSE_ERROR',
        expression,
        message: `The expression does not parse: ${reason}`,
        failsIn: 'every-policy',
      },
    ];
  }
  return inspect(expression, ast).issues;
}

/**
 * Checks the AST that `parse` from `subscript/justin` returned, so that the caller can compile
 * the same AST. `ast` is `unknown` because subscript is bundled, not a dependency, so its types
 * must not appear in the published declarations.
 *
 * @param expression - The expression as written in the form definition.
 * @param ast - The AST of `normalizeArrayIndexes(expression)`.
 * @returns The issues found. An empty array means the expression is allowed.
 */
export function checkParsedExpression(expression: string, ast: unknown): ExpressionIssue[] {
  return inspect(expression, ast as AST).issues;
}

/**
 * A node of the syntax tree of an expression, in the form that the parser (`subscript/justin`)
 * gives it:
 *
 * - A name is a string: `'$form'`.
 * - A constant is `[undefined, value]`. The constant `undefined` is `[]`.
 * - An operation is `[operator, ...operands]`: `a.b` is `['.', 'a', 'b']`, and `a ? b : c` is
 *   `['?', a, b, c]`. A group `(a)` is `['()', a]`. A call `f(a)` is `['()', 'f', a]`, and its
 *   third element is `null` when the call has no argument.
 *
 * The parser also gives some nodes a `loc` property, a position in the text that it parsed.
 * Core bundles subscript, so this type is written here and imports no type of subscript.
 */
export type ExpressionNode =
  | string
  | [undefined, unknown]
  | []
  | [string, ...(ExpressionNode | null | undefined)[]];

/** The result of {@link parseAndCheckExpression}. */
export type CheckedExpression = {
  /**
   * Every issue found. It is the list of {@link checkExpression}, with one exception: when the
   * `strict` policy rejects the length of the text before the parse, it holds only that issue.
   */
  issues: ExpressionIssue[];
  /**
   * The issue that makes the expression fail with the policy. `compileExpression` throws an
   * `ExpressionRejectedError` with the same issue. Undefined when the expression runs with the
   * policy.
   */
  failure: ExpressionIssue | undefined;
  /**
   * The syntax tree that the check read, with its groups. Undefined when the text does not
   * parse, and when the `strict` policy rejects the length of the text before the parse.
   */
  tree: ExpressionNode | undefined;
};

/**
 * Parses an expression, checks it, and returns the issues with the syntax tree that the check
 * read. So code outside core reads the tree of core, and needs no parser of its own.
 *
 * The parse is the parse of `compileExpression`: a dot index such as `$form.items.0` is a bracket
 * index in the tree. With the `strict` policy, a text with more characters than
 * `EXPRESSION_LIMITS.maxLength` is not parsed.
 *
 * @param expression - The expression as written, without `{{ }}`.
 * @param policy - Which issues make the expression fail. A value that is not `warn` gets the
 *   rules of `strict`.
 * @returns The issues, the issue that fails with the policy, and the tree.
 *
 * @example
 * ```ts
 * const checked = parseAndCheckExpression('$form.age >= 18', 'strict');
 * // checked.issues is [], and checked.failure is undefined
 * // checked.tree is ['>=', ['.', '$form', 'age'], [undefined, 18]]
 * const rejected = parseAndCheckExpression('$form.tags.pop()');
 * // rejected.failure?.code is 'EXPRESSION_REJECTED', and rejected.tree is the tree of the call
 * ```
 */
export function parseAndCheckExpression(
  expression: string,
  policy: ExpressionPolicy = 'warn',
): CheckedExpression {
  // A host written in JavaScript can pass any value. A mistyped policy never gives the weaker one.
  const everyIssueFails = policy !== 'warn';
  if (everyIssueFails) {
    // Before the parse, so that a very long text is never parsed.
    const lengthIssue = expressionLengthIssue(expression);
    if (lengthIssue !== undefined) {
      return { issues: [lengthIssue], failure: lengthIssue, tree: undefined };
    }
  }
  let ast: AST;
  try {
    ast = parseExpression(expression);
  } catch (error) {
    const issue = parseErrorIssue(expression, error);
    return { issues: [issue], failure: issue, tree: undefined };
  }
  const { issues } = inspect(expression, ast);
  // As in `compileExpression`: an issue of every policy is the more serious one to name.
  const failure =
    issues.find((issue) => issue.failsIn === 'every-policy') ??
    (everyIssueFails ? issues[0] : undefined);
  return { issues, failure, tree: ast as ExpressionNode };
}

// The issue that `checkExpression` returns for the same error. A spec compares the two.
function parseErrorIssue(expression: string, error: unknown): ExpressionIssue {
  const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
  return {
    code: 'EXPRESSION_PARSE_ERROR',
    expression,
    message: `The expression does not parse: ${reason}`,
    failsIn: 'every-policy',
  };
}

/**
 * Measures an expression the same way the size limits count it.
 *
 * @param expression - The expression as written in the form definition.
 * @returns The character count, the AST node count and the AST depth.
 * @throws The parser error when the expression does not parse.
 */
export function measureExpression(expression: string): ExpressionSize {
  const context = inspect(expression, parseExpression(expression));
  return { length: expression.length, nodes: context.nodes, depth: context.depth };
}

/**
 * Tells whether an i18n param value is an expression. The runtime evaluates these and passes
 * every other value to the translator unchanged.
 *
 * @param value - The param value as written in the form definition.
 * @param metaScopeRoots - The names of the form config key `metaScopeRoots`. A value is an
 *   expression when it starts with `$` and one of these names as a whole name: `$app.total` for
 *   `['app']`, and not `$apple`.
 * @returns True when the value starts with a scope value such as `$form`, or with a configured
 *   name.
 * @example
 * isI18nParamExpression('$form.firstName'); // true
 * isI18nParamExpression('$5.00'); // false
 * isI18nParamExpression('$user.name'); // false
 * isI18nParamExpression('$user.name', ['user']); // true
 */
export function isI18nParamExpression(
  value: string,
  metaScopeRoots: readonly string[] = [],
): boolean {
  return (
    value.startsWith('$form') ||
    value.startsWith('$meta') ||
    value.startsWith('$errors') ||
    value.startsWith('$item') ||
    value.startsWith('$index') ||
    value.startsWith('$fn') ||
    // With the parenthesis, so a literal such as '$logo' stays a literal.
    value.startsWith('$log(') ||
    value === '$formIsInvalid' ||
    startsWithConfiguredName(value, metaScopeRoots)
  );
}

function startsWithConfiguredName(value: string, metaScopeRoots: readonly string[]): boolean {
  if (metaScopeRoots.length === 0 || !value.startsWith('$')) {
    return false;
  }
  return metaScopeRoots.some(
    (name) => value.startsWith(name, 1) && !isPartOfParsedName(value.charCodeAt(name.length + 1)),
  );
}

/**
 * True for a character that the expression parser reads as a part of a name: a letter, a digit,
 * `_` or `$`. The parser reads every character from code 192 on as a letter, except `×` and `÷`.
 * So `$appé` is one name for the parser, and a param `$appé` does not read `$app`.
 *
 * @param code - A character code. `NaN` after the end of the text.
 */
function isPartOfParsedName(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 36 ||
    code === 95 ||
    (code >= 192 && code !== 215 && code !== 247)
  );
}

/**
 * Returns the issue of an expression that has more characters than
 * `EXPRESSION_LIMITS.maxLength`, without a parse. With the `strict` policy that issue makes the
 * expression fail, so a caller asks for it before the parse and never parses a very long text.
 *
 * @param expression - The expression as written.
 * @returns The issue, or undefined when the length is within the limit.
 * @example
 * expressionLengthIssue('$form.a'); // undefined
 * expressionLengthIssue(`$form.a === '${'x'.repeat(400)}'`)?.code; // 'EXPRESSION_TOO_LARGE'
 */
export function expressionLengthIssue(expression: string): ExpressionIssue | undefined {
  if (expression.length <= EXPRESSION_LIMITS.maxLength) {
    return undefined;
  }
  return {
    code: 'EXPRESSION_TOO_LARGE',
    expression,
    message: `The expression has ${expression.length} characters. The limit is ${EXPRESSION_LIMITS.maxLength}.`,
    failsIn: 'strict-policy',
  };
}

function inspect(expression: string, ast: AST): CheckContext {
  const context: CheckContext = { expression, issues: [], nodes: 0, depth: 0 };
  visit(ast, 1, context);
  // A large expression is not unsafe, so the limits come last and the walk always completes.
  const lengthIssue = expressionLengthIssue(expression);
  if (lengthIssue !== undefined) {
    context.issues.push(lengthIssue);
  }
  if (context.nodes > EXPRESSION_LIMITS.maxNodes) {
    reportTooLarge(
      context,
      `The expression has ${context.nodes} AST nodes. The limit is ${EXPRESSION_LIMITS.maxNodes}.`,
    );
  }
  if (context.depth > EXPRESSION_LIMITS.maxDepth) {
    reportTooLarge(
      context,
      `The expression has an AST depth of ${context.depth}. The limit is ${EXPRESSION_LIMITS.maxDepth}.`,
    );
  }
  return context;
}

/** What the parent does with a node: it uses the value, reads a property of it, or calls it. */
type NodeUse = 'value' | 'object' | 'callee';

function visit(
  node: AST | null | undefined,
  depth: number,
  context: CheckContext,
  use: NodeUse = 'value',
): void {
  const current = withoutGroups(node);
  // An empty slot, such as `()`, has nothing to check. The compiler reports it as before.
  if (current === null || current === undefined) {
    return;
  }
  context.nodes += 1;
  context.depth = Math.max(context.depth, depth);

  if (typeof current === 'string') {
    checkName(current, 'an identifier', context);
    return;
  }
  if (!Array.isArray(current)) {
    reject(context, `The node ${JSON.stringify(current)} is not supported in expressions.`);
    return;
  }
  if (isLiteral(current)) {
    return;
  }

  // A read of several properties is checked one time, at its last property.
  if (use !== 'object') {
    checkErrorsRead(current, context, use === 'callee');
  }

  const [operator, ...operands] = current as [string, ...AST[]];
  const childDepth = depth + 1;
  switch (operator) {
    case '.':
    case '?.':
      visitMember(operands, childDepth, context);
      return;
    case '[]':
      if (operands.length === 1) {
        visitList(operands[0], childDepth, context);
      } else {
        visitComputedMember(operands, childDepth, context);
      }
      return;
    case '?.[]':
      visitComputedMember(operands, childDepth, context);
      return;
    case '()':
    case '?.()':
      visitCall(operands, childDepth, context);
      return;
    case '{}':
      visitObject(operands[0], childDepth, context);
      return;
    case '=>':
      visitArrowParameters(operands[0], childDepth, context);
      checkArrowBody(operands[1], context);
      visit(operands[1], childDepth, context);
      return;
    case '?':
    case ',':
    case ';':
    case '`':
      for (const operand of operands) {
        visit(operand, childDepth, context);
      }
      return;
    case '``':
      reject(context, 'A tagged template (tag`...`) calls the tag function.');
      return;
    case 'new':
    case 'new.target':
      reject(context, `"${operator}" calls a constructor.`);
      return;
    case '++':
    case '--':
      reject(context, `"${operator}" writes into the data. Expressions can only read.`);
      return;
    case 'delete':
      reject(context, '"delete" removes a property from the data. Expressions can only read.');
      return;
  }

  if (ASSIGNMENT_OPERATORS.has(operator)) {
    reject(
      context,
      `The assignment "${operator}" writes into the data. Expressions can only read.`,
    );
    return;
  }
  const isReadOperator =
    (operands.length === 2 && READ_BINARY_OPERATORS.has(operator)) ||
    (operands.length === 1 && READ_UNARY_OPERATORS.has(operator));
  if (!isReadOperator) {
    reject(context, `The syntax "${operator}" is not supported in expressions.`);
    return;
  }
  for (const operand of operands) {
    visit(operand, childDepth, context);
  }
}

function visitMember(operands: AST[], depth: number, context: CheckContext): void {
  const [object, name] = operands;
  if (typeof name !== 'string') {
    reject(context, 'A property access without a property name is not supported.');
    return;
  }
  checkName(name, 'a property name', context);
  visit(object, depth, context, 'object');
}

function visitComputedMember(operands: AST[], depth: number, context: CheckContext): void {
  const [object, key] = operands;
  checkLiteralKey(key, 'a computed key', context);
  visit(object, depth, context, 'object');
  visit(key, depth, context);
}

/**
 * Reports a read such as `$errors.address.street`. `$errors.address` is the list of the messages of
 * the input `address`, and a list has no property `street`. An index, `length` and the method of a
 * call are not reported, because they can be a correct read of the messages.
 *
 * @param isCalled - True when the last key of the read is the method of a call.
 */
function checkErrorsRead(node: AST, context: CheckContext, isCalled: boolean): void {
  const keys = keysReadFromErrors(node);
  const keyCount = isCalled ? keys.length - 1 : keys.length;
  let lastKeyOfPath = 0;
  for (let position = 1; position < keyCount; position++) {
    const name = literalKeyOf(keys[position]);
    if (name !== undefined && name !== 'length' && !/^\d+$/.test(name)) {
      lastKeyOfPath = position;
    }
  }
  if (lastKeyOfPath === 0) {
    return;
  }
  const suggestion = suggestedErrorsRead(keys.slice(0, lastKeyOfPath + 1));
  const message = `$errors has one key for each input, its whole path, so this read finds no message. Write ${suggestion}.`;
  // An expression often has the same read two times, as in `a?.length > 0 ? a[0] : ''`.
  if (!context.issues.some((issue) => issue.message === message)) {
    reject(context, message, 'strict-policy');
  }
}

/**
 * A row condition replaces the `items` of a path by the index of the row, also in a quoted text. A
 * `{{ }}` text does not, and it has only the index of the innermost row.
 *
 * Each read is a JSON text, because its keys can be any text of the form definition.
 */
function suggestedErrorsRead(keys: AST[]): string {
  const read = JSON.stringify(readOfErrorsPath(keys));
  const isRowPart = (key: AST, position: number): boolean =>
    position > 0 && position < keys.length - 1 && literalKeyOf(key) === 'items';
  if (keys.filter(isRowPart).length !== 1) {
    return read;
  }
  const readOfText = JSON.stringify(
    readOfErrorsPath(keys.map((key, position) => (isRowPart(key, position) ? '$index' : key))),
  );
  return `${read}, or ${readOfText} in a {{ }} text`;
}

/**
 * The keys of a read that starts at `$errors`, the first one first. Empty for another node, and for
 * a property access without a property name.
 */
function keysReadFromErrors(node: AST): AST[] {
  const keys: AST[] = [];
  let current = withoutGroups(node);
  while (Array.isArray(current) && current.length === 3) {
    const [operator, object, key] = current as [string, AST, AST];
    if ((operator === '.' || operator === '?.') && typeof key === 'string') {
      keys.push([undefined, key]);
    } else if (operator === '[]' || operator === '?.[]') {
      keys.push(withoutGroups(key) as AST);
    } else {
      return [];
    }
    current = withoutGroups(object);
  }
  return current === '$errors' ? keys.reverse() : [];
}

/** The text of a key that the expression has as a literal. Undefined for a computed key. */
function literalKeyOf(key: AST): string | undefined {
  return Array.isArray(key) && isLiteral(key) ? String(key[1]) : undefined;
}

/**
 * The read of the whole path, such as `$errors['users.' + $index + '.name']`. The last key is a
 * literal.
 */
function readOfErrorsPath(keys: AST[]): string {
  const quoted = (text: string) => `'${text.replace(/[\\']/g, '\\$&')}'`;
  const parts: string[] = [];
  let text = '';
  keys.forEach((key, position) => {
    text += position === 0 ? '' : '.';
    const name = literalKeyOf(key);
    if (name !== undefined) {
      text += name;
      return;
    }
    if (text !== '') {
      parts.push(quoted(text));
    }
    text = '';
    parts.push(typeof key === 'string' ? key : '(...)');
  });
  // The last key is a literal, so the text is never empty here.
  parts.push(quoted(text));
  return `$errors[${parts.join(' + ')}]`;
}

function visitCall(operands: AST[], depth: number, context: CheckContext): void {
  const [callee, args] = operands;
  checkCallee(callee, context);
  visit(callee, depth, context, 'callee');
  if (listItems(args).some((item) => Array.isArray(item) && item[0] === '...')) {
    reject(
      context,
      'A spread in call arguments passes one array of [key, value] pairs, not the values. Pass the values one by one, or pass the array.',
      'strict-policy',
    );
  }
  visitList(args, depth, context);
}

// The items of an array literal or of a call argument list: one item, or a `,` node of items.
function visitList(list: AST | null | undefined, depth: number, context: CheckContext): void {
  for (const item of listItems(list)) {
    if (Array.isArray(item) && item[0] === '...') {
      visit(item[1], depth, context);
    } else {
      visit(item, depth, context);
    }
  }
}

function visitObject(body: AST | null | undefined, depth: number, context: CheckContext): void {
  for (const entry of listItems(body)) {
    if (typeof entry === 'string') {
      // Shorthand `{ a }` reads the identifier `a`, so the identifier check covers the key.
      visit(entry, depth, context);
    } else if (Array.isArray(entry) && entry[0] === ':') {
      visitObjectKey(entry[1], depth, context);
      visit(entry[2], depth, context);
    } else if (Array.isArray(entry) && entry[0] === '...') {
      visit(entry[1], depth, context);
    } else {
      reject(context, 'This object literal entry is not supported in expressions.');
    }
  }
}

function visitObjectKey(key: AST, depth: number, context: CheckContext): void {
  if (typeof key === 'string') {
    checkName(key, 'an object key', context);
  } else if (Array.isArray(key) && isLiteral(key)) {
    checkLiteralKey(key, 'an object key', context);
  } else if (Array.isArray(key) && key[0] === '[]' && key.length === 2) {
    // Computed key `{ [k]: v }`
    checkLiteralKey(key[1], 'an object key', context);
    visit(key[1], depth, context);
  } else {
    reject(context, 'This object key is not supported in expressions.');
  }
}

// `x => ...` has an identifier, `(a, b = 1, ...rest) => ...` has a group of parameters.
function visitArrowParameters(parameters: AST, depth: number, context: CheckContext): void {
  const isGroup = Array.isArray(parameters) && parameters[0] === '()' && parameters.length === 2;
  const list = isGroup ? listItems(parameters[1]) : [parameters];
  list.forEach((parameter, position) => {
    if (!isBoundParameter(parameter, position === list.length - 1)) {
      reject(
        context,
        'A destructured parameter, a parameter with a default value, a rest parameter that is not a plain name and a rest parameter that is not the last parameter are not bound when the expression runs: they read undefined. Use plain names, such as (row, index) => row.id.',
        'strict-policy',
      );
    }
    visitBinding(parameter, depth, context);
  });
}

// The expression engine binds a plain name, and `...name` as the last parameter. It stores any
// other parameter under the text of its node, so the body reads undefined for its names.
function isBoundParameter(parameter: AST | null, isLast: boolean): boolean {
  if (parameter === null || typeof parameter === 'string') {
    return true;
  }
  return (
    isLast && Array.isArray(parameter) && parameter[0] === '...' && typeof parameter[1] === 'string'
  );
}

// The expression engine reads `x => { a: x }` as a function with a block, which returns
// undefined. Only the parentheses of `x => ({ a: x })` make the body an object literal.
function checkArrowBody(body: AST, context: CheckContext): void {
  if (Array.isArray(body) && body[0] === '{}') {
    reject(
      context,
      'An arrow function body in braces is a block, so the function returns undefined. To return an object, wrap it in parentheses, such as x => ({ a: x }).',
      'strict-policy',
    );
  }
}

// A name an arrow function binds: an identifier, a default, a rest element or a destructuring pattern.
function visitBinding(binding: AST | null | undefined, depth: number, context: CheckContext): void {
  if (binding === null || binding === undefined) {
    return;
  }
  if (typeof binding === 'string') {
    context.nodes += 1;
    context.depth = Math.max(context.depth, depth);
    checkName(binding, 'an arrow parameter', context);
    if (SCOPE_ROOTS.has(binding)) {
      reject(
        context,
        `The arrow parameter "${binding}" has the name of a scope value and would hide it.`,
      );
    }
    return;
  }
  if (!Array.isArray(binding)) {
    reject(context, 'This arrow parameter is not supported in expressions.');
    return;
  }
  const [operator, first, second] = binding as [string, AST, AST];
  const childDepth = depth + 1;
  if (operator === '...') {
    visitBinding(first, childDepth, context);
  } else if (operator === '=') {
    // `(x = 1) => ...` is a default value, not an assignment.
    visitBinding(first, childDepth, context);
    visit(second, childDepth, context);
  } else if (operator === '[]' && binding.length === 2) {
    for (const element of listItems(first)) {
      visitBinding(element, childDepth, context);
    }
  } else if (operator === '{}') {
    for (const entry of listItems(first)) {
      if (Array.isArray(entry) && entry[0] === ':') {
        visitObjectKey(entry[1], childDepth, context);
        visitBinding(entry[2], childDepth, context);
      } else {
        visitBinding(entry, childDepth, context);
      }
    }
  } else {
    reject(context, `The arrow parameter syntax "${operator}" is not supported in expressions.`);
  }
}

function checkCallee(callee: AST, context: CheckContext): void {
  const target = withoutGroups(callee);
  if (typeof target === 'string') {
    if (target !== '$log') {
      rejectCall(context, `the name "${target}"`);
    }
    return;
  }
  if (!Array.isArray(target) || isLiteral(target)) {
    rejectCall(context, 'a literal value');
    return;
  }

  const operator = target[0] as string;
  if (operator === '.' || operator === '?.') {
    const name = target[2];
    if (withoutGroups(target[1]) === '$fn' || ALLOWED_METHOD_SET.has(name as string)) {
      return;
    }
    const writeMessage = describeWriteMethod(name as string);
    if (writeMessage !== undefined) {
      reject(context, writeMessage);
      return;
    }
    reject(
      context,
      `The method "${name}" is not in the list of allowed methods: ${ALLOWED_EXPRESSION_METHODS.join(', ')}.`,
      'strict-policy',
    );
    return;
  }
  rejectCall(context, describeCallee(operator));
}

function describeWriteMethod(name: string): string | undefined {
  if (ARRAY_WRITE_METHODS.has(name)) {
    return `The method "${name}" changes the array in place, so it writes into the data. Expressions can only read.`;
  }
  if (DATE_WRITE_METHODS.has(name)) {
    return `The method "${name}" changes the Date in place, so it writes into the data. Expressions can only read.`;
  }
  if (COLLECTION_WRITE_METHODS.has(name)) {
    return `The method "${name}" changes a Map or a Set in place, so it writes into the data. Expressions can only read. If the value is immutable, call the method in a $fn function.`;
  }
  return undefined;
}

function describeCallee(operator: string): string {
  switch (operator) {
    case '[]':
    case '?.[]':
      return 'a computed member access (a[...])';
    case '()':
    case '?.()':
      return 'the result of another call';
    case '?':
      return 'a conditional (a ? b : c)';
    case '&&':
    case '||':
    case '??':
      return `a logical expression (${operator})`;
    case ',':
      return 'a sequence (a, b)';
    case '=>':
      return 'an arrow function';
    default:
      return `"${operator}"`;
  }
}

function rejectCall(context: CheckContext, calleeDescription: string): void {
  reject(
    context,
    `Rejected call: the callee is ${calleeDescription}. Only $fn.<name>(...), $log(...) and the allowed methods can be called.`,
  );
}

function checkName(name: string, position: string, context: CheckContext): void {
  if (FORBIDDEN_NAMES.has(name)) {
    reject(context, `The name "${name}" is not allowed as ${position}.`);
  }
}

function checkLiteralKey(key: AST, position: string, context: CheckContext): void {
  const literal = withoutGroups(key);
  if (Array.isArray(literal) && isLiteral(literal) && typeof literal[1] === 'string') {
    checkName(literal[1], position, context);
  }
}

function reject(
  context: CheckContext,
  message: string,
  failsIn: ExpressionIssue['failsIn'] = 'every-policy',
): void {
  context.issues.push({
    code: 'EXPRESSION_REJECTED',
    expression: context.expression,
    message,
    failsIn,
  });
}

function reportTooLarge(context: CheckContext, message: string): void {
  context.issues.push({
    code: 'EXPRESSION_TOO_LARGE',
    expression: context.expression,
    message,
    failsIn: 'strict-policy',
  });
}
