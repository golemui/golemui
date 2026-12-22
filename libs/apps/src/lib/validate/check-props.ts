import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP, widgetOwner } from '../decode/decode-widget.js';
import { countInFullList, reportCostlyIssue, reportMissingKey } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import { checkImageUrls } from './check-image-urls.js';
import { reportShapeProblems } from './check-shape.js';
import type { PlacedWidget } from './page-body.js';
import type { WrittenValue } from './report-shape-problem.js';
import { allowedKeysSentence, reportShapeProblem } from './report-shape-problem.js';
import type { Validation } from './validation.js';
import { didYouMeanKey, splitKeyInState } from './validation.js';

/** One written prop of a widget, for the issues about it. */
type WrittenProp = WrittenValue & {
  /** The written key of the prop, also with a state suffix. */
  key: string;
};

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
  checkImageUrls(prop, shapes[name], namedShapes, validation);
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
 * entry, each value fits the shape of its prop, the host allows each address of an image, and each
 * needed prop is there.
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
