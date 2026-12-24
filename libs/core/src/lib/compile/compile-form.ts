import { type Form } from '../form.js';
import { type FormWidget, isInputWidget, isLayoutWidget } from '../form-widget.js';
import { type DotPath, type Uid } from '../shared.js';
import { expandStateExpressions } from '../store/reducers/calculate-current-state.js';
import { type ExpressionPolicy } from '../utils/check-expression.js';
import { isPlainObject } from '../utils/object.js';
import { isRepeaterWidget, type RepeaterTemplateWidget } from '../utils/repeater.js';
import { ITEMS_TOKEN } from '../utils/row-text.js';
import { compileFormExpression, compileRowCondition, type RowLevel } from './compile-expression.js';
import {
  compileCoreFields,
  compileOnFields,
  compilePropFields,
  createFieldCompileContext,
  type FieldCompileContext,
} from './compile-fields.js';
import {
  type CompiledConditions,
  type CompiledExpression,
  type CompiledField,
  type CompiledForm,
  type CompiledPath,
  type CompiledRepeater,
  type CompiledState,
  type CompiledValue,
  type CompiledWidget,
} from './compiled-form.js';

type WidgetCompileContext = FieldCompileContext & {
  /** The repeaters around the widget, the outermost first. Empty outside a row template. */
  rowLevels: RowLevel[];
  /** The revision of each widget that this call compiles. */
  revision: number;
  /** The compiled widgets of the definition before. `undefined` for a first definition. */
  previousWidgets: PreviousWidgets | undefined;
};

/** The compiled widgets of the definition that a form had before, for a new definition. */
type PreviousWidgets = {
  byUid: Map<Uid, PreviousWidget>;
  /** The compiled root layout of the definition before. */
  root: CompiledWidget | undefined;
  /** True when the new definition declares the same state names, in the same order. */
  hasSameStateNames: boolean;
  comparedObjects: ComparedObjects;
};

/**
 * For each object of the definition before that a comparison of this compile compared, the
 * objects of the new definition that it was compared with. A value can hold one object at many
 * places, and the comparison of two objects then runs one time.
 */
type ComparedObjects = WeakMap<object, ComparedPartners>;

/**
 * The objects of the new definition that one object of the definition before was compared with,
 * each with its result. A pair counts as different until its comparison ends equal. So when a
 * value holds itself, its comparison reaches its own pair again and ends with "different". A pair
 * whose comparison throws stays different.
 */
type ComparedPartners = {
  /** The object of the first comparison. Most objects of the definition before have only one. */
  partner: object;
  isSame: boolean;
  /** The objects of the later comparisons, each with its result. */
  otherPartners: Map<object, boolean> | undefined;
};

type PreviousWidget = {
  widget: CompiledWidget;
  /** The declared item path of each repeater around the widget, the outermost first. */
  declaredItemPaths: readonly DotPath[];
};

/**
 * Compiles a decoded form definition. A part of the definition that cannot work, such as an
 * expression that does not parse, keeps its error. The form reports that error when a widget
 * uses the part.
 *
 * A form that had a definition before gives its compiled form as `previous`. A widget of the
 * new definition then gets the compiled widget with the same uid of the definition before, the
 * same object, when all of this is true:
 *
 * - The two widgets have the same keys in the same order, each with the same value. The children
 *   of a layout and the compiled row layout of a repeater are not compared, because they are
 *   compiled widgets of their own.
 * - Every compiled widget below it is one of the definition before, in the same order.
 * - The repeaters around it have the same paths.
 * - The definition declares the same state names in the same order, or no key of the widget has
 *   a dot. A key with a dot holds the value for one state.
 * - It was the root before when it is the root now. So the root has the highest revision of the
 *   form.
 *
 * Every other widget is compiled again, with the next revision. So a changed widget is compiled
 * again together with each layout and each repeater above it. A state is used again when its
 * expression and the expressions of its parent states are the same texts.
 *
 * A compiled widget or state that is used again keeps its errors. An error is a part of what was
 * compiled, also an error that came from the call and not from the definition, such as a stack
 * overflow of the parser.
 *
 * The comparison reads the values of the definition before at the time of this call. It assumes
 * that these are the values that were compiled. So no object of a definition may change after it
 * was compiled, and a read of it must give the same value each time.
 *
 * @param formDef - The decoded form definition. Its `form` is the root layout.
 * @param policy - Which issues of the expression check make an expression fail. A form uses one
 *   policy for all its definitions.
 * @param previous - The compiled form of the definition before, for a form that gets a new
 *   definition. The widgets of the new definition must have a uid that no other widget has. The
 *   root of `previous` gives the next revision, so a compiled form without a root starts the
 *   revisions at 1 again. A form with such a compiled form must have no widget instance, because
 *   the build of the instances takes a uid and a revision as the name of one compiled widget.
 * @param metaScopeRoots - The names of the form config key `metaScopeRoots`. A param of a
 *   translation config that starts with one of them, such as `$user.name`, is an expression. A
 *   form uses one list for all its definitions, because a kept compiled widget was compiled with
 *   the list of the definition before.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   in each expression of the form. A form uses one value for all its definitions.
 * @returns The compiled form. It is `previous` itself when no widget and no state changed. Its
 *   `root.source` has the values of the new definition. In it, each widget that was not compiled
 *   again is the object of the definition that compiled it.
 *
 * @example
 * ```ts
 * const root = { uid: '', kind: 'layout', type: 'grid', children: widgets };
 * const compiled = compileForm(formDefDecoder.parse({ states, form: root }), 'warn');
 * // compiled.root is the compiled root layout, and compiled.states are the declared states
 *
 * const next = compileForm(formDefDecoder.parse(definitionWithNewLabel), 'warn', compiled);
 * // Only the widget with the new label and the layouts above it are new objects.
 * ```
 */
