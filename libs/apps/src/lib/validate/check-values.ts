import { isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { checkTemplate } from './check-expression.js';
import type { ExpressionScope } from './expression-scope.js';
import { canHoldTemplate } from './template-parts.js';

/**
 * Checks each text of a value of a document. A text at each depth can hold `{{ }}` parts.
 *
 * @param value - The value: a text, or a list or an object that can hold texts.
 * @param pointer - The JSON Pointer of the value.
 * @param ownerOf - Builds the words for the value, such as `"params" of step "navigate"`.
 * @param scope - What the place of the value reads.
 * @example
 * const ownerOf = () => '"params" of step "navigate"';
 * checkTemplatesOfValue({ id: '{{ $form.id }}' }, '/handlers/open/0/params', ownerOf, scope);
 * // ROOT_NOT_ALLOWED at /handlers/open/0/params/id: The expression "$form.id" in the text at
 * // "/id" in "params" of step "navigate" reads "$form", and a handler cannot read it.
 */
export function checkTemplatesOfValue(
  value: unknown,
  pointer: string,
  ownerOf: () => string,
  scope: ExpressionScope,
): void {
  const checkAt = (current: unknown, pointerInValue: string): void => {
    if (typeof current === 'string') {
      const wordsOf = () => {
        return pointerInValue === ''
          ? ownerOf()
          : `the text at ${quoteText(pointerInValue)} in ${ownerOf()}`;
      };
      const place = { pointer: `${pointer}${pointerInValue}`, wordsOf, isInRow: false };
      checkTemplate(current, place, scope);
    } else if (Array.isArray(current)) {
      current.forEach((item, index) => checkChild(item, pointerInValue, index));
    } else if (isPlainObject(current)) {
      for (const key of Object.keys(current)) {
        checkChild(current[key], pointerInValue, key);
      }
    }
  };
  const checkChild = (child: unknown, pointerOfParent: string, key: string | number): void => {
    // Most values hold no expression, so only the other ones get a pointer. It starts with the
    // pointer of the list or the object, so the function reads each key one time.
    if (canHoldTemplate(child)) {
      checkAt(child, childPointer(pointerOfParent, key));
    }
  };
  checkAt(value, '');
}
