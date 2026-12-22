import { REPEATER_TYPE, ROW_TEMPLATE_PROP, widgetOwner } from '../decode/decode-widget.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import type { Constant } from './check-constants.js';
import {
  checkConstant,
  checkFallbackText,
  childConstant,
  isNestedTranslation,
  TRANSLATION_KEYS,
  wordsOfConstant,
} from './check-constants.js';
import { checkParam, checkRule, checkRuleInRow, checkTemplate } from './check-expression.js';
import type { TextPlace } from './expression-use.js';
import type { PlacedWidget } from './page-body.js';
import { canHoldTemplate } from './template-parts.js';
import type { Validation } from './validation.js';
import { splitKeyInState } from './validation.js';

const NOT_EVALUATED = 'A form does not evaluate a {{ }}';
const NESTED_PROP_HINT = ` ${NOT_EVALUATED} inside a list or an object of a prop. Write the whole prop as one {{ }}.`;
const DEFAULT_VALUE_HINT = ` ${NOT_EVALUATED} in a default value, which is data.`;
const VALIDATOR_VALUE_HINT = ` ${NOT_EVALUATED} in a value of a validator, unless the value is exactly one {{ }}.`;
const NESTED_VALIDATOR_HINT = ` ${NOT_EVALUATED} below the first level of a validator. Write the first-level value as one {{ }}.`;
const TRANSLATION_HINT = ` ${NOT_EVALUATED} in a translation. Write an expression with no braces as a param, such as "$form.name".`;
const OTHER_KEY_HINT =
  ' A form reads an object with a text "key" as a translation. It reads only "key", "default" ' +
  'and "params" of it, and it evaluates no {{ }} in it.';
const PARAM_HINT =
  ' A param of a translation is an expression when it starts with a scope root and has no ' +
  'braces, such as "$form.name".';
const FLAG_KEYS: ReadonlySet<string> = new Set(['include', 'exclude', 'disabled', 'readonly']);

/** A form reads each object with a text `key` at the place of a text as a translation. */
function isTranslation(value: unknown): value is PlainObject {
  return isPlainObject(value) && typeof value['key'] === 'string';
}

/**
 * Checks a translation. A first-level param that starts with a scope root is one whole
 * expression. A form evaluates no other text of the translation, and it gives `default` to the
 * translator of the host.
 */
function checkTranslation(
  translation: PlainObject,
  constant: Constant,
  isInRow: boolean,
  validation: Validation,
): void {
  const { context, expressions } = validation;
  for (const key of Object.keys(translation)) {
    const value = translation[key];
    const hint = TRANSLATION_KEYS.has(key) ? TRANSLATION_HINT : OTHER_KEY_HINT;
    const constantOfKey = childConstant({ ...constant, hint }, key);
    if (key === 'default') {
      checkFallbackText(value, constantOfKey, context);
      continue;
    }
    // A form gives one param for each key of an object, and for each item of a list.
    if (key !== 'params' || typeof value !== 'object' || value === null) {
      checkConstant(value, constantOfKey, context);
      continue;
    }
    const params = value as PlainObject;
    for (const name of Object.keys(params)) {
      const param = params[name];
      const constantOfParam = childConstant({ ...constantOfKey, hint: PARAM_HINT }, name);
      const place: TextPlace = {
        pointer: constantOfParam.pointer,
        wordsOf: () => `the param ${quoteText(name)} of ${wordsOfConstant(constant)}`,
        isInRow,
      };
      if (typeof param !== 'string' || !checkParam(param, place, expressions)) {
        checkConstant(param, constantOfParam, context);
      }
    }
  }
}

/** Checks a list or an object of a prop: a form evaluates only the translations inside it. */
function checkInsideProp(
  value: unknown,
  constant: Constant,
  isInRow: boolean,
  validation: Validation,
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      // Most values hold no `{{`, so only the other ones get a place.
      if (canHoldTemplate(item)) {
        checkInsideProp(item, childConstant(constant, index), isInRow, validation);
      }
    });
    return;
  }
  if (!isPlainObject(value)) {
    checkConstant(value, constant, validation.context);
    return;
  }
  if (isNestedTranslation(value)) {
    const ownerOf = () =>
      `the translation at ${quoteText(constant.pointerInValue)} in ${constant.ownerOf()}`;
    checkTranslation(value, { ...constant, pointerInValue: '', ownerOf }, isInRow, validation);
    return;
  }
  for (const key of Object.keys(value)) {
    if (canHoldTemplate(value[key])) {
      checkInsideProp(value[key], childConstant(constant, key), isInRow, validation);
    }
  }
}

