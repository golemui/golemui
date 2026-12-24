import {
  type CompiledCandidate,
  type CompiledConditions,
  type CompiledWidget,
  type ExpressionScope,
  pickCandidate,
} from '../compile/compiled-form.js';
import { scopeOfRow } from './row-scope.js';
import { FailedField, failureOfConditions, type WidgetFailure } from './widget-error.js';
import {
  previousIfSameInstances,
  type WidgetFlags,
  type WidgetInstance,
  type WidgetInstanceTree,
} from './widget-instance.js';

// Every widget below a hidden widget has these flags. One object, so it is never built again.
const HIDDEN_BY_A_WIDGET_ABOVE: WidgetFlags = Object.freeze({ hidden: true });

type FlagsContext = {
  data: Record<string, any>;
  activeStates: ReadonlySet<string>;
  writesNoValues: boolean;
};

/**
 * Computes the flags of every widget instance: `hidden`, `disabled` and `readonly`.
 *
 * A widget gets a flag for each condition that it has. A widget below a hidden widget is hidden
 * too. Its own conditions are not evaluated, so it has no other flag.
 *
 * A condition that throws is an error of its widget alone. The widget keeps the result of its
 * conditions of before (`ownFlags`), or has no flags when it has no such result, and its
 * `flagsError` says what failed. Every other widget gets its flags.
 *
 * @param tree - The widget instances, with the flags of the computation before.
 * @param compiledRoot - The compiled root layout that the tree was built from.
 * @param data - The form data. A row reads its `$item` from it.
 * @param scope - The values that a condition reads outside a repeater row, for example `$form`.
 * @param activeStates - The names of the states that are active now.
 * @param writesNoValues - True leaves the values of the form out of the message of an error.
 * @returns The tree with the flags. An instance whose flags have the same values, and that has
 *   no changed instance below it, is the previous object. So a computation that changes no flag
 *   returns `tree` itself.
 *
 * @example
 * ```ts
 * const scope = { $form: data, $meta: {}, $errors: {}, $formIsInvalid: false };
 * const withFlags = computeWidgetFlags(tree, compiled.root, data, scope, new Set(['company']));
 * // An instance with `include: { in: ['company'] }` has the flags { hidden: false } now.
 * ```
 */
export function computeWidgetFlags(
  tree: WidgetInstanceTree,
  compiledRoot: CompiledWidget | undefined,
  data: Record<string, any>,
  scope: ExpressionScope,
  activeStates: ReadonlySet<string>,
  writesNoValues = false,
): WidgetInstanceTree {
  if (tree.root === undefined || compiledRoot === undefined) {
    return tree;
  }
  const root = withFlags(tree.root, compiledRoot, scope, false, {
    data,
    activeStates,
    writesNoValues,
  });
  return root === tree.root ? tree : { root, errors: tree.errors };
}

/**
 * @param scope - The values that the conditions of this widget read. In a row it has the row.
 * @param isBelowHidden - True when a widget above this one is hidden.
 */
function withFlags(
  instance: WidgetInstance,
  widget: CompiledWidget,
  scope: ExpressionScope,
  isBelowHidden: boolean,
  context: FlagsContext,
): WidgetInstance {
  let flags: WidgetFlags | undefined;
  let ownFlags: WidgetFlags | undefined;
  let flagsError: WidgetFailure | undefined;
  if (isBelowHidden) {
    // No condition is evaluated here, so the widget keeps no result of its own conditions.
    flags = flagsBelowHiddenWidget(instance.flags);
  } else {
    try {
      ownFlags = flagsOfConditions(widget.conditions, scope, context.activeStates, instance.flags);
    } catch (thrown) {
      ownFlags = instance.ownFlags;
      flagsError = failureOfConditions(thrown, instance.flagsError, context.writesNoValues);
    }
    flags = ownFlags;
  }
  const isHidden = isBelowHidden || flags?.hidden === true;

  // Most widgets have no children, and this check is faster than a `map` of an empty list.
  const children =
    instance.children.length === 0
      ? instance.children
      : previousIfSameInstances(
          instance.children,
          instance.children.map((child, position) =>
            withFlags(child, widget.children[position], scope, isHidden, context),
          ),
        );
  const rows = previousIfSameInstances(
    instance.rows,
    rowsWithFlags(instance, widget, scope, isHidden, context),
  );

  if (
    flags === instance.flags &&
    ownFlags === instance.ownFlags &&
    flagsError === instance.flagsError &&
    children === instance.children &&
    rows === instance.rows
  ) {
    return instance;
  }
  return { ...instance, flags, ownFlags, flagsError, children, rows };
}