export function compileForm(
  formDef: Form<string>,
  policy: ExpressionPolicy,
  previous?: CompiledForm,
  metaScopeRoots: readonly string[] = [],
  missingReadsGiveUndefined = false,
): CompiledForm {
  const stateNames = Object.keys(formDef.states ?? {});
  const context: WidgetCompileContext = {
    ...createFieldCompileContext(
      stateNames,
      policy,
      compileFormExpression,
      metaScopeRoots,
      missingReadsGiveUndefined,
    ),
    rowLevels: [],
    // The root is compiled again whenever a widget below it is. So no widget of the definition
    // before has a higher revision than its root.
    revision: (previous?.root?.revision ?? 0) + 1,
    previousWidgets: previous === undefined ? undefined : previousWidgetsOf(previous, stateNames),
  };
  const root = compileWidget(formDef.form, context, true);
  const states = compileStates(formDef.states, policy, missingReadsGiveUndefined, previous?.states);
  if (previous !== undefined && root === previous.root && states === previous.states) {
    return previous;
  }
  return { root, states };
}

/**
 * @param previous - The compiled states of the definition before.
 * @returns The compiled states. It is `previous` itself when no state changed.
 */
function compileStates(
  states: Form<string>['states'],
  policy: ExpressionPolicy,
  missingReadsGiveUndefined: boolean,
  previous: CompiledState[] | undefined,
): CompiledState[] {
  // Each expression gets the expressions of its parent states: `a:b` is `(a) && (b)`.
  const expressions = states ? expandStateExpressions(states) : {};
  const previousByName = new Map((previous ?? []).map((state) => [state.name, state]));
  const compiled = Object.keys(expressions).map((name): CompiledState => {
    const previousState = previousByName.get(name);
    // The compiled text holds the expressions of the parent states too.
    if (previousState !== undefined && previousState.condition.source === expressions[name]) {
      return previousState;
    }
    return {
      name,
      condition: compileFormExpression(expressions[name], policy, missingReadsGiveUndefined),
    };
  });
  return previous !== undefined && hasSameEntries(previous, compiled) ? previous : compiled;
}

/**
 * @param isRoot - True for the root layout of the definition.
 */
