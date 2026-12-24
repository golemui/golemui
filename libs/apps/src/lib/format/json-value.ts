/**
 * A value that JSON can hold. An app document is made only of these values, so it holds no
 * function, no `undefined`, no date object and no class instance. A value of the type
 * `AppDocument`, `AppPage`, `AppDialog` or `AppWidget` is assignable to it.
 */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

/** A JSON object, such as the data of a page. */
export type JsonObject = { [key: string]: JsonValue };

/**
 * A JSON value whose texts can hold `{{ }}` expressions. The expressions are evaluated when the
 * value is used. A text that is exactly one `{{ }}` gives the result of its expression with its
 * type, and every other text gives a text.
 *
 * @example
 * const args: { [name: string]: TemplateValue } = { id: '{{ $route.params.id }}', notify: true };
 */
export type TemplateValue = JsonValue;
