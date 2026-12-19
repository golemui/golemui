import { type DotPath, type Uid } from '../shared.js';
import {
  NO_WIDGET_ERRORS,
  validatorErrorOf,
  type WidgetError,
  widgetErrorsOf,
} from './widget-error.js';
import {
  forEachInstance,
  type WidgetInstance,
  type WidgetInstanceTree,
} from './widget-instance.js';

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
  if (tree.errors === NO_WIDGET_ERRORS || tree.root === undefined) {
    return false;
  }
  return containsUnavailableInput(tree.root, false);
}

function containsUnavailableInput(instance: WidgetInstance, ancestorUnavailable: boolean): boolean {
  if (instance.flags?.hidden) {
    return false;
  }
  const unavailable = ancestorUnavailable || instance.error?.hasGoodUpdate === false;
  if (unavailable && instance.path !== undefined) {
    return true;
  }
  for (const child of instance.children) {
    if (containsUnavailableInput(child, unavailable)) {
      return true;
    }
  }
  for (const row of instance.rows) {
    if (containsUnavailableInput(row, unavailable)) {
      return true;
    }
  }
  return false;
}
