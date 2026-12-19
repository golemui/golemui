import { REPEATER_TYPE, ROW_TEMPLATE_PROP, widgetOwner } from '../decode/decode-widget.js';
import type { DecodeContext } from '../decode/decoders.js';
import { countInFullList, reportCostlyIssue, reportWrongValue } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import type { AppStates } from '../format/app-document.js';
import { checkParam, checkRule, checkTemplate, reasonOfRefusedText } from './check-expression.js';
import type { TextPlace } from './expression-use.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';
import { splitKeyInState, surfaceWords } from './validation.js';

const NO_BRACES_EXPECTED = 'a text with no "{{"';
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
/** The keys of a translation inside a value of a prop. An object with another key is data. */
const TRANSLATION_KEYS: ReadonlySet<string> = new Set(['key', 'params', 'default']);
const FLAG_KEYS: ReadonlySet<string> = new Set(['include', 'exclude', 'disabled', 'readonly']);

/** A value of a widget that a form does not evaluate, or a part of it, with its place. */
type Constant = {
  /** The JSON Pointer of the value in the document. */
  pointer: string;
  /** The JSON Pointer that starts at the value of the widget. That value has the empty text. */
  pointerInValue: string;
  /** Builds the words for the value of the widget, such as `prop "options" of widget "menu"`. */
  ownerOf: () => string;
  /** The sentence that says why nothing evaluates a `{{ }}` here. It starts with a space. */
  hint: string;
};

function childConstant(constant: Constant, key: string | number): Constant {
  return {
    ...constant,
    pointer: childPointer(constant.pointer, key),
    pointerInValue: childPointer(constant.pointerInValue, key),
  };
}

function wordsOfConstant({ pointerInValue, ownerOf }: Constant): string {
  return pointerInValue === '' ? ownerOf() : `text at ${quoteText(pointerInValue)} in ${ownerOf()}`;
}

/** Reports each text with a `{{` in a value that a form does not evaluate. */
function checkConstant(value: unknown, constant: Constant, context: DecodeContext): void {
  if (typeof value === 'string') {
    if (value.includes('{{') && !countInFullList(context)) {
      const place = { pointer: constant.pointer, name: wordsOfConstant(constant) };
      const got = describeValue(value);
      reportWrongValue(context, 'INVALID_VALUE', place, NO_BRACES_EXPECTED, got, constant.hint);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => checkConstant(item, childConstant(constant, index), context));
  } else if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      checkConstant(value[key], childConstant(constant, key), context);
    }
  }
}

/** A form reads each object with a text `key` at the place of a text as a translation. */
function isTranslation(value: unknown): value is PlainObject {
  return isPlainObject(value) && typeof value['key'] === 'string';
}

/** Inside a value of a prop, a form reads only an object with no other key as a translation. */
function isNestedTranslation(value: PlainObject): boolean {
  const { default: defaultText, params } = value;
  return (
    typeof value['key'] === 'string' &&
    (defaultText === undefined || typeof defaultText === 'string') &&
    (params === undefined || isPlainObject(params)) &&
    Object.keys(value).every((key) => TRANSLATION_KEYS.has(key))
  );
}

/**
 * Checks a translation. A first-level param that starts with a scope root is one whole
 * expression. A form evaluates no other text of the translation.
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
      checkInsideProp(item, childConstant(constant, index), isInRow, validation);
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
    checkInsideProp(value[key], childConstant(constant, key), isInRow, validation);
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
    checkConstant(value, { ...constantOfRule, hint }, validation.context);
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
 *   gives a boolean.
 * - A `{{` is an issue in each other text: inside a list or an object of a prop, in
 *   `defaultValue`, in the other texts of a validator and of a translation.
 *
 * A key with a state suffix, such as `label.business`, follows the rule of its key.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 */
