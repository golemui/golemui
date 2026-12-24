import { compileForm } from '../../compile/compile-form.js';
import { type CompiledForm } from '../../compile/compiled-form.js';
import { type Form } from '../../form.js';
import { type FormWidget, type LayoutWidget } from '../../form-widget.js';
import { buildWidgetInstances } from '../../instances/build-instances.js';
import { instancesByUid } from '../../instances/instances-by-uid.js';
import {
  forEachInstance,
  type WidgetInstance,
  type WidgetInstanceTree,
} from '../../instances/widget-instance.js';
import { type DotPath } from '../../shared.js';
import { type ExpressionPolicy } from '../../utils/check-expression.js';
import { pathsAbove } from '../../utils/form.js';
import {
  copyOnWriteUnsetPaths,
  get,
  isPlainObject,
  pathExists,
  setOwnKey,
} from '../../utils/object.js';
import { isRepeaterWidget } from '../../utils/repeater.js';
import type { REPLACE_DEFINITION } from '../actions.js';
import { type FormHealth, type PendingDefinition, type State } from '../model.js';
import {
  decodeDefinition,
  repeatedUidHealth,
  reportDefinitionIssues,
  unreadableDefinitionHealth,
} from './initialize.js';
import { deepEqual } from './utils.js';

/** What a new definition does to the state of a form. */
export type DefinitionReplacement =
  /** The definition cannot be used. The form keeps the definition that it has. */
  | { status: 'rejected'; formHealth: FormHealth }
  /** The definition is the one that the form shows, and the form health is `ok`. */
  | { status: 'unchanged' }
  /**
   * The state in which the definition waits for the derive that computes it. The caller sets its
   * form health and runs the derive.
   */
  | { status: 'accepted'; state: State };

/**
 * Accepts a new definition for a form that is on the screen. It decodes and compiles the
 * definition and stores it as the definition that waits (`pendingDefinition`). It changes no
 * other part of the state, and it runs no derive: {@link withPendingDefinition} gives the state
 * for the derive that computes the definition.
 *
 * The definition is compiled with the compiled form of the definition that the form shows. So a
 * widget that the new definition does not change keeps its compiled widget, and the derive keeps
 * its instance.
 *
 * @param state - The state of the form.
 * @param action - The action with the new definition.
 * @param expressionPolicy - Which issues of the expression check make an expression fail.
 * @param metaScopeRoots - The names of the form config key `metaScopeRoots`, the same list as for
 *   the definition before.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   the same value as for the definition before.
 * @returns `rejected` with the form health of a definition that does not decode (codes 20, 22
 *   and 23), that has a repeated uid (code 21) or that cannot be compiled (code 22). `unchanged`
 *   when the definition is the one that the form shows and the form health is `ok`. Otherwise
 *   `accepted`, with the state in which the definition waits. It takes the place of a definition
 *   that waited before. It keeps the data that `SET_DATA` set while that one waited. When the
 *   definition is the one that the form shows, no definition waits in that state.
 *
 * @example
 * ```ts
 * const replacement = replaceDefinition(state, {
 *   type: 'REPLACE_DEFINITION',
 *   payload: { formDef: { form: [nameInput] } },
 * });
 * // The form shows another definition: replacement.status is 'accepted', and
 * // replacement.state.pendingDefinition holds the new definition.
 * ```
 */
