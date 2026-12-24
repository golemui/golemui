import { type CompiledForm, emptyCompiledForm } from '../compile/compiled-form.js';
import { type Form, formDefDecoder } from '../form.js';
import type { FormWidget } from '../form-widget.js';
import { emptyWidgetInstanceTree, type WidgetInstanceTree } from '../instances/widget-instance.js';
import { type $Errors, type DotPath, type Uid, type ValidationStatus } from '../shared.js';

// ------------------------------
//
// Store state
//
// ------------------------------

export type State = {
  formName: string;

  /**
   * The complete form definition that the form shows.
   */
  formDef: Form<string>;

  /**
   * `formDef` in which everything that does not depend on the data is already computed, such as
   * the parsed expressions. `INITIALIZE` builds it. A definition of `REPLACE_DEFINITION` takes
   * the place of `formDef` and `compiled` when the form computes it. A form without a usable
   * definition has the empty compiled form.
   *
   * It holds functions. So a JSON copy of the state works, and `structuredClone` of the state
   * throws.
   */
  compiled: CompiledForm;

  /**
   * A definition that `REPLACE_DEFINITION` accepted and that the form does not show yet: its
   * derive fails as a whole, or the form has a health error that stops the derive.
   * `formDef`, `compiled` and `instances` stay those of the definition that the form shows. The
   * next derive that succeeds computes this definition, and it then becomes the definition of
   * the form. `undefined` when no definition waits. The form health is errored while a
   * definition waits.
   */
  pendingDefinition?: PendingDefinition;

  /** A duplicate uid prevents submission until the host supplies a usable definition. */
  definitionHasDuplicateUids?: boolean;

  /**
   * One instance for each widget that exists for the current data: the widgets outside a
   * repeater, and the widgets of each repeater row. `INITIALIZE` builds it with no row, and each
   * derive that succeeds builds it again for its data. One exception: when an input with no
   * default value has a path into an array, such as `users.0.name`, the `undefined` written there
   * can add an entry to the array. The row of that entry gets its instances in the next derive.
   *
   * Read-only. The instances without children or rows share two empty lists with every form of
   * the process, so a write into one of them changes every form.
   */
  instances: WidgetInstanceTree;

  /** Instance history after control removals, until a successful derive publishes the new rows. */
  pendingRowInstances?: WidgetInstanceTree;

  /**
   * List of states computed for the current form state.
   */
  currentStates: string[];

  /**
   * Validations statuses derived from the schema validators expressed declaratively.
   *
   * These validation statuses are produced automatically by the configured schema
   * validators (e.g. zod), and are fully managed by the validation engine and should
   * not be mutated directly.
   */
  validations: Record<DotPath, ValidationStatus>;

  /**
   * The message of what the validator of an input threw in the last validation, by the path of
   * the input. Such an input has an error with code 60 in `instances.errors` while it is visible.
   * Each validation writes this record again, so an entry stays until a validation in which the
   * validator of its path does not throw.
   */
  validatorErrors: Record<DotPath, string>;

  /**
   * Tracks controls that have been _touched_ hence can display validation errors.
   */
  touchedControls: Record<DotPath, boolean>;

  /**
   * Validation statuses injected imperatively via the public API.
   *
   * These validation statuses are not derived from the schema validators and are intended
   * for contextual validations that cannot be expressed declaratively.
   */
  injectedValidations: Record<DotPath, ValidationStatus>;

  /**
   * The paths in `injectedValidations` whose issue a widget reported itself. A row removal leaves
   * these issues at their position, and `SET_DATA` removes them when it changes the value.
   */
  widgetReportedIssuePaths: Record<DotPath, true>;

  /**
   * Calculated on each derive and on each language change. It reads `validations` and
   * `injectedValidations`, and only the paths of visible inputs count. It is also `false` while a
   * widget has an error and no computed widget, and that widget is an input or has a visible input
   * below it.
   */
  isFormValid: boolean;

  /**
   * True when a computation of the form passed a limit of all its expressions together. Then some
   * widgets have the values of an older computation, and the form sends no submit event. The key
   * stays until a later computation of the states, the conditions and the values passes no limit.
   * Only a form with the store option `limits` can have this key.
   */
  stoppedAtLimit?: true;

  /**
   * The value that the expressions of the widgets read as `$errors`: the messages of the visible
   * inputs that fail, by the path of the input. Each computation of the widgets writes it. In a
   * form with a value that is exactly one `{{ }}` and reads `$errors`, it stays the same object
   * while the messages, their keys and the order of the keys are the same, so the form does not
   * evaluate that value again. In every other form it is a new object at each computation.
   */
  expressionScopeErrors: $Errors;

  /**
   * The number of `SET_DATA` actions that the form got. The app can change a row of the data in
   * place and give the data again, and the row is then the same object. So the form uses the
   * result of a value that is exactly one `{{ }}` and reads `$item` again only while this number
   * is the same.
   */
  setDataCount: number;

  /**
   * The number of `SET_LANGUAGE` actions that the form got. A binding sends one for each language
   * notification that comes while it listens to the translator, also for the language that the
   * form has already. A function of the host can give another result after a notification, for
   * example with the texts that the app loaded. So the form uses the result of a value that is
   * exactly one `{{ }}` again only while this number is the same.
   */
  setLanguageCount: number;

  /**
   * Allows overriding a widget's `prop` properties externally via its event handler mechanism.
   * For example, this can be used to load options for a select widget asynchronously.
   */
  widgetPropOverrides: Record<Uid, Record<string, any>>;

  /**
   * The form's data tree. Input widgets address it by dot path, so a key can hold a nested
   * object or an array as well as a leaf value.
   */
  data: Record<string, any>;

  /**
   * Supplemental runtime context used for form logic, calculations, and UI state.
   * Includes external dependencies like display flags or error messages.
   * @example { errorMessage: "Invalid credentials", isAuth: true }
   */
  meta: Record<string, any>;

  /**
   * This reflects whether the form is currently functioning normally
   * or is in an errored state.
   */
  formHealth: FormHealth;

  /**
   * Indicates whether the user has interacted with the form.
   * Set to true when a validateOn-type event occurs on any form control.
   */
  touched: boolean;

  /**
   * True once a VALIDATE_ALL pass has run (typically a submit attempt).
   * Input widgets added afterwards are immediately marked as touched.
   */
  allControlsValidated: boolean;

  /**
   * The BCP 47 language tag of the current locale (e.g., 'en-US', 'es', 'fr-CA').
   */
  lang: string;
};

