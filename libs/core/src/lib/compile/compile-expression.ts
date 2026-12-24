import { type DotPath } from '../shared.js';
import {
  checkParsedExpression,
  type ExpressionIssue,
  expressionLengthIssue,
  type ExpressionPolicy,
} from '../utils/check-expression.js';
import { chargeStepsOfForm } from '../utils/computation-budget.js';
import { isDevMode } from '../utils/dev-mode.js';
import { readsOfExpression } from '../utils/expression-reads.js';
import {
  compileAcceptedExpression,
  compileAcceptedExpressionAsText,
} from '../utils/expression-run-limits.js';
import {
  COMPILED_EXPRESSION_CACHE_LIMIT,
  compileExpression,
  ExpressionRejectedError,
  expressionWarning,
} from '../utils/justin.js';
import { withOptionalReads } from '../utils/optional-reads.js';
import { parseExpression } from '../utils/parse-expression.js';
import {
  ITEMS_TOKEN,
  type RepeaterRow,
  transformRepeaterItemWhenExpression,
} from '../utils/row-text.js';
import { type CompiledExpression, type ExpressionScope, pathInRow } from './compiled-form.js';

/**
 * The scope key that holds the row indexes of a widget in a repeater row, the outermost
 * repeater first. A compiled row condition reads its row from it. The key has a space, so no
 * expression of a form definition can read it or hide it with an arrow parameter.
 */
export const ROW_INDEXES_SCOPE_KEY = 'row indexes';

// The parse, the check and the compile of 400 characters take about as long as 100 steps.
const CHARACTERS_PER_STEP_OF_A_COMPILE = 4;

/** One repeater around a widget of a row template. */
export type RowLevel = {
  /** The path of one row as the row template writes it, for example `teams.items.devs.items`. */
  declaredItemPath: DotPath;
  /** The texts between the row indexes of the path of one row: `['teams.', '.devs.', '']`. */
  itemPathParts: string[];
};

/**
 * Parses and checks one expression of a form definition. It never throws. An expression that
 * does not parse, or that the expression check rejects with the policy, gets a `failure`. Its
 * `evaluate` throws that failure, so the form reports the error only when a widget evaluates
 * the expression.
 *
 * With the `strict` policy, `evaluate` also throws when one evaluation passes a run limit
 * (`EXPRESSION_RUN_LIMITS`). With the `warn` policy in dev mode, it prints one warning.
 *
 * @param source - The expression as written, without `{{ }}`.
 * @param policy - Which issues of the expression check make the expression fail.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   such as `$form.user.name` without `user`. False throws, as JavaScript does.
 * @returns The compiled expression.
 *
 * @example
 * ```ts
 * compileFormExpression('$form.age >= 18', 'warn').evaluate({ $form: { age: 30 } }); // true
 * const rejected = compileFormExpression('$form.tags.pop()', 'warn');
 * // rejected.failure is an ExpressionRejectedError, and rejected.evaluate throws it
 * ```
 */
export function compileFormExpression(
  source: string,
  policy: ExpressionPolicy,
  missingReadsGiveUndefined = false,
): CompiledExpression {
  return compileSource<unknown>(
    source,
    policy,
    compileAcceptedExpression,
    missingReadsGiveUndefined,
  );
}

/**
 * Compiles the expression of a value that is exactly one `{{ }}`, as {@link compileFormExpression}
 * does, and lists the names that the expression reads from its scope. The form keeps the result
 * of such an expression while the values of these names are the same.
 *
 * @param source - The expression as written, without `{{ }}`.
 * @param policy - Which issues of the expression check make the expression fail.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   such as `$form.user.name` without `user`. False throws, as JavaScript does.
 * @returns The compiled expression. It has `reads` and `readsItem` when it can run, and none
 *   with a `failure`.
 *
 * @example
 * ```ts
 * const rows = compileExpressionOfWholeValue('$form.items.filter(item => item.id > $meta.min)', 'warn');
 * // rows.reads is ['$form', '$meta'], and rows.readsItem is false
 * ```
 */
