import { reportWrongValue, TEMPLATE_HINT } from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { HandlerStep } from '../format/handler-steps.js';
import type { DocumentRules } from './document-rules.js';
import type { ExpressionScope } from './expression-scope.js';

/** One step with its place, for the issues about it. */
export type PlacedStep<Step extends HandlerStep = HandlerStep> = {
  step: Step;
  /** The JSON Pointer of the step. */
  pointer: string;
  /** The words for the step in a message, such as `step "navigate"`. */
  owner: string;
  /** The id of the handler of the step. */
  handlerId: string;
  /** `true` for a step with `when`, and for each step of the list `onError` of such a step. */
  hasCondition: boolean;
  /** What the expressions of the step read. */
  expressions: ExpressionScope;
};

/**
 * Reports a name of a step that holds a `{{ }}`.
 *
 * @param placed - The step and its place.
 * @param key - The key of the step that holds the name.
 * @param name - The written name.
 * @param expected - The words for what the key allows.
 * @param rules - The state of the call.
 * @returns `true` when the name holds a `{{`, and then the name has an issue.
 */
export function reportTemplateInName(
  placed: PlacedStep,
  key: string,
  name: string,
  expected: string,
  rules: DocumentRules,
): boolean {
  if (!name.includes('{{')) {
    return false;
  }
  const pointer = childPointer(placed.pointer, key);
  const place = { pointer, name: `value of ${quoteText(key)} on ${placed.owner}` };
  const got = describeValue(name);
  reportWrongValue(rules.context, 'INVALID_VALUE', place, expected, got, TEMPLATE_HINT);
  return true;
}
