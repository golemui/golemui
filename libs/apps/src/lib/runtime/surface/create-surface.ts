import { filter } from 'rxjs';
import {
  errorCodes,
  devToolsMiddleware,
  FormContext,
  type FormEventRow,
  type FormHealth,
  type Middleware,
  type State,
  type ValidatorFn,
  type Action,
  widgetViewModel,
} from '@golemui/core';
import { copyOnWriteSet, get, instancesByUid } from '@golemui/core/internals';
import { quoteText } from '../../decode/describe-value.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import type { AppRuntimeIssue, AppWidgetError } from '../app-runtime-issue.js';
import type { AppHealth } from '../app-runtime-view.js';
import type { CheckedAppOptions, CheckedPageOptions } from '../checked-runtime-options.js';
import { type CompiledSurface, LOCK_ROOT } from '../compile/compile-surface.js';
import {
  inputShapeAt,
  makesTooManyWidgets,
  rowPathsOf,
  type ValueShape,
  valueShapeAt,
} from '../compile/surface-shape.js';
import type { ChangeComputedProp } from '../images/image-props.js';
import { createRefusedImages } from '../images/refused-images.js';
import { LOAD_AGAIN_DELAY, MOST_WIDGETS } from '../runtime-limits.js';
import {
  hasSecretAt,
  secretPlacesOf,
  withoutSecrets,
  writesRedactedText,
} from '../secrets/secret-places.js';
import { hasSameRows, idsOf, isSameValue, rowFinder, rowsOf } from './compare-values.js';
import { type EnteredTimes, removeRowTimes, removeTimesAt } from './entered-times.js';
import { createRowFollower, isAtOrAbove } from './followed-rows.js';
import { keptValuesOf, shapeToKeep, withKeptValues, withoutSecretValues } from './kept-values.js';
import {
  joinedShapeOf,
  secretValuesOfNewShape,
  withoutLostInputs,
  withoutRemovedSecrets,
  withRecordAtLostInputs,
  withTimesOfNewShape,
} from './replaced-data.js';
import { isSameComponent, isSameWidget, keepsPropOfStep } from './replaced-widgets.js';
import { isSecretInput } from './secret-inputs.js';
import { sentValuesOf } from './sent-values.js';
import { displaysOnScreen, hasMessageOnScreen } from './shown-widgets.js';
import type { OpenForm, SentPaths, WrittenValues } from './surface.js';
import {
  type ErrorContext,
  type IssuePlace,
  issuesOfErrors,
  pointerOfPlace,
  widgetErrorsOf,
  wordsForPlace,
} from './surface-errors.js';
import { enteringValue, forEachVisibleInput, leavingData, leavingValue } from './surface-values.js';
import {
  type FilledData,
  hasPath,
  typedValuesOf,
  withoutTypedValues,
  withSavedValues,
  withTypedValues,
} from './typed-values.js';
import { isInGoneRow, isInRepeaterOf, uidsByName } from './widget-rows.js';

type FormData = State['data'];

/** One value that a request sent. */
type SentValue = {
  readonly path: string;
  readonly value: unknown;
  /** The data of the form in which the path names the row. */
  readonly from: JsonObject;
  /** The form at the moment of this data. */
  readonly version: FormVersion;
};

/** Gives the index of a removed row. The form ignores a removal with an index that no list has. */
function removedIndexOf(rowChange: { readonly index: number } | undefined): number | undefined {
  const index = rowChange?.index;
  return Number.isInteger(index) && Number(index) >= 0 ? index : undefined;
}

/** What a page or dialog needs to open. */
export type SurfaceSetup = {
  readonly key: string;
  readonly id: string;
  readonly kind: 'page' | 'dialog';
  /** The start of each DOM id of the form. */
  readonly formName: string;
  readonly place: IssuePlace;
  readonly compiled: CompiledSurface;
  readonly options: CheckedAppOptions | CheckedPageOptions;
  /**
   * The names with no `$` that the expressions read beside the ones of a form. `meta` is always
   * there and cannot be one of them.
   */
  readonly scopeRoots: readonly string[];
  /** The values of these names. */
  readonly values: State['meta'];
  /** The first values of the inputs. With none, the first `fill` gives them. */
  readonly data?: JsonObject;
  /**
   * The result of `typedText()` of an earlier visit. The form of a draft gets it after the first
   * `fill`. Another form does not use it.
   */
  readonly typedText?: JsonObject;
  /**
   * Changes each computed prop of a widget. The key is required, because a page with no such
   * function does not check its images.
   */
  readonly changeProp: ChangeComputedProp | undefined;
  report(issue: AppRuntimeIssue): void;
  /** Tells the runtime that something in the form changed. */
  onChange(): void;
  /** Counts work that is not finished. The function that it returns ends the count. */
  busy(): () => void;
};

const HEALTHY: AppHealth = { status: 'ok' };
const TOO_MANY_ROWS: AppHealth = {
  status: 'errored',
  message: 'The data has too many rows for this page.',
  code: tooManyRowsHealthCode,
};
/**
 * The smallest code of a host. Each code that core does not own stops the computations of a form.
 */
const HOST_CODE = 1000;

function healthAction(formHealth: FormHealth): Action {
  return { type: 'SET_FORM_HEALTH', payload: { formHealth } };
}
const END_PAUSE = healthAction({ status: 'ok' });
/** Between this action and `END_PAUSE` the form computes nothing. */
const PAUSE = healthAction({
  status: 'errored',
  message: 'The form waits for the end of a change.',
  code: HOST_CODE,
});

/** The runtime opens no page with a rule and no validator, so a form never calls this function. */
const NO_VALIDATOR: ValidatorFn<unknown> = () => {
  throw new Error('The option "validator" is missing.');
};

function healthOf({ formHealth }: State): AppHealth {
  return formHealth.status === 'ok' ? HEALTHY : { ...formHealth };
}

function isSameHealth(first: AppHealth, second: AppHealth): boolean {
  return (
    first.status === second.status && first.message === second.message && first.code === second.code
  );
}

type FormError = Extract<FormHealth, { status: 'errored' }>;

function isLoadFailed(health: FormHealth): health is FormError {
  return health.status === 'errored' && health.code === errorCodes.widgetCouldNotBeLoaded;
}

/** With the error in the store, the form computes nothing. */
function errorAction({ message = '', code = HOST_CODE }: AppHealth): Action {
  return healthAction({ status: 'errored', message, code });
}

/** An open page keeps no more versions, so its memory does not grow with each batch. */
const MOST_KEPT_VERSIONS = 100;

/** What one definition of an open form says about its values. */
type FormVersion = {
  readonly shape: ValueShape;
  readonly secretValues: ReadonlySet<ValueShape>;
  /** The version after the next new definition. */
  next?: FormVersion;
  /** The record of the form when the next new definition came. */
  recordAtEnd?: JsonObject;
};

