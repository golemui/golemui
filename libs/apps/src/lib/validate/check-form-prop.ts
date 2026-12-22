import type { AppPropShape } from '../catalog/app-catalog.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import {
  countInFullList,
  didYouMean,
  reportCostlyIssue,
  reportWrongValue,
} from '../decode/decoders.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';
import type { FormPropStep } from '../format/handler-steps.js';
import { checkImageUrls } from './check-image-urls.js';
import { hasForbiddenPart, NO_FORBIDDEN_NAME_EXPECTED } from './check-paths.js';
import type { NamedShapes } from './check-shape.js';
import { allowsSomeText, fitsShape, reportShapeProblems } from './check-shape.js';
import type { DocumentRules } from './document-rules.js';
import type { PlacedStep } from './placed-step.js';
import { reportTemplateInName } from './placed-step.js';
import type { WrittenValue } from './report-shape-problem.js';
import { reportShapeProblem } from './report-shape-problem.js';
import type { Surface } from './validation.js';
import { MOST_COMPARED_SURFACES, namesForHint } from './validation.js';

const PROP_EXPECTED = 'the name of a prop with no dot, such as "options"';

/**
 * What is known about the value of a step before the app runs: the `value`, only that it is a
 * `text`, or `nothing`.
 */
type KnownAboutValue = 'value' | 'text' | 'nothing';

/** What a widget type says about the prop and the value of a step. */
type AnswerOfType = 'fits' | 'noProp' | 'wrongValue';

/** A widget with the name that a step gives. */
type WidgetOfStep = {
  surface: Surface;
  /** The type of the widget. */
  type: string;
};

/** The first widget that does not take the prop or the value of a step. */
type WidgetWithFault = WidgetOfStep & {
  answer: Exclude<AnswerOfType, 'fits'> | 'rowTemplate';
};

/** The shape of the prop that a step sets, with the named shapes of the same catalog entry. */
type ShapeOfProp = { shape: AppPropShape; namedShapes: NamedShapes };

/**
 * The form sets a prop by its name alone, so a name with a state suffix has no effect.
 *
 * @returns `true` for a name with no fault.
 */
function checkNameOfProp(placed: PlacedStep<FormPropStep>, rules: DocumentRules): boolean {
  const { prop } = placed.step;
  if (reportTemplateInName(placed, 'prop', prop, PROP_EXPECTED, rules)) {
    return false;
  }
  const hasNoName = prop === '' || prop.includes('.');
  if (!hasNoName && !hasForbiddenPart(prop)) {
    return true;
  }
  const pointer = childPointer(placed.pointer, 'prop');
  const place = { pointer, name: `value of "prop" on ${placed.owner}` };
  const expected = hasNoName ? PROP_EXPECTED : NO_FORBIDDEN_NAME_EXPECTED;
  reportWrongValue(rules.context, 'INVALID_VALUE', place, expected, describeValue(prop));
  return false;
}

/**
 * Gives the pages and dialogs for the issue about a step whose widget is missing, or an empty
 * list for no issue.
 *
 * A step with no condition needs its widget on each page and dialog that runs the handler, and
 * the issue names the first one that lacks it. The condition of a step can be false where the
 * widget is missing. So a step with a condition needs its widget on one of them.
 */
function surfacesWithNoWidget(
  { step, handlerId, hasCondition }: PlacedStep<FormPropStep>,
  rules: DocumentRules,
): readonly Surface[] {
  const surfaces = rules.scope.surfacesOfHandler.get(handlerId) ?? [];
  const compared = surfaces.slice(0, MOST_COMPARED_SURFACES);
  const hasWidget = (surface: Surface) => rules.namesOfSurface.get(surface)?.has(step.uid) === true;
  if (!hasCondition) {
    const firstWithNoWidget = compared.find((surface) => !hasWidget(surface));
    return firstWithNoWidget === undefined ? [] : [firstWithNoWidget];
  }
  const isCompared = surfaces.length === compared.length;
  return isCompared && !compared.some(hasWidget) ? compared : [];
}

