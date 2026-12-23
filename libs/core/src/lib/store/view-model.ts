import { distinctUntilChanged, map, type Observable } from 'rxjs';
import { type FormWidget, isLayoutWidget } from '../form-widget.js';
import { instancesByUid } from '../instances/instances-by-uid.js';
import { NO_WIDGET_ERRORS, type WidgetError } from '../instances/widget-error.js';
import {
  innermostRowIndex,
  type WidgetInstance,
  type WidgetInstanceTree,
} from '../instances/widget-instance.js';
import { type DotPath, type Uid, type ValidationStatus } from '../shared.js';
import { get } from '../utils/object.js';
import { type State } from './model.js';

/**
 * One render-ready snapshot of everything a widget component needs from the store, so a binding
 * can serve a widget from a single subscription (or a single snapshot read) instead of one
 * subscription per store slice.
 *
 * Hidden widgets are reported as they are: `widget` is `undefined` and `hidden` is `true`. This
 * differs from the calculated-widget lookup, which holds no entry for a hidden widget and
 * therefore leaves subscribers holding the last visible value.
 */
export type WidgetViewModel<T = unknown> = {
  uid: Uid;

  /**
   * The fully calculated widget (`calculated.current` of the widget instance of the uid),
   * `undefined` while the widget is hidden or absent from the current derive. Also `undefined`
   * for a widget with an error that was never computed without one.
   */
  widget: FormWidget<string> | undefined;

  /**
   * The error of the widget: a condition, a value or the validator of the widget threw.
   * `undefined` for a widget without an error. It is the same object while its values are the
   * same. While its `hasGoodUpdate` is false, `widget` is `undefined`, and a binding shows a
   * fallback in the place of the widget.
   */
  widgetError: WidgetError | undefined;

  /**
   * A layout widget's visible children, with repeater row indexes already applied to each child's
   * `uid` and `path`. Empty for non-layout widgets and while hidden. Bindings can hand these nodes
   * straight to their widget renderer without applying the indexes themselves.
   */
  children: FormWidget<string>[];

  /**
   * For a repeater input, one fully indexed row layout node per row of its array value, ready to
   * render. Empty for non-repeater widgets and while hidden. Row order matches the data array, so
   * a row's position in this list is also its index in the value. The one exception is an errored
   * derive, where a row the failed derive never resolved is left out until the form recovers.
   */
  rows: FormWidget<string>[];

  /** The BCP 47 language tag of the current locale. */
  lang: string;

  /** The form data at the widget's path, `undefined` for widgets without a path. */
  value: T | undefined;

  /**
   * Schema and injected validation messages merged into one list. Empty until the form has been
   * touched, so nothing shows before the user interacts.
   */
  errors: string[];

  /** Whether this control has been touched and may display its errors. */
  touched: boolean;

  /**
   * True when the form has been touched and is currently invalid. This is what action widgets
   * (submit buttons) render as their `invalid` state.
   */
  formInvalid: boolean;

  /** The widget's `hidden` flag for the current derive. */
  hidden: boolean;
};

/**
 * Reads one widget's view model out of a state snapshot. Pure and uncached: every call builds
 * fresh objects. Use {@link createWidgetViewModelReader} when reference stability across calls
 * matters (change detection, `distinctUntilChanged`, React's `useSyncExternalStore`).
 *
 * @param state - A store state snapshot (`store.getState()`).
 * @param uid - The widget's uid, including repeater row indexes when the widget lives inside a
 *   repeater row (e.g. `firstName[0]`).
 * @returns The widget's view model.
 * @example
 * const vm = widgetViewModel<string>(store.getState(), 'firstName');
 * vm.value; // the data at the widget's path
 * vm.errors; // [] until the form is touched
 */
export function widgetViewModel<T = unknown>(state: State, uid: Uid): WidgetViewModel<T> {
  const instance = instancesByUid(state.instances).get(uid);
  return buildViewModel(uid, collectSlices(state, instance), undefined) as WidgetViewModel<T>;
}

/**
 * Creates a memoizing reader over {@link widgetViewModel}: for a given uid it returns the exact
 * same object until one of that widget's state slices changes, and reuses the `children` / `rows`
 * / `errors` arrays while their own inputs are unchanged. Create one reader per store and keep it
 * for the store's lifetime.
 *
 * @returns A reader function over a state snapshot and a uid.
 * @example
 * const readViewModel = createWidgetViewModelReader();
 * const a = readViewModel(store.getState(), 'firstName');
 * // ... an unrelated widget changes ...
 * const b = readViewModel(store.getState(), 'firstName');
 * a === b; // true
 */
