import { isI18nParamExpression, parseAndCheckExpression } from '@golemui/core/expression-internals';
import { didYouMean, reportCostlyIssue } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { checkReadOfFunction } from './check-functions.js';
import { checkReadOfDocument } from './check-reads.js';
import type { ExpressionScope, ScopeKind } from './expression-scope.js';
import { FORM_ROOTS, ROW_ROOTS } from './expression-scope.js';
import { factsOfExpression, neverGivesBoolean } from './expression-tree.js';
import type { ExpressionUse, TextPlace } from './expression-use.js';
import { reportOnce } from './expression-use.js';
import type { TemplatePart } from './template-parts.js';
import { templatePartsOf } from './template-parts.js';
import { namesForHint } from './validation.js';

const KIND_WORDS: { readonly [Kind in ScopeKind]: string } = {
  pageBody: 'a page body',
  surface: 'a page or dialog',
  pageTitle: 'the title of a page',
  dialogTitle: 'the title of a dialog',
  source: 'a source',
  handler: 'a handler',
};
/** The names that only a handler reads. */
const HANDLER_NAMES: ReadonlySet<string> = new Set(['$event', '$results', '$error']);
const FORM_DATA_HINT = ' A handler reads the data of the form as $event.data.';
const FUNCTION_HINT = ' For a value that no root gives, ask the host for a function of $fn.';
const CUT_HINT =
  ' A {{ }} ends at the first "}}". Write a space between two closing braces of the expression.';
const BRACES_IN_RULE_HINT = ' Write this expression with no {{ }}.';
const RULE_HINT =
  'the result is never true or false, and only the result true counts. Compare a value, such ' +
  "as $form.name !== ''.";

/** Joins names for a message: `a, b and c`. */
function joinNames(names: readonly string[]): string {
  if (names.length < 2) {
    return names.join('');
  }
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Gives the names that a place reads. Only a place in a row template reads the row names. */
function readableNamesOf(roots: ReadonlySet<string>, place: TextPlace): string[] {
  return [...roots].filter((name) => place.isInRow || !ROW_ROOTS.has(name));
}

/** The sentence that says what the place reads. It starts with a space. */
function readableNamesSentence(scope: ExpressionScope, place: TextPlace): string {
  if (scope.roots === undefined) {
    return ' An expression reads scope roots, such as $form, and the parameters of its arrow functions.';
  }
  const kind = KIND_WORDS[scope.kind];
  const names = joinNames(readableNamesOf(scope.roots, place));
  return ` ${kind.charAt(0).toUpperCase()}${kind.slice(1)} reads ${names}.`;
}

/** The hint for a name that the place cannot read. It starts with a space, or it is empty. */
function hintOfName(name: string, readableNames: readonly string[], kind: ScopeKind): string {
  // A name that another place reads gets the hint about that place, and no guess of a near name.
  if (kind === 'handler' && name === '$form') {
    return FORM_DATA_HINT;
  }
  // One page body has no handlers.
  if (kind !== 'pageBody' && HANDLER_NAMES.has(name)) {
    return ` Only a handler reads ${name}.`;
  }
  return didYouMean(name, namesForHint(readableNames));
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
      const isRootWithNoSign = roots?.has(`$${name}`) ?? FORM_ROOTS.includes(`$${name}`);
      const hint = isRootWithNoSign ? ` Did you mean "$${name}"?` : FUNCTION_HINT;
      const start = `${subject} reads the name ${quoteText(name)}, which does not exist.`;
      return `${start}${readableNamesSentence(scope, place)}${hint}`;
    };
  }
  const isBody = kind === 'pageBody' || kind === 'surface';
  if (isBody && ROW_ROOTS.has(name)) {
    if (place.isInRow) {
      return undefined;
    }
    return (subject) => {
      return `${subject} reads "${name}", and only a widget in the row template of a repeater reads it.`;
    };
  }
  if (roots === undefined) {
    return undefined;
  }
  if (!roots.has(name)) {
    return (subject) => {
      const start = `${subject} reads ${quoteText(name)}, and ${KIND_WORDS[kind]} cannot read it.`;
      const hint = hintOfName(name, readableNamesOf(roots, place), kind);
      return `${start}${readableNamesSentence(scope, place)}${hint}`;
    };
  }
  if (name === '$error' && scope.step?.isInOnError === false) {
    return (subject) => `${subject} reads "$error", and only a step of a list "onError" reads it.`;
  }
  return undefined;
}

function withPeriod(sentence: string): string {
  return sentence.endsWith('.') ? sentence : `${sentence}.`;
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
  const { reads, compileFault } = factsOfExpression(tree);
  if (compileFault !== undefined) {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      return `Invalid ${wordsOf()}: ${compileFault}.`;
    });
    return false;
  }
  if (isRule && neverGivesBoolean(tree)) {
    reportCostlyIssue(context, 'INVALID_EXPRESSION', pointer, () => {
      return `Invalid ${wordsOf()}: ${RULE_HINT}`;
    });
  }
  const subjectOf = () => `the ${wordsOf()}`;
  const use: ExpressionUse = { context, pointer, subjectOf, reported: undefined };
  for (const read of reads) {
    const faultOf = faultOfName(read.name, place, scope);
    if (faultOf !== undefined) {
      reportOnce(use, 'ROOT_NOT_ALLOWED', read.name, () => faultOf(`The ${wordsOf()}`));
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

/** Says if the braces of the expression cut a part, so that its end is outside the part. */
function isCutByBraces(text: string, part: TemplatePart, nextStart: number): boolean {
  const textAfterPart = text.slice(part.end, nextStart);
  return textAfterPart.startsWith('}') || textAfterPart.includes('}}');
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
  if (!text.includes('{{')) {
    return;
  }
  const { parts, openStart } = templatePartsOf(text);
  parts.forEach((part, index) => {
    const hintOf = () => {
      const nextStart = parts[index + 1]?.start ?? openStart ?? text.length;
      return isCutByBraces(text, part, nextStart) ? CUT_HINT : '';
    };
    if (part.expression === '') {
      reportCostlyIssue(scope.context, 'INVALID_EXPRESSION', place.pointer, () => {
        return `Invalid expression in ${place.wordsOf()}: the {{ }} at index ${part.start} is empty.`;
      });
      return;
    }
    checkExpression(part.expression, place, scope, false, hintOf);
  });
  if (openStart !== undefined) {
    reportCostlyIssue(scope.context, 'INVALID_EXPRESSION', place.pointer, () => {
      return (
        `Invalid expression in ${place.wordsOf()}: the "{{" at index ${openStart} has no "}}" ` +
        'after it, so the app shows it as text.'
      );
    });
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