export function compileExpressionOfWholeValue(
  source: string,
  policy: ExpressionPolicy,
  missingReadsGiveUndefined = false,
): CompiledExpression {
  return compileSource<unknown>(
    source,
    policy,
    compileAcceptedExpression,
    missingReadsGiveUndefined,
    true,
  );
}

/**
 * Compiles one expression of a text with `{{ }}` and other text around it, or of the `label` of
 * an input or of an action, as {@link compileFormExpression} does. Its `evaluate` gives the text
 * that the form writes for the result: no text for `null` and `undefined`, and what `String`
 * gives for any other result.
 *
 * The conversion to a text is a part of the evaluation. So an error of the conversion comes
 * from `evaluate`, and the run limits count a list or an object that is converted.
 *
 * @param source - The expression as written, without `{{ }}`.
 * @param policy - Which issues of the expression check make the expression fail.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   such as `$form.user.name` without `user`. False throws, as JavaScript does.
 * @returns The compiled expression.
 *
 * @example
 * ```ts
 * const count = compileExpressionOfText('$form.rows.length', 'warn');
 * count.evaluate({ $form: { rows: ['a', 'b'] } }); // '2'
 * compileExpressionOfText('$form.rows', 'warn').evaluate({ $form: { rows: ['a', 'b'] } }); // 'a,b'
 * ```
 */
export function compileExpressionOfText(
  source: string,
  policy: ExpressionPolicy,
  missingReadsGiveUndefined = false,
): CompiledExpression<string> {
  return compileSource(source, policy, compileAcceptedExpressionAsText, missingReadsGiveUndefined);
}

// One map for each policy, because one text can fail with `strict` and run with `warn`.
const compiledExpressionsByPolicy: Record<'warn' | 'strict', Map<string, CompiledExpression>> = {
  warn: new Map(),
  strict: new Map(),
};
// The same text can throw without the option `missingReadsGiveUndefined` and run with it.
const expressionsWithOptionalReadsByPolicy: typeof compiledExpressionsByPolicy = {
  warn: new Map(),
  strict: new Map(),
};

/**
 * Compiles one expression as {@link compileFormExpression} does, and keeps the result for the
 * next call with the same text, policy and option. It is for an expression that is known only while
 * the form runs, such as a param of a translation config that a translator returns, so that a
 * derive does not parse the same text again.
 *
 * Every form of the process shares the kept results: such a result depends only on the text, the
 * policy, the option and dev mode at its compile. A `warn` result compiled in dev mode counts the
 * run limits, and only its first evaluation that passes a limit prints a warning, in any form. A
 * result with a `failure` is not kept: the failure can come from the call and not from the text,
 * for example a stack overflow, and its error keeps the objects of the call in memory until its
 * stack is read. A policy that is not `warn` or `strict` keeps nothing. At
 * {@link COMPILED_EXPRESSION_CACHE_LIMIT} texts of one policy and option, the next new text clears
 * the texts of that policy and option first.
 *
 * In dev mode, the `warning` of a result is printed when the result is kept. So it is printed one
 * time for each text while the text is kept.
 *
 * @param source - The expression as written, without `{{ }}`.
 * @param policy - Which issues of the expression check make the expression fail.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   such as `$form.user.name` without `user`. False throws, as JavaScript does.
 * @returns The compiled expression. While a text is kept, a call with the same text, policy and
 *   option gives the same object.
 *
 * @example
 * ```ts
 * const first = compileFormExpressionWithCache('$form.name', 'warn');
 * const second = compileFormExpressionWithCache('$form.name', 'warn');
 * // `second` is the object `first`
 * ```
 */