/** Gives the names of the widgets that a hint can give. Another issue refuses the other names. */
function* rightNamesOf(surfaces: readonly Surface[], rules: DocumentRules): Iterable<string> {
  for (const surface of surfaces) {
    for (const [name, { isRight }] of rules.namesOfSurface.get(surface) ?? []) {
      if (isRight) {
        yield name;
      }
    }
  }
}

function checkWidgetOfStep(placed: PlacedStep<FormPropStep>, rules: DocumentRules): void {
  const { uid } = placed.step;
  const surfaces = surfacesWithNoWidget(placed, rules);
  if (surfaces.length === 0) {
    return;
  }
  reportCostlyIssue(rules.context, 'UNKNOWN_WIDGET', childPointer(placed.pointer, 'uid'), () => {
    const start = `Unknown widget ${quoteText(uid)} in ${placed.owner}.`;
    const [{ kind, id }] = surfaces;
    const place =
      surfaces.length === 1
        ? `The ${kind} ${quoteText(id)} runs this handler and has no widget with that name.`
        : 'No page and no dialog that runs this handler has a widget with that name.';
    const rule =
      ' The name of a widget is its uid, and the name of an input with no uid is its path.';
    const hint = didYouMean(uid, namesForHint(rightNamesOf(surfaces, rules)));
    return `${start} ${place}${rule}${hint}`;
  });
}

function holdsTemplate(value: unknown): boolean {
  if (typeof value === 'string') {
    return value.includes('{{');
  }
  if (Array.isArray(value)) {
    return value.some(holdsTemplate);
  }
  return isPlainObject(value) && Object.keys(value).some((key) => holdsTemplate(value[key]));
}

/**
 * Says what is known about the value of a step before the app runs. A text that is exactly one
 * `{{ }}` gives a value of any type, and so does such a text inside a list or an object. A text
 * with a `{{ }}` and other characters gives a text.
 */
function knownAboutValue(value: unknown): KnownAboutValue {
  if (!holdsTemplate(value)) {
    return 'value';
  }
  return typeof value === 'string' && !isOneTemplate(value) ? 'text' : 'nothing';
}

/** Gives the widgets that a step can set, on the pages and dialogs that the rules compare. */
function widgetsOfStep(
  { step, handlerId }: PlacedStep<FormPropStep>,
  rules: DocumentRules,
): WidgetOfStep[] {
  const surfaces = rules.scope.surfacesOfHandler.get(handlerId) ?? [];
  return surfaces.slice(0, MOST_COMPARED_SURFACES).flatMap((surface) => {
    const widget = rules.namesOfSurface.get(surface)?.get(step.uid);
    return widget === undefined ? [] : [{ surface, type: widget.type }];
  });
}

/** Gives `undefined` for a type whose catalog entry says nothing about the prop of the step. */
function shapeOfProp(
  type: string,
  { prop }: FormPropStep,
  { catalog }: DocumentRules,
): ShapeOfProp | undefined {
  const { props = {}, $defs = {} } = Object.hasOwn(catalog, type) ? catalog[type] : {};
  return Object.hasOwn(props, prop) ? { shape: props[prop], namedShapes: $defs } : undefined;
}

function answerOfType(
  type: string,
  step: FormPropStep,
  whatIsKnown: () => KnownAboutValue,
  rules: DocumentRules,
): AnswerOfType {
  const shapeOfStep = shapeOfProp(type, step, rules);
  if (shapeOfStep === undefined) {
    // A type with no entry and an entry with no `props` say nothing about the props.
    const hasProps = Object.hasOwn(rules.catalog, type) && rules.catalog[type].props !== undefined;
    return hasProps ? 'noProp' : 'fits';
  }
  const { shape, namedShapes } = shapeOfStep;
  const known = whatIsKnown();
  const isWrongText = known === 'text' && !allowsSomeText(shape, namedShapes);
  const isWrongValue =
    known === 'value' && !fitsShape(step.value, shape, namedShapes, rules.patterns);
  return isWrongText || isWrongValue ? 'wrongValue' : 'fits';
}

