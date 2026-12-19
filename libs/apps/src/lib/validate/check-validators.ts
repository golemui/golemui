import { widgetOwner } from '../decode/decode-widget.js';
import { didYouMean, reportCostlyIssue, templateHint } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation, ValidatorTypes } from './validation.js';
import { splitKeyInState } from './validation.js';

const VALIDATOR_KEY = 'validator';
const TYPE_KEY = 'type';
const ONE_TEMPLATE_HINT = ' A type is a template only when it is exactly one {{ }}.';

/** One written validator object with its place, for the issues about it. */
type WrittenValidator = {
  rules: PlainObject;
  /** The JSON Pointer of the validator. */
  pointer: string;
  /** The words for the widget in a message. */
  owner: string;
};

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
  const rulesOfType = validators[type].rules;
  // A type with no list says nothing about its rules.
  if (rulesOfType === undefined) {
    return;
  }
  for (const rule of Object.keys(rules)) {
    if (rule === TYPE_KEY || rulesOfType.includes(rule)) {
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
 * validator is one of them, and each other key is a rule of that type. A validator that is one
 * `{{ }}` is not checked. With no list of the host, the function checks nothing.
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