/** A form definition that waits for the derive that computes it, with its compiled form. */
export type PendingDefinition = {
  formDef: Form<string>;
  compiled: CompiledForm;
  /**
   * The data of the last `SET_DATA` that came while a definition waited, without the rows that a
   * repeater removed since and reported with `rowChange`. A row of a list inside an object that is
   * not a plain object stays. The host sent this data after it asked for the new definition. So
   * the derive that computes the definition does not remove a value that is still the value of
   * this data. It also keeps a plain object of this data that has no key left. `undefined` when no
   * `SET_DATA` came.
   */
  dataSetWhileWaiting?: Record<string, any>;
};

export const createInitialState = (lang: string): State => ({
  formName: '',
  formDef: formDefDecoder.parse({
    form: {
      kind: 'layout',
      type: 'grid',
      children: [],
    },
  }) as Form,
  compiled: emptyCompiledForm(),
  instances: emptyWidgetInstanceTree(),
  currentStates: [],
  validations: {},
  validatorErrors: {},
  touchedControls: {},
  injectedValidations: {},
  widgetReportedIssuePaths: {},
  isFormValid: true,
  expressionScopeErrors: {},
  setDataCount: 0,
  setLanguageCount: 0,
  widgetPropOverrides: {},
  data: {},
  meta: {},
  formHealth: { status: 'ok' },
  touched: false,
  allControlsValidated: false,
  lang,
});

// ------------------------------
//
// TYPES
//
// ------------------------------

export type MiddlewareAPI<S, A> = {
  getState: () => S;
  dispatch: (action: A) => void;
};

export type Middleware<S, A> = (
  api: MiddlewareAPI<S, A>,
) => (next: (action: A) => void) => (action: A) => void;

/**
 * Represents the current operational state of the form.
 * When in an errored state, the form is considered non-operational
 * until the error is cleared.
 */
export type FormHealth =
  | { status: 'ok' }
  | {
      status: 'errored';
      message: string;
      /**
       * error codes below 1000 are reserved for the core
       */
      code: number;
    };

/**
 * Represents a form widget whose value is derived from a computation.
 *
 * A `DerivedWidget<T>` captures the source widget definition and the most
 * recently computed, fully resolved widget. Reference identity is used for
 * change detection: a new object is created only when a property has changed.
 */
export type DerivedWidget<F extends FormWidget<string>> = {
  /** The source widget from which the derived value is computed */
  source: F;
  /** The most recently computed, fully resolved widget */
  current: F;
  /**
   * The validators of an input that all check its value, when the validators of two or more active
   * states apply. The messages are in this order. An input that has no such list is checked with
   * `current.validator`. With a list, `current.validator` is only what the widget shows.
   */
  validators?: readonly unknown[];
};