export function compileFormExpressionWithCache(
  source: string,
  policy: ExpressionPolicy,
  missingReadsGiveUndefined = false,
): CompiledExpression {
  if (policy !== 'warn' && policy !== 'strict') {
    return compileFormExpression(source, policy);
  }
  const compiledExpressions = missingReadsGiveUndefined
    ? expressionsWithOptionalReadsByPolicy[policy]
    : compiledExpressionsByPolicy[policy];
  const kept = compiledExpressions.get(source);
  if (kept !== undefined) {
    return kept;
  }
  const compiled = compileFormExpression(source, policy, missingReadsGiveUndefined);
  if (compiled.failure !== undefined) {
    return compiled;
  }
  if (compiledExpressions.size >= COMPILED_EXPRESSION_CACHE_LIMIT) {
    compiledExpressions.clear();
  }
  // Kept before the print, so that a print that throws does not compile the text again.
  compiledExpressions.set(source, compiled);
  if (compiled.warning !== undefined && isDevMode()) {
    console.warn(compiled.warning);
  }
  return compiled;
}

/**
 * Compiles a flag condition (`include.when`, `exclude.when`, `disabled.when`, `readonly.when`).
 * The condition of a widget in a repeater row template can name its own row with the word
 * `items`: `$form.teams.items.devs.items.name`. The result is one expression for all the rows.
 * It reads the indexes of the row from the scope key {@link ROW_INDEXES_SCOPE_KEY}.
 *
 * The messages of the result quote the condition as written.
 *
 * One kind of condition is compiled later, for each row, when the row evaluates it: a condition
 * that names its row outside code, for example inside a quoted text, and a condition whose row
 * text does not parse. The result then has no `failure` and no `warning`. Its `evaluate` throws
 * the error of the row, whose message quotes the text of that row.
 *
 * @param source - The condition as written.
 * @param levels - The repeaters around the widget, the outermost first. Empty for a widget
 *   outside a row template, whose condition names no row.
 * @param policy - Which issues of the expression check make the expression fail.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   such as `$form.user.name` without `user`. False throws, as JavaScript does.
 * @returns The compiled condition.
 *
 * @example
 * ```ts
 * const levels = [{ declaredItemPath: 'users.items', itemPathParts: ['users.', ''] }];
 * const condition = compileRowCondition('$form.users.items.active', levels, 'warn');
 * const $form = { users: [{ active: false }, { active: true }] };
 * condition.evaluate({ $form, [ROW_INDEXES_SCOPE_KEY]: [1] }); // true
 * ```
 */
export function compileRowCondition(
  source: string,
  levels: RowLevel[],
  policy: ExpressionPolicy,
  missingReadsGiveUndefined = false,
): CompiledExpression {
  // A reference to a row holds the word `items`, so most conditions need no search for one.
  if (!source.includes(ITEMS_TOKEN)) {
    return compileFormExpression(source, policy, missingReadsGiveUndefined);
  }
  const notParsed = failureOfUnknownPolicy(source, policy) ?? failureOfLength(source, policy);
  if (notParsed !== undefined) {
    return notParsed;
  }

  const textOfRow = (rowIndexes: number[]): string =>
    transformRepeaterItemWhenExpression(source, rowsOf(levels, rowIndexes));
  if (textOfRow(levels.map(() => 0)) === source) {
    // The condition names no row. `$item` and `$index` come from the scope.
    return compileFormExpression(source, policy, missingReadsGiveUndefined);
  }

  const parsed = parseWithRowIndexReads(source, textOfRow, levels.length);
  if (parsed === undefined) {
    // A row is named in a place that is not code, for example inside a quoted text, or the text
    // of a row does not parse. Each row then compiles its own text.
    const evaluateTextOfRow = (scope: ExpressionScope): unknown => {
      const rowIndexes = scope[ROW_INDEXES_SCOPE_KEY] as number[];
      // Also for a text that is compiled already, so that no other form changes the count.
      chargeStepsOfForm(Math.ceil(source.length / CHARACTERS_PER_STEP_OF_A_COMPILE));
      const evaluate = compileExpression(textOfRow(rowIndexes), policy, missingReadsGiveUndefined);
      return evaluate(scope);
    };
    return { source, evaluate: evaluateTextOfRow };
  }
  // The check ran on the text of one row, before the indexes became reads of the scope. So
  // it counts the nodes that the text of every row has.
  return compileParsedExpression<unknown>(
    source,
    parsed.issues,
    parsed.ast,
    policy,
    compileAcceptedExpression,
    missingReadsGiveUndefined,
  );
}