function compileWidget(
  decodedSource: FormWidget<string>,
  context: WidgetCompileContext,
  isRoot = false,
): CompiledWidget {
  const path = isInputWidget(decodedSource)
    ? compilePath(decodedSource.path, context.rowLevels)
    : undefined;
  const children = isLayoutWidget(decodedSource)
    ? decodedSource.children.map((child) => compileWidget(child, context))
    : [];
  const repeater =
    isRepeaterWidget(decodedSource) && path !== undefined
      ? compileRows(decodedSource, path, context)
      : undefined;

  const previousWidget = unchangedPreviousWidget(
    decodedSource,
    children,
    repeater,
    context,
    isRoot,
  );
  if (previousWidget !== undefined) {
    return previousWidget;
  }

  const source = withSourcesOfCompiledWidgets(decodedSource, children, repeater);
  // Outside a row template the widget has no rows around it, and no reference is read as a row.
  const compileCondition = (condition: string): CompiledExpression =>
    compileRowCondition(
      condition,
      context.rowLevels,
      context.policy,
      context.missingReadsGiveUndefined,
    );
  const coreFields = compileCoreFields(source, context, compileCondition);
  const conditions = compileConditions(source, coreFields, compileCondition);

  const hasConditionsBelow =
    Object.keys(conditions).length > 0 ||
    children.some((child) => child.hasConditionsBelow) ||
    repeater?.rowLayout.hasConditionsBelow === true;

  const propFields = compilePropFields(source, isRepeaterWidget(source), context);
  const readsErrorsBelow =
    hasWholeValueThatReadsErrors(coreFields) ||
    hasWholeValueThatReadsErrors(propFields) ||
    children.some((child) => child.readsErrorsBelow) ||
    repeater?.rowLayout.readsErrorsBelow === true;

  return {
    source,
    revision: context.revision,
    children,
    repeater,
    path,
    conditions,
    hasConditionsBelow,
    readsErrorsBelow,
    coreFields,
    propFields,
    onFields: compileOnFields(source, context),
  };
}

/**
 * @param fields - The fields of the widget kind or the props of one widget.
 * @returns True when a value of the fields is exactly one `{{ }}` and reads `$errors`, also a
 *   value at the first level of a validator object.
 */
function hasWholeValueThatReadsErrors(fields: CompiledField[]): boolean {
  return fields.some(({ candidates }) => candidates.some(({ value }) => readsErrors(value)));
}

function readsErrors(value: CompiledValue): boolean {
  if (value.kind === 'expression') {
    return expressionReadsErrors(value.expression);
  }
  if (value.kind === 'validatorObject') {
    return value.rules.some(
      (rule) => 'expression' in rule && expressionReadsErrors(rule.expression),
    );
  }
  return false;
}

function expressionReadsErrors(expression: CompiledExpression): boolean {
  return expression.reads?.includes('$errors') === true;
}

// -----------------------------------------------------------------------------
// The compiled widgets of the definition before
// -----------------------------------------------------------------------------

function previousWidgetsOf(previous: CompiledForm, stateNames: string[]): PreviousWidgets {
  const byUid = new Map<Uid, PreviousWidget>();
  const collect = (widget: CompiledWidget, declaredItemPaths: readonly DotPath[]): void => {
    byUid.set(widget.source.uid, { widget, declaredItemPaths });
    for (const child of widget.children) {
      collect(child, declaredItemPaths);
    }
    if (widget.repeater !== undefined) {
      collect(widget.repeater.rowLayout, [...declaredItemPaths, widget.repeater.declaredItemPath]);
    }
  };
  if (previous.root !== undefined) {
    collect(previous.root, []);
  }
  const previousStateNames = previous.states.map((state) => state.name);
  return {
    byUid,
    root: previous.root,
    hasSameStateNames: hasSameEntries(previousStateNames, stateNames),
    comparedObjects: new WeakMap(),
  };
}

/**
 * @param children - The compiled children of the widget in the new definition.
 * @param repeater - The compiled rows of the widget in the new definition.
 * @param isRoot - True for the root layout of the new definition.
 * @returns The compiled widget with the same uid of the definition before, when the new
 *   definition does not change it. See {@link compileForm} for the rules.
 */
function unchangedPreviousWidget(
  decodedSource: FormWidget<string>,
  children: CompiledWidget[],
  repeater: CompiledRepeater | undefined,
  context: WidgetCompileContext,
  isRoot: boolean,
): CompiledWidget | undefined {
  const { previousWidgets, rowLevels } = context;
  const previous = previousWidgets?.byUid.get(decodedSource.uid);
  if (previousWidgets === undefined || previous === undefined) {
    return undefined;
  }
  const { widget, declaredItemPaths } = previous;
  const isUnchanged =
    // The next revision comes from the root. A layout that was below the root before can have a
    // lower revision than the root before.
    (!isRoot || widget === previousWidgets.root) &&
    hasSameEntries(widget.children, children) &&
    widget.repeater?.rowLayout === repeater?.rowLayout &&
    // The path of an input and a condition that names its row are compiled with these paths.
    declaredItemPaths.length === rowLevels.length &&
    rowLevels.every((level, depth) => level.declaredItemPath === declaredItemPaths[depth]) &&
    // The declared state names decide which keys with a dot give a value, and in which order.
    (previousWidgets.hasSameStateNames || !hasKeyWithDot(decodedSource)) &&
    hasSameOwnValues(
      widget.source,
      decodedSource,
      repeater !== undefined,
      previousWidgets.comparedObjects,
    );
  return isUnchanged ? widget : undefined;
}

