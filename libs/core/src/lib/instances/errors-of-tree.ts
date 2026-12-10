import { type DotPath, type Uid } from '../shared';
import { instancesByUid } from './instances-by-uid';
import {
  NO_WIDGET_ERRORS,
  validatorErrorOf,
  type WidgetError,
  widgetErrorsOf,
} from './widget-error';
import { forEachInstance, type WidgetInstance, type WidgetInstanceTree } from './widget-instance';

/**
 * Collects the errors of a tree again, after a validation changed which validators threw. The
 * computation of the values collects them the same way, so the result is the same after a derive.
 *
 * @param tree - The widget instances, with the errors that the last computation wrote.
 * @param validatorErrors - The message of what the validator of an input threw in the last
 *   validation, by the path of the input.
 * @returns `tree` itself when its errors did not change. Otherwise the tree with the new errors,
 *   and with the same instances.
 *
 * @example
 * ```ts
 * const next = withValidatorErrors(state.instances, { iban: 'boom' });
 * // next.errors.iban is { code: 60, message: '[60] The validator of input "iban" failed: boom', ... }
 * ```
 */
export function withValidatorErrors(
  tree: WidgetInstanceTree,
  validatorErrors: Readonly<Record<DotPath, string>>,
): WidgetInstanceTree {
  let collected: Record<Uid, WidgetError> | undefined;
  forEachInstance(tree.root, (instance) => {
    const isHidden = instance.flags?.hidden === true;
    const error =
      instance.error === undefined && !isHidden
        ? validatorErrorOf(instance.path, validatorErrors, tree.errors[instance.uid])
        : instance.error;
    if (error !== undefined) {
      collected ??= {};
      collected[instance.uid] = error;
    }
  });
  const errors = widgetErrorsOf(collected, tree.errors);
  return errors === tree.errors ? tree : { root: tree.root, errors };
}

/**
 * Tells if a widget with an error stops the submit. A widget without a good update shows a
 * fallback, so the user cannot see or change a value in it. It stops the submit when it is an
 * input, or when a visible input is below it. A display widget and an action never stop it.
 *
 * @param tree - The widget instances with their errors.
 * @returns True when the form must not send a submit event.
 */
export function hasWidgetErrorThatBlocksSubmit(tree: WidgetInstanceTree): boolean {
  const { errors } = tree;
  if (errors === NO_WIDGET_ERRORS) {
    return false;
  }
  return Object.keys(errors).some((uid) => {
    if (errors[uid].hasGoodUpdate) {
      return false;
    }
    // The map of the instances is asked for only here. A form whose widgets with an error all
    // keep their values does not need it. A second call for the same tree gives the same map.
    const instance = instancesByUid(tree).get(uid);
    return instance !== undefined && holdsVisibleInput(instance);
  });
}

/** True when the instance, or an instance below it at any depth, is an input that is not hidden. */
function holdsVisibleInput(instance: WidgetInstance): boolean {
  let hasVisibleInput = false;
  forEachInstance(instance, ({ path, flags }) => {
    if (path !== undefined && flags?.hidden !== true) {
      hasVisibleInput = true;
    }
  });
  return hasVisibleInput;
}
