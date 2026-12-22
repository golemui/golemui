import { isInputWidget } from '../form-widget.js';
import { type WidgetInstance } from './widget-instance.js';

const NO_VALIDATORS: readonly unknown[] = [];

/**
 * Lists the validators that check the value of an input.
 *
 * @param calculated - The computed widget of an instance.
 * @returns The validators, in the order of their messages. Empty for an input without a validator
 *   and for a widget that is no input. Two or more only while the validators of two or more active
 *   states apply.
 */
export function validatorsOfInput({
  current,
  validators,
}: NonNullable<WidgetInstance['calculated']>): readonly unknown[] {
  if (validators !== undefined) {
    return validators;
  }
  return isInputWidget(current) && current.validator ? [current.validator] : NO_VALIDATORS;
}