/**
 * @param previous - The flags of the previous computation.
 * @returns `previous` when it is `{ hidden: true }` alone, so that a widget that its own
 *   condition hid keeps its flags object. Otherwise the one object of the widgets below a hidden
 *   widget.
 */
function flagsBelowHiddenWidget(previous: WidgetFlags | undefined): WidgetFlags {
  const isHiddenAlone =
    previous !== undefined && previous.hidden === true && Object.keys(previous).length === 1;
  return isHiddenAlone ? previous : HIDDEN_BY_A_WIDGET_ABOVE;
}

function rowsWithFlags(
  instance: WidgetInstance,
  widget: CompiledWidget,
  scope: ExpressionScope,
  isHidden: boolean,
  context: FlagsContext,
): readonly WidgetInstance[] {
  const rowLayout = widget.repeater?.rowLayout;
  if (rowLayout === undefined || instance.rows.length === 0) {
    return instance.rows;
  }
  return instance.rows.map((row) => {
    // No condition of a hidden row is evaluated, so a hidden row needs no scope of its own.
    const scopeOfWidgets = isHidden ? scope : scopeOfRow(scope, row, context.data);
    return withFlags(row, rowLayout, scopeOfWidgets, isHidden, context);
  });
}

/**
 * Evaluates the conditions of one widget, in the order `include`, `exclude`, `disabled`,
 * `readonly`. A condition is true only when its result is exactly `true`. Of `disabled` and of
 * `readonly`, only the value that applies for the active states is evaluated.
 *
 * @param previous - The flags of the computation before.
 * @returns `undefined` for a widget with no condition, and `previous` when no flag changed.
 * @throws A `FailedField` with the name of the condition that threw, and with what it threw.
 */
function flagsOfConditions(
  conditions: CompiledConditions,
  scope: ExpressionScope,
  activeStates: ReadonlySet<string>,
  previous: WidgetFlags | undefined,
): WidgetFlags | undefined {
  const { include, exclude, disabled, readonly } = conditions;
  // Most widgets have no condition. For them, return before a flags object is created.
  if (
    include === undefined &&
    exclude === undefined &&
    disabled === undefined &&
    readonly === undefined
  ) {
    return undefined;
  }

  const flags: WidgetFlags = {};
  // The condition in evaluation, for the error of a condition that throws.
  let field = 'include.when';
  let candidate: CompiledCandidate | undefined;
  try {
    if (include !== undefined) {
      flags.hidden =
        'in' in include
          ? !include.in.some((stateName) => activeStates.has(stateName))
          : include.when.evaluate(scope) !== true;
    }
    // A widget with `include` and `exclude` follows `exclude` alone.
    if (exclude !== undefined) {
      field = 'exclude.when';
      flags.hidden =
        'from' in exclude
          ? exclude.from.some((stateName) => activeStates.has(stateName))
          : exclude.when.evaluate(scope) === true;
    }
    if (disabled !== undefined) {
      field = 'disabled';
      candidate = pickCandidate(disabled, activeStates);
      flags.disabled = flagOfCandidate(candidate, scope);
    }
    if (readonly !== undefined) {
      field = 'readonly';
      candidate = pickCandidate(readonly, activeStates);
      flags.readonly = flagOfCandidate(candidate, scope);
    }
  } catch (thrown) {
    // The name is built only here, because most conditions never throw.
    throw new FailedField(
      candidate === undefined ? field : nameOfCondition(field, candidate),
      thrown,
    );
  }

  const isSameAsPrevious =
    previous !== undefined &&
    Object.keys(previous).length === Object.keys(flags).length &&
    previous.hidden === flags.hidden &&
    previous.disabled === flags.disabled &&
    previous.readonly === flags.readonly;
  return isSameAsPrevious ? previous : flags;
}

/** The place of a condition in the widget, for example `disabled.when` or `disabled.busy.when`. */
function nameOfCondition(field: string, { state }: CompiledCandidate): string {
  return state === undefined ? `${field}.when` : `${field}.${state}.when`;
}

/**
 * A fixed value under the active state gives a flag too. The computed widget does not read it, but
 * a condition that fails in a later computation keeps it, so a disabled input stays disabled.
 */
function flagOfCandidate({ value }: CompiledCandidate, scope: ExpressionScope): boolean {
  return value.kind === 'flag'
    ? value.condition.evaluate(scope) === true
    : value.kind === 'constant' && value.value === true;
}