// -----------------------------------------------------------------------------
// One expression
// -----------------------------------------------------------------------------

/** Compiles a syntax tree that the expression check accepted into the evaluator of a result. */
type CompileAccepted<Result> = (
  ast: unknown,
  expression: string,
  policy: ExpressionPolicy,
) => (scope?: unknown) => Result;

/**
 * @param listsReads - True gives the compiled expression the names that it reads from its scope.
 */
function compileSource<Result>(
  source: string,
  policy: ExpressionPolicy,
  compileAccepted: CompileAccepted<Result>,
  missingReadsGiveUndefined: boolean,
  listsReads = false,
): CompiledExpression<Result> {
  const notParsed = failureOfUnknownPolicy(source, policy) ?? failureOfLength(source, policy);
  if (notParsed !== undefined) {
    return notParsed;
  }
  try {
    const ast: unknown = parseExpression(source);
    const issues = checkParsedExpression(source, ast);
    const compiled = compileParsedExpression(
      source,
      issues,
      ast,
      policy,
      compileAccepted,
      missingReadsGiveUndefined,
    );
    // The evaluation of an expression that cannot run reads no value.
    if (listsReads && compiled.failure === undefined) {
      const reads = readsOfExpression(ast);
      compiled.reads = reads;
      compiled.readsItem = reads.includes('$item');
    }
    return compiled;
  } catch (error) {
    return failedExpression(source, error);
  }
}

/**
 * A host written in JavaScript can pass any value as the policy. No expression runs with a
 * policy that is not known, so a mistyped policy never gives the weaker one.
 */
function failureOfUnknownPolicy(
  source: string,
  policy: ExpressionPolicy,
): CompiledExpression<never> | undefined {
  if (policy === 'warn' || policy === 'strict') {
    return undefined;
  }
  return failedExpression(
    source,
    new Error(`Unknown expression policy "${String(policy)}". Use "warn" or "strict".`),
  );
}

/**
 * With the `strict` policy, an expression over the length limit fails. The check for it comes
 * before the parse, so that a very long text is never parsed.
 */
function failureOfLength(
  source: string,
  policy: ExpressionPolicy,
): CompiledExpression<never> | undefined {
  const lengthIssue = policy === 'strict' ? expressionLengthIssue(source) : undefined;
  return lengthIssue === undefined
    ? undefined
    : failedExpression(source, new ExpressionRejectedError(lengthIssue));
}

function compileParsedExpression<Result>(
  source: string,
  issues: ExpressionIssue[],
  ast: unknown,
  policy: ExpressionPolicy,
  compileAccepted: CompileAccepted<Result>,
  missingReadsGiveUndefined: boolean,
): CompiledExpression<Result> {
  // An issue of every policy, such as a forbidden name, is the more serious one to name.
  const rejection =
    issues.find((issue) => issue.failsIn === 'every-policy') ??
    (policy === 'strict' ? issues[0] : undefined);
  if (rejection !== undefined) {
    return failedExpression(source, new ExpressionRejectedError(rejection));
  }

  let compiled: CompiledExpression<Result>;
  try {
    const compiledAst = missingReadsGiveUndefined ? withOptionalReads(ast) : ast;
    compiled = { source, evaluate: compileAccepted(compiledAst, source, policy) };
  } catch (error) {
    // The compiler rejects a few texts that parse, such as `()`.
    compiled = failedExpression(source, error);
  }
  if (issues.length > 0) {
    compiled.warning = expressionWarning(source, issues);
  }
  return compiled;
}

function failedExpression(source: string, error: unknown): CompiledExpression<never> {
  const failure = error as Error;
  return {
    source,
    failure,
    evaluate: () => {
      throw failure;
    },
  };
}

// -----------------------------------------------------------------------------
// Row references
// -----------------------------------------------------------------------------