export function createWidgetViewModelReader(): <T = unknown>(
  state: State,
  uid: Uid,
) => WidgetViewModel<T> {
  const cacheByUid = new Map<Uid, CacheEntry>();
  // The map of the last tree that the reader read, so it asks for the map of a tree one time.
  let lastTree: WidgetInstanceTree | undefined;
  let lastInstances: ReadonlyMap<Uid, WidgetInstance> = new Map();

  return <T = unknown>(state: State, uid: Uid): WidgetViewModel<T> => {
    if (lastTree !== state.instances) {
      lastTree = state.instances;
      lastInstances = instancesByUid(state.instances);
    }
    const slices = collectSlices(state, lastInstances.get(uid));
    const cached = cacheByUid.get(uid);

    if (cached && sameSlices(cached.slices, slices)) {
      return cached.viewModel as WidgetViewModel<T>;
    }
    if (cached && listsTheSameRows(cached, slices)) {
      // The new row instances are kept, so the next read takes the first return.
      cacheByUid.set(uid, { slices, viewModel: cached.viewModel });
      return cached.viewModel as WidgetViewModel<T>;
    }

    const viewModel = buildViewModel(uid, slices, cached);
    cacheByUid.set(uid, { slices, viewModel });
    return viewModel as WidgetViewModel<T>;
  };
}

/**
 * RxJS operator form of {@link widgetViewModel} for subscribe-based bindings: maps the store's
 * `state$` to the widget's view model and emits only when the view model actually changed.
 *
 * @param uid - The widget's uid, row indexes included when it lives inside a repeater row.
 * @returns An operator from a state stream to a view model stream.
 * @example
 * store.state$.pipe(widgetViewModel$('firstName')).subscribe((vm) => { ... });
 */
export const widgetViewModel$ =
  <T = unknown>(uid: Uid) =>
  (state$: Observable<State>): Observable<WidgetViewModel<T>> => {
    const readViewModel = createWidgetViewModelReader();
    return state$.pipe(
      map((state) => readViewModel<T>(state, uid)),
      // The reader returns the same object while nothing changed, so reference equality is enough.
      distinctUntilChanged(),
    );
  };

// -----------------------------------------------------------------------------
//
// Internals
//
// -----------------------------------------------------------------------------

type CacheEntry = {
  slices: Slices;
  viewModel: WidgetViewModel;
};

/**
 * The state slices a widget's view model is built from, in a fixed order so two collections can be
 * compared position by position with `Object.is`. The instance of the widget is no slice: it is a
 * new object whenever a widget below it changed, and that must not give its layout a new view
 * model.
 */
type Slices = [
  widget: FormWidget<string> | undefined,
  lang: string,
  value: unknown,
  validation: State['validations'][DotPath] | undefined,
  injectedValidation: State['injectedValidations'][DotPath] | undefined,
  touched: boolean,
  formInvalid: boolean,
  hidden: boolean,
  rowInstances: readonly WidgetInstance[] | undefined,
  widgetError: WidgetError | undefined,
];

const NO_CHILDREN: FormWidget<string>[] = [];
const NO_ROWS: FormWidget<string>[] = [];
const NO_ERRORS: string[] = [];

/** @param instance - The instance of the widget. `undefined` for a uid that the tree has not. */
function collectSlices(state: State, instance: WidgetInstance | undefined): Slices {
  const path = instance?.path;
  const { errors } = state.instances;
  return [
    // Not `calculated`: it is also a new object when only a validator that no widget shows changed.
    instance?.calculated?.current,
    state.lang,
    path === undefined ? undefined : get(state.data, path),
    path !== undefined && state.touched ? statusOf(state.validations, path) : null,
    path !== undefined && state.touched ? statusOf(state.injectedValidations, path) : null,
    path !== undefined && state.touchedControls[path] === true,
    state.touched && !state.isFormValid,
    instance?.flags?.hidden === true,
    instance?.rows,
    // Most forms have no error, and then no widget reads the errors.
    instance === undefined || errors === NO_WIDGET_ERRORS ? undefined : errors[instance.uid],
  ];
}

/**
 * @returns The status of the path, or `undefined` when it has none. Only an own key counts, because
 *   a path such as `toString` reads a function that every object has.
 */
