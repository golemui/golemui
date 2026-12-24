import type { AppWidgetKind } from '../format/app-widget.js';

/** A JSON type that a prop shape names. An `integer` is a number with no fraction. */
type AppPropTypeName = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';

/** A value that `enum` or `const` allows. */
type AppPropConstant = string | number | boolean | null;

/**
 * The shape of a value that a document writes: the value of a prop, or the first value of an input.
 * It is written with keywords of JSON Schema, and each keyword has its meaning of JSON Schema draft
 * 2020-12. So a keyword for a text, a number, a list or an object checks only a value of that type,
 * and an empty shape allows every value. A shape has no other keyword of JSON Schema. A shape is
 * always an object and never a boolean.
 *
 * The type accepts some values that are no valid shape. The validator refuses a catalog that has
 * one of them:
 *
 * - A list of `type`, `enum` or `anyOf` with no item, or with one item two times.
 * - A count, such as `minLength` or `maxItems`, that is not a whole number of 0 or more.
 * - A `pattern` that is not a regular expression with the flag `u`.
 * - A `$ref` to a shape that `$defs` of the entry does not have.
 * - A `format` on a shape with no `type` `string`, or with `array` or `object` beside it.
 * - A named shape that leads back to itself through `$ref` and `anyOf` alone. A shape that
 *   contains itself through `items` or `properties` is valid.
 *
 * @example
 * const zoom: AppPropShape = { type: 'integer', minimum: 1, maximum: 20 };
 * const mode: AppPropShape = { enum: ['road', 'satellite'] };
 * const center: AppPropShape = {
 *   type: 'object',
 *   properties: { lat: { type: 'number' }, lng: { type: 'number' } },
 *   required: ['lat', 'lng'],
 *   additionalProperties: false,
 * };
 */
export type AppPropShape = {
  /** The JSON type of the value, or the list of the types that it can have. */
  readonly type?: AppPropTypeName | readonly AppPropTypeName[];
  /** The allowed values. */
  readonly enum?: readonly AppPropConstant[];
  /** The one allowed value. */
  readonly const?: AppPropConstant;
  /** The value fits one or more of these shapes. */
  readonly anyOf?: readonly AppPropShape[];
  /** The value fits the shape with this name in `$defs` of the same catalog entry. */
  readonly $ref?: `#/$defs/${string}`;

  /** The smallest number of characters of a text. One Unicode code point is one character. */
  readonly minLength?: number;
  /** The largest number of characters of a text. */
  readonly maxLength?: number;
  /**
   * A regular expression that a text must match somewhere. Anchor it with `^` and `$`. It runs
   * with the flag `u`, as in JSON Schema, so `\-` outside a character class is not valid. Write
   * no repetition inside a repetition, such as `^(a+)+$`. It can run for hours on a short text.
   */
  readonly pattern?: string;
  /**
   * What a text means. A format refuses no text.
   *
   * - `image-url` is the address of an image that the widget loads. With the option `imageOrigins`,
   *   the validator checks the scheme and the server of the address. A running app also checks each
   *   address that an expression computes for a prop. It does not check the value of an input that
   *   is itself the address of an image.
   * - `link-url` is the address that a link opens. The validator does not check it. In a running
   *   app, the widget gets the address of the browser for a page of the app, as `hrefOf` of the
   *   router gives it. This works for the text of a prop, and not for a text inside a list or an
   *   object.
   *
   * The format stands on the shape of the text itself: a shape with the `type` `string`, or with a
   * list of types that has `string`, no `array` and no `object`. JSON Schema does not have these
   * formats. Ajv needs the option `formats: { 'image-url': true, 'link-url': true }` for them.
   *
   * @example
   * // Each person of an avatar group has a photo.
   * const people: AppPropShape = {
   *   type: 'array',
   *   items: {
   *     type: 'object',
   *     properties: { name: { type: 'string' }, photo: { type: 'string', format: 'image-url' } },
   *   },
   * };
   */
  readonly format?: 'image-url' | 'link-url';

  /** A number is this value or more. */
  readonly minimum?: number;
  /** A number is this value or less. */
  readonly maximum?: number;
  /** A number is more than this value. */
  readonly exclusiveMinimum?: number;
  /** A number is less than this value. */
  readonly exclusiveMaximum?: number;

  /** The shape of every item of a list. */
  readonly items?: AppPropShape;
  /** The smallest number of items of a list. */
  readonly minItems?: number;
  /** The largest number of items of a list. */
  readonly maxItems?: number;

  /** The shape of each named key of an object. */
  readonly properties?: { readonly [key: string]: AppPropShape };
  /** The keys that an object must have. */
  readonly required?: readonly string[];
  /**
   * The rule of a key that `properties` does not name: `false` allows no such key, and a shape is
   * the shape of every such key. With no rule, an object can have any other key.
   */
  readonly additionalProperties?: boolean | AppPropShape;
  /** The smallest number of keys of an object. */
  readonly minProperties?: number;
  /** The largest number of keys of an object. */
  readonly maxProperties?: number;
};

/**
 * What a catalog says about one widget type: its kind, the events that it sends, its props, the
 * first value of an input and the number of children of a layout.
 *
 * @example
 * const mapPicker: AppCatalogEntry = {
 *   kind: 'input',
 *   events: ['load', 'change', 'blur'],
 *   props: { zoom: { type: 'integer', minimum: 1, maximum: 20 } },
 *   required: ['zoom'],
 *   defaultValue: { type: 'string' },
 * };
 */
