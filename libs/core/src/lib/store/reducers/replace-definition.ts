import { compileForm } from '../../compile/compile-form';
import { type CompiledForm } from '../../compile/compiled-form';
import { type Form } from '../../form';
import { type FormWidget, type LayoutWidget } from '../../form-widget';
import { buildWidgetInstances } from '../../instances/build-instances';
import { instancesByUid } from '../../instances/instances-by-uid';
import { forEachInstance, type WidgetInstanceTree } from '../../instances/widget-instance';
import { type DotPath } from '../../shared';
import { type ExpressionPolicy } from '../../utils/check-expression';
import { pathsAbove } from '../../utils/form';
import { copyOnWriteUnsetPaths, setOwnKey } from '../../utils/object';
import { isRepeaterWidget } from '../../utils/repeater';
import type { REPLACE_DEFINITION } from '../actions';
import { type FormHealth, type State } from '../model';
import {
  decodeDefinition,
  repeatedUidHealth,
  reportDefinitionIssues,
  unreadableDefinitionHealth,
} from './initialize';
import { deepEqual } from './utils';

/** What a new definition does to the state of a form. */
export type DefinitionReplacement =
  /** The definition cannot be used. The form keeps the definition that it has. */
  | { status: 'rejected'; formHealth: FormHealth }
  /** The definition is the one that the form has, and the form health is `ok`. */
  | { status: 'unchanged' }
  /** The state with the new definition. The caller sets its form health and runs the derive. */
  | { status: 'replaced'; state: State };

/**
 * Puts a new definition into the state of a form that is on the screen. It decodes and compiles
 * the definition, removes the data of the inputs that the new definition does not have, and
 * removes the prop overrides that the new definition makes wrong. It runs no derive.
 *
 * A widget that the new definition does not change keeps its compiled widget, so the next derive
 * keeps its instance. The state keeps the instances of before: they belong to the definition
 * before until a derive succeeds.
 *
 * @param state - The state of the form.
 * @param action - The action with the new definition.
 * @param expressionPolicy - Which issues of the expression check make an expression fail.
 * @returns `rejected` with the form health of a definition that does not decode (codes 20, 22
 *   and 23), that has a repeated uid (code 21) or that cannot be compiled (code 22). `unchanged`
 *   when the definition changes nothing and the form health is `ok`. Otherwise `replaced`, with
 *   the state that holds the new definition and the form health of before.
 *
 * @example
 * ```ts
 * const replacement = replaceDefinition(state, {
 *   type: 'REPLACE_DEFINITION',
 *   payload: { formDef: { form: [nameInput] } },
 * });
 * // The old definition also had an input `phone`: replacement.status is 'replaced', and
 * // replacement.state.data has no key `phone`.
 * ```
 */
export const replaceDefinition = (
  state: State,
  action: REPLACE_DEFINITION,
  expressionPolicy: ExpressionPolicy = 'warn',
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
    compiled = compileForm(decoded.formDef, expressionPolicy, state.compiled);
  } catch (error) {
    // A read of the definition object threw after the decode.
    return { status: 'rejected', formHealth: unreadableDefinitionHealth(error) };
  }
  const isSameDefinition = compiled === state.compiled;
  if (isSameDefinition && state.formHealth.status === 'ok') {
    return { status: 'unchanged' };
  }
  reportDefinitionIssues(compiled, decoded.formDef.states, state.compiled);

  const { data, widgetPropOverrides } = withoutValuesOfRemovedAndChangedWidgets(state, compiled);
  return {
    status: 'replaced',
    state: {
      ...state,
      formDef: isSameDefinition ? state.formDef : definitionOf(decoded.formDef, compiled),
      compiled,
      data,
      widgetPropOverrides,
    },
  };
};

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
 * Compares the instances that the definition of the state gives for its data with the instances
 * that the new definition gives for the same data.
 *
 * @returns The data without the values of the inputs that are gone, and the prop overrides
 *   without those that the new definition makes wrong. Both are the objects of the state when
 *   nothing is removed.
 */
function withoutValuesOfRemovedAndChangedWidgets(
  state: State,
  compiled: CompiledForm,
): Pick<State, 'data' | 'widgetPropOverrides'> {
  const { data, widgetPropOverrides } = state;
  try {
    const previousInstances = instancesForDataOf(state);
    const nextInstances = buildWidgetInstances(compiled.root, data, previousInstances);
    if (nextInstances === previousInstances) {
      return { data, widgetPropOverrides };
    }
    return {
      data: withoutDataOfRemovedInputs(data, previousInstances, nextInstances),
      widgetPropOverrides: withoutOverridesOfChangedProps(
        widgetPropOverrides,
        previousInstances,
        nextInstances,
      ),
    };
  } catch {
    // The build throws for a row input whose path is not inside its row, and a read of a prop
    // of the host can throw. Nothing is removed then, and the derive reports the error. The
    // instances of the state stay those of before, so the next definition is compared with
    // them again.
    return { data, widgetPropOverrides };
  }
}

/**
 * @returns The instances that the definition of the state gives for the data of the state. After
 *   a derive that succeeded they are the instances of the state, the same object. After a derive
 *   that failed, or that a health error stopped, the instances of the state can be older than
 *   the data, and they have no instance for a row that came since.
 */
function instancesForDataOf(state: State): WidgetInstanceTree {
  try {
    return buildWidgetInstances(state.compiled.root, state.data, state.instances);
  } catch {
    // The definition of the state cannot be built for its data. Its last instances name its
    // inputs.
    return state.instances;
  }
}

// -----------------------------------------------------------------------------
// The data of the inputs that are gone
// -----------------------------------------------------------------------------

/**
 * Removes the value at each input path that the instances of before have and the new instances
 * do not have. Hidden inputs and the inputs of every repeater row count on both sides.
 *
 * The removal never changes the value of an input that stays. So a value stays when a new input
 * has a path inside it, and when a path above it had an input before and has one now. One
 * exception: a repeater of the new definition does not keep the value of a row input that is
 * gone.
 *
 * @returns `data` itself when no value is removed.
 */
function withoutDataOfRemovedInputs(
  data: State['data'],
  previousInstances: WidgetInstanceTree,
  nextInstances: WidgetInstanceTree,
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

  const pathsToRemove = new Set<DotPath>();
  for (const { path, rowItemPath } of removedInputs) {
    const holdsValueOfNextInput = pathsAboveNextPaths.has(path);
    if (!holdsValueOfNextInput && !isInsideValueOfInputThatStays(path, rowItemPath)) {
      pathsToRemove.add(path);
    }
  }
  return copyOnWriteUnsetPaths(data, pathsToRemove);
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
 *   (`<prop>.<state>`), has another value in the new props. The values are compared as the
 *   derive compares two computed values.
 */
function hasOtherValueOfProp(previousProps: unknown, nextProps: unknown, prop: string): boolean {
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
}