/** The rows of the widget in the row with these indexes, the outermost first. */
function rowsOf(levels: RowLevel[], rowIndexes: number[]): RepeaterRow[] {
  return levels.map((level, depth) => ({
    declaredItemPath: level.declaredItemPath,
    itemPath: pathInRow(level.itemPathParts, rowIndexes),
    index: rowIndexes[depth],
  }));
}

/** A node of the first row text that reads a row by its index, with the repeater of that row. */
type RowIndexAccess = { node: unknown[]; level: number };

/**
 * Parses the text of one row, and replaces each row index in it by a read of the scope.
 *
 * To find the indexes, it parses the texts of two rows and compares the two results. The first
 * row has the index 0 in every repeater. The second row has the index 1 in the outermost
 * repeater, 2 in the next one and so on, so an index of the second row names its repeater. A
 * row index in code is the key of an index access, `teams[0]`. Any other difference means that
 * a row is named outside code, for example inside a quoted text.
 *
 * @param depth - The number of repeaters around the widget.
 * @returns The issues of the text of the first row and its syntax tree with the reads, or
 *   `undefined` when the text of a row does not parse or a row is named outside code.
 */
function parseWithRowIndexReads(
  source: string,
  textOfRow: (rowIndexes: number[]) => string,
  depth: number,
): { issues: ExpressionIssue[]; ast: unknown } | undefined {
  const firstRow = Array.from({ length: depth }, () => 0);
  const secondRow = Array.from({ length: depth }, (_unused, level) => level + 1);
  const indexAccesses: RowIndexAccess[] = [];
  let ast: unknown;
  let issues: ExpressionIssue[];
  try {
    ast = parseExpression(textOfRow(firstRow));
    const astOfSecondRow: unknown = parseExpression(textOfRow(secondRow));
    if (!collectRowIndexAccesses(ast, astOfSecondRow, undefined, depth, indexAccesses)) {
      return undefined;
    }
    // The issues get the condition as written, so that a message quotes it.
    issues = checkParsedExpression(source, ast);
  } catch {
    return undefined;
  }

  for (const { node, level } of indexAccesses) {
    node[2] = ['[]', ROW_INDEXES_SCOPE_KEY, [undefined, level]];
  }
  return { issues, ast };
}

/**
 * Compares the syntax trees of the texts of two rows, see {@link parseWithRowIndexReads}.
 *
 * @param indexAccesses - Gets each node of the first tree that reads a row by its index.
 * @returns False when the trees differ in something that is not such an index.
 */
function collectRowIndexAccesses(
  first: unknown,
  second: unknown,
  parent: unknown[] | undefined,
  depth: number,
  indexAccesses: RowIndexAccess[],
): boolean {
  if (!Array.isArray(first) || !Array.isArray(second)) {
    return Object.is(first, second);
  }
  if (first.length !== second.length) {
    return false;
  }
  if (isLiteral(first) && isLiteral(second) && !Object.is(first[1], second[1])) {
    const indexOfSecondRow: unknown = second[1];
    const isRowIndex =
      parent !== undefined &&
      isIndexAccess(parent, first) &&
      first[1] === 0 &&
      typeof indexOfSecondRow === 'number' &&
      Number.isInteger(indexOfSecondRow) &&
      indexOfSecondRow >= 1 &&
      indexOfSecondRow <= depth;
    if (isRowIndex) {
      indexAccesses.push({ node: parent, level: indexOfSecondRow - 1 });
    }
    return isRowIndex;
  }
  for (let position = 0; position < first.length; position++) {
    const isSame = collectRowIndexAccesses(
      first[position],
      second[position],
      first,
      depth,
      indexAccesses,
    );
    if (!isSame) {
      return false;
    }
  }
  return true;
}

// A literal is [undefined, value].
function isLiteral(node: unknown[]): boolean {
  return node.length === 2 && node[0] === undefined;
}

// `a[key]` is ['[]', a, key] and `a?.[key]` is ['?.[]', a, key]. An array literal has no key.
function isIndexAccess(node: unknown[], key: unknown): boolean {
  return (node[0] === '[]' || node[0] === '?.[]') && node.length === 3 && node[2] === key;
}