export function checkTextsOfWidget(placed: PlacedWidget, validation: Validation): void {
  const { widget, pointer, isInRow } = placed;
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
      checkConstant(value, { ...constant, hint: DEFAULT_VALUE_HINT }, validation.context);
    } else if (FLAG_KEYS.has(name) && isPlainObject(value) && typeof value['when'] === 'string') {
      const place: TextPlace = {
        pointer: childPointer(constant.pointer, 'when'),
        wordsOf: () => `"when" of ${constant.ownerOf()}`,
        isInRow,
      };
      checkRule(value['when'], place, validation.expressions);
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

/**
 * The state of one name, in a tree of the names of the states. The parts of a name such as
 * `register:adult` are the keys of the tree.
 */
type StateNode = {
  children: Map<string, StateNode>;
  /** The expression of the state with this name, or `undefined` when no state has the name. */
  expression: string | undefined;
  /** `true` when a form can compile the expression alone. */
  isAccepted: boolean;
  /** The text that a form compiles for the state. It is `undefined` before its check. */
  joined: JoinedText | undefined;
};

/** The text that a form compiles for a state, with the result of its check. */
type JoinedText = {
  text: string;
  /** Why a form refuses the text, or `undefined` for a text that it accepts. */
  reason: string | undefined;
};

function newStateNode(): StateNode {
  return { children: new Map(), expression: undefined, isAccepted: false, joined: undefined };
}

/** Gives the node of each part of a state name, from the first part. It makes a missing node. */
function nodesOfState(root: StateNode, name: string): StateNode[] {
  const nodes: StateNode[] = [];
  let node = root;
  for (const part of name.split(':')) {
    let child = node.children.get(part);
    if (child === undefined) {
      child = newStateNode();
      node.children.set(part, child);
    }
    nodes.push(child);
    node = child;
  }
  return nodes;
}

/**
 * Gives the text that a form compiles for a state: its expression in parentheses, after the text
 * of the state above it and `&&`. Each state gets one check.
 */
function joinedTextOf(state: StateNode, above: JoinedText | undefined): JoinedText {
  if (state.joined !== undefined) {
    return state.joined;
  }
  if (above?.reason !== undefined) {
    // A text that starts with a refused text needs no check, and the refused text can be long.
    state.joined = above;
    return above;
  }
  const own = `(${state.expression})`;
  const text = above === undefined ? own : `${above.text} && ${own}`;
  state.joined = { text, reason: reasonOfRefusedText(text) };
  return state.joined;
}

/**
 * Checks the text that a form compiles for a state: the expression of the state in parentheses,
 * joined by `&&` with the expressions of the states above it. A text that passes alone can fail
 * there: the parentheses add two characters, a comment at the end hides the closing one, and the
 * joined text has the limits of one expression.
 *
 * @param chain - The node of each part of the name of the state.
 * @param place - The place of the state.
 * @param context - The state of the call.
 */
function checkJoinedState(chain: StateNode[], place: TextPlace, context: DecodeContext): void {
  const state = chain[chain.length - 1];
  let above: JoinedText | undefined;
  let joined: JoinedText | undefined;
  for (const node of chain) {
    // A form leaves out a name that no state has, and a state with an empty text.
    if (node.expression !== undefined && node.expression !== '') {
      above = joined;
      joined = joinedTextOf(node, above);
    }
  }
  const reason = joined?.reason;
  // The state has an issue of its own, or the state above explains the fault.
  if (reason === undefined || !state.isAccepted || above?.reason !== undefined) {
    return;
  }
  reportCostlyIssue(context, 'INVALID_EXPRESSION', place.pointer, () => {
    const how =
      above === undefined
        ? 'a form reads the expression of a state in parentheses'
        : 'a form joins the expression of a state with the expressions of the states above it, ' +
          'each in parentheses and with "&&" between them';
    const start = `Invalid expression ${quoteText(state.expression ?? '')} in ${place.wordsOf()}:`;
    return `${start} ${how}, and it refuses that text. ${reason}`;
  });
}

/**
 * Checks the value of each state: one whole expression that gives a boolean, alone and in the
 * text that a form compiles for the state.
 *
 * @param states - The states of the page body.
 * @param validation - The state of the call.
 */
export function checkExpressionsOfStates(
  states: AppStates | undefined,
  validation: Validation,
): void {
  if (states === undefined) {
    return;
  }
  const statesPointer = childPointer(validation.surface.pointer, 'states');
  const names = Object.keys(states);
  const placeOf = (name: string): TextPlace => {
    return {
      pointer: childPointer(statesPointer, name),
      wordsOf: () => `state ${quoteText(name)} of ${surfaceWords(validation.surface)}`,
      // A state reads the scope of the form, with no row.
      isInRow: false,
    };
  };
  const root = newStateNode();
  const chains = names.map((name) => {
    const chain = nodesOfState(root, name);
    const state = chain[chain.length - 1];
    state.expression = states[name];
    state.isAccepted = checkRule(states[name], placeOf(name), validation.expressions);
    return chain;
  });
  names.forEach((name, index) => {
    checkJoinedState(chains[index], placeOf(name), validation.context);
  });
}
