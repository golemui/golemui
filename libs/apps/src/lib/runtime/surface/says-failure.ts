import { type ExpressionNode, parseAndCheckExpression } from '@golemui/core/expression-internals';
import {
  type ExpressionRead,
  factsOfExpression,
  writtenValueOf,
} from '../../validate/expression-tree.js';
import { templatePartsOf } from '../../validate/template-parts.js';
import type { ShownDisplay } from './shown-widgets.js';

/** A part of an expression. The parser leaves it empty for a missing operand. */
type Part = ExpressionNode | null | undefined;

type SourceKey = 'error' | 'status';

const MEMBER_OPERATORS: readonly string[] = ['.', '?.', '[]', '?.[]'];

/** Says if an error of this source counts. */
type IsCounted = (sourceId: string | number) => boolean;

/** A source that did not load. */
export type FailedSource = {
  /** The id of the source with no prefix. */
  readonly id: string;
  /** The `message` of its error. */
  readonly message: string | undefined;
};

/**
 * Says if a widget is about the failure of a source: its condition `include` is true only with an
 * error of the source, or its text reads the error and has the message of it.
 *
 * It is not enough that a widget names the error. A list with the condition
 * `$sources.orders.status === 'ready' || $sources.orders.status === 'error'` shows the rows of before.
 *
 * @param display - A widget on the screen.
 * @param source - The source that failed.
 * @returns `false` also for a condition that is too complex for this function.
 * @example
 * const include = { when: "$sources.orders.status === 'error' && $app.isOpen" };
 * const display = { definition: { include }, props: { text: 'No orders' } };
 * saysFailure(display, { id: 'orders', message: 'Down' });
 * // true
 */
export function saysFailure(
  { definition, props }: ShownDisplay,
  { id, message = '' }: FailedSource,
): boolean {
  const { include } = definition;
  const isCounted: IsCounted = (sourceId) => sourceId === id;
  const hasMessage =
    message.trim() !== '' &&
    Object.entries(props).some(
      ([name, text]) =>
        typeof text === 'string' &&
        text.includes(message) &&
        // A short message, such as "No", can also be a part of a word in another text.
        readsErrorIn(definition.props?.[name], isCounted),
    );
  if (hasMessage || include === undefined || !('when' in include)) {
    return hasMessage;
  }
  return needsError(treeOf(include.when), isCounted);
}

function treeOf(expression: string): Part {
  return parseAndCheckExpression(expression, 'strict').tree;
}

/** `true` for a text of the document such as `No orders: {{ $sources.orders.error.message }}`. */
function readsErrorIn(text: unknown, isCounted: IsCounted): boolean {
  return (
    typeof text === 'string' &&
    [...templatePartsOf(text)].some(({ expression }) => {
      const tree = expression === undefined ? undefined : treeOf(expression);
      return (
        Array.isArray(tree) &&
        factsOfExpression(tree).reads.some((read) => isReadOf(read, 'error', isCounted))
      );
    })
  );
}

/** Says if an expression can be true only while a source has an error. */
function needsError(part: Part, isCounted: IsCounted): boolean {
  if (!Array.isArray(part)) {
    return false;
  }
  const [operator, left, right] = part as readonly Part[];
  const oneNeedsError = () => needsError(left, isCounted) || needsError(right, isCounted);
  switch (operator) {
    case '()':
      // A call has a second operand.
      return part.length === 2 && needsError(left, isCounted);
    case '!':
      // `!!$sources.orders.error` makes `true` of the error.
      return Array.isArray(left) && left[0] === '!' && needsError(left[1] as Part, isCounted);
    case '&&':
      return oneNeedsError();
    case '||':
      // One alert can stand for the errors of two sources.
      return oneNeedsError() && [left, right].every((operand) => needsError(operand, () => true));
    case '===':
    case '==':
      return (
        (readsKey(left, 'status', isCounted) && isLiteral(right, ['error'])) ||
        // An alert for one code of the server. A missing error gives `undefined`.
        (readsKey(left, 'error', isCounted) && (writtenValueOf(right)?.value ?? null) !== null)
      );
    case '!==':
      return readsKey(left, 'error', isCounted) && isLiteral(right, [undefined]);
    case '!=':
      return readsKey(left, 'error', isCounted) && isLiteral(right, [undefined, null]);
    default:
      return readsKey(part, 'error', isCounted);
  }
}

/** `true` for `$sources.orders.error`, and for a key of the error. */
function readsKey(part: Part, key: SourceKey, isCounted: IsCounted): boolean {
  return (
    Array.isArray(part) &&
    startsAtSources(part) &&
    isReadOf(factsOfExpression(part).reads[0], key, isCounted)
  );
}

/** `false` for `($sources.orders.error ? $app.a : $app.b).length`, which needs no error. */
function startsAtSources(part: Part): boolean {
  const isMember =
    Array.isArray(part) && part.length === 3 && MEMBER_OPERATORS.includes(String(part[0]));
  return isMember ? startsAtSources(part[1] as Part) : part === '$sources';
}

function isReadOf(read: ExpressionRead, key: SourceKey, isCounted: IsCounted): boolean {
  return read.name === '$sources' && isCounted(read.keys[0]) && read.keys[1] === key;
}

/** The parser gives `[]` for `undefined`, and two items with no first item for another value. */
function isLiteral(part: Part, values: readonly unknown[]): boolean {
  return Array.isArray(part) && part[0] === undefined && values.includes(part[1]);
}