export const replaceDefinition = (
  state: State,
  action: REPLACE_DEFINITION,
  expressionPolicy: ExpressionPolicy = 'warn',
  metaScopeRoots: readonly string[] = [],
  missingReadsGiveUndefined = false,
): DefinitionReplacement => {
  const decoded = decodeDefinition(action.payload.formDef);
  if ('formHealth' in decoded) {
    return { status: 'rejected', formHealth: decoded.formHealth };
  }
  // Checked before the compile: two widgets with one uid would get one compiled widget of before.
  const repeatedUid = repeatedUidHealth(decoded.formDef);
  if (repeatedUid !== undefined) {
    return { status: 'rejected', formHealth: repeatedUid };
  }

  let compiled: CompiledForm;
  try {
    compiled = compileForm(
      decoded.formDef,
      expressionPolicy,
      state.compiled,
      metaScopeRoots,
      missingReadsGiveUndefined,
    );
  } catch (error) {
    // A read of the definition object threw after the decode.
    return { status: 'rejected', formHealth: unreadableDefinitionHealth(error) };
  }
  const isShownDefinition = compiled === state.compiled;
  // With the form health `ok`, no definition waits.
  if (isShownDefinition && state.formHealth.status === 'ok') {
    return { status: 'unchanged' };
  }
  reportDefinitionIssues(compiled, decoded.formDef.states, state.compiled);

  // The definition that the form shows needs no derive of its own. It takes the place of a
  // definition that waits.
  const pendingDefinition = isShownDefinition
    ? undefined
    : {
        formDef: definitionOf(decoded.formDef, compiled),
        compiled,
        // The host sent that data after it asked for a new definition, and this one is newer.
        dataSetWhileWaiting: state.pendingDefinition?.dataSetWhileWaiting,
      };
  return { status: 'accepted', state: { ...state, pendingDefinition } };
};

/**
 * Makes the definition that waits the definition of the form, for the derive that computes it.
 * It removes the data of the inputs that the new definition does not have, the prop overrides
 * that the new definition makes wrong, and the issues of the widgets that it replaces. The
 * instances stay those of the definition before: the derive builds the new ones from them.
 *
 * A value that `SET_DATA` set while the definition waited is not removed, when no widget changed
 * it since.
 *
 * The caller keeps the state of before when that derive fails. So a definition that cannot be
 * computed removes nothing.
 *
 * @param state - The state of the form.
 * @param pending - The definition that waits in `state`.
 * @returns The state for the derive. No definition waits in it.
 *
 * @example
 * ```ts
 * if (state.pendingDefinition !== undefined) {
 *   const derived = derive(withPendingDefinition(state, state.pendingDefinition));
 *   // derived.formHealth.status is 'ok': the form shows the new definition.
 *   // Otherwise the form keeps `state`, with the form health of `derived`.
 * }
 * ```
 */
export function withPendingDefinition(state: State, pending: PendingDefinition): State {
  return {
    ...state,
    ...withoutValuesOfRemovedAndChangedWidgets(state, pending),
    formDef: pending.formDef,
    compiled: pending.compiled,
    pendingDefinition: undefined,
  };
}

/** The parts of the state from which a new definition removes values. */
type ValuesThatNewDefinitionRemoves = Pick<
  State,
  'data' | 'widgetPropOverrides' | 'injectedValidations' | 'widgetReportedIssuePaths'
>;

/**
 * @returns The definition that the state holds for a compiled form. Its root layout is the
 *   source of the compiled root, in which each widget that was not compiled again is the object
 *   of an earlier definition.
 */
function definitionOf(decoded: Form<string>, compiled: CompiledForm): Form<string> {
  // `compileForm` compiles the root layout of every definition, so the compiled form has a root.
  const form = (compiled.root?.source ?? decoded.form) as LayoutWidget<string>;
  return { ...decoded, form };
}

/**
 * Compares the instances that the definition of the form gives for its data with the instances
 * that the new definition gives for the same data.
 *
 * @returns The data without the values of the inputs that are gone, the prop overrides without
 *   those that the new definition makes wrong, and the injected issues without those of the
 *   widgets that are replaced. Each one is the object of the state when nothing is removed from
 *   it.
 */
function withoutValuesOfRemovedAndChangedWidgets(
  state: State,
  { compiled, dataSetWhileWaiting }: PendingDefinition,
): ValuesThatNewDefinitionRemoves {
  const { data, widgetPropOverrides, injectedValidations, widgetReportedIssuePaths } = state;
  const unchanged = { data, widgetPropOverrides, injectedValidations, widgetReportedIssuePaths };
  try {
    const previousInstances = instancesForDataOf(state);
    const nextInstances = buildWidgetInstances(compiled.root, data, previousInstances);
    if (nextInstances === previousInstances) {
      return unchanged;
    }
    return {
      data: withoutDataOfRemovedInputs(data, previousInstances, nextInstances, dataSetWhileWaiting),
      widgetPropOverrides: withoutOverridesOfChangedProps(
        widgetPropOverrides,
        previousInstances,
        nextInstances,
      ),
      ...withoutIssuesOfReplacedWidgets(
        { injectedValidations, widgetReportedIssuePaths },
        previousInstances,
        nextInstances,
      ),
    };
  } catch {
    // A build throws for a row input whose path is not inside its row. The derive throws the
    // same error, and the form then keeps its state.
    return unchanged;
  }
}

