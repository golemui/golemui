import type { JsonValue } from './json-value.js';

/** The kind of a widget. It decides which keys the widget has. */
export type AppWidgetKind = 'input' | 'action' | 'display' | 'layout';

/** A rule that holds when the expression in `when` gives exactly `true`. It has no `{{ }}`. */
export type WhenRule = { when: string };

/**
 * A text that is exactly one `{{ }}` expression. The value is the result of the expression, with
 * its type. The type does not check that the first `}}` ends the text: `'{{ a }}{{ b }}'` has
 * this type, and it gives a text.
 *
 * @example
 * const validator: AppOneTemplate = '{{ $form.rules }}';
 */
export type AppOneTemplate = `{{${string}}}`;

/**
 * A text for the user: the text itself, or a translation with its key.
 *
 * @example
 * const label: AppLabel = { key: 'customer.name', default: 'Name', params: { count: 2 } };
 */
export type AppLabel =
  | string
  | {
      key: string;
      /** The text when the key has no translation. */
      default?: string;
      /** The values of the translation. A text that starts with a scope root is an expression. */
      params?: { [name: string]: JsonValue };
    };

/**
 * The validator of an input: an object with the `type` of the value and its rules, or one whole
 * expression that gives such an object.
 *
 * @example
 * const validator: AppValidator = { type: 'string', required: true, minLength: 4 };
 */
export type AppValidator = { type: string; [rule: string]: JsonValue } | AppOneTemplate;

/**
 * Shows the widget only in the named states, or only when the rule holds. It has `in` or `when`,
 * never both. TypeScript does not report a value with both keys.
 *
 * @example
 * // The `in` operator shows which of the two forms a value has.
 * function statesOf(include: AppInclude): string[] {
 *   return 'in' in include ? include.in : [];
 * }
 */
export type AppInclude = { in: string[] } | WhenRule;

/**
 * Hides the widget in the named states, or when the rule holds. It has `from` or `when`, never
 * both. TypeScript does not report a value with both keys.
 *
 * @example
 * // The `in` operator shows which of the two forms a value has.
 * function statesOf(exclude: AppExclude): string[] {
 *   return 'from' in exclude ? exclude.from : [];
 * }
 */
export type AppExclude = { from: string[] } | WhenRule;

/** A boolean, or a rule that gives one. */
export type AppFlag = boolean | WhenRule;

/**
 * The value of one prop: JSON, or a widget. The row template of a repeater is a layout widget in
 * the prop `template`. TypeScript checks a widget that is written in a prop only as JSON, so it
 * does not report a missing or unknown key of the template.
 */
export type AppPropValue = JsonValue | AppWidget;

/**
 * The events of a widget. The key is the name of the event. The value is a reference to a
 * handler, or the name of an event of the host. A key with a state suffix, such as `click.busy`,
 * gives the value for that state.
 *
 * @example
 * const on: AppWidgetEvents = { click: 'handlers.saveCustomer' };
 */
export type AppWidgetEvents = { [event: string]: string };

/** The keys that a widget of every kind has. */
export type AppWidgetBase = {
  /** The type of the widget, such as `textinput`. */
  type: string;
  /** The name of the widget in its page or dialog. */
  uid?: string;
  /** The number of grid columns that the widget takes. */
  size?: number;
  include?: AppInclude;
  exclude?: AppExclude;
  /** The props of the widget type. A prop key can have a state suffix, such as `hint.business`. */
  props?: { [name: string]: AppPropValue };
  on?: AppWidgetEvents;
  /** The size in one state. The suffix is the name of the state. */
  [sizeInState: `size.${string}`]: number;
};

/** A widget that edits one value of the data of the form. */
export type AppInputWidget = AppWidgetBase & {
  kind: 'input';
  /** The dot path of the value in the data of the form. */
  path: string;
  label?: AppLabel;
  disabled?: AppFlag;
  readonly?: AppFlag;
  defaultValue?: JsonValue;
  validator?: AppValidator;
  [labelInState: `label.${string}`]: AppLabel;
  [disabledInState: `disabled.${string}`]: AppFlag;
  [readonlyInState: `readonly.${string}`]: AppFlag;
  [validatorInState: `validator.${string}`]: AppValidator;
};

/** A widget that the user activates, such as a button. */
export type AppActionWidget = AppWidgetBase & {
  kind: 'action';
  /**
   * In a page, `submit` validates the form and sends the submit event of the page. A dialog has
   * no submit event, so a button of a dialog names a handler in `on`.
   */
  actionType?: 'button' | 'submit';
  label?: AppLabel;
  disabled?: AppFlag;
  [labelInState: `label.${string}`]: AppLabel;
  [disabledInState: `disabled.${string}`]: AppFlag;
};

/** A widget that shows content and edits no value. */
export type AppDisplayWidget = AppWidgetBase & {
  kind: 'display';
};

/** A widget that holds other widgets. */
export type AppLayoutWidget = AppWidgetBase & {
  kind: 'layout';
  children: AppWidget[];
};

/**
 * One widget of the body of a page or dialog. It has the keys of a widget of a JSON form, except
 * `$schema`: only the root of a document has that key.
 *
 * @example
 * const name: AppWidget = { kind: 'input', type: 'textinput', path: 'name', label: 'Name' };
 */
export type AppWidget = AppInputWidget | AppActionWidget | AppDisplayWidget | AppLayoutWidget;