function statusOf(
  statuses: Readonly<Record<DotPath, ValidationStatus>>,
  path: DotPath,
): ValidationStatus | undefined {
  return Object.prototype.hasOwnProperty.call(statuses, path) ? statuses[path] : undefined;
}

function sameSlices(previous: Slices, next: Slices): boolean {
  return previous.every((slice, index) => Object.is(slice, next[index]));
}

/** The position of `rowInstances` in {@link Slices}. */
const ROW_INSTANCES_SLICE = 8;

/**
 * A change inside a row gives a repeater a new list of row instances. When that is the only new
 * slice and the list gives the row widgets of the cached view model, the binding keeps its object.
 */
function listsTheSameRows(cached: CacheEntry, slices: Slices): boolean {
  const onlyRowInstancesChanged = cached.slices.every(
    (slice, index) => index === ROW_INSTANCES_SLICE || Object.is(slice, slices[index]),
  );
  if (!onlyRowInstancesChanged) {
    return false;
  }
  const [widget, , value, , , , , , rowInstances] = slices;
  const rows = cached.viewModel.rows;
  return rowsInValue(widget, value, rowInstances, rows) === rows;
}

function buildViewModel(uid: Uid, slices: Slices, cached: CacheEntry | undefined): WidgetViewModel {
  const [
    widget,
    lang,
    value,
    validation,
    injectedValidation,
    touched,
    formInvalid,
    hidden,
    rowInstances,
    widgetError,
  ] = slices;

  const widgetChanged = cached === undefined || !Object.is(cached.slices[0], widget);
  const valueChanged = cached === undefined || !Object.is(cached.slices[2], value);
  const rowInstancesChanged = cached === undefined || !Object.is(cached.slices[8], rowInstances);
  const validationChanged =
    cached === undefined ||
    !Object.is(cached.slices[3], validation) ||
    !Object.is(cached.slices[4], injectedValidation);

  return {
    uid,
    widget,
    widgetError,
    // The same computed widget gives the same list, so this needs no cache.
    children: childrenOf(widget),
    rows:
      widgetChanged || valueChanged || rowInstancesChanged
        ? rowsInValue(widget, value, rowInstances, cached?.viewModel.rows)
        : (cached as CacheEntry).viewModel.rows,
    lang,
    value,
    errors: validationChanged
      ? mergedErrors(validation, injectedValidation)
      : (cached as CacheEntry).viewModel.errors,
    touched,
    formInvalid,
    hidden,
  };
}

/**
 * The calculated `children` of a layout hold the widgets of its visible child instances. In a
 * repeater row they have the row indexes in their `uid` and their `path` already.
 */
function childrenOf(current: FormWidget<string> | undefined): FormWidget<string>[] {
  return current !== undefined && isLayoutWidget(current) ? current.children : NO_CHILDREN;
}

/**
 * The row layouts of a repeater whose index its array value has, in the order of the array.
 *
 * An errored derive publishes the new `data` with the instances of the last derive that
 * succeeded. An entry of the array that has no row yet gets no row layout until the form
 * recovers. A row of the tree whose index the array no longer has is left out.
 *
 * @param previousRows - The rows of the view model before. They are kept when they hold the same
 *   widgets, so that the list of rows of a binding is the same object.
 */
function rowsInValue(
  current: FormWidget<string> | undefined,
  value: unknown,
  rowInstances: readonly WidgetInstance[] | undefined,
  previousRows: FormWidget<string>[] | undefined,
): FormWidget<string>[] {
  if (current === undefined || !Array.isArray(value) || rowInstances === undefined) {
    return NO_ROWS;
  }
  const rows = rowInstances
    .filter((row) => innermostRowIndex(row) in value)
    .map((row) => row.source);
  return previousRows !== undefined && hasSameWidgets(previousRows, rows) ? previousRows : rows;
}

function hasSameWidgets(first: FormWidget<string>[], second: FormWidget<string>[]): boolean {
  return (
    first.length === second.length && second.every((widget, position) => widget === first[position])
  );
}

function mergedErrors(
  validation: State['validations'][DotPath] | undefined,
  injectedValidation: State['injectedValidations'][DotPath] | undefined,
): string[] {
  const total = (validation?.length ?? 0) + (injectedValidation?.length ?? 0);
  if (total === 0) {
    return NO_ERRORS;
  }
  return [...(validation ?? []), ...(injectedValidation ?? [])];
}