/**
 * @returns The instances that the definition of the form gives for the data of the state. After
 *   a derive that succeeded they are the instances of the state, the same object. After a derive
 *   that failed, or that a health error stopped, the instances of the state can be older than
 *   the data, and they have no instance for a row that came since.
 */
function instancesForDataOf(state: State): WidgetInstanceTree {
  try {
    return buildWidgetInstances(state.compiled.root, state.data, state.instances);
  } catch {
    // The definition of the form cannot be built for its data. Its last instances name its
    // inputs.
    return state.instances;
  }
}

// -----------------------------------------------------------------------------
// The data of the inputs that are gone
// -----------------------------------------------------------------------------

/**
 * Removes the value at each input path that the instances of before have and the new instances
 * do not have. Both trees include the hidden inputs and the inputs of every repeater row.
 *
 * The removal never changes the value of an input that stays. So a value stays when a new input
 * has a path inside it, and when a path above it had an input before and has one now. One
 * exception: a repeater of the new definition does not keep the value of a row input that is
 * gone.
 *
 * A value that `SET_DATA` set while the definition waited stays too, when no widget changed it
 * since. The host sent that data after it asked for the new definition, so it is no value of an
 * input of before. For the same reason a plain object of that data stays when the removal leaves
 * it with no key.
 *
 * @param dataSetWhileWaiting - The data of the last `SET_DATA` that came while a definition
 *   waited. `undefined` when none came.
 * @returns `data` itself when no value is removed.
 */
function withoutDataOfRemovedInputs(
  data: State['data'],
  previousInstances: WidgetInstanceTree,
  nextInstances: WidgetInstanceTree,
  dataSetWhileWaiting: State['data'] | undefined,
): State['data'] {
  const nextPaths = new Set<DotPath>();
  const nextRepeaterPaths = new Set<DotPath>();
  forEachInstance(nextInstances.root, ({ path, source }) => {
    if (path !== undefined) {
      nextPaths.add(path);
      if (isRepeaterWidget(source)) {
        nextRepeaterPaths.add(path);
      }
    }
  });
  const previousPaths = new Set<DotPath>();
  const removedInputs: { path: DotPath; rowItemPath: DotPath | undefined }[] = [];
  forEachInstance(previousInstances.root, ({ path, itemPath }) => {
    if (path !== undefined) {
      previousPaths.add(path);
      if (!nextPaths.has(path)) {
        removedInputs.push({ path, rowItemPath: itemPath });
      }
    }
  });
  if (removedInputs.length === 0) {
    return data;
  }

  const pathsAboveNextPaths = new Set<DotPath>();
  for (const path of nextPaths) {
    for (const pathAbove of pathsAbove(path)) {
      pathsAboveNextPaths.add(pathAbove);
    }
  }
  // The value at a path that had an input before and has one now is the value of an input that
  // stays. A path that only the new definition gives to an input holds no input value yet.
  const isInsideValueOfInputThatStays = (
    path: DotPath,
    rowItemPath: DotPath | undefined,
  ): boolean =>
    pathsAbove(path).some((pathAbove) => {
      const isRepeaterAroundTheRow =
        nextRepeaterPaths.has(pathAbove) &&
        rowItemPath !== undefined &&
        rowItemPath.startsWith(`${pathAbove}.`);
      return previousPaths.has(pathAbove) && nextPaths.has(pathAbove) && !isRepeaterAroundTheRow;
    });

  // A value that a widget wrote after that `SET_DATA` is a value of an input of before.
  const isStillValueOfSetData = (path: DotPath): boolean =>
    dataSetWhileWaiting !== undefined && isSameValueAtPath(dataSetWhileWaiting, data, path);

  const pathsToRemove = new Set<DotPath>();
  for (const { path, rowItemPath } of removedInputs) {
    const holdsValueOfNextInput = pathsAboveNextPaths.has(path);
    if (
      !holdsValueOfNextInput &&
      !isInsideValueOfInputThatStays(path, rowItemPath) &&
      !isStillValueOfSetData(path)
    ) {
      pathsToRemove.add(path);
    }
  }
  // A plain object of that `SET_DATA` is data for the new definition, so it stays with no key too.
  const isObjectOfSetData = (objectPath: DotPath): boolean =>
    dataSetWhileWaiting !== undefined && hasPlainObjectAt(dataSetWhileWaiting, objectPath);
  return copyOnWriteUnsetPaths(data, pathsToRemove, isObjectOfSetData);
}

