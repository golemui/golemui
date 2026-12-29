import type { AppOneTemplate } from './app-widget.js';
import type { TemplateValue } from './json-value.js';

/**
 * The first values of the inputs of a page or of a dialog: an object, or one `{{ }}` that gives an
 * object. The object has the form of the data: the input `address.city` gets the key `city` of the
 * object `address`, and a key with a dot fills no input. A value wins against the `defaultValue` of
 * its input, and a key with the value `undefined` leaves the `defaultValue`.
 *
 * @example
 * const fromKeys: AppFirstValues = { category: '{{ $app.category }}', address: { city: 'Rome' } };
 * const fromOneTemplate: AppFirstValues = '{{ $app.filters }}';
 */
export type AppFirstValues = { [key: string]: TemplateValue } | AppOneTemplate;
