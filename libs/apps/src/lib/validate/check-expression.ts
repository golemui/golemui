import type { RepeaterRow } from '@golemui/core/expression-internals';
import {
  isI18nParamExpression,
  parseAndCheckExpression,
  transformRepeaterItemWhenExpression,
} from '@golemui/core/expression-internals';
import type { DecodeContext } from '../decode/decoders.js';
import { didYouMean, reportCostlyIssue } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { checkReadOfFunction } from './check-functions.js';
import { ROWS_KEY } from './check-paths.js';
import { checkReadOfDocument } from './check-reads.js';
import type { ExpressionScope, ScopeKind } from './expression-scope.js';
import { FORM_ROOTS, ROW_ROOTS } from './expression-scope.js';
import { factsOfExpression, neverGivesBoolean } from './expression-tree.js';
import type { ExpressionUse, TextPlace } from './expression-use.js';
import { reportOnce } from './expression-use.js';
import { templatePartsOf } from './template-parts.js';
import { namesForHint } from './validation.js';

const KIND_WORDS: { readonly [Kind in ScopeKind]: string } = {
  pageBody: 'a page body',
  page: 'a page',
  dialog: 'a dialog',
  pageTitle: 'the title of a page',
  dialogTitle: 'the title of a dialog',
  pageData: 'the "data" of a page',
  source: 'a source',
  handler: 'a handler',
};
/** The names that only a handler reads. */
const HANDLER_NAMES: ReadonlySet<string> = new Set(['$event', '$results', '$error']);
const READER_OF_ROW = 'a widget in the row template of a repeater';
/** The names that only some widgets of a body read, with the words for these widgets. */
const READERS_IN_BODY: ReadonlyMap<string, string> = new Map(
  [...ROW_ROOTS].map((name) => [name, READER_OF_ROW]),
);
/** The names that only some steps of a handler read, with the words for these steps. */
const READERS_IN_HANDLER: ReadonlyMap<string, string> = new Map([
  ['$error', 'a step of a list "onError"'],
  ['$dialog', 'a handler that a dialog runs'],
]);
const FORM_HINT = ' A handler reads the data of the form as $event.data.';
const DIALOG_HINT = ' Only a dialog, and a handler that a dialog runs, reads $dialog.';
const SOURCES_HINT =
  ' The page reads "data" when it opens, and it waits for no source. For a page that starts with ' +
  'the data of a source, write "draft" in place of "data".';
const FUNCTION_HINT = ' For a value that no root gives, ask the host for a function of $fn.';
const CUT_HINT =
  ' A {{ }} ends at the first "}}". Write a space between two closing braces of the expression.';
/**
 * The check of a text keeps at most this number of its expressions, to leave out an equal one. With
 * no limit, a very long text needs much more memory than its own size.
 */
const MOST_KEPT_EXPRESSIONS = 100;
const BRACES_IN_RULE_HINT = ' Write this expression with no {{ }}.';
const NEVER_BOOLEAN = 'the result is never true or false, and only the result true counts.';

