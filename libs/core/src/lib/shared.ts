import { type ActionWidget, type FormWidget } from './form-widget.js';
import { type INJECT_VALIDATION_ISSUES, type OVERRIDE_WIDGET_PROP } from './store/actions.js';
import { type ENGINE_FIELDS } from './utils/engine-fields.js';

/**
 * The UI state name.
 * To be used with includeIn, excludeFrom and composite property names `{ "label.success": "Message sent successfully", "label.error": "An error occurred" }`
 */
export type UiState = string;

/**
 * A ReactiveExpression is an expression that is evaluated and then substituted by the produced value.
 */
export type ReactiveExpression = string;

/**
 * A pure function exposed to expressions via `$fn`.
 *
 * The function must give the same result for the same arguments. The form keeps the result of a
 * value that is exactly one `{{ }}`. It calls the function again when a value that the expression
 * reads, such as `$form` or `$meta`, is another one, after each `setData` when the expression
 * reads `$item`, after each language notification of the translator, when the translator has
 * another language, and when the widget is shown again or a new definition changes it.
 *
 * The function must not change its arguments, for example with `sort` on a list. An argument can be
 * a part of the data or of the `$errors` that the form keeps.
 *
 * @example
 * const functions = {
 *   grandTotal: (items: Array<{ price?: number }> = []) =>
 *     items.reduce((total, item) => total + (item.price ?? 0), 0),
 * };
 * // Form usage: "Grand Total: {{ $fn.grandTotal($form.lineItems) }}"
 */
export type ExpressionFunction = (...args: any[]) => unknown;

/**
 * Map of {@link ExpressionFunction} entries. The key is the name used after `$fn.`
 * in reactive expressions: `functions: { grandTotal }` is called as `$fn.grandTotal(...)`.
 */
export type ExpressionFunctions = Record<string, ExpressionFunction>;

/**
 * The path to a json object
 */
export type DotPath = string;

/**
 * The components uid identifier
 */
export type Uid = string;

/**
 * Represents a generic validation status.
 * Either `null` (there are no validation issues) or an array of issues.
 */
export type ValidationStatus = null | string[];

/**
 * The messages of the visible inputs that are not valid, as the expressions read them in `$errors`.
 * The key is the whole path of the input, with the index of each row. An input with no message has
 * no key, so a read of it gives `undefined`.
 *
 * @example
 * // `$errors.email` and `$errors['users.0.name']` read the messages of one input.
 * {
 *   email: ['Invalid format'],
 *   users: ['At least 2 rows'],
 *   'users.0.name': ['Required'],
 * }
 */
export type $Errors = Record<DotPath, string[]>;

/**
 * Defines when widget validation should run.
 * - `'eager'` validates on `'change'`, `'blur'` and `'submit'`.
 * - When using 'submit', validation triggers when the submit button is clicked or Enter is pressed. When that happens, all widgets are also _touched_ first.
 * ```ts
 * {
 *   type: 'button',
 *   kind: 'action',
 *   actionType: 'submit',
 *   label: 'Create User'
 * }
 * ```
 */
export type ValidateOn = 'eager' | 'change' | 'blur' | 'submit' | ('change' | 'blur' | 'submit')[];

/**
 * The validator that an input widget reads from its `templateData`. It names only the rule that
 * each input shows. The other rules depend on the validators of the widget set, so a widget that
 * reads one of them gives the type of its validator to its hook or adapter.
 *
 * It is not the type of `validator` in a form definition, which accepts each value that the
 * validators of the widget set accept.
 *
 * @example
 * type CodeValidator = { required?: boolean; exactLength?: number };
 * const { templateData } = useInputWidget<string, CodeProps, CodeValidator>(widget);
 * const length = templateData.validator?.exactLength;
 */
export type Validator = {
  /** Whether the field must have a value. */
  required?: boolean;
};

/**
 * Represents a form event payload.
 */
export type EventName = string;

/**
 * Actions that can be called back from the event handler callback
 */
export type EventHandlerCallback = OVERRIDE_WIDGET_PROP | INJECT_VALIDATION_ISSUES;

export type FormEvent<T = any> = {
  /** The name of the form widget that dispatched the event. */
  name: EventName;
  /** The form's data at the moment the event was dispatched. */
  data: Record<string, T>;
  /** The detail provided by the widget at the moment the event was dispatched. */
  detail?: any;
  /** The widget that sent the event. */
  widget: FormEventWidget;
  /** The repeater row of the widget that sent the event. Undefined outside a repeater. */
  row?: FormEventRow;
  /** Actions that the client can execute to interact with the forms engine from the application scope */
  callback: (action: EventHandlerCallback) => void;
};