/**
 * Gives the first widget that does not take the prop or the value of the step, or `undefined`
 * for no issue.
 *
 * A step with no condition sets the prop on each page and dialog that runs the handler. A step
 * with a condition needs one widget that takes the prop and the value. A step never sets a row
 * template, so for a repeater the condition changes nothing.
 */
function firstWidgetWithFault(
  { step, handlerId, hasCondition }: PlacedStep<FormPropStep>,
  widgets: readonly WidgetOfStep[],
  rules: DocumentRules,
): WidgetWithFault | undefined {
  if (step.prop === ROW_TEMPLATE_PROP) {
    const repeater = widgets.find(({ type }) => type === REPEATER_TYPE);
    if (repeater !== undefined) {
      return { ...repeater, answer: 'rowTemplate' };
    }
  }
  // Many pages can have a widget of one type with this name, and the value can be large.
  const answers = new Map<string, AnswerOfType>();
  let known: KnownAboutValue | undefined;
  const whatIsKnown = () => {
    known ??= knownAboutValue(step.value);
    return known;
  };
  let firstWithFault: WidgetWithFault | undefined;
  for (const { surface, type } of widgets) {
    let answer = answers.get(type);
    if (answer === undefined) {
      answer = answerOfType(type, step, whatIsKnown, rules);
      answers.set(type, answer);
    }
    if (answer === 'fits') {
      if (hasCondition) {
        return undefined;
      }
      continue;
    }
    firstWithFault ??= { surface, type, answer };
    if (!hasCondition) {
      break;
    }
  }
  // A page or dialog that the rule did not compare can have a widget that takes the value.
  const surfaceCount = rules.scope.surfacesOfHandler.get(handlerId)?.length ?? 0;
  return hasCondition && surfaceCount > MOST_COMPARED_SURFACES ? undefined : firstWithFault;
}

function wordsOfWidget({ uid }: FormPropStep, { surface }: WidgetOfStep): string {
  return `widget ${quoteText(uid)} of ${surface.kind} ${quoteText(surface.id)}`;
}

function writtenValueOf({ step, pointer, owner }: PlacedStep<FormPropStep>): WrittenValue {
  return {
    value: step.value,
    pointer: childPointer(pointer, 'value'),
    words: `"value" of ${owner}`,
  };
}

/** Says why the value of a step has the shape of a prop. */
function reasonOf(step: FormPropStep, widget: WidgetOfStep): string {
  return ` The step sets the prop ${quoteText(step.prop)} of the ${wordsOfWidget(step, widget)}.`;
}

/** Checks the prop and the written value of a step against the catalog entry of its widget. */
function checkPropOfWidget(
  placed: PlacedStep<FormPropStep>,
  widgets: readonly WidgetOfStep[],
  rules: DocumentRules,
): void {
  const withFault = firstWidgetWithFault(placed, widgets, rules);
  if (withFault === undefined) {
    return;
  }
  const { context, catalog } = rules;
  const { step, pointer, owner } = placed;
  const { type, answer } = withFault;
  const propPointer = childPointer(pointer, 'prop');
  if (answer === 'rowTemplate') {
    if (!countInFullList(context)) {
      const place = { pointer: propPointer, name: `value of "prop" on ${owner}` };
      const hint = ` The ${wordsOfWidget(step, withFault)} is a repeater. Its row template is a widget, and a step cannot set it.`;
      const got = describeValue(step.prop);
      reportWrongValue(context, 'INVALID_VALUE', place, 'a prop that a step can set', got, hint);
    }
    return;
  }
  if (answer === 'noProp') {
    reportCostlyIssue(context, 'UNKNOWN_KEY', propPointer, () => {
      const names = Object.keys(catalog[type].props ?? {}).filter((name) => {
        return type !== REPEATER_TYPE || name !== ROW_TEMPLATE_PROP;
      });
      const allowed =
        names.length === 0
          ? ' That type has no props that a step can set.'
          : ` Props of that type: ${names.join(', ')}.`;
      const start = `Unknown prop ${quoteText(step.prop)} in ${owner}:`;
      const widget = wordsOfWidget(step, withFault);
      const cause = `the ${widget} has the type ${quoteText(type)}, which has no such prop`;
      return `${start} ${cause}.${allowed}${didYouMean(step.prop, names)}`;
    });
    return;
  }
  const shapeOfStep = shapeOfProp(type, step, rules);
  if (shapeOfStep === undefined) {
    return;
  }
  const { shape, namedShapes } = shapeOfStep;
  reportShapeProblems(step.value, shape, namedShapes, rules.patterns, (problemOf) => {
    if (!countInFullList(context)) {
      const reason = reasonOf(step, withFault);
      reportShapeProblem(problemOf(), writtenValueOf(placed), context, reason);
    }
  });
}

