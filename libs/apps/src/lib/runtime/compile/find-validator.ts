import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../../decode/decode-widget.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppDialog, AppDocument, AppPage } from '../../format/app-document.js';
import type { AppWidget } from '../../format/app-widget.js';

const VALIDATOR_KEY = /^validator(?:\.|$)/;

/**
 * Finds the validation rule of an input, also a rule for one state.
 *
 * @param widget - An input.
 * @returns The key of the first rule, such as `validator.busy`, or `undefined`.
 */
export function validatorKeyOf(widget: AppWidget): string | undefined {
  return Object.keys(widget).find((name) => VALIDATOR_KEY.test(name));
}

function pointerInWidget(widget: AppWidget, pointer: string): string | undefined {
  const key = widget.kind === 'input' ? validatorKeyOf(widget) : undefined;
  if (key !== undefined) {
    return childPointer(pointer, key);
  }
  if (widget.kind === 'layout') {
    return pointerOfFirstValidator(widget.children, childPointer(pointer, 'children'));
  }
  return widget.type === REPEATER_TYPE
    ? pointerInWidget(
        widget.props?.[ROW_TEMPLATE_PROP] as AppWidget,
        childPointer(childPointer(pointer, 'props'), ROW_TEMPLATE_PROP),
      )
    : undefined;
}

/**
 * Finds the first validation rule of a page. A form with a rule and no code for it would send no
 * submit and give no reason.
 *
 * @param widgets - The widgets of a page body that the validator accepted.
 * @param pointer - The JSON Pointer of the list.
 * @returns The JSON Pointer of the key `validator`, or `undefined` when no input has one.
 */
export function pointerOfFirstValidator(
  widgets: readonly AppWidget[],
  pointer: string,
): string | undefined {
  for (const [index, widget] of widgets.entries()) {
    const found = pointerInWidget(widget, childPointer(pointer, index));
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/**
 * Finds the first validation rule of a document.
 *
 * @param document - A document that the validator accepted.
 * @returns The JSON Pointer of the key `validator`, or `undefined` when no input has one.
 */
export function pointerOfFirstValidatorIn({
  pages,
  dialogs = {},
}: AppDocument): string | undefined {
  for (const [list, parts] of Object.entries<{ [id: string]: AppPage | AppDialog }>({
    pages,
    dialogs,
  })) {
    for (const [id, { body }] of Object.entries(parts)) {
      const partPointer = childPointer(childPointer('', list), id);
      const pointer = pointerOfFirstValidator(body, childPointer(partPointer, 'body'));
      if (pointer !== undefined) {
        return pointer;
      }
    }
  }
  return undefined;
}

/**
 * Writes the message for a rule with no code to check it.
 *
 * @param subject - The words for the document, such as `The page body`.
 * @param pointer - The JSON Pointer of the rule.
 * @returns The text of a `TypeError`.
 */
export function missingValidatorMessage(subject: string, pointer: string): string {
  return (
    `${subject} has a validation rule at ${pointer}, and the option "validator" is missing. For ` +
    'the rules of GolemUI, write `validator: initValidators()` with the import from ' +
    '"@golemui/gui-validators".'
  );
}