/**
 * The repeater row of the widget that sent a form event.
 * @example
 * // The menu of dev 1 in team 2 of a nested repeater
 * { index: 1, indexes: [2, 1], path: 'teams.2.devs.1' }
 */
export type FormEventRow = {
  /** Zero-based position of the row in its repeater, the same value as `$index`. */
  index: number;
  /** The position in every enclosing repeater, outermost first. The last one is `index`. */
  indexes: number[];
  /** Data path of the row. */
  path: DotPath;
};

/**
 * The widget that sent a form event. Inside a repeater, `uid` and `path` are the ones of the row.
 * @example
 * // The name input of the second row of a `users` repeater
 * { uid: 'user-name[1]', type: 'textinput', path: 'users.1.name' }
 */
export type FormEventWidget = {
  /** The uid the form gave the widget. */
  uid: Uid;
  /** The widget type, e.g. `textinput` or `button`. */
  type: string;
  /** The data path of an input. Undefined for the other widget kinds. */
  path?: DotPath;
};

export type FormSubmitEvent<T = any> = Omit<FormEvent<T>, 'name' | 'detail' | 'widget' | 'row'>;

/**
 * The DOM event names dispatched by `<gui-core-form>`, and therefore the names the Lit
 * and vanilla-JS surfaces listen for.
 */
export const formEventNames = {
  submit: 'formSubmit',
  health: 'formHealth',
  event: 'formEvent',
  widgetErrors: 'widgetErrors',
} as const;

/**
 * The props type of a custom widget of one kind: any props, except a prop with the name of a field
 * that the engine writes into the `templateData` of that kind. An input cannot have a prop `value`,
 * `errors`, `touched` or `rows`, a layout a prop `children`, and an action a prop `invalid`. A
 * display gets no such field, so its props can use any name.
 *
 * The hooks and the adapters of the bindings use it on their `ExtraProps`, so a props type with
 * such a name does not compile.
 *
 * @example
 * type RatingProps = { maxRating: number }; // accepted on an input
 * type TableProps = { rows: number }; // refused on an input, accepted on a display
 */
export type WidgetExtraProps<Kind extends FormWidget['kind']> = Record<string, any> & {
  [Name in (typeof ENGINE_FIELDS)[Kind][number]]?: never;
};

/**
 * The `templateData` of an input widget.
 *
 * @typeParam T - The type of the value of the widget.
 * @typeParam V - The type of the validator that the widget reads.
 */
export type ControlTemplateData<T, V = Validator> = {
  lang?: string;
  deps?: Record<string, unknown>;
  label?: string;
  value?: T;
  /**
   * A size relative to the container and sibling components
   * @example
   * // This component will measure twice than sibling components with size: 1
   * size: 2
   */
  size?: number;
  /**
   * validation errors
   */
  errors?: string[];
  validator?: V;
  disabled?: boolean;
  readonly?: boolean;
  touched?: boolean;
  /**
   * A repeater's rows: one row layout node per entry of its array value, with the row indexes
   * already applied to every uid and path. Only set for repeater inputs.
   */
  rows?: FormWidget<string>[];
};

/**
 * Layout adapter templateData
 */
export type LayoutTemplateData = {
  lang?: string;
  deps?: Record<string, unknown>;
  /**
   * A size relative to the container and sibling components
   * @example
   * // This component will measure twice than sibling components with size: 1
   * size: 2
   */
  size?: number;
  children: FormWidget<string>[];
};

/**
 * Display widget adapter templateData
 */
export type DisplayWidgetTemplateData = {
  lang?: string;
  deps?: Record<string, unknown>;
  /**
   * A size relative to the container and sibling components
   * @example
   * // This component will measure twice than sibling components with size: 1
   * size: 2
   */
  size?: number;
};

/**
 * Action widget adapter templateData
 */
export type ActionWidgetTemplateData = {
  actionType?: ActionWidget['actionType'];
  lang?: string;
  deps?: Record<string, unknown>;
  label?: string;
  disabled?: boolean;
  /**
   * True when the form has been touched and is currently invalid.
   * Used by submit buttons to show an error visual state.
   */
  invalid?: boolean;
  /**
   * A size relative to the container and sibling components
   * @example
   * // This component will measure twice than sibling components with size: 1
   * size: 2
   */
  size?: number;
};
