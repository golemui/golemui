import { widgetOwner } from '../decode/decode-widget.js';
import { didYouMean, reportCostlyIssue, reportWarning, templateHint } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation, ValidatorTypes } from './validation.js';
import { splitKeyInState } from './validation.js';

const VALIDATOR_KEY = 'validator';
const TYPE_KEY = 'type';
const ONE_TEMPLATE_HINT = ' A type is a template only when it is exactly one {{ }}.';
const REGULAR_EXPRESSION = 'the text of a JavaScript regular expression';

/** One written validator object with its place, for the issues about it. */
type WrittenValidator = {
  rules: PlainObject;
  /** The JSON Pointer of the validator. */
  pointer: string;
  /** The words for the widget in a message. */
  owner: string;
};

/**
 * Gives the reason why a text is no regular expression, or `undefined` for a right one. Each browser
 * has its own words. Some write the complete text before the reason, and the issue names the text
 * already. Some end the reason with a period, and the issue adds its own.
 */
function faultOfRegularExpression(text: string): string | undefined {
  try {
    // The validators of the GolemUI widgets compile a pattern with no flag too.
    new RegExp(text);
    return undefined;
  } catch (error) {
    return (error as SyntaxError).message.split(': ').at(-1)?.replace(/\.$/, '');
  }
}

/** Reports a rule whose value is not the text of a regular expression. */
function checkRegularExpression(
  { rules, pointer, owner }: WrittenValidator,
  rule: string,
  { context, wrongRegularExpressionIs }: Validation,
): void {
  const value = rules[rule];
  const isText = typeof value === 'string';
  // `null` is no rule, and the form computes a text with a `{{ }}`.
  if (value === null || (isText && value.includes('{{'))) {
    return;
  }
  const reason = isText ? faultOfRegularExpression(value) : undefined;
  if (isText && reason === undefined) {
    return;
  }
  const report = wrongRegularExpressionIs === 'warning' ? reportWarning : reportCostlyIssue;
  const code = isText ? 'INVALID_VALUE' : 'INVALID_TYPE';
  report(context, code, childPointer(pointer, rule), () => {
    const start = `Invalid rule ${quoteText(rule)} on ${owner}: expected ${REGULAR_EXPRESSION}`;
    const hint = reason === undefined ? '' : ` The reason: ${reason}.`;
    return `${start}, got ${describeValue(value)}.${hint}`;
  });
}

function checkValidator(
  written: WrittenValidator,
  validators: ValidatorTypes,
  validation: Validation,
): void {
  const { rules, pointer, owner } = written;
  const type = rules[TYPE_KEY];
  // The form gives the type of such a template. It reads every other text as a type.
  if (typeof type !== 'string' || isOneTemplate(type)) {
    return;
  }
  if (!Object.hasOwn(validators, type)) {
    const typePointer = childPointer(pointer, TYPE_KEY);
    reportCostlyIssue(validation.context, 'UNKNOWN_VALIDATOR', typePointer, () => {
      const types = Object.keys(validators);
      const declared =
        types.length === 0
          ? ' The host has no validator types.'
          : ` Validator types of the host: ${types.join(', ')}.`;
      const hint = templateHint(type, ONE_TEMPLATE_HINT) || didYouMean(type, types);
      return `Unknown validator type ${quoteText(type)} on ${owner}.${declared}${hint}`;
    });
    return;
  }
  const { rules: rulesOfType, regularExpressions = [] } = validators[type];
  for (const rule of Object.keys(rules)) {
    if (rule === TYPE_KEY) {
      continue;
    }
    if (regularExpressions.includes(rule)) {
      checkRegularExpression(written, rule, validation);
      continue;
    }
    // A type with no list says nothing about its rules.
    if (rulesOfType === undefined || rulesOfType.includes(rule)) {
      continue;
    }
    reportCostlyIssue(validation.context, 'UNKNOWN_VALIDATOR', childPointer(pointer, rule), () => {
      const declared =
        rulesOfType.length === 0
          ? ' That type has no rules.'
          : ` Rules of that type: ${rulesOfType.join(', ')}.`;
      const start = `Unknown rule ${quoteText(rule)} of the validator type ${quoteText(type)}`;
      return `${start} on ${owner}.${declared}${didYouMean(rule, rulesOfType)}`;
    });
  }
}

/**
 * Checks the validators of an input against the validator types of the host: the `type` of a
 * validator is one of them, and each other key is a rule of that type. A rule that the host names in
 * `regularExpressions` is the text of a regular expression. A validator that is one `{{ }}` is not
 * checked. With no list of the host, the function checks nothing.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 */
export function checkValidators(placed: PlacedWidget, validation: Validation): void {
  const { widget, pointer } = placed;
  const { validators } = validation;
  if (validators === undefined || widget.kind !== 'input') {
    return;
  }
  const keysOfWidget: PlainObject = widget;
  for (const key of Object.keys(keysOfWidget)) {
    // The key `validator.<state>` holds the validator of one state.
    const rules = keysOfWidget[key];
    if (splitKeyInState(key).name !== VALIDATOR_KEY || !isPlainObject(rules)) {
      continue;
    }
    const owner = widgetOwner(widget, widget.kind);
    checkValidator({ rules, pointer: childPointer(pointer, key), owner }, validators, validation);
  }
}