/** Joins names for a message: `a, b and c`. */
function joinNames(names: readonly string[]): string {
  if (names.length < 2) {
    return names.join('');
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Says if a place has a value for a name that only a part of the places of its kind read. */
function hasValueAt(name: string, { step }: ExpressionScope, place: TextPlace): boolean {
  if (ROW_ROOTS.has(name)) {
    return place.isInRow;
  }
  if (step === undefined) {
    return true;
  }
  return (name !== '$error' || step.isInOnError) && (name !== '$dialog' || step.canReadDialog);
}

/** Gives the names that a place reads. */
function readableNamesOf(scope: ExpressionScope, place: TextPlace): string[] {
  return [...(scope.roots ?? FORM_ROOTS)].filter((name) => hasValueAt(name, scope, place));
}

/** The sentence that says what the place reads. It starts with a space. */
function readableNamesSentence(scope: ExpressionScope, place: TextPlace): string {
  if (scope.roots === undefined) {
    return ' An expression reads scope roots, such as $form, and the parameters of its arrow functions.';
  }
  const kind = KIND_WORDS[scope.kind];
  const names = joinNames(readableNamesOf(scope, place));
  return ` ${kind.charAt(0).toUpperCase()}${kind.slice(1)} reads ${names}.`;
}

/** Gives the words for the places of one kind that read a name, when only some of them read it. */
function readersOf(name: string, kind: ScopeKind): string | undefined {
  if (kind === 'handler') {
    return READERS_IN_HANDLER.get(name);
  }
  const isBody = kind === 'pageBody' || kind === 'page' || kind === 'dialog';
  return isBody ? READERS_IN_BODY.get(name) : undefined;
}

/**
 * The sentence about the place that reads a name, for a name that this place cannot read. It
 * starts with a space. `undefined` for a name that no other place reads.
 */
function otherPlaceHint(name: string, kind: ScopeKind): string | undefined {
  const readers = readersOf(name, kind);
  if (readers !== undefined) {
    return ` Only ${readers} reads ${name}.`;
  }
  if (kind === 'handler') {
    return name === '$form' ? FORM_HINT : undefined;
  }
  // One page body has no handlers and no dialogs.
  if (kind === 'pageBody') {
    return undefined;
  }
  if (name === '$dialog') {
    return DIALOG_HINT;
  }
  if (name === '$sources' && kind === 'pageData') {
    return SOURCES_HINT;
  }
  return HANDLER_NAMES.has(name) ? ` Only a handler reads ${name}.` : undefined;
}

/** The hint for a name with no `$`. It starts with a space. */
function hintOfPlainName(name: string, scope: ExpressionScope, place: TextPlace): string {
  const nameWithSign = `$${name}`;
  if (readableNamesOf(scope, place).includes(nameWithSign)) {
    return ` Did you mean "${nameWithSign}"?`;
  }
  return otherPlaceHint(nameWithSign, scope.kind) ?? FUNCTION_HINT;
}

/**
 * Gives the function that builds the message about a name that the place cannot read, or
 * `undefined` for a name that it reads.
 */
function faultOfName(
  name: string,
  place: TextPlace,
  scope: ExpressionScope,
): ((subject: string) => string) | undefined {
  const { roots, kind } = scope;
  if (!name.startsWith('$')) {
    return (subject) => {
      const start = `${subject} reads the name ${quoteText(name)}, which does not exist.`;
      const hint = hintOfPlainName(name, scope, place);
      return `${start}${readableNamesSentence(scope, place)}${hint}`;
    };
  }
  const readers = readersOf(name, kind);
  if (readers !== undefined) {
    return hasValueAt(name, scope, place)
      ? undefined
      : (subject) => `${subject} reads "${name}", and only ${readers} reads it.`;
  }
  if (roots !== undefined && !roots.has(name)) {
    return (subject) => {
      const start = `${subject} reads ${quoteText(name)}, and ${KIND_WORDS[kind]} cannot read it.`;
      // A name that another place reads gets the hint about that place, and no near name.
      const hint =
        otherPlaceHint(name, kind) ?? didYouMean(name, namesForHint(readableNamesOf(scope, place)));
      return `${start}${readableNamesSentence(scope, place)}${hint}`;
    };
  }
  return undefined;
}

function withPeriod(sentence: string): string {
  return sentence.endsWith('.') ? sentence : `${sentence}.`;
}

/** Gives the words for an expression with nothing after a `;` or after the `:` of `a ? b :`. */
function emptyPartWords(sign: ';' | ':', isRule: boolean): string {
  const correction =
    sign === ';' ? 'Delete the ";"' : `Write a value there, such as ${isRule ? 'false' : "''"}`;
  return `nothing stands after a "${sign}", so that part is always undefined. ${correction}.`;
}

/**
 * Checks one expression: the check of a form in its strict policy, the forms that the compiler
 * of a form refuses, the names that the place reads, and the rules of each read.
 *
 * @param expression - The expression, with no braces around it.
 * @param place - The place of the text that holds the expression.
 * @param scope - What the place reads.
 * @param isRule - `true` for a `when` and for a state, which count only for the result `true`.
 * @param hintOf - Builds a hint for an expression that the check of a form refuses.
 * @returns `true` when a form can compile the expression.
 */
function checkExpression(
  expression: string,
  place: TextPlace,
  scope: ExpressionScope,
  isRule: boolean,
  hintOf: () => string = () => '',
): boolean {
  const { context } = scope;
  const { pointer } = place;
  const wordsOf = () => `expression ${quoteText(expression)} in ${place.wordsOf()}`;
  const { failure, tree } = parseAndCheckExpression(expression, 'strict');
  if (failure !== undefined || tree === undefined) {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      const reason = withPeriod(failure?.message ?? 'The expression does not parse');
      return `Invalid ${wordsOf()}: ${reason}${hintOf()}`;
    });
    return false;
  }
  // The parser gives the empty name for a text with no content.
  if (tree === '') {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      return `Invalid expression in ${place.wordsOf()}: the expression is empty.`;
    });
    return false;
  }
  const { reads, compileFault, signWithNoPart } = factsOfExpression(tree);
  if (compileFault !== undefined) {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      return `Invalid ${wordsOf()}: ${compileFault}.`;
    });
    return false;
  }
  if (signWithNoPart !== undefined) {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      return `Invalid ${wordsOf()}: ${emptyPartWords(signWithNoPart, isRule)}`;
    });
  } else if (isRule && neverGivesBoolean(tree)) {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      const read = scope.kind === 'handler' ? '$event.data.name' : '$form.name';
      return `Invalid ${wordsOf()}: ${NEVER_BOOLEAN} Compare a value, such as ${read} !== ''.`;
    });
  }
  const subjectOf = () => `the ${wordsOf()}`;
  const use: ExpressionUse = { context, pointer, subjectOf, checked: undefined };
  for (const read of reads) {
    const faultOf = faultOfName(read.name, place, scope);
    if (faultOf !== undefined) {
      reportOnce(use, 'ROOT_NOT_ALLOWED', [read.name], () => faultOf(`The ${wordsOf()}`));
    } else if (read.name === '$fn') {
      checkReadOfFunction(read, use, scope);
    } else if (scope.document !== undefined) {
      checkReadOfDocument(read, use, scope, scope.document);
    }
  }
  return true;
}