function hasSameEntries<Entry>(first: readonly Entry[], second: readonly Entry[]): boolean {
  return first.length === second.length && second.every((entry, index) => entry === first[index]);
}

/** True when a key of the widget, of its props or of its events holds the value for one state. */
function hasKeyWithDot(source: FormWidget<string>): boolean {
  const hasDot = (key: string): boolean => key.includes('.');
  // `props` can be any value. Every kind has `on`.
  const props: unknown = source.props;
  const on: unknown = source.on;
  return (
    Object.keys(source).some(hasDot) ||
    Object.keys(props ?? {}).some(hasDot) ||
    Object.keys(on ?? {}).some(hasDot)
  );
}

/**
 * Compares two widgets of two definitions, without the compiled widgets below them: the children
 * of a layout are not compared, and the row layout of a repeater is not compared when it is
 * compiled.
 *
 * @param hasCompiledRowLayout - True for a repeater whose row layout is a compiled widget in
 *   both definitions. A repeater whose path is outside the row around it has no compiled row
 *   layout, so its row layout is compared here, as a value.
 * @param comparedObjects - The pairs of objects that an earlier comparison of this compile
 *   compared.
 * @returns True when both widgets have the same keys in the same order, each with the same
 *   value. False also when a value cannot be compared, for example when a read of it throws or
 *   when it holds itself.
 */
function hasSameOwnValues(
  previous: FormWidget<string>,
  next: FormWidget<string>,
  hasCompiledRowLayout: boolean,
  comparedObjects: ComparedObjects,
): boolean {
  try {
    return hasSameValues(previous, next, comparedObjects, (key) => {
      if (key === 'children' && isLayoutWidget(previous) && isLayoutWidget(next)) {
        return 'not compared';
      }
      const arePropsWithCompiledRowLayout =
        key === 'props' &&
        hasCompiledRowLayout &&
        isPlainObject(previous.props) &&
        isPlainObject(next.props);
      return arePropsWithCompiledRowLayout ? 'without template' : 'compared';
    });
  } catch {
    // A new compiled widget is always right, so a value with no answer counts as changed.
    return false;
  }
}

type KeyComparison = 'compared' | 'not compared' | 'without template';

/**
 * @param comparedObjects - The pairs of objects that an earlier comparison of this compile
 *   compared.
 * @param comparisonOf - Says how the value of a key is compared. `without template` is for the
 *   props of a repeater: every prop is compared except the row layout, `template`.
 */
function hasSameValues(
  first: Record<string, unknown>,
  second: Record<string, unknown>,
  comparedObjects: ComparedObjects,
  comparisonOf: (key: string) => KeyComparison = () => 'compared',
): boolean {
  // Every own key that is a string, also a key that is not enumerable: the compile can read such
  // a key by its name. For a list these are its indexes, `length` and every other key.
  const firstKeys = Object.getOwnPropertyNames(first);
  const secondKeys = Object.getOwnPropertyNames(second);
  if (firstKeys.length !== secondKeys.length) {
    return false;
  }
  // Most values have only enumerable string keys, and the loop below compares all of them.
  const haveOnlyEnumerableStringKeys =
    hasOnlyEnumerableStringKeys(first, firstKeys) &&
    hasOnlyEnumerableStringKeys(second, secondKeys);
  if (
    !haveOnlyEnumerableStringKeys &&
    !hasSameSymbolKeysAndAttributes(first, second, secondKeys, comparedObjects)
  ) {
    return false;
  }
  return secondKeys.every((key, position) => {
    if (firstKeys[position] !== key) {
      return false;
    }
    const comparison = comparisonOf(key);
    if (comparison === 'not compared') {
      return true;
    }
    if (comparison === 'without template') {
      return hasSameValues(
        first[key] as Record<string, unknown>,
        second[key] as Record<string, unknown>,
        comparedObjects,
        (prop) => (prop === 'template' ? 'not compared' : 'compared'),
      );
    }
    return isSameDefinitionValue(first[key], second[key], comparedObjects);
  });
}