function versionsFrom(first: FormVersion): FormVersion[] {
  const versions: FormVersion[] = [];
  for (let version: FormVersion | undefined = first; version; version = version.next) {
    versions.push(version);
  }
  return versions;
}

/**
 * How to save what `sentData()` gave. A row can have another index in the start values. A later
 * visit of the page gets the same object, so all forms share this map.
 */
const partsOfSentData = new WeakMap<
  JsonObject,
  {
    readonly outsideOfRows: JsonObject;
    readonly inRows: readonly SentValue[];
    /** The values outside of rows that steps wrote after the click. */
    readonly written: readonly SentValue[];
    /** The form at the moment of the click. */
    readonly sentVersion: FormVersion;
  }
>();

/**
 * Opens a page or dialog: it creates the form store and computes the form one time.
 *
 * @param setup - What the page or dialog needs.
 * @returns The open form. Call `close()` when the page or dialog is gone.
 */
export function createSurface(setup: SurfaceSetup): OpenForm {
  const { key, id, kind, options, place, report, changeProp } = setup;
  let { compiled } = setup;
  let { shape } = compiled;
  const errorContext = (): ErrorContext => ({
    place,
    pointer: pointerOfPlace(place),
    pointers: compiled.pointers,
  });
  let times: EnteredTimes = new Map();
  const followedRows = createRowFollower(shape);
  /** The number of changes that the user made, and not the code of the app. */
  let userChanges = 0;
  /** The moment in which `data()` gave these values, and the form of this moment. */
  const momentsOfData = new WeakMap<
    JsonObject,
    { moment: number; version: FormVersion; userChanges: number }
  >();
  /** The values that the unsaved changes are compared with. */
  let startData: FormData = {};
  /** The record that the form got or saved, as the server has it, also the values with no input. */
  let record: JsonObject = {};
  /** The text of an earlier visit, until the form has the data of its source. */
  let keptText = compiled.hasLock ? setup.typedText : undefined;
  let isFilled = false;
  let hasTooManyRows = false;
  /** `true` when the data was right, and a new definition makes too many widgets of it. */
  let hasTooLargeDefinition = false;
  /** The form computes nothing before it has data that it can show. */
  let isPaused = false;
  /** The component gets no state of the time between two actions of one change. */
  let isSilent = false;
  let hostError: AppHealth | null = null;
  /** The health of the form before the error of the host. */
  let healthBeforeHostError: FormHealth = { status: 'ok' };
  let isClosed = false;
  let values = setup.values;
  /** The messages of the failed loads since the last load. Each one names a widget type. */
  let failedLoads = new Set<string>();
  /** The failed loads that the form did one more time. */
  const loadedAgain = new Set<string>();
  /** Ends the wait for the second load of the code of the widgets. */
  let endLoadWait: (() => void) | undefined;
  /** How often the source of the draft had no data any more. */
  let clears = 0;
  let currentHealth = HEALTHY;
  let errors: readonly AppWidgetError[] = [];
  let errorsOfCore: State['instances']['errors'] | undefined;
  let activeIssues: ReadonlyMap<string, AppRuntimeIssue> = new Map();
  const refusedImages = createRefusedImages(options.validation.imageOrigins);
  const loadedWidgets = new Set<string>();
  /** The props that a step changed in each row, for the rows that come later. */
  const propsOfEachRow = new Map<string, Map<string, JsonValue>>();
  let widgetsWithProps: State['instances']['root'];
  /** The values of the inputs that a step made secret. They stay secret after the row is gone. */
  let secretValues = new Set<ValueShape>();
  let version: FormVersion = { shape: shape.data, secretValues };
  /** For a request of an earlier visit. A request of this visit has the version of its click. */
  let oldestVersion = version;
  let keptVersions = 1;
  const secretPlaces = () => secretPlacesOf(shape.data, secretValues);
  let validatedState: State | undefined;
  let isChanging = false;
  let hasChanged = false;

  const followActions: Middleware<State, Action> = (api) => (next) => (action) => {
    const change = action.type === 'SET_WIDGET_DATA' ? action.payload : undefined;
    const removedIndex = removedIndexOf(change?.rowChange);
    if (change !== undefined && removedIndex !== undefined) {
      removeRowTimes(times, change.path, removedIndex);
      followedRows.removeRow(change.path, removedIndex);
    }
    const newHealth = action.type === 'SET_FORM_HEALTH' ? action.payload.formHealth : undefined;
    if (newHealth !== undefined && isLoadFailed(newHealth)) {
      failedLoads.add(newHealth.message);
    }
    const before = api.getState();
    next(action);
    const after = api.getState();
    if (action.type === 'VALIDATE_ALL') {
      validatedState = after;
    }
    if (change !== undefined && removedIndex === undefined) {
      followedRows.write(before.data, after.data, [change.path]);
    }
    if (after === before) {
      return;
    }
    if (after.instances.root !== before.instances.root) {
      forgetRemovedWidgets(after);
    }
    // Not in a listener of the store: an action that starts there gives its state to the later
    // listeners before the state of this action, and a component would keep the older one.
    if (isChanging) {
      hasChanged = true;
    } else {
      userChanges += change === undefined ? 0 : 1;
      setup.onChange();
    }
  };

  const context = new FormContext<never>();
  context.initialize(
    {},
    [followActions, ...(options.devTools ? [devToolsMiddleware(setup.formName)] : [])],
    options.validator ?? NO_VALIDATOR,
    options.validateOn,
    {},
    options.localization,
    {},
    options.functions,
    'strict',
    [...setup.scopeRoots, ...(compiled.hasLock ? [LOCK_ROOT] : [])],
    {
      missingReadsGiveUndefined: true,
      limits: options.limits,
      injectedIssuesDoNotBlock: true,
      writesNoValues: !options.devTools,
      ...(changeProp && {
        changeProp: (type, name, value, uid) =>
          changeProp(type, name, value, uid, refusedImages.note),
      }),
    },
  );
  const { store } = context;
  const { dispatch, getState } = store;

  const metaNow = (): State['meta'] =>
    compiled.hasLock ? { ...values, [LOCK_ROOT]: { isFilled } } : values;

  /** Tells the runtime about several actions one time, after the last one. */
  function asOneChange<Result>(work: () => Result): Result {
    if (isChanging) {
      return work();
    }
    isChanging = true;
    hasChanged = false;
    try {
      return work();
    } finally {
      isChanging = false;
      if (hasChanged) {
        setup.onChange();
      }
    }
  }

  /** Does several actions, and the form computes its widgets one time, after the last one. */
  function dispatchAll(actions: readonly Action[]): void {
    asOneChange(() => {
      const isStopped = isPaused || hostError !== null || isLoadFailed(getState().formHealth);
      if (actions.length < 2 || isStopped) {
        actions.forEach((action) => dispatch(action));
        return;
      }
      isSilent = true;
      try {
        [PAUSE, ...actions].forEach((action) => dispatch(action));
      } finally {
        // The code of the browser extension for `devTools` can throw in an action.
        isSilent = false;
        dispatch(END_PAUSE);
      }
    });
  }

  /** A new row can get the uid of a removed one, and its event `load` is the first one again. */
  function forgetRemovedWidgets({ instances }: State): void {
    if (loadedWidgets.size === 0) {
      return;
    }
    const widgets = instancesByUid(instances);
    for (const uid of loadedWidgets) {
      if (!widgets.has(uid)) {
        loadedWidgets.delete(uid);
      }
    }
  }

  function reportNotFound(what: string, name: string): void {
    report({
      code: 'INPUT_NOT_FOUND',
      severity: 'warning',
      message: `${what} ${quoteText(name)}${wordsForPlace(place)}.`,
      ...place,
    });
  }

  function reportTooManyWidgets(): void {
    report({
      code: 'VALUE_TOO_LARGE',
      severity: 'error',
      message:
        `The data makes more than ${MOST_WIDGETS} widgets${wordsForPlace(place)}. A repeater makes ` +
        'its widgets for each row. Load fewer rows.',
      ...place,
    });
  }

  function endPause(): void {
    if (!isPaused) {
      return;
    }
    isPaused = false;
    isSilent = false;
    healthBeforeHostError = { status: 'ok' };
    dispatch(hostError === null ? END_PAUSE : errorAction(hostError));
  }

  const refusedPaths = () => Object.keys(getState().widgetReportedIssuePaths);

  /**
   * Writes incoming data into the form, and the changes of the user into this data.
   *
   * @returns The paths of the changes. `undefined` when the data makes too many widgets. Then
   * nothing is written.
   */
  function writeData(
    incoming: FilledData,
    current: FilledData,
    start: FormData,
    emptiedPaths?: readonly string[],
    valueShape = shape.data,
  ): readonly string[] | undefined {
    const typed = typedValuesOf({
      shape: valueShape,
      current: current.data,
      start,
      incoming: incoming.data,
      refusedPaths: refusedPaths(),
      emptiedPaths,
    });
    const filled = withTypedValues(typed, incoming, current.times);
    if (makesTooManyWidgets(shape, filled.data, MOST_WIDGETS)) {
      return undefined;
    }
    times = filled.times;
    const { data: dataBefore } = getState();
    dispatch({ type: 'SET_DATA', payload: { data: filled.data } });
    followedRows.write(dataBefore, getState().data);
    endPause();
    // The form wrote each `defaultValue`, and a default is no change of the user.
    startData = withoutTypedValues(getState().data, typed, incoming.data);
    return typed.map(({ target }) => target);
  }

  function enteringData(incoming: JsonObject): FilledData {
    const enteredTimes: EnteredTimes = new Map();
    const entered = enteringValue(incoming, shape.data, '', enteredTimes) as FormData;
    return { data: entered, times: enteredTimes };
  }

  function fill(incoming: JsonObject): boolean {
    const isFirst = !isFilled;
    const before = getState();
    const current = { data: before.data, times };
    const entered = enteringData(incoming);
    if (writeData(entered, current, startData) === undefined) {
      hasTooManyRows ||= isFirst;
      reportTooManyWidgets();
      hasChanged = true;
      return false;
    }
    isFilled = true;
    record = incoming;
    hasTooManyRows = false;
    hasTooLargeDefinition = false;
    if (isFirst && compiled.hasLock) {
      dispatch({ type: 'SET_META', payload: { meta: metaNow() } });
    }
    writeKeptText();
    checkNewValues(before);
    hasChanged = true;
    return true;
  }

  const typedTextNow = () => keptValuesOf(getState(), shape, startData, times, secretValues);

  /** Before the first data, a repeater has no row for the text of one of its inputs. */
  function writeKeptText(): void {
    if (keptText === undefined) {
      return;
    }
    const newerText = typedTextNow();
    const olderText = Object.fromEntries(
      Object.entries(keptText).filter(([path]) => !Object.hasOwn(newerText, path)),
    );
    const filled = { data: getState().data, times };
    const kept = withKeptValues(olderText, filled, startData, shape);
    const { current, start, emptiedPaths, unknownPaths } = kept;
    // The text has no secret value, also in a row with no secret input. The new data has them.
    const keptShape = shapeToKeep(shape.data, secretValues);
    const incoming = { data: startData, times };
    const changedPaths = writeData(incoming, current, start, emptiedPaths, keptShape);
    if (changedPaths === undefined) {
      // The text stays for later data with fewer rows.
      reportTooManyWidgets();
      return;
    }
    keptText = undefined;
    for (const path of unknownPaths) {
      reportNotFound(
        'A text of an earlier visit was not written, because no input has the path',
        path,
      );
    }
    validateInputs(new Set(changedPaths));
  }

  /** An input that got another value or another record still has the messages of before. */
  function checkNewValues(before: State): void {
    const { data: newData, injectedValidations } = getState();
    const isInSameRow = sameRowsOf(newData, before.data);
    const changed = new Set<string>();
    forEachVisibleInput(getState(), ({ path }) => {
      const valueShape = inputShapeAt(shape, path, newData);
      const hasMessage = (injectedValidations[path] ?? null) !== null;
      if (
        !isSameValue(get(before.data, path), get(newData, path), valueShape) ||
        (hasMessage && !isInSameRow(path))
      ) {
        changed.add(path);
      }
    });
    removeMessages(changed);
    if (changed.size > 0) {
      validateAgain();
    }
  }

  /** Validates the complete form after new values, when the user was in one of its inputs. */
  function validateAgain(): void {
    const { touchedControls } = getState();
    let touched: { path: string; uid: string } | undefined;
    forEachVisibleInput(getState(), ({ path, uid }) => {
      touched ??= touchedControls[path] ? { path, uid } : undefined;
    });
    if (touched !== undefined) {
      const reason = isValidatedOn('change') ? 'change' : 'blur';
      dispatch({ type: 'ATTEMPT_VALIDATION', payload: { reason, ...touched } });
    }
  }

  function isValidatedOn(moment: 'change' | 'blur'): boolean {
    const { validateOn } = options;
    return validateOn === 'eager' || [validateOn].flat().includes(moment);
  }

  /** Computes the form one time for its first data and its first values, also after `clear`. */
  function open(data: JsonObject | undefined): void {
    followedRows.forgetAll();
    startData = {};
    record = {};
    times = new Map();
    hasTooLargeDefinition = false;
    isFilled = data !== undefined;
    isSilent = true;
    try {
      dispatch({
        type: 'INITIALIZE',
        payload: { formDef: compiled.formDef, formName: setup.formName },
      });
      isPaused = getState().formHealth.status === 'ok';
      if (isPaused) {
        dispatch(PAUSE);
      }
      dispatch({ type: 'SET_META', payload: { meta: metaNow() } });
      const isTooLarge = data !== undefined && makesTooManyWidgets(shape, data, MOST_WIDGETS);
      const firstData = data === undefined || isTooLarge ? {} : data;
      const noData = { data: {}, times: new Map() };
      const entered = enteringData(firstData);
      record = firstData;
      // The rows of a `defaultValue` can be too many too. Then the form stays paused.
      const isWritten = writeData(entered, noData, {}) !== undefined;
      hasTooManyRows = isTooLarge || !isWritten;
    } finally {
      isSilent = false;
    }
    if (hasTooManyRows) {
      reportTooManyWidgets();
    }
    if (isPaused) {
      dispatch(errorAction(hostError ?? TOO_MANY_ROWS));
    }
  }

  /** Removes what the runtime remembers for the widgets that a new definition changes. */
  function forgetChangedWidgets(before: CompiledSurface): void {
    for (const [name, widget] of before.widgets) {
      const newWidget = compiled.widgets.get(name);
      if (isSameWidget(widget, newWidget)) {
        continue;
      }
      if (newWidget === undefined || !isSameComponent(widget, newWidget)) {
        // The component of the new widget sends its own event `load`.
        for (const uid of loadedWidgets) {
          if (uid === name || uid.startsWith(`${name}[`)) {
            loadedWidgets.delete(uid);
          }
        }
      }
      // A fault that the change did not correct is a new one for the author of the change.
      activeIssues = new Map([...activeIssues].filter(([, { uid }]) => uid !== name));
      for (const prop of propsOfEachRow.get(name)?.keys() ?? []) {
        if (!keepsPropOfStep(widget, newWidget, prop)) {
          propsOfEachRow.get(name)?.delete(prop);
        }
      }
    }
  }

  /**
   * Computes the data for a new definition: the record, and the changes of the user in each input
   * that both definitions have.
   */
  function dataForNewShape(shapes: { before: ValueShape; after: ValueShape }) {
    const withoutSecrets = (data: FormData) => withoutRemovedSecrets(data, shapes, secretValues);
    const newRecord = withoutSecrets(record) as JsonObject;
    const incoming = enteringData(newRecord);
    const inNewShape = (old: FilledData) => {
      const newTimes: EnteredTimes = new Map(old.times);
      const data = withTimesOfNewShape(withoutSecrets(old.data), shapes, old.times, newTimes);
      return withRecordAtLostInputs({ data, times: newTimes }, incoming, shapes);
    };
    const current = inNewShape({ data: getState().data, times });
    const emptyPaths = refusedPaths().filter(
      (path) => get(current.data, path) === undefined && inputShapeAt(shape, path, current.data),
    );
    // With a key, a new `defaultValue` does not replace half a date, which only the component has.
    const currentData = emptyPaths.reduce<FormData>(
      (data, path) => copyOnWriteSet(data, path, undefined),
      current.data,
    );
    // The start values are only compared, so they need no text of the server for their times.
    const { data: start } = inNewShape({ data: startData, times: new Map() });
    const typed = typedValuesOf({
      shape: shape.data,
      current: currentData,
      start,
      incoming: incoming.data,
      refusedPaths: refusedPaths(),
    });
    const filled = withTypedValues(typed, incoming, current.times, { areComplete: true });
    return { newRecord, incoming, currentData, typed, filled };
  }

  function replaceDefinition(next: CompiledSurface, newValues: State['meta']): boolean {
    const before = compiled;
    compiled = next;
    shape = next.shape;
    values = newValues;
    followedRows.replaceShape(shape);
    forgetChangedWidgets(before);
    // The widgets can stand at other places of the document now.
    errorsOfCore = undefined;
    const shapes = { before: before.shape.data, after: shape.data };
    const { newRecord, incoming, currentData, typed, filled } = dataForNewShape(shapes);
    if (keptText !== undefined) {
      // The text waits for its data, and an input for it can have become secret in this time.
      const text = withoutSecretValues(keptText, before.shape, secretValues);
      keptText = Object.keys(text).length === 0 ? undefined : text;
    }
    // A value that the user typed into a secret input stays secret.
    secretValues = secretValuesOfNewShape(shapes, secretValues);
    version.recordAtEnd = record;
    version.next = { shape: shape.data, secretValues };
    version = version.next;
    if (keptVersions < MOST_KEPT_VERSIONS) {
      keptVersions += 1;
    } else {
      oldestVersion = oldestVersion.next ?? version;
    }
    if (hasTooManyRows && !hasTooLargeDefinition) {
      // The form never had its first data, so nothing of the user is lost.
      open(compiled.hasLock ? undefined : setup.data);
      return true;
    }
    // Before the actions, because a subscriber of the store can throw in one of them.
    record = newRecord;
    startData = withoutTypedValues(filled.data, typed, incoming.data);
    times = filled.times;
    followedRows.write(currentData, filled.data, undefined, before.shape);
    const isTooLarge = makesTooManyWidgets(shape, filled.data, MOST_WIDGETS);
    if (isTooLarge) {
      isPaused = true;
      dispatch(errorAction(hostError ?? TOO_MANY_ROWS));
      reportTooManyWidgets();
    }
    hasChanged ||= isTooLarge !== hasTooManyRows;
    hasTooManyRows = isTooLarge;
    hasTooLargeDefinition = isTooLarge;
    // The data comes after the definition, because the form keeps the values that come later.
    dispatchAll([
      { type: 'SET_META', payload: { meta: metaNow() } },
      { type: 'REPLACE_DEFINITION', payload: { formDef: compiled.formDef } },
      { type: 'SET_DATA', payload: { data: filled.data } },
    ]);
    if (!isTooLarge) {
      endPause();
    }
    // The form wrote each new `defaultValue`.
    startData = withoutTypedValues(getState().data, typed, incoming.data);
    if (endLoadWait === undefined && isLoadFailed(ownHealth())) {
      // The new definition can be the one with no widget that fails.
      loadAgain();
    }
    return false;
  }

  const ownHealth = () => (hostError === null ? getState().formHealth : healthBeforeHostError);

  function isEditable(uid: string): boolean {
    const { widget } = widgetViewModel(getState(), uid) as {
      widget?: { disabled?: unknown; readonly?: unknown };
    };
    return widget !== undefined && widget.disabled !== true && widget.readonly !== true;
  }

  /** Removes the messages of a server. The one of the input itself stays until the input ends it. */
  function removeMessages(paths: ReadonlySet<string>, isAlsoBelow = false): void {
    const { injectedValidations, widgetReportedIssuePaths } = getState();
    const isBelow = (path: string) =>
      path.split('.').some((_, index, parts) => paths.has(parts.slice(0, index).join('.')));
    const isNamed = (path: string) => paths.has(path) || (isAlsoBelow && isBelow(path));
    dispatchAll(
      Object.keys(injectedValidations)
        .filter(
          (path) =>
            injectedValidations[path] !== null &&
            !Object.hasOwn(widgetReportedIssuePaths, path) &&
            isNamed(path),
        )
        .map((path) => messageAction(path, null)),
    );
  }

  function setData(newValues: { readonly [path: string]: JsonValue }): void {
    // A list before a value of one of its rows, so the order of the keys does not count.
    const paths = Object.keys(newValues).sort(
      (first, second) => first.split('.').length - second.split('.').length,
    );
    const written = new Set<string>();
    const newTimes: EnteredTimes = new Map(times);
    let { data: newData } = getState();
    for (const path of paths) {
      if (inputShapeAt(shape, path, newData) === undefined) {
        reportNotFound('A value was not written, because no input has the path', path);
        continue;
      }
      removeTimesAt(newTimes, path);
      const valueShape = inputShapeAt(shape, path, newData);
      const value = enteringValue(newValues[path], valueShape, path, newTimes);
      newData = copyOnWriteSet(newData, path, value);
      written.add(path);
    }
    if (written.size === 0) {
      return;
    }
    if (makesTooManyWidgets(shape, newData, MOST_WIDGETS)) {
      reportTooManyWidgets();
      return;
    }
    times = newTimes;
    const { data: dataBefore } = getState();
    dispatch({ type: 'SET_DATA', payload: { data: newData } });
    followedRows.write(dataBefore, getState().data, written);
    removeMessages(written, true);
    validateInputs(written);
  }

  /** Validates the visible inputs of these paths, as after a change of the user. */
  function validateInputs(paths: ReadonlySet<string>): void {
    if (!isValidatedOn('change')) {
      validateAgain();
      return;
    }
    const uids = new Map<string, string>();
    forEachVisibleInput(getState(), ({ path, uid }) => {
      if (paths.has(path)) {
        uids.set(path, uid);
      }
    });
    const inputs = [...uids].map(([path, uid]) => ({ path, uid }));
    const last = inputs.pop();
    if (last === undefined) {
      return;
    }
    const { data: newData, touchedControls } = getState();
    const unmarked = inputs.filter(
      ({ path }) =>
        touchedControls[path] !== true && inputShapeAt(shape, path, newData)?.hasRule === true,
    );
    dispatchAll([
      // `ATTEMPT_VALIDATION` runs each validator of the form. A message that goes away again only
      // marks the input, and the last action then validates all of them.
      ...unmarked.flatMap(({ path }) => [messageAction(path, ['']), messageAction(path, null)]),
      { type: 'ATTEMPT_VALIDATION', payload: { reason: 'change', ...last } },
    ]);
  }

  function setErrors(
    messages: { readonly [path: string]: string | readonly string[] | null },
    sent: JsonObject,
    written: WrittenValues = {},
  ): () => boolean {
    const current = data();
    const uids = new Map<string, string[]>();
    forEachVisibleInput(getState(), ({ path, uid }) => {
      uids.set(path, [...(uids.get(path) ?? []), uid]);
    });
    const actions: Action[] = [];
    const pathsWithMessage: string[] = [];
    const writes = Object.entries(written).reverse();
    const sameRows = new Map<JsonObject, (path: string) => boolean>();
    const isInSentRow = (path: string, sentData: JsonObject) => {
      const isSameRow =
        sameRows.get(sentData) ??
        sameRowsOf(current, sentData, momentsOfData.get(sentData)?.moment);
      sameRows.set(sentData, isSameRow);
      return isSameRow(path);
    };
    for (const [path, message] of Object.entries(messages)) {
      const texts = [message ?? []].flat().filter((text) => text !== '');
      if (texts.length === 0) {
        if ((getState().injectedValidations[path] ?? null) !== null) {
          actions.push(messageAction(path, null));
        }
        continue;
      }
      const sentData = writes.find(([written]) => isAtOrAbove(written, path))?.[1] ?? sent;
      const reason = reasonForNoMessage(path, uids.get(path), {
        value: get(current, path),
        sentValue: get(sentData, path),
        isInSentRow: isInSentRow(path, sentData),
      });
      if (reason === undefined) {
        actions.push(messageAction(path, texts));
        if (texts.some((text) => text.trim() !== '')) {
          pathsWithMessage.push(path);
        }
      } else {
        reportNotFound(`A message is not shown, because ${reason} the path`, path);
      }
    }
    dispatchAll(actions);
    const { injectedValidations } = getState();
    return () => {
      const newMessages = new Set(pathsWithMessage.map((path) => injectedValidations[path]));
      return (
        health().status === 'ok' && hasMessageOnScreen(getState(), newMessages, options.catalog)
      );
    };
  }

  function reasonForNoMessage(
    path: string,
    uids: readonly string[] | undefined,
    change: { value: unknown; sentValue: unknown; isInSentRow: boolean },
  ): string | undefined {
    if (uids === undefined) {
      return 'the user sees no input with';
    }
    if (!uids.some(isEditable)) {
      return 'the user cannot change the input with';
    }
    const valueShape = inputShapeAt(shape, path, getState().data);
    const isUnchanged =
      change.isInSentRow &&
      isSameValue(change.value, change.sentValue, valueShape) &&
      // The input itself has a message for a text that is not in the data, such as half a date.
      !Object.hasOwn(getState().widgetReportedIssuePaths, path);
    return isUnchanged ? undefined : 'the user already changed the input with';
  }

  /**
   * After a removal, a row can have the index of another row of the older data. The function
   * compares each list one time, because a server can give a message for each row.
   *
   * @param moment - When the form had the older data. Without it, only the values are compared.
   * @returns A function that says if a path is in the same row of both data.
   */
  function sameRowsOf(
    current: FormData,
    older: FormData,
    moment?: number,
  ): (path: string) => boolean {
    const lists = new Map<string, (index: number) => boolean>();
    const compareList = (listPath: string) => {
      const row = inputShapeAt(shape, listPath, getState().data)?.row;
      if (row === undefined) {
        // During an error the form still has the widgets of a row that is gone.
        return () => false;
      }
      const rows = rowsOf(get(current, listPath));
      const olderRows = rowsOf(get(older, listPath));
      if (moment !== undefined) {
        const hasMoved = followedRows.hasMoved(listPath, moment);
        const ids = idsOf(rows, row);
        const olderIds = idsOf(olderRows, row);
        return (index: number) =>
          index < olderRows.length &&
          (!hasMoved || (ids[index] !== undefined && ids[index] === olderIds[index]));
      }
      if (hasSameRows(rows, olderRows, row)) {
        return () => true;
      }
      const indexOf = rowFinder(olderRows, rows, row);
      return (index: number) => indexOf(index) === index;
    };
    return (path) =>
      rowPathsOf(shape, path).every((rowPath) => {
        const listPath = rowPath.slice(0, rowPath.lastIndexOf('.'));
        const isSameRow = lists.get(listPath) ?? compareList(listPath);
        lists.set(listPath, isSameRow);
        return isSameRow(Number(rowPath.slice(listPath.length + 1)));
      });
  }

  function versionOf(sentData: JsonObject): FormVersion {
    return momentsOfData.get(sentData)?.version ?? version;
  }

  function data(): JsonObject {
    const leaving = leavingData(getState(), context.getData(), shape, times);
    momentsOfData.set(leaving, { moment: followedRows.moment(), version, userChanges });
    return leaving;
  }

  function setProp(name: string, prop: string, value: JsonValue, row?: FormEventRow): boolean {
    if (!compiled.pointers.has(name)) {
      reportNotFound('A prop was not changed, because no widget has the name', name);
      return true;
    }
    if (row !== undefined && isInGoneRow(shape, name, row)) {
      return false;
    }
    const input = shape.widgets.get(name)?.value;
    if (input !== undefined && isSecretInput({ [prop]: value })) {
      secretValues.add(input);
    }
    const uids = uidsByName(getState(), shape, row).get(name) ?? [];
    if (row === undefined || !isInRepeaterOf(shape, name, row)) {
      const props = propsOfEachRow.get(name) ?? new Map<string, JsonValue>();
      propsOfEachRow.set(name, props.set(prop, value));
    }
    dispatchAll(uids.map((uid) => propAction(uid, prop, value)));
    return true;
  }

  /** Gives the changed props of each row to the rows that are new. */
  function setPropsOfNewRows(): void {
    const state = getState();
    if (state.instances.root === widgetsWithProps) {
      return;
    }
    const actions: Action[] = [];
    const uids = propsOfEachRow.size === 0 ? undefined : uidsByName(state, shape);
    for (const [name, props] of propsOfEachRow) {
      for (const uid of uids?.get(name) ?? []) {
        const known = state.widgetPropOverrides[uid] ?? {};
        for (const [prop, value] of props) {
          if (!Object.hasOwn(known, prop)) {
            actions.push(propAction(uid, prop, value));
          }
        }
      }
    }
    dispatchAll(actions);
    widgetsWithProps = getState().instances.root;
  }

  function health(): AppHealth {
    const isWaitingForLoad = endLoadWait !== undefined && isLoadFailed(getState().formHealth);
    const formHealth = isWaitingForLoad ? HEALTHY : healthOf(getState());
    const next = hostError ?? (hasTooManyRows ? TOO_MANY_ROWS : formHealth);
    if (!isSameHealth(currentHealth, next)) {
      currentHealth = next;
    }
    return currentHealth;
  }

  function widgetErrors(): readonly AppWidgetError[] {
    const state = getState();
    if (state.instances.errors !== errorsOfCore) {
      errorsOfCore = state.instances.errors;
      const next = widgetErrorsOf(state, errorContext());
      errors = JSON.stringify(errors) === JSON.stringify(next) ? errors : next;
    }
    return errors;
  }

  /**
   * The load can work the next time, for example after a lost connection. The widgets of one page fail
   * together, so the second load starts after a short time, when all of them have failed. A widget
   * type that fails two times shows the error.
   */
  function followFailedLoads(): void {
    if (failedLoads.size === 0) {
      return;
    }
    const { formHealth } = getState();
    if (hostError !== null && isLoadFailed(formHealth)) {
      // The failed load took the place of the error of the host.
      healthBeforeHostError = formHealth;
      dispatch(errorAction(hostError));
    }
    if ([...failedLoads].some((message) => loadedAgain.has(message))) {
      failedLoads = new Set();
      endLoadWait?.();
    } else if (endLoadWait === undefined) {
      const endWork = setup.busy();
      const timer = setTimeout(() => {
        endLoadWait?.();
        asOneChange(loadAgain);
      }, LOAD_AGAIN_DELAY);
      endLoadWait = () => {
        endLoadWait = undefined;
        clearTimeout(timer);
        endWork();
      };
    }
  }

  /** Each widget whose load failed starts another one when the health changes to `ok`. */
  function loadAgain(): void {
    if (loadedAgain.size === 0) {
      // The page gets a new key now, so the text that an input refused is gone.
      dispatchAll(
        refusedPaths().map((path) => ({
          type: 'INJECT_VALIDATION_ISSUES',
          payload: { path, issues: null, reportedByWidget: true },
        })),
      );
    }
    failedLoads.forEach((message) => loadedAgain.add(message));
    failedLoads = new Set();
    // Also during an error of the host, because the widgets start the load only at the health `ok`.
    dispatch(isPaused ? errorAction(TOO_MANY_ROWS) : END_PAUSE);
    if (hostError !== null) {
      healthBeforeHostError = { status: 'ok' };
      dispatch(errorAction(hostError));
    }
  }

  function settle(): void {
    if (isClosed) {
      return;
    }
    followFailedLoads();
    setPropsOfNewRows();
    const state = getState();
    const issues = new Map([
      ...issuesOfErrors(widgetErrors(), state.stoppedAtLimit === true, errorContext()),
      ...refusedImages.issues(state, errorContext()),
    ]);
    for (const [issueKey, issue] of issues) {
      if (!activeIssues.has(issueKey)) {
        report(issue);
      }
    }
    activeIssues = new Map([...hiddenIssues(), ...issues]);
  }

  /**
   * A widget has one error at a time, so a second fault can hide the first one. The first one is not
   * new when the second one ends.
   */
  function hiddenIssues(): [string, AppRuntimeIssue][] {
    const failingWidgets = new Set(widgetErrors().map(({ uid }) => uid));
    return [...activeIssues].filter(
      ([, { code, uid }]) =>
        code !== 'COMPUTATION_TOO_LARGE' &&
        // The record of the refused images knows also the ones of a widget with an error.
        code !== 'ORIGIN_NOT_ALLOWED' &&
        uid !== undefined &&
        failingWidgets.has(uid),
    );
  }

  /** A form that waits for its first data would send `null` for each value of the record. */
  function canSubmit(): boolean {
    const state = getState();
    return (
      !isClosed &&
      isFilled &&
      state.isFormValid &&
      state.stoppedAtLimit !== true &&
      state.formHealth.status === 'ok' &&
      health().status === 'ok'
    );
  }

  /** The error stands in the store too, so the form computes nothing until the host ends it. */
  function setHostError(error: AppHealth | null): void {
    if (hostError === null) {
      if (error === null) {
        return;
      }
      healthBeforeHostError = getState().formHealth;
    }
    hostError = error;
    if (error !== null) {
      dispatch(errorAction(error));
      return;
    }
    dispatch(isPaused ? errorAction(TOO_MANY_ROWS) : healthAction(healthBeforeHostError));
    if (healthBeforeHostError.status !== 'ok') {
      // The data can be right now, and the form checks its own errors only when it computes.
      dispatch({ type: 'SET_META', payload: { meta: metaNow() } });
    }
  }

  function typedNow() {
    const state = getState();
    return typedValuesOf({
      shape: shape.data,
      current: state.data,
      start: startData,
      incoming: startData,
      refusedPaths: refusedPaths(),
    });
  }

  function hasUnsavedChanges(): boolean {
    if (keptText !== undefined) {
      return true;
    }
    const paths = new Set(typedNow().map(({ path }) => path));
    let hasVisibleChange = false;
    forEachVisibleInput(getState(), ({ path }) => {
      hasVisibleChange ||= paths.has(path);
    });
    return hasVisibleChange;
  }

  /**
   * Lists the versions from a click to now. The click can be one of an earlier visit of the page.
   */
  function versionsSince(sentVersion: FormVersion) {
    const versions = versionsFrom(sentVersion);
    const isEarlierVisit = !versions.includes(version);
    return [
      ...versions.map((each) => ({ ...each, isNewVisit: false })),
      ...(isEarlierVisit ? versionsFrom(oldestVersion) : []).map((each) => ({
        ...each,
        isNewVisit: each === oldestVersion,
      })),
    ];
  }

  /** Gives the part of some sent data that each new definition since the click left in the form. */
  function inVersionOfNow(sent: JsonObject, sentVersion: FormVersion): JsonObject {
    const versions = versionsSince(sentVersion);
    return versions.slice(1).reduce<JsonObject>((data, { shape: after, isNewVisit }, index) => {
      const { shape: before, secretValues: secrets, recordAtEnd = {} } = versions[index];
      // A later visit never gets the secret text of an earlier one.
      const secretShapes = { before, after: isNewVisit ? undefined : after };
      const withoutSecrets = withoutRemovedSecrets(data, secretShapes, secrets) as JsonObject;
      const recordOfForm = isNewVisit ? record : recordAtEnd;
      return withoutLostInputs(withoutSecrets, { before, after }, recordOfForm);
    }, sent);
  }

  function markSaved(sent: JsonObject): void {
    const { outsideOfRows, inRows, written, sentVersion } = partsOfSentData.get(sent) ?? {
      outsideOfRows: sent,
      inRows: [],
      written: [],
      sentVersion: versionOf(sent),
    };
    // An input that came and went since the click has no place in the first or the last definition.
    const sentShape = versionsSince(sentVersion)
      .map((each) => each.shape)
      .reduce(joinedShapeOf);
    const dataOfNow = new Map<JsonObject, JsonObject>();
    /** Gives `undefined` when the input of the value is gone. */
    const valueOfNow = ({ path, value, from, version: ownVersion }: SentValue) => {
      const values = dataOfNow.get(from) ?? inVersionOfNow(from, ownVersion);
      dataOfNow.set(from, values);
      return values === from ? value : get(values, path);
    };
    const saved = written.reduce(
      (rest, each) => {
        const value = valueOfNow(each);
        return value === undefined ? rest : (copyOnWriteSet(rest, each.path, value) as JsonObject);
      },
      inVersionOfNow(outsideOfRows, sentVersion),
    );
    markDataSaved(saved, sentShape);
    const sentInRows = new Map<string, unknown>();
    const finders = new Map<JsonObject, ReturnType<typeof startPathFinder>>();
    for (const each of inRows) {
      const { path, from } = each;
      const value = valueOfNow(each);
      const startPathOf = finders.get(from) ?? startPathFinder(from);
      finders.set(from, startPathOf);
      const startPath = startPathOf(path);
      if (value === undefined || startPath === undefined) {
        // Its input is gone, or nothing says which row it is.
        continue;
      }
      const valueShape = valueShapeAt(shape, startPath, startData);
      const recordWithRow = recordWithRowsOf(startPath);
      const entered = enteringValue(value as JsonValue, valueShape, startPath, new Map());
      const newStart = withSavedValues(get(startData, startPath), entered, entered, valueShape);
      startData = copyOnWriteSet(startData, startPath, newStart);
      const savedRecord = withSavedValues(get(recordWithRow, startPath), value, value, valueShape);
      record = copyOnWriteSet(recordWithRow, startPath, savedRecord) as JsonObject;
      sentInRows.set(startPath, value);
    }
    if (sentInRows.size > 0) {
      markWrittenWaysSaved(sentInRows);
    }
  }

  /** The record as the server gave it does not have the rows of a `defaultValue`. */
  function recordWithRowsOf(path: string): JsonObject {
    return rowPathsOf(shape, path).reduce((newRecord, rowPath) => {
      const listPath = rowPath.slice(0, rowPath.lastIndexOf('.'));
      if (Array.isArray(get(newRecord, listPath))) {
        return newRecord;
      }
      const listShape = inputShapeAt(shape, listPath, startData);
      const rows = leavingValue(get(startData, listPath), listShape, listPath, {
        times: new Map(),
      });
      return copyOnWriteSet(newRecord, listPath, rows) as JsonObject;
    }, record);
  }

  /** Does for the values in rows what the end of `markDataSaved()` does for the other ones. */
  function markWrittenWaysSaved(sentInRows: ReadonlyMap<string, unknown>): void {
    const current = data();
    // `typedNow()` names a value in a row only when the start values have this row at the same
    // index. For a list with other rows it gives the complete list.
    for (const { path, value, shape: valueShape } of typedNow()) {
      const keys = path.split('.');
      const length = keys.findIndex((_, index) =>
        sentInRows.has(keys.slice(0, index + 1).join('.')),
      );
      if (length === -1) {
        continue;
      }
      const sent = { value: sentInRows.get(keys.slice(0, length + 1).join('.')) };
      const sentValue = get(sent, ['value', ...keys.slice(length + 1)].join('.'));
      if (isSameValue(get(current, path), sentValue, valueShape)) {
        startData = copyOnWriteSet(startData, path, value);
      }
    }
  }

  function markDataSaved(saved: JsonObject, sentShape: ValueShape): void {
    const { data: dataNow } = getState();
    startData = withSavedValues(
      startData,
      enteringData(saved).data,
      dataNow,
      sentShape,
    ) as FormData;
    // Only what was sent, so not the default value of a hidden input.
    record = withSavedValues(record, saved, dataNow, sentShape) as JsonObject;
    const current = data();
    // The form can write a value in another way than the data that enters, such as an hour that does
    // not exist. An input that still has the sent value has no change.
    for (const { path, value, shape: valueShape } of typedNow()) {
      if (hasPath(saved, path) && isSameValue(get(current, path), get(saved, path), valueShape)) {
        startData = copyOnWriteSet(startData, path, value);
      }
    }
  }

  /**
   * Finds the values of some data in the start values.
   *
   * @returns A function from the path of a value to its path in the start values. `undefined` means
   * that nothing says which row it is there, and then the value counts as not saved.
   */
  function startPathFinder(from: FormData): (path: string) => string | undefined {
    const lists = new Map<string, (index: number) => number | undefined>();
    const compareList = (listPath: string, startListPath: string) => {
      const row = inputShapeAt(shape, startListPath, startData)?.row;
      if (row === undefined) {
        return () => undefined;
      }
      const rows = rowsOf(get(from, listPath));
      const startRows = rowsOf(get(startData, startListPath));
      const ids = idsOf(rows, row);
      const startIndexes = new Map(idsOf(startRows, row).map((id, index) => [id, index]));
      const isSameList = hasSameRows(rows, startRows, row);
      return (index: number) =>
        ids[index] !== undefined
          ? startIndexes.get(ids[index])
          : isSameList && index < startRows.length
            ? index
            : undefined;
    };
    return (path) => {
      const keys = path.split('.');
      const startKeys = [...keys];
      for (const rowPath of rowPathsOf(shape, path)) {
        const position = rowPath.split('.').length - 1;
        const listPath = keys.slice(0, position).join('.');
        const startIndexOf =
          lists.get(listPath) ?? compareList(listPath, startKeys.slice(0, position).join('.'));
        lists.set(listPath, startIndexOf);
        const startIndex = startIndexOf(Number(keys[position]));
        if (startIndex === undefined) {
          return undefined;
        }
        startKeys[position] = String(startIndex);
      }
      return startKeys.join('.');
    };
  }

  function sentData(before: JsonObject, paths: SentPaths, written: WrittenValues): JsonObject {
    const current = data();
    const sentVersion = versionOf(before);
    const outsideOfRows = sentValuesOf(before, paths, sentVersion.shape);
    let sent = outsideOfRows;
    const inRows: SentValue[] = [];
    const writtenValues: SentValue[] = [];
    const add = (path: string, value: unknown, from: JsonObject) => {
      sent = copyOnWriteSet(sent, path, value) as JsonObject;
      const list = rowPathsOf(shape, path).length > 0 ? inRows : writtenValues;
      list.push({ path, value, from, version: versionOf(from) });
    };
    for (const path of paths.values) {
      // `sentValuesOf()` has each row of a list that the request sent with all its rows.
      if (rowPathsOf(shape, path).length > 0 && !hasPath(sent, path)) {
        add(path, get(before, path), before);
      }
    }
    for (const [path, dataAfter] of Object.entries(written)) {
      const value = get(dataAfter, path);
      const valueShape = inputShapeAt(shape, path, getState().data);
      if (hasPath(current, path) && isSameValue(get(current, path), value, valueShape)) {
        add(path, value, current);
      }
    }
    partsOfSentData.set(sent, { outsideOfRows, inRows, written: writtenValues, sentVersion });
    return sent;
  }

  asOneChange(() => open(setup.data));

  const recordKey = () => (clears === 0 ? key : `${key}:${clears}`);

  return {
    key,
    id,
    kind,
    recordKey,
    rows: followedRows,
    store: { ...store, state$: store.state$.pipe(filter(() => !isSilent)) },
    data,
    redacted(values) {
      const places = secretPlaces();
      return places === undefined ? values : (withoutSecrets(values, places) as JsonObject);
    },
    hasSecretAt: (path) => hasSecretAt(secretPlaces(), path),
    writesRedactedText: (path, value) => writesRedactedText(secretPlaces(), value, path),
    fill: (incoming) => asOneChange(() => fill(incoming)),
    typedText: () => ({
      ...withoutSecretValues(keptText ?? {}, shape, secretValues),
      ...typedTextNow(),
    }),
    typedPaths: () => [...Object.keys(keptText ?? {}), ...typedNow().map(({ path }) => path)],
    hasUnsavedChanges,
    isTypedAfter: (earlier) =>
      userChanges > (momentsOfData.get(earlier)?.userChanges ?? userChanges),
    markSaved: (sent) => asOneChange(() => markSaved(sent)),
    sentData,
    widgetErrors,
    setData: (newValues) => asOneChange(() => setData(newValues)),
    setErrors,
    setProp,
    validate({ opensPart = false } = {}) {
      const isValidated = getState() === validatedState;
      // The user can have closed the part with the wrong input since the last validation. Before the
      // record is there, each required input is empty.
      if (opensPart && isFilled && !(isValidated && getState().isFormValid)) {
        // This validates the form and opens the part. Nobody listens to the submit event of it.
        context.emitSubmitEvent();
      } else if (!isValidated) {
        // The component validated the form already for its own submit.
        dispatch({ type: 'VALIDATE_ALL' });
      }
      return canSubmit();
    },
    viewKey: () => (loadedAgain.size === 0 ? recordKey() : `${recordKey()}:again`),
    health,
    settle: () => asOneChange(settle),
    clear() {
      keptText = undefined;
      clears += 1;
      // The component draws the form again now, and this loads the code of the widgets too.
      failedLoads = new Set();
      endLoadWait?.();
      asOneChange(() => open(undefined));
    },
    eventOf: (text) => compiled.events.get(text),
    isFirstLoadEvent(uid) {
      const isFirst = !loadedWidgets.has(uid);
      loadedWidgets.add(uid);
      return isFirst;
    },
    replaceDefinition: (next, newValues) => asOneChange(() => replaceDefinition(next, newValues)),
    setValues(newValues) {
      if (newValues !== values) {
        values = newValues;
        dispatch({ type: 'SET_META', payload: { meta: metaNow() } });
      }
    },
    displaysOnScreen: () =>
      health().status === 'ok' ? displaysOnScreen(getState(), options.catalog) : new Map(),
    languageChanged(lang) {
      dispatch({ type: 'SET_LANGUAGE', payload: { lang } });
    },
    setHostError: (error) => asOneChange(() => setHostError(error)),
    close() {
      isClosed = true;
      // Else a later visit of the page would open the parts that this one waits for.
      context.isFormGone = true;
      endLoadWait?.();
    },
  };
}

function messageAction(path: string, issues: readonly string[] | null): Action {
  return {
    type: 'INJECT_VALIDATION_ISSUES',
    payload: { path, issues: issues === null ? null : [...issues] },
  };
}

function propAction(uid: string, prop: string, value: JsonValue): Action {
  return { type: 'OVERRIDE_WIDGET_PROP', payload: { uid, prop, value } };
}
