import type { AppCatalog } from '../../catalog/app-catalog.js';
import type { AppWidget } from '../../format/app-widget.js';
import type { JsonObject } from '../../format/json-value.js';
import { shapeOfSurface } from '../compile/surface-shape.js';
import { secretPlacesOf, withoutSecrets } from './secret-places.js';

/**
 * Copies the data of a page and replaces each secret value, for a reader that must not have it,
 * such as a model or a log. It needs no runtime.
 *
 * A value is secret in three cases:
 *
 * - The catalog marks the type of its input with `sensitive: true`, such as a password.
 * - The `autocomplete` of its input names a password, a one-time code, a card number or a card
 *   code. An `autocomplete` that an expression computes counts too.
 * - The catalog does not have the type of its input, because then nothing says what the value is.
 *
 * The function reads the inputs of the page, and no value itself. It does not find a card number
 * that the user typed into an input for notes. It does not know an `autocomplete` that a step
 * `formProp` changed in a running app, and a value with no input in `body` stays as it is.
 *
 * @param body - The widgets of the page or dialog, as the key `body` of a valid document has them.
 * @param data - The data of that page, as `getData()` gives it.
 * @param options - What the function needs beside the page.
 * @param options.catalog - The catalog of the widget set.
 * @returns A copy in which each secret value is `'[redacted]'`, in each row of a repeater. An empty
 * input keeps its `undefined`, `null` or `''`.
 * @example
 * const { body } = runtime.document.pages['login'];
 * // With the name of the page, `getData` throws when another page is open.
 * redactSensitive(body, runtime.getData('pages.login'), { catalog: guiCatalog });
 * // { user: 'ada', password: '[redacted]' }
 */
export function redactSensitive(
  body: readonly AppWidget[],
  data: JsonObject,
  { catalog }: { readonly catalog: AppCatalog },
): JsonObject {
  const { data: shape } = shapeOfSurface(body, catalog);
  return withoutSecrets(data, secretPlacesOf(shape)) as JsonObject;
}