/**
 * Says why the strict check of a form refuses a text. A caller uses it for a text that a form
 * builds from texts of the document, such as the expression of a state in parentheses.
 *
 * @param text - The text that the form compiles.
 * @returns The reason as a sentence, or `undefined` for a text that the check accepts.
 * @example
 * reasonOfRefusedText('($form.a > 1 // more)'); // 'The expression does not parse: ...'
 * reasonOfRefusedText('($form.a > 1)'); // undefined
 */
export function reasonOfRefusedText(text: string): string | undefined {
  const { failure, tree } = parseAndCheckExpression(text, 'strict');
  if (failure === undefined && tree !== undefined) {
    return undefined;
  }
  return withPeriod(failure?.message ?? 'The expression does not parse');
}

/** Says if an expression ends inside an object or inside a text. */
function hasOpenEnd(expression: string): boolean {
  let openBraces = 0;
  let quote: string | undefined;
  for (let index = 0; index < expression.length; index += 1) {
    const character = expression[index];
    if (quote !== undefined) {
      if (character === '\\') {
        // The character after it does not end the text.
        index += 1;
      } else if (character === quote) {
        quote = undefined;
      }
    } else if (character === '"' || character === "'" || character === '`') {
      quote = character;
    } else if (character === '{') {
      openBraces += 1;
    } else if (character === '}') {
      openBraces -= 1;
    }
  }
  return quote !== undefined || openBraces > 0;
}

/** Says if a `}}` inside an expression ended its part, so that the text after the part has more. */
function isCutByBraces(text: string, expression: string, end: number): boolean {
  const nextStart = text.indexOf('{{', end);
  const textAfterPart = text.slice(end, nextStart === -1 ? text.length : nextStart);
  const hasMoreBraces = textAfterPart.startsWith('}') || textAfterPart.includes('}}');
  return hasMoreBraces && hasOpenEnd(expression);
}

/**
 * Checks a text that can hold `{{ }}` parts: each part is an expression, and each `{{` has its
 * `}}`.
 *
 * @param text - The text.
 * @param place - The place of the text.
 * @param scope - What the place reads.
 * @example
 * checkTemplate('Hello {{ $form.name }}', place, scope); // No issue in the body of a page.
 * checkTemplate('Hello {{ $form.name', place, scope); // INVALID_EXPRESSION: no "}}".
 */