/**
 * Checks each address of an image in the value of a step, for the type of each widget in turn. The
 * function stops at the first type that loads a forbidden address, and the issues name its widget.
 * So a forbidden address that only a later type loads gets no issue yet.
 *
 * The rule never evaluates the condition of a step, so the step can run for each widget. One widget
 * that takes the value is not enough here, because another one can load the image.
 */
function checkImagesOfStep(
  placed: PlacedStep<FormPropStep>,
  widgets: readonly WidgetOfStep[],
  rules: DocumentRules,
): void {
  if (rules.images === undefined) {
    return;
  }
  const { step } = placed;
  const readTypes = new Set<string>();
  for (const widget of widgets) {
    if (readTypes.has(widget.type)) {
      continue;
    }
    readTypes.add(widget.type);
    const shapeOfStep = shapeOfProp(widget.type, step, rules);
    if (shapeOfStep === undefined) {
      continue;
    }
    const { shape, namedShapes } = shapeOfStep;
    const written = writtenValueOf(placed);
    const stepOfValue = { reasonOf: () => reasonOf(step, widget) };
    if (checkImageUrls(written, shape, namedShapes, rules, stepOfValue)) {
      return;
    }
  }
}

/**
 * Checks a step with the effect `formProp`.
 *
 * - The `uid` and the `prop` hold no `{{ }}`. The `prop` is a name with no dot.
 * - The `uid` names a widget of each page and dialog that runs the handler. For a step with a
 *   condition, one of them is enough.
 * - The type of each of these widgets has the prop, and the written `value` fits the shape of the
 *   prop. For a step with a condition, one widget that takes both is enough. The row template of a
 *   repeater is no prop that a step sets, also with a condition.
 * - The host allows each address of an image in the `value`, for each of these widgets. A condition
 *   does not change this rule.
 *
 * A value that is exactly one `{{ }}` passes for every shape, and so does a list or an object
 * that holds a text with a `{{ }}`. A text with a `{{ }}` and other characters passes for each
 * shape that allows some text. A widget type with no catalog entry, and an entry with no `props`,
 * say nothing. The rules compare the first 100 pages and dialogs.
 *
 * @param placed - The step and its place.
 * @param rules - The state of the call.
 */
export function checkFormProp(placed: PlacedStep<FormPropStep>, rules: DocumentRules): void {
  const { uid } = placed.step;
  const hasTemplate = reportTemplateInName(placed, 'uid', uid, 'the name of a widget', rules);
  const hasRightProp = checkNameOfProp(placed, rules);
  if (hasTemplate) {
    return;
  }
  checkWidgetOfStep(placed, rules);
  if (hasRightProp) {
    const widgets = widgetsOfStep(placed, rules);
    checkPropOfWidget(placed, widgets, rules);
    checkImagesOfStep(placed, widgets, rules);
  }
}