export type AppCatalogEntry = {
  readonly kind: AppWidgetKind;
  /**
   * The names of the events that the widget sends, each with no state suffix. A name is not empty
   * and has no dot. A document can write each event with a state suffix, such as `click.busy`.
   */
  readonly events: readonly string[];
  /**
   * The props of the widget type, each with the shape of its value. A map with no key says that
   * the type has no props. An entry with no `props` key says nothing about the props. The name of
   * a prop is not empty and has no dot, because a dot starts a state suffix in a document.
   *
   * Two rules hold for every prop, and an entry does not repeat them. A text that is exactly one
   * `{{ }}` can stand in place of the value. A key with a state suffix, such as `zoom.compact`,
   * has the shape of `zoom`. The prop `template` of a `repeater` follows neither rule, because its
   * value is always a layout widget. Its shape is only `{ type: 'object' }`, because the decoder
   * checks that widget.
   */
  readonly props?: { readonly [name: string]: AppPropShape };
  /**
   * The props that a widget of this type must have. In an entry with `props`, each one is a key
   * of `props`.
   */
  readonly required?: readonly string[];
  /**
   * The props that another prop needs. A widget that has the prop of a key must also have each
   * prop of the list of that key. The meaning is the one of the keyword `dependentRequired` of
   * JSON Schema.
   *
   * @example
   * // A card with a `subtitle` must also have a `title`.
   * const card: AppCatalogEntry = {
   *   kind: 'layout',
   *   events: [],
   *   props: { title: { type: 'string' }, subtitle: { type: 'string' } },
   *   dependentRequired: { subtitle: ['title'] },
   * };
   */
  readonly dependentRequired?: { readonly [prop: string]: readonly string[] };
  /**
   * The shape of the `defaultValue` of an input. Only an entry of the kind `input` has this key. An
   * entry with no such key says nothing about the first value.
   *
   * No `{{ }}` can stand in a `defaultValue`, because a form does not evaluate it there.
   *
   * @example
   * const checkbox: AppCatalogEntry = {
   *   kind: 'input',
   *   events: ['load', 'change', 'blur'],
   *   defaultValue: { type: 'boolean' },
   * };
   */
  readonly defaultValue?: AppPropShape;
  /**
   * Says that the value of an input is a date with a time and no time zone, such as
   * `2027-03-01T09:30:00`. Only an entry of the kind `input` has this key.
   *
   * - `value`: the value is one text.
   * - `range`: the value is an object with the texts `start` and `end`.
   * - `ranges`: the value is a list of such objects.
   *
   * A runtime of `@golemui/apps/runtime` adds the time zone of the user to such a value before it
   * leaves the page. With no key, the value leaves as it is.
   *
   * @example
   * const appointment: AppCatalogEntry = {
   *   kind: 'input',
   *   events: ['change'],
   *   defaultValue: { type: 'string' },
   *   dateTime: 'value',
   * };
   */
  readonly dateTime?: 'value' | 'range' | 'ranges';
  /**
   * `true` says that the value of an input is secret, such as a password or a one-time code. Only
   * an entry of the kind `input` has this key. An input of another type is secret when its prop
   * `autocomplete` names a password, a one-time code, a card number or a card code.
   *
   * A runtime of `@golemui/apps/runtime` gives a secret value only to a request, to `onSubmit` and
   * to `getData()`. The `data` of an event for the host has `'[redacted]'` in its place, and the
   * runtime does not keep the typed text for a later visit of the page. An expression of the page
   * can still read the value. So a function of the host and a validator can get it, and a widget
   * that shows it in a prop can send it in the `detail` of its own event.
   *
   * @example
   * const pinCode: AppCatalogEntry = { kind: 'input', events: ['change'], sensitive: true };
   */
  readonly sensitive?: boolean;
  /**
   * The smallest number of children of a layout. Only an entry of the kind `layout` has this key.
   * An empty list of children is always valid, so the numbers 0 and 1 have no effect.
   *
   * Each child that the document writes counts, also a child that `include` or `exclude` hides.
   *
   * @example
   * // A split view has a left side and a right side.
   * const splitView: AppCatalogEntry = {
   *   kind: 'layout',
   *   events: [],
   *   minChildren: 2,
   *   maxChildren: 2,
   * };
   */
  readonly minChildren?: number;
  /**
   * The largest number of children of a layout. Only an entry of the kind `layout` has this key.
   * The children count as for `minChildren`.
   */
  readonly maxChildren?: number;
  /**
   * The named shapes of the entry. A shape refers to one of them with `$ref`, which lets a shape
   * contain itself. A name has only the characters `A-Z`, `a-z`, `0-9`, `_`, `.` and `-`.
   *
   * @example
   * const menu: AppCatalogEntry = {
   *   kind: 'action',
   *   events: ['load', 'click'],
   *   props: { items: { type: 'array', items: { $ref: '#/$defs/menuItem' } } },
   *   $defs: {
   *     menuItem: {
   *       type: 'object',
   *       properties: {
   *         label: { type: 'string' },
   *         items: { type: 'array', items: { $ref: '#/$defs/menuItem' } },
   *       },
   *       required: ['label'],
   *     },
   *   },
   * };
   */
  readonly $defs?: { readonly [name: string]: AppPropShape };
};

/**
 * The widget types that an app can use, each with its entry. A widget set gives the catalog of
 * its widgets, and a host adds the entries of its own widget types. The functions of
 * `@golemui/apps/validator` check the widgets of a page or of a document against it.
 *
 * @example
 * const catalog: AppCatalog = { ...widgetSetCatalog, 'acme-mapPicker': mapPicker };
 */
export type AppCatalog = { readonly [widgetType: string]: AppCatalogEntry };