export function checkTemplate(text: string, place: TextPlace, scope: ExpressionScope): void {
  // Two equal expressions of one text have the same issues.
  const checkedExpressions = new Set<string>();
  for (const { expression, start, end } of templatePartsOf(text)) {
    if (expression === undefined) {
      reportCostlyIssue(scope.context, 'INVALID_EXPRESSION', place.pointer, () => {
        return (
          `Invalid expression in ${place.wordsOf()}: the "{{" at index ${start} has no "}}" ` +
          'after it, so the app shows it as text.'
        );
      });
    } else if (expression === '') {
      reportCostlyIssue(scope.context, 'INVALID_EXPRESSION', place.pointer, () => {
        return `Invalid expression in ${place.wordsOf()}: the {{ }} at index ${start} is empty.`;
      });
    } else if (!checkedExpressions.has(expression)) {
      if (checkedExpressions.size < MOST_KEPT_EXPRESSIONS) {
        checkedExpressions.add(expression);
      }
      const hintOf = () => (isCutByBraces(text, expression, end) ? CUT_HINT : '');
      checkExpression(expression, place, scope, false, hintOf);
    }
  }
}

/**
 * Checks a text that is one whole expression with no braces: a `when` or a state. It counts
 * only when the result is exactly `true`, so the result must be a boolean.
 *
 * @param text - The expression.
 * @param place - The place of the text.
 * @param scope - What the place reads.
 * @returns `true` when a form can compile the expression.
 * @example
 * checkRule("$form.type === 'business'", place, scope); // No issue in the body of a page.
 * checkRule('$form.type', place, scope); // No issue: a read can give a boolean.
 * checkRule("'business'", place, scope); // INVALID_EXPRESSION: never a boolean.
 */
export function checkRule(text: string, place: TextPlace, scope: ExpressionScope): boolean {
  const hintOf = () => (text.trimStart().startsWith('{{') ? BRACES_IN_RULE_HINT : '');
  return checkExpression(text, place, scope, true, hintOf);
}

/**
 * Checks the text that a form compiles for a rule of a widget in a row template. A form writes the
 * index of the row in the place of the word `items`, as in `$form.lines[0].qty`. The index is one
 * more part of the expression, so a rule that passes alone can have too many parts there.
 *
 * @param rule - The expression. The check of {@link checkRule} accepted it.
 * @param rows - The rows of the repeaters around the widget.
 * @param place - The place of the expression.
 * @param context - It holds the list of the issues.
 * @example
 * // A form compiles '$form.lines[0].qty === 1' for the first row.
 * checkRuleInRow('$form.lines.items.qty === 1', rows, place, context); // No issue.
 */
export function checkRuleInRow(
  rule: string,
  rows: readonly RepeaterRow[],
  place: TextPlace,
  context: DecodeContext,
): void {
  // A rule that names a row has the word `items`, and most rules have no such word.
  if (rows.length === 0 || !rule.includes(ROWS_KEY)) {
    return;
  }
  const textOfRow = transformRepeaterItemWhenExpression(rule, rows);
  const reason = textOfRow === rule ? undefined : reasonOfRefusedText(textOfRow);
  if (reason === undefined) {
    return;
  }
  reportCostlyIssue(context, 'INVALID_EXPRESSION', place.pointer, () => {
    const start = `Invalid expression ${quoteText(rule)} in ${place.wordsOf()}:`;
    const how =
      'a form reads a row by its index, such as $form.lines[0] for $form.lines.items, and it ' +
      'refuses that text.';
    return `${start} ${how} ${reason}`;
  });
}

/**
 * Checks a first-level param of a translation. A form evaluates the param as one whole
 * expression when it starts with a scope root. Every other param is a value for the translator.
 *
 * @param text - The text of the param.
 * @param place - The place of the text.
 * @param scope - What the place reads.
 * @returns `true` when the param is an expression.
 * @example
 * checkParam('$form.count', place, scope); // true
 * checkParam('3 items', place, scope); // false
 */
export function checkParam(text: string, place: TextPlace, scope: ExpressionScope): boolean {
  if (!isI18nParamExpression(text, scope.addedRoots)) {
    return false;
  }
  checkExpression(text, place, scope, false);
  return true;
}
