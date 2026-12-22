import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP, widgetOwner } from '../decode/decode-widget.js';
import type { DecodeContext } from '../decode/decoders.js';
import {
  countInFullList,
  didYouMean,
  reportCostlyIssue,
  reportMissingKey,
  reportWrongValue,
  templateHint,
} from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import type { ShapeProblem } from './check-shape.js';
import { reportShapeProblems } from './check-shape.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';
import { didYouMeanKey, splitKeyInState } from './validation.js';

const ONE_TEMPLATE_HINT =
  ' A text passes for a prop of another type only when it is exactly one {{ }}.';
const WRITTEN_TEXT_HINT =
  ' The text is compared as it is written. Write the whole value as one {{ }}, such as ' +
  "{{ $form.hour + ':00' }}.";

/** One written value of a prop, for the issues about it. */
export type WrittenProp = {
  /** The written key of the prop. */
  key: string;
  value: unknown;
  /** The JSON Pointer of the value. */
  pointer: string;
  /** The words for the value in a message, such as `prop "zoom" of widget "map"`. */
  words: string;
};

function allowedKeysSentence(allowedKeys: readonly string[], noKeySentence: string): string {
  return allowedKeys.length === 0 ? noKeySentence : ` Allowed keys: ${allowedKeys.join(', ')}.`;
}

/**
 * Reports one reason why the value of a prop does not fit the shape of the prop.
 *
 * @param problem - The reason.
 * @param prop - The written value and its place.
 * @param context - It holds the list of the issues.
 * @param reason - A sentence that says where the shape comes from. It starts with a space.
 */
export function reportShapeProblem(
  problem: ShapeProblem,
  prop: WrittenProp,
  context: DecodeContext,
  reason = '',
): void {
  const isWholeValue = problem.pointer === '';
  const pointer = `${prop.pointer}${problem.pointer}`;
  const valueWords = isWholeValue
    ? prop.words
    : `value at ${quoteText(problem.pointer)} in ${prop.words}`;
  const owner = isWholeValue ? valueWords : `the ${valueWords}`;
  if (problem.cause === 'missingKey') {
    reportMissingKey(context, pointer, problem.key, owner, reason);
    return;
  }
  if (problem.cause === 'unknownKey') {
    const { key, allowedKeys } = problem;
    reportCostlyIssue(context, 'UNKNOWN_KEY', childPointer(pointer, key), () => {
      const allowed = allowedKeysSentence(allowedKeys, ' It allows no key.');
      const hint = didYouMean(key, allowedKeys);
      return `Unknown key ${quoteText(key)} on ${owner}.${allowed}${hint}${reason}`;
    });
    return;
  }
  const hasWrongType = problem.cause === 'wrongType';
  const code = hasWrongType ? 'INVALID_TYPE' : 'INVALID_VALUE';
  const hintOfText = hasWrongType ? ONE_TEMPLATE_HINT : WRITTEN_TEXT_HINT;
  const hint = isWholeValue ? templateHint(prop.value, hintOfText) : '';
  const place = { pointer, name: valueWords };
  const hints = `${problem.hint}${hint}${reason}`;
  reportWrongValue(context, code, place, problem.expected, problem.got, hints);
}

function checkProp(
  prop: WrittenProp,
  entry: AppCatalogEntry,
  placed: PlacedWidget,
  validation: Validation,
): void {
  const shapes = entry.props;
  // An entry with no `props` says nothing about the props of its widget type.
  if (shapes === undefined) {
    return;
  }
  const { widget } = placed;
  // A key with a state suffix has the shape of the prop before the suffix.
  const { name, state } = splitKeyInState(prop.key);
  if (!Object.hasOwn(shapes, name)) {
    reportCostlyIssue(validation.context, 'UNKNOWN_KEY', prop.pointer, () => {
      const names = Object.keys(shapes);
      const noProps = ` The widget type ${quoteText(widget.type)} has no props.`;
      const owner = `the props of ${widgetOwner(widget, widget.kind)}`;
      const allowed = allowedKeysSentence(names, noProps);
      // The decoder refuses a row template with a state suffix, so no hint names that key.
      const hasNoTemplateHint = widget.type === REPEATER_TYPE && state !== undefined;
      const hintNames = hasNoTemplateHint
        ? names.filter((otherName) => otherName !== ROW_TEMPLATE_PROP)
        : names;
      const hint = didYouMeanKey(prop.key, hintNames);
      return `Unknown key ${quoteText(prop.key)} on ${owner}.${allowed}${hint}`;
    });
    return;
  }
  // A text that is exactly one template gives the value when the page runs.
  if (typeof prop.value === 'string' && isOneTemplate(prop.value)) {
    return;
  }
  const namedShapes = entry.$defs ?? {};
  reportShapeProblems(prop.value, shapes[name], namedShapes, validation.patterns, (problemOf) => {
    // Each problem is one issue.
    if (!countInFullList(validation.context)) {
      reportShapeProblem(problemOf(), prop, validation.context);
    }
  });
}

function checkNeededProps(
  entry: AppCatalogEntry,
  placed: PlacedWidget,
  validation: Validation,
): void {
  const { widget, pointer } = placed;
  const { context } = validation;
  // A widget with no `props` key gets the issue of a widget with empty props.
  const props = widget.props ?? {};
  const propsPointer = childPointer(pointer, 'props');
  const owner = `the props of ${widgetOwner(widget, widget.kind)}`;
  for (const name of entry.required ?? []) {
    if (!Object.hasOwn(props, name)) {
      reportMissingKey(context, propsPointer, name, owner);
    }
  }
  for (const [prop, neededProps] of Object.entries(entry.dependentRequired ?? {})) {
    // The exact key only: a key with a state suffix neither needs a prop nor is a needed prop.
    if (!Object.hasOwn(props, prop)) {
      continue;
    }
    for (const name of neededProps) {
      if (!Object.hasOwn(props, name)) {
        const hint = ` The prop ${quoteText(prop)} needs it.`;
        reportMissingKey(context, propsPointer, name, owner, hint);
      }
    }
  }
}

/**
 * Checks the props of a widget against the catalog entry of its type: each key is a prop of the
 * entry, each value fits the shape of its prop, and each needed prop is there.
 *
 * @param placed - The widget and its place.
 * @param entry - The catalog entry of the type of the widget.
 * @param validation - The state of the call.
 */
export function checkProps(
  placed: PlacedWidget,
  entry: AppCatalogEntry,
  validation: Validation,
): void {
  const { widget, pointer } = placed;
  const props = widget.props ?? {};
  const propsPointer = childPointer(pointer, 'props');
  const widgetWords = widgetOwner(widget, widget.kind);
  for (const key of Object.keys(props)) {
    // The decoder checked the row template of a repeater as a widget.
    if (widget.type === REPEATER_TYPE && key === ROW_TEMPLATE_PROP) {
      continue;
    }
    const prop: WrittenProp = {
      key,
      value: props[key],
      pointer: childPointer(propsPointer, key),
      words: `prop ${quoteText(key)} of ${widgetWords}`,
    };
    checkProp(prop, entry, placed, validation);
  }
  checkNeededProps(entry, placed, validation);
}