/**
 * @param ownKeys - The result of `Object.getOwnPropertyNames` for the value.
 * @returns True when every own key of the value is an enumerable string, except the `length` of
 *   a list.
 */
function hasOnlyEnumerableStringKeys(value: Record<string, unknown>, ownKeys: string[]): boolean {
  // The `length` of a list is never enumerable.
  const expectedNotEnumerable = Array.isArray(value) ? 1 : 0;
  return (
    ownKeys.length - Object.keys(value).length === expectedNotEnumerable &&
    Object.getOwnPropertySymbols(value).length === 0
  );
}

/**
 * Compares what only a value with a symbol key, or with a key that is not enumerable, has. Both
 * can change the compiled widget. The compile lists the keys of an object, and of a list that is
 * the `props` of a widget, with `Object.keys`, which skips a key that is not enumerable. A widget
 * can read a symbol key, because a compiled constant is the object of the definition.
 *
 * @param secondNames - The own keys of `second` that are strings. The caller compares their
 *   names and their values.
 * @returns True when each key of `secondNames`, and each symbol key, is enumerable in both values
 *   or in neither, and when both values have the same symbol keys in the same order, each with
 *   the same value.
 */
function hasSameSymbolKeysAndAttributes(
  first: Record<string, unknown>,
  second: Record<string, unknown>,
  secondNames: string[],
  comparedObjects: ComparedObjects,
): boolean {
  const isEnumerableInBothOrInNeither = (key: string | symbol): boolean =>
    isEnumerableKey(first, key) === isEnumerableKey(second, key);
  const firstSymbols = Object.getOwnPropertySymbols(first);
  const secondSymbols = Object.getOwnPropertySymbols(second);
  const firstBySymbol = first as Record<symbol, unknown>;
  const secondBySymbol = second as Record<symbol, unknown>;
  return (
    secondNames.every(isEnumerableInBothOrInNeither) &&
    firstSymbols.length === secondSymbols.length &&
    secondSymbols.every(
      (symbol, position) =>
        firstSymbols[position] === symbol &&
        isEnumerableInBothOrInNeither(symbol) &&
        isSameDefinitionValue(firstBySymbol[symbol], secondBySymbol[symbol], comparedObjects),
    )
  );
}

function isEnumerableKey(value: object, key: string | symbol): boolean {
  return Object.prototype.propertyIsEnumerable.call(value, key);
}

/**
 * Compares two values of two definitions. Two lists or two plain objects are the same when they
 * have the same prototype, the same own keys in the same order and the same values, and when
 * each key is enumerable in both or in neither. The keys are the strings and the symbols. A list
 * has no key at an empty place, so an empty place is not the value `undefined`: a default value
 * with an empty place gives a repeater no row there. Any other object, such as a `Date`, is the
 * same only when it is the same object.
 *
 * @param comparedObjects - The pairs of objects that an earlier comparison of this compile
 *   compared. A pair that it has is not compared again, and a pair that this call compares is
 *   added to it.
 */
function isSameDefinitionValue(
  first: unknown,
  second: unknown,
  comparedObjects: ComparedObjects,
): boolean {
  if (Object.is(first, second)) {
    return true;
  }
  if (!isListOrPlainObject(first) || !isListOrPlainObject(second)) {
    return false;
  }
  const partners = comparedObjects.get(first);
  if (partners === undefined) {
    // Most objects of the definition before are compared one time, so the first result needs no
    // `Map`.
    const firstComparison: ComparedPartners = {
      partner: second,
      isSame: false,
      otherPartners: undefined,
    };
    comparedObjects.set(first, firstComparison);
    firstComparison.isSame = isSameListOrPlainObject(first, second, comparedObjects);
    return firstComparison.isSame;
  }
  if (partners.partner === second) {
    return partners.isSame;
  }
  if (partners.otherPartners === undefined) {
    partners.otherPartners = new Map();
  }
  const knownResult = partners.otherPartners.get(second);
  if (knownResult !== undefined) {
    return knownResult;
  }
  partners.otherPartners.set(second, false);
  const isSame = isSameListOrPlainObject(first, second, comparedObjects);
  partners.otherPartners.set(second, isSame);
  return isSame;
}