/**
 * @param recordedData - The data of the last `SET_DATA` that came while the definition waited.
 * @param path - The path of an object that the removal leaves with no key.
 * @returns True when the recorded data has a plain object at the path. Each segment is an own key,
 *   as in the removal, also an empty segment, which `get` skips. A read that throws counts as no
 *   object.
 */
function hasPlainObjectAt(recordedData: State['data'], path: DotPath): boolean {
  try {
    let value: unknown = recordedData;
    for (const segment of path.split('.')) {
      if (value == null || !Object.prototype.hasOwnProperty.call(value, segment)) {
        return false;
      }
      value = (value as Record<string, unknown>)[segment];
    }
    return isPlainObject(value);
  } catch {
    return false;
  }
}

/**
 * @param recordedData - The data of the last `SET_DATA` that came while the definition waited.
 * @param data - The data of now.
 * @param path - The path of an input that the new definition does not have.
 * @returns True when every key of the path is in the recorded data, and the data of now has the
 *   same value at the path: lists by their items, plain objects by their enumerable keys, every
 *   other value by identity. A value that cannot be read or compared counts as another value: a
 *   read that throws, or a value that holds itself.
 */
function isSameValueAtPath(
  recordedData: State['data'],
  data: State['data'],
  path: DotPath,
): boolean {
  try {
    // A key that a widget added is no value of the host, also when its value is `undefined`.
    if (!pathExists(recordedData, path)) {
      return false;
    }
    const recorded = get(recordedData, path);
    const current = get(data, path);
    // `deepEqual` compares two values that are no list and no plain object with `===`, and
    // `NaN` is not `===` to itself.
    if (Object.is(recorded, current)) {
      return true;
    }
    // `deepEqual` does not read an empty place of its first list, so both orders are compared.
    return deepEqual(recorded, current) && deepEqual(current, recorded);
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// The prop overrides that the new definition makes wrong
// -----------------------------------------------------------------------------

/**
 * Removes the override of each prop that the new definition gives another value, and every
 * override of a widget whose kind or type changed. The widget of a uid is read from the source
 * of its instance, so the uid of a row widget needs no parsing.
 *
 * The overrides of a uid that no instance has any more stay here. The derive removes them.
 *
 * @returns `overrides` itself when no override is removed.
 */
function withoutOverridesOfChangedProps(
  overrides: State['widgetPropOverrides'],
  previousInstances: WidgetInstanceTree,
  nextInstances: WidgetInstanceTree,
): State['widgetPropOverrides'] {
  const uids = Object.keys(overrides);
  if (uids.length === 0) {
    return overrides;
  }
  const previousByUid = instancesByUid(previousInstances);
  const nextByUid = instancesByUid(nextInstances);

  let remaining: State['widgetPropOverrides'] | undefined;
  for (const uid of uids) {
    const previous = previousByUid.get(uid);
    const next = nextByUid.get(uid);
    // The same instance was built from the same compiled widget.
    if (previous === undefined || next === undefined || previous === next) {
      continue;
    }
    const overridesOfWidget = overrides[uid];
    const kept = overridesToKeep(overridesOfWidget, previous.source, next.source);
    if (kept === overridesOfWidget) {
      continue;
    }
    remaining ??= { ...overrides };
    if (Object.keys(kept).length === 0) {
      delete remaining[uid];
    } else {
      remaining[uid] = kept;
    }
  }
  return remaining ?? overrides;
}

/**
 * @param previousSource - The widget of the definition before.
 * @param nextSource - The widget with the same uid of the new definition.
 * @returns The overrides of the props that have the same value in both widgets. It is
 *   `overridesOfWidget` itself when every override stays.
 */
function overridesToKeep(
  overridesOfWidget: Record<string, any>,
  previousSource: FormWidget<string>,
  nextSource: FormWidget<string>,
): Record<string, any> {
  // An override was set for a widget of one kind and type. A uid from a position can name
  // another widget after a widget is added before it.
  if (previousSource.kind !== nextSource.kind || previousSource.type !== nextSource.type) {
    return {};
  }
  const props = Object.keys(overridesOfWidget);
  const propsToKeep = props.filter(
    (prop) => !hasOtherValueOfProp(previousSource.props, nextSource.props, prop),
  );
  if (propsToKeep.length === props.length) {
    return overridesOfWidget;
  }
  const kept: Record<string, any> = {};
  for (const prop of propsToKeep) {
    // An override can have the name `__proto__`, which a plain assignment does not write.
    setOwnKey(kept, prop, overridesOfWidget[prop]);
  }
  return kept;
}

/**
 * Compares the values of one prop, and not the widgets: a widget is compiled again also for
 * another order of its keys, and for a value that the compile step compares only by identity.
 *
 * @returns True when the key of the prop, or one of its keys with a state suffix
 *   (`<prop>.<state>`), has another value in the new props. The values are compared with
 *   `deepEqual`. Values that cannot be compared count as another value: a read of them throws,
 *   or a value holds itself.
 */
function hasOtherValueOfProp(previousProps: unknown, nextProps: unknown, prop: string): boolean {
  try {
    const previous = (previousProps ?? {}) as Record<string, unknown>;
    const next = (nextProps ?? {}) as Record<string, unknown>;
    const isKeyOfProp = (key: string): boolean => key === prop || key.startsWith(`${prop}.`);
    const keys = new Set([...Object.keys(previous), ...Object.keys(next)].filter(isKeyOfProp));
    for (const key of keys) {
      if (!deepEqual(previous[key], next[key])) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

// -----------------------------------------------------------------------------
// The issues that a widget reported itself
// -----------------------------------------------------------------------------

/**
 * Removes each issue that a widget reported itself when the new definition does not keep that
 * widget at the path of the issue: an input with the same uid and the same type. Such an issue is
 * about the text inside one component, and only a component of that type clears it. An issue that
 * the host injected belongs to its path, so it stays.
 *
 * @returns The two records of `issues` themselves when no issue is removed.
 */
function withoutIssuesOfReplacedWidgets(
  issues: Pick<State, 'injectedValidations' | 'widgetReportedIssuePaths'>,
  previousInstances: WidgetInstanceTree,
  nextInstances: WidgetInstanceTree,
): Pick<State, 'injectedValidations' | 'widgetReportedIssuePaths'> {
  const reportedPaths = new Set<DotPath>(Object.keys(issues.widgetReportedIssuePaths));
  if (reportedPaths.size === 0) {
    return issues;
  }
  const previousInputsByPath = new Map<DotPath, WidgetInstance[]>();
  forEachInstance(previousInstances.root, (instance) => {
    if (instance.path !== undefined && reportedPaths.has(instance.path)) {
      const inputs = previousInputsByPath.get(instance.path) ?? [];
      inputs.push(instance);
      previousInputsByPath.set(instance.path, inputs);
    }
  });
  const pathsWithTheirWidget = new Set<DotPath>();
  forEachInstance(nextInstances.root, ({ uid, path, source }) => {
    if (path === undefined || !reportedPaths.has(path)) {
      return;
    }
    const isSameWidget = (previous: WidgetInstance): boolean =>
      previous.uid === uid && previous.source.type === source.type;
    if (previousInputsByPath.get(path)?.some(isSameWidget)) {
      pathsWithTheirWidget.add(path);
    }
  });
  if (pathsWithTheirWidget.size === reportedPaths.size) {
    return issues;
  }

  const injectedValidations = { ...issues.injectedValidations };
  const widgetReportedIssuePaths = { ...issues.widgetReportedIssuePaths };
  for (const path of reportedPaths) {
    if (!pathsWithTheirWidget.has(path)) {
      delete injectedValidations[path];
      delete widgetReportedIssuePaths[path];
    }
  }
  return { injectedValidations, widgetReportedIssuePaths };
}
