import { type CompiledForm, emptyCompiledForm } from '../compile/compiled-form';
import { type Form, formDefDecoder } from '../form';
import type { FormWidget } from '../form-widget';
import {
  emptyWidgetInstanceTree,
  type WidgetFlags,
  type WidgetInstanceTree,
} from '../instances/widget-instance';
import { type DotPath, type Uid, type ValidationStatus } from '../shared';

// ------------------------------
//
// Store state
//
// ------------------------------

export type State = {
  formName: string;

  /**
   * The complete form definition.
   */
  formDef: Form<string>;

  /**
   * `formDef` in which everything that does not depend on the data is already computed, such as
   * the parsed expressions. `INITIALIZE` builds it. A form without a usable definition has the
   * empty compiled form.
   *
   * It holds functions. So a JSON copy of the state works, and `structuredClone` of the state
   * throws.
   */
  compiled: CompiledForm;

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

  /**
   * Flattened representation of `formDef` as a map from UID to widget definition.
   * Enables more efficient lookup and processing in downstream operations.
   */
  flatForm: Record<Uid, FormWidget<string>>;

  /**
   * `flatForm` plus one entry per repeater row widget, keyed by concrete uid.
   * Row entries carry the row indexes in `uid` and (for inputs) `path`, and include the row layout node
   * and nested repeater containers. `when` expressions are not rewritten.
   * Written from `instances` when a derive changes them.
   * Read by the derive passes, the view model, `dropRemovedWidgetEntries`, `overrideWidgetProp`
   * and `pruneHiddenData`.
   *
   * @example { 'quantity-number[0]': { uid: 'quantity-number[0]', path: 'lineItems.0.quantity', ... } }
   */
  resolvedSources: Record<Uid, FormWidget<string>>;

  /**
   * List of states computed for the current form state.
   */
  currentStates: string[];

  /**
   * The resolved widget for every visible widget in `resolvedSources`, recomputed from the data on
   * every derive. Independent of which components are mounted. Hidden widgets have no entry.
   */
  calculatedWidgets: Record<Uid, DerivedWidget<FormWidget<string>>>;

  /**
   * Validations statuses derived from the schema validators expressed declaratively.
   *
   * These validation statuses are produced automatically by the configured schema
   * validators (e.g. zod), and are fully managed by the validation engine and should
   * not be mutated directly.
   */
  validations: Record<DotPath, ValidationStatus>;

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
   * these issues at their position.
   */
  widgetReportedIssuePaths: Record<DotPath, true>;

  /**
   * Calculated on each derive and on each injected issue. It reads `validations` and
   * `injectedValidations`, and only the paths of visible inputs count.
   */
  isFormValid: boolean;

  /**
   * The hidden, readonly and disabled flags for every widget in `resolvedSources`, recomputed on
   * every derive. A hidden layout propagates its flag to its descendants.
   * Written from `instances`, where each instance has its flags.
   */
  widgetFlags: Record<Uid, WidgetFlags>;

  /**
   * Maps every widget produced by a repeater item (by its concrete uid) to the repeater item that owns it.
   * Read by `pruneHiddenData`. The `$item` and `$index` of a row come from the instances.
   * For nested repeaters the entry points to the innermost enclosing item.
   * Written from `instances` together with `resolvedSources`.
   *
   * @example { 'quantity-number[0]': { itemPath: 'lineItems.0', index: 0 } }
   * @example Nested repeater, keyed by the innermost item: { 'dev-name[2][0]': { itemPath: 'teams.2.devs.0', index: 0 } }
   */
  repeaterItemScopes: Record<Uid, RepeaterItemScope>;

  /**
   * Maps every widget produced by a repeater item (by its concrete uid) to the rows that own it,
   * outermost first. Read by `getFormEventRow` and `moveRowState`.
   * Written from `instances` together with `resolvedSources`.
   *
   * @example Nested repeater: { 'dev-name[2][0]': [
   *   { declaredItemPath: 'teams.items', itemPath: 'teams.2', index: 2 },
   *   { declaredItemPath: 'teams.items.devs.items', itemPath: 'teams.2.devs.0', index: 0 },
   * ] }
   */
  repeaterRows: Record<Uid, RepeaterRow[]>;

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
  flatForm: {},
  resolvedSources: {},
  currentStates: [],
  calculatedWidgets: {},
  validations: {},
  touchedControls: {},
  injectedValidations: {},
  widgetReportedIssuePaths: {},
  isFormValid: true,
  widgetFlags: {},
  repeaterItemScopes: {},
  repeaterRows: {},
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
 * Identifies the repeater item that owns a widget rendered inside a repeater `props.template`.
 */
export type RepeaterItemScope = {
  /** Data path of the owning item, e.g. `lineItems.0` */
  itemPath: DotPath;
  /** Zero-based position of the owning item in the repeater array */
  index: number;
};

/**
 * One repeater row, as template paths write it and as the data holds it.
 * Both paths have the same number of segments.
 */
export type RepeaterRow = {
  /** The row path with its `items` token, as template paths write it, e.g. `teams.items.devs.items`. */
  declaredItemPath: DotPath;
  /** The same row with every index filled in, e.g. `teams.2.devs.1`. */
  itemPath: DotPath;
  /** Zero-based position of the row in its repeater array. */
  index: number;
};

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
};