/** The comparison of two lists or two plain objects. The caller keeps its result. */
function isSameListOrPlainObject(
  first: Record<string, unknown>,
  second: Record<string, unknown>,
  comparedObjects: ComparedObjects,
): boolean {
  return (
    Array.isArray(first) === Array.isArray(second) &&
    Object.getPrototypeOf(first) === Object.getPrototypeOf(second) &&
    hasSameValues(first, second, comparedObjects)
  );
}

/** True for a list with any prototype, and for an object with the prototype of `{}` or none. */
function isListOrPlainObject(value: unknown): value is Record<string, unknown> {
  return Array.isArray(value) || isPlainObject(value);
}

/**
 * @returns The widget of the new definition whose children, or whose row layout, are the sources
 *   of its compiled widgets. It is `decodedSource` itself when it holds these sources already,
 *   which is true for every widget of a first definition.
 */
function withSourcesOfCompiledWidgets(
  decodedSource: FormWidget<string>,
  children: CompiledWidget[],
  repeater: CompiledRepeater | undefined,
): FormWidget<string> {
  if (isLayoutWidget(decodedSource)) {
    const holdsTheSources = children.every(
      (child, position) => child.source === decodedSource.children[position],
    );
    if (holdsTheSources) {
      return decodedSource;
    }
    const sources = children.map((child) => child.source);
    return { ...decodedSource, children: sources } as FormWidget<string>;
  }
  if (
    repeater !== undefined &&
    isRepeaterWidget(decodedSource) &&
    repeater.rowLayout.source !== decodedSource.props.template
  ) {
    const props = { ...decodedSource.props, template: repeater.rowLayout.source };
    return { ...decodedSource, props } as FormWidget<string>;
  }
  return decodedSource;
}

// -----------------------------------------------------------------------------
// Paths and rows
// -----------------------------------------------------------------------------

/**
 * The path of an input in a row replaces the declared path of the row, `users.items`, by the
 * path of the row, `users.2`. Another segment `items` in the path is a property name.
 */
function compilePath(declared: DotPath, rowLevels: RowLevel[]): CompiledPath {
  if (rowLevels.length === 0) {
    return { declared, parts: [declared] };
  }
  const { declaredItemPath, itemPathParts } = rowLevels[rowLevels.length - 1];
  if (declared !== declaredItemPath && !declared.startsWith(`${declaredItemPath}.`)) {
    return {
      declared,
      error: new Error(`Path "${declared}" is not inside the repeater row "${declaredItemPath}".`),
    };
  }
  const parts = [...itemPathParts];
  parts[parts.length - 1] += declared.slice(declaredItemPath.length);
  return { declared, parts };
}

function compileRows(
  source: RepeaterTemplateWidget,
  path: CompiledPath,
  context: WidgetCompileContext,
): CompiledRepeater | undefined {
  if ('error' in path) {
    return undefined;
  }
  const declaredItemPath = `${path.declared}.${ITEMS_TOKEN}`;
  // The path of a row is the path of the repeater, a dot and the index of the row.
  const itemPathParts = [...path.parts, ''];
  itemPathParts[itemPathParts.length - 2] += '.';
  const rowLevels = [...context.rowLevels, { declaredItemPath, itemPathParts }];
  return {
    rowLayout: compileWidget(source.props.template, { ...context, rowLevels }),
    declaredItemPath,
  };
}

// -----------------------------------------------------------------------------
// Conditions
// -----------------------------------------------------------------------------

/** @param coreFields - The compiled fields of the widget. They hold `disabled` and `readonly`. */
function compileConditions(
  source: FormWidget<string>,
  coreFields: CompiledField[],
  compileCondition: (condition: string) => CompiledExpression,
): CompiledConditions {
  const conditions: CompiledConditions = {};
  if (source.include && 'in' in source.include) {
    conditions.include = { in: source.include.in };
  } else if (source.include && 'when' in source.include) {
    conditions.include = { when: compileCondition(source.include.when) };
  }
  if (source.exclude && 'from' in source.exclude) {
    conditions.exclude = { from: source.exclude.from };
  } else if (source.exclude && 'when' in source.exclude) {
    conditions.exclude = { when: compileCondition(source.exclude.when) };
  }
  for (const field of coreFields) {
    // A field that has only booleans is a value of the widget, not a condition.
    if (
      (field.key === 'disabled' || field.key === 'readonly') &&
      field.candidates.some(({ value }) => value.kind === 'flag')
    ) {
      conditions[field.key] = field;
    }
  }
  return conditions;
}
