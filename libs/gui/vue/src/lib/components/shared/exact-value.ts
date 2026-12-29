import type { FunctionDirective } from 'vue';

/**
 * Writes the exact value into the `value` property of an element. Vue itself writes `''` or `0`
 * when a text or a number becomes `null` or `undefined`, and another option can have this value.
 * `:value` stays next to it for the server render.
 *
 * @example
 * <gui-select :value="value" v-exact-value="value"></gui-select>
 */
export const vExactValue: FunctionDirective<HTMLElement & { value?: unknown }, unknown> = (
  element,
  { value },
) => {
  element.value = value;
};