/** Checks a value at the place of a text of a widget: a text, a translation, or data. */
function checkTextOrTranslation(
  value: unknown,
  constant: Constant,
  isInRow: boolean,
  validation: Validation,
): void {
  if (typeof value === 'string') {
    const place: TextPlace = { pointer: constant.pointer, wordsOf: constant.ownerOf, isInRow };
    checkTemplate(value, place, validation.expressions);
  } else if (isTranslation(value)) {
    checkTranslation(value, constant, isInRow, validation);
  } else {
    checkInsideProp(value, constant, isInRow, validation);
  }
}

function checkValidator(
  validator: unknown,
  constant: Constant,
  isInRow: boolean,
  validation: Validation,
): void {
  if (!isPlainObject(validator) || isTranslation(validator)) {
    checkTextOrTranslation(validator, constant, isInRow, validation);
    return;
  }
  for (const rule of Object.keys(validator)) {
    const value = validator[rule];
    const constantOfRule = childConstant(constant, rule);
    if (typeof value === 'string' && isOneTemplate(value)) {
      const wordsOf = () => `the value ${quoteText(rule)} of ${constant.ownerOf()}`;
      const place: TextPlace = { pointer: constantOfRule.pointer, wordsOf, isInRow };
      checkTemplate(value, place, validation.expressions);
      continue;
    }
    // The rule of the validator types reports a type with a `{{` when the host has a list.
    if (rule === 'type' && validation.validators !== undefined) {
      continue;
    }
    const hint = typeof value === 'string' ? VALIDATOR_VALUE_HINT : NESTED_VALIDATOR_HINT;
    // A message of a validator can be a translation.
    const constantOfValue = { ...constantOfRule, hint, canHoldTranslation: true };
    checkConstant(value, constantOfValue, validation.context);
  }
}

/**
 * Checks the texts of a widget that hold an expression, and the texts in which a form evaluates
 * no `{{ }}`.
 *
 * - `label` and a text of `props` can hold `{{ }}` parts. A translation in their place has
 *   params, and a first-level param that starts with a scope root is one whole expression.
 * - A `validator` is one `{{ }}`, or an object whose first-level values can each be one `{{ }}`.
 * - The `when` of `include`, `exclude`, `disabled` and `readonly` is one whole expression that
 *   gives a boolean. In a row template, the text that a form compiles for a row passes too.
 * - A `{{` is an issue in each other text: inside a list or an object of a prop, in
 *   `defaultValue`, in the other texts of a validator and of a translation. Only the `default` of
 *   a translation can hold a `{{ }}`, with no name that starts with `$`.
 *
 * A key with a state suffix, such as `label.business`, follows the rule of its key.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 */
export function checkTextsOfWidget(placed: PlacedWidget, validation: Validation): void {
  const { widget, pointer, isInRow, rows } = placed;
  const { context, expressions } = validation;
  const keysOfWidget: PlainObject = widget;
  const ownerWordsOf = () => widgetOwner(widget, widget.kind);
  for (const key of Object.keys(keysOfWidget)) {
    const value = keysOfWidget[key];
    const { name } = splitKeyInState(key);
    const constant: Constant = {
      pointer: childPointer(pointer, key),
      pointerInValue: '',
      ownerOf: () => `${quoteText(key)} of ${ownerWordsOf()}`,
      hint: '',
    };
    if (name === 'label') {
      checkTextOrTranslation(value, constant, isInRow, validation);
    } else if (name === 'validator') {
      checkValidator(value, constant, isInRow, validation);
    } else if (name === 'defaultValue') {
      checkConstant(value, { ...constant, hint: DEFAULT_VALUE_HINT }, context);
    } else if (FLAG_KEYS.has(name) && isPlainObject(value) && typeof value['when'] === 'string') {
      const place: TextPlace = {
        pointer: childPointer(constant.pointer, 'when'),
        wordsOf: () => `"when" of ${constant.ownerOf()}`,
        isInRow,
      };
      if (checkRule(value['when'], place, expressions)) {
        checkRuleInRow(value['when'], rows, place, context);
      }
    }
  }
  const props = widget.props ?? {};
  const propsPointer = childPointer(pointer, 'props');
  for (const key of Object.keys(props)) {
    // The row template of a repeater is a widget, and it has its own check.
    if (widget.type === REPEATER_TYPE && key === ROW_TEMPLATE_PROP) {
      continue;
    }
    const constant: Constant = {
      pointer: childPointer(propsPointer, key),
      pointerInValue: '',
      ownerOf: () => `prop ${quoteText(key)} of ${ownerWordsOf()}`,
      hint: NESTED_PROP_HINT,
    };
    checkTextOrTranslation(props[key], constant, isInRow, validation);
  }
}
