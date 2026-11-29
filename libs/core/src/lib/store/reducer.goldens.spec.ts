import { type StandardSchemaV1 } from '@standard-schema/spec';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { type FormWidget } from '../form-widget';
import { type I18nParams, type I18nTranslator, type TranslationKey } from '../i18n';
import { calculatedRecordOfInstances, recordsOfInstances } from '../instances/instance-records';
import { forEachInstance, type WidgetFlags } from '../instances/widget-instance';
import { type DotPath, type ExpressionFunctions } from '../shared';
import { inputPath } from '../utils/form';
import { isPlainObject } from '../utils/object';
import { type Action } from './actions';
import { createInitialState, type State } from './model';
import { reducer } from './reducer';

/**
 * The computed state of complete forms, compared with recorded files.
 *
 * Each `goldens/<case>.input.json` holds a form definition with its data and meta. The inputs are
 * copies of the example forms of `apps/apps-shared/src/lib/mocks`, so a change of an example does
 * not change a result here. Each `goldens/<case>.output.json` holds the state after each step of
 * {@link stepsOf}, with the parts that {@link snapshotOf} names. The parts of the widgets come
 * from the widget instances of the state, `state.instances`.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/store/reducer.goldens.spec.ts
 * To record an intended change, add `-u` to that command and review the diff of the files.
 */

const GOLDENS_DIRECTORY = join(__dirname, 'goldens');
const INPUT_SUFFIX = '.input.json';

// -----------------------------------------------------------------------------
// What the forms get from the host
// -----------------------------------------------------------------------------

type ValidatorRules = { required?: boolean };

/** Only `required` is supported: an empty value gives the message `required`. */
const validators: ValidatorFn<ValidatorRules | undefined> = (rules): StandardSchemaV1 => ({
  '~standard': {
    version: 1,
    vendor: 'reducer-goldens-spec',
    validate: (value: unknown) => {
      const isEmpty =
        value === undefined ||
        value === null ||
        value === '' ||
        (Array.isArray(value) && value.length === 0);
      if (isPlainObject(rules) && rules.required === true && isEmpty) {
        return { issues: [{ message: 'required' }] };
      }
      return { value };
    },
  },
});

/** Gives a text that shows the key, the params and the default text that the form passed. */
const translator: I18nTranslator = {
  get lang() {
    return 'en-US';
  },
  translate(key: TranslationKey, params?: I18nParams, defaultValue?: string): string {
    const shownParams = params === undefined ? '' : ` ${serialize(params, 0)}`;
    const shownDefault = defaultValue === undefined ? '' : ` (default: ${defaultValue})`;
    return `translated[${key}]${shownParams}${shownDefault}`;
  },
  subscribe(): () => void {
    return () => undefined;
  },
};

type LineItem = { quantity?: number; unitPrice?: number };

const lineTotal = (item: LineItem | undefined): number =>
  (item?.quantity ?? 0) * (item?.unitPrice ?? 0);

/** The functions that the expressions of the input forms call as `$fn.<name>(...)`. */
const functions: ExpressionFunctions = {
  lineTotal,
  grandTotal: (items: LineItem[] | undefined) =>
    (items ?? []).reduce((total, item) => total + lineTotal(item), 0),
  hasItems: (items: unknown[] | undefined) => (items?.length ?? 0) > 0,
  formatMoney: (amount: number, currency: string | undefined) =>
    `${currency ?? 'USD'} ${amount.toFixed(2)}`,
};

// -----------------------------------------------------------------------------
// The steps and the recorded state
// -----------------------------------------------------------------------------

type GoldenInput = {
  formDef: Record<string, unknown>;
  data: Record<string, unknown>;
  meta?: Record<string, unknown>;
};

/**
 * The actions of one case. The form starts with no data, with the three actions that a form
 * component sends. Then the form is submitted while it is empty. Then the host sets the data of
 * the input file, which adds the repeater rows to a submitted form. Then the host sets empty data,
 * which removes the rows.
 */
const stepsOf = ({ formDef, data, meta }: GoldenInput): { name: string; actions: Action[] }[] => [
  {
    name: 'afterStart',
    actions: [
      { type: 'INITIALIZE', payload: { formName: 'golden-form', formDef } },
      { type: 'SET_DATA', payload: { data: {} } },
      { type: 'SET_META', payload: { meta: meta ?? {} } },
    ],
  },
  { name: 'afterSubmit', actions: [{ type: 'VALIDATE_ALL' }] },
  { name: 'afterData', actions: [{ type: 'SET_DATA', payload: { data } }] },
  { name: 'afterEmptyData', actions: [{ type: 'SET_DATA', payload: { data: {} } }] },
];

/**
 * A widget in a short form. A layout lists the uids of its children, and a repeater names its row
 * template by uid, because these parts repeat other widgets. The keys whose value is `undefined`
 * are named in one text, `keysWithUndefined`, so that a file shows that the widget has them.
 */
const compactWidget = (widget: FormWidget<string>): Record<string, unknown> => {
  const compact: Record<string, unknown> = {};
  const keysWithUndefined: string[] = [];
  for (const [key, value] of Object.entries(widget)) {
    if (value === undefined) {
      keysWithUndefined.push(key);
    } else {
      compact[key] = value;
    }
  }
  if (Array.isArray(compact['children'])) {
    compact['children'] = compact['children'].map((child: FormWidget<string>) => child.uid);
  }
  const props = compact['props'];
  if (widget.type === 'repeater' && isPlainObject(props) && isPlainObject(props['template'])) {
    compact['props'] = { ...props, template: { rowTemplateUid: props['template']['uid'] } };
  }
  if (keysWithUndefined.length > 0) {
    compact['keysWithUndefined'] = keysWithUndefined.join(' ');
  }
  return compact;
};

const withSortedKeys = <Value>(record: Record<string, Value>): Record<string, Value> => {
  const sorted: Record<string, Value> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = record[key];
  }
  return sorted;
};

const FLAG_NAMES = ['hidden', 'disabled', 'readonly'] as const;

/**
 * The flags of each widget instance that has flags, in the order of {@link FLAG_NAMES}, because no
 * code reads the order of these keys. A hidden widget is written as `{ hidden: true }`, because no
 * code reads the other flags of a hidden widget.
 */
const flagsOf = (state: State): Record<string, WidgetFlags> => {
  const flags: Record<string, WidgetFlags> = {};
  forEachInstance(state.instances.root, (instance) => {
    const instanceFlags = instance.flags;
    if (instanceFlags === undefined) {
      return;
    }
    if (instanceFlags.hidden === true) {
      flags[instance.uid] = { hidden: true };
      return;
    }
    const writtenFlags: WidgetFlags = {};
    for (const name of FLAG_NAMES) {
      if (name in instanceFlags) {
        writtenFlags[name] = instanceFlags[name];
      }
    }
    flags[instance.uid] = writtenFlags;
  });
  return flags;
};

/** The kind, the type and the path of a widget, as one text: `input textinput users.0.name`. */
const summaryOf = (widget: FormWidget<string>): string => {
  const path = (widget as { path?: unknown }).path;
  return typeof path === 'string'
    ? `${widget.kind} ${widget.type} ${path}`
    : `${widget.kind} ${widget.type}`;
};

/** The summary of the source of each widget instance, by uid. */
const instanceSummariesOf = (state: State): Record<string, string> => {
  const summaries: Record<string, string> = {};
  forEachInstance(state.instances.root, (instance) => {
    summaries[instance.uid] = summaryOf(instance.source);
  });
  return summaries;
};

/** Where a widget instance of a repeater row is. */
type RowPlace = { rowIndexes: readonly number[]; itemPath: DotPath | undefined };

/** The row indexes and the item path of each widget instance inside a repeater row. */
const rowPlacesOf = (state: State): Record<string, RowPlace> => {
  const places: Record<string, RowPlace> = {};
  forEachInstance(state.instances.root, (instance) => {
    if (instance.rowIndexes.length > 0) {
      places[instance.uid] = { rowIndexes: instance.rowIndexes, itemPath: instance.itemPath };
    }
  });
  return places;
};

/** The computed widget of each widget instance that has one, by uid. */
const computedWidgetsOf = (state: State): Record<string, Record<string, unknown>> => {
  const computedWidgets: Record<string, Record<string, unknown>> = {};
  forEachInstance(state.instances.root, (instance) => {
    if (instance.calculated !== undefined) {
      computedWidgets[instance.uid] = compactWidget(instance.calculated.current);
    }
  });
  return computedWidgets;
};

type Snapshot = {
  /** Parts with one value, such as `isFormValid` and `data`. */
  values: Record<string, unknown>;
  /** Parts that map a uid or a path to an entry, such as `flags`. */
  records: Record<string, Record<string, unknown>>;
};

/**
 * The parts of the state that a derive or a validation computes. No step writes
 * `widgetPropOverrides`, `injectedValidations` or `widgetReportedIssuePaths`, so they are not
 * recorded. `resolvedSources`, `widgetFlags`, `repeaterItemScopes`, `repeaterRows` and
 * `calculatedWidgets` are not recorded either, because the derive writes them from the widget
 * instances. {@link expectRecordsOfInstances} checks that they agree with the instances.
 *
 * Four records come from the widget instances: `flags`, `instances`, `rows` and
 * `computedWidgets`. `instances` and `computedWidgets` have the order of the document, except a
 * uid that is a whole number, which an object always lists first. The other records have their
 * keys in alphabetical order, because no code reads the order of their keys.
 *
 * `instances` holds a summary of each source and not the source, because a source is a copy of a
 * part of the input. `computedWidgets` holds the computed widget of each instance that has one,
 * and {@link expectCopiedParts} checks the parts that {@link compactWidget} leaves out.
 */
const snapshotOf = (state: State): Snapshot => ({
  values: {
    formHealth: state.formHealth,
    isFormValid: state.isFormValid,
    touched: state.touched,
    allControlsValidated: state.allControlsValidated,
    currentStates: state.currentStates,
    data: state.data,
  },
  records: {
    validations: withSortedKeys(state.validations),
    touchedControls: withSortedKeys(state.touchedControls),
    flags: withSortedKeys(flagsOf(state)),
    instances: instanceSummariesOf(state),
    rows: withSortedKeys(rowPlacesOf(state)),
    computedWidgets: computedWidgetsOf(state),
  },
});

const UNDEFINED_VALUE = '[undefined]';

/** JSON text in which a key with the value `undefined` is kept, as the text `[undefined]`. */
function serialize(value: unknown, indentation: number): string {
  return JSON.stringify(
    value,
    (_key, item: unknown) => (item === undefined ? UNDEFINED_VALUE : item),
    indentation,
  );
}

const isSame = (first: unknown, second: unknown): boolean =>
  serialize(first, 0) === serialize(second, 0);

const hasKey = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

/**
 * What a step changed in one record. `allEntries` holds the record when every entry is new or has
 * a new value. Otherwise `changedEntries` holds the entries that are new or have a new value, and
 * `removedKeys` the keys that are gone.
 *
 * @param hasOrderOfState - True for `instances`, the record whose key order a file must show.
 *   When a key was added or moved, `keys` holds the whole list of keys.
 */
const recordDifference = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  hasOrderOfState: boolean,
): Record<string, unknown> => {
  const keysAfter = Object.keys(after);
  const changedEntries: Record<string, unknown> = {};
  for (const key of keysAfter) {
    if (!hasKey(before, key) || !isSame(before[key], after[key])) {
      changedEntries[key] = after[key];
    }
  }
  if (Object.keys(changedEntries).length === keysAfter.length) {
    return { allEntries: changedEntries };
  }

  const keptKeys = Object.keys(before).filter((key) => hasKey(after, key));
  const removedKeys = Object.keys(before).filter((key) => !hasKey(after, key));
  const difference: Record<string, unknown> = {};
  if (hasOrderOfState && !isSame(keptKeys, keysAfter)) {
    difference['keys'] = keysAfter;
  } else if (removedKeys.length > 0) {
    difference['removedKeys'] = removedKeys;
  }
  if (Object.keys(changedEntries).length > 0) {
    difference['changedEntries'] = changedEntries;
  }
  return difference;
};

/** The parts of a snapshot that differ from the snapshot of the step before it. */
const differenceOf = (before: Snapshot, after: Snapshot): Record<string, unknown> => {
  const difference: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(after.values)) {
    if (!isSame(before.values[name], value)) {
      difference[name] = value;
    }
  }
  for (const [name, entries] of Object.entries(after.records)) {
    if (!isSame(before.records[name], entries)) {
      difference[name] = recordDifference(before.records[name], entries, name === 'instances');
    }
  }
  return difference;
};

type WidgetParts = { children?: unknown[]; props?: Record<string, unknown> };

/**
 * Checks the parts of each computed widget that an output file does not hold, because they are the
 * objects of another widget: the source of the instance, the child widgets of a layout (the sources
 * of its child instances that are not hidden) and the row template of a repeater.
 */
const expectCopiedParts = (state: State, stepName: string): void => {
  forEachInstance(state.instances.root, ({ uid, source, children, calculated }) => {
    if (calculated === undefined) {
      return;
    }
    const place = `${uid} after ${stepName}`;
    expect(calculated.source, `the source of ${place}`).toBe(source);

    const current: WidgetParts = calculated.current;
    const sourceParts: WidgetParts = calculated.source;
    if (current.children !== undefined) {
      const visibleChildSources = children
        .filter((child) => child.flags?.hidden !== true)
        .map((child) => child.source);
      expect(current.children, `the children of ${place}`).toHaveLength(visibleChildSources.length);
      current.children.forEach((child, position) => {
        expect(child, `child ${position} of ${place}`).toBe(visibleChildSources[position]);
      });
    }
    if (calculated.source.type === 'repeater') {
      expect(current.props?.['template'], `the row template of ${place}`).toBe(
        sourceParts.props?.['template'],
      );
    }
  });
};

/** An output file shows the path of each source. The path of its instance must be the same. */
const expectInstancePaths = (state: State, stepName: string): void => {
  forEachInstance(state.instances.root, (instance) => {
    expect(instance.path, `the path of ${instance.uid} after ${stepName}`).toBe(
      inputPath(instance.source),
    );
  });
};

/** The widget instances that have a computed widget are the instances that are not hidden. */
const expectComputedWidgets = (state: State, stepName: string): void => {
  const computedUids: string[] = [];
  const visibleUids: string[] = [];
  forEachInstance(state.instances.root, ({ uid, flags, calculated }) => {
    if (calculated !== undefined) {
      computedUids.push(uid);
    }
    if (flags?.hidden !== true) {
      visibleUids.push(uid);
    }
  });
  expect(computedUids, `the computed widgets after ${stepName}`).toEqual(visibleUids);
};

/** An output file names each widget instance by its uid, so two instances cannot have one uid. */
const expectUniqueInstanceUids = (state: State, stepName: string): void => {
  const uids = new Set<string>();
  forEachInstance(state.instances.root, ({ uid }) => {
    expect(uids.has(uid), `two instances with the uid ${uid} after ${stepName}`).toBe(false);
    uids.add(uid);
  });
};

/** The record fields of the state that the derive writes from the widget instances. */
const RECORD_NAMES = [
  'resolvedSources',
  'widgetFlags',
  'repeaterItemScopes',
  'repeaterRows',
  'calculatedWidgets',
] as const;

/**
 * Checks that the record fields of the state hold the entries that the widget instances give, in
 * the same key order. Code outside the derive reads these records, and the output files do not
 * hold them.
 */
const expectRecordsOfInstances = (state: State, stepName: string): void => {
  const recordsFromInstances = {
    ...recordsOfInstances(state.instances, state.compiled.root),
    calculatedWidgets: calculatedRecordOfInstances(state.instances),
  };
  for (const name of RECORD_NAMES) {
    const actual: Record<string, unknown> = state[name];
    const expected: Record<string, unknown> = recordsFromInstances[name];
    const place = `${name} after ${stepName}`;
    expect(Object.keys(actual), `the keys of ${place}`).toEqual(Object.keys(expected));
    for (const key of Object.keys(expected)) {
      if (name === 'repeaterItemScopes' || name === 'repeaterRows') {
        // Each write of the two row records makes new entry objects.
        expect(actual[key], `${key} in ${place}`).toStrictEqual(expected[key]);
      } else {
        // The entries of the other records are the objects of the instances.
        expect(actual[key], `${key} in ${place}`).toBe(expected[key]);
      }
    }
  }
};

/**
 * The record fields of the state as one text. The output files do not hold them, so the check that
 * an action does not change the state before it compares this text too.
 */
const recordsTextOf = (state: State): string =>
  serialize(
    RECORD_NAMES.map((name) => state[name]),
    0,
  );

/**
 * The text of an output file. The first step has every part of the state. Each step after it has
 * only what differs from the step before it.
 */
const record = (input: GoldenInput): string => {
  const reduce = reducer({
    validators,
    validateOn: 'eager',
    localization: translator,
    functions,
  });
  const recorded: Record<string, unknown> = {};
  let state = createInitialState('en-US');
  let previous: { state: State; text: string; recordsText: string; snapshot: Snapshot } | undefined;

  for (const step of stepsOf(input)) {
    state = step.actions.reduce(reduce, state);
    expectCopiedParts(state, step.name);
    expectInstancePaths(state, step.name);
    expectUniqueInstanceUids(state, step.name);
    expectComputedWidgets(state, step.name);
    expectRecordsOfInstances(state, step.name);

    if (previous !== undefined) {
      // An action must not change an object of the state before it.
      expect(serialize(snapshotOf(previous.state), 0), `the state before ${step.name}`).toBe(
        previous.text,
      );
      expect(recordsTextOf(previous.state), `the records before ${step.name}`).toBe(
        previous.recordsText,
      );
    }

    const text = serialize(snapshotOf(state), 0);
    // A copy, so that no step after this one can change what this step recorded.
    const snapshot = JSON.parse(text) as Snapshot;
    recorded[step.name] =
      previous === undefined
        ? { ...snapshot.values, ...snapshot.records }
        : differenceOf(previous.snapshot, snapshot);
    previous = { state, text, recordsText: recordsTextOf(state), snapshot };
  }

  return `${serialize(recorded, 2)}\n`;
};

const readInput = (fileName: string): GoldenInput => {
  try {
    return JSON.parse(readFileSync(join(GOLDENS_DIRECTORY, fileName), 'utf8')) as GoldenInput;
  } catch (error) {
    throw new Error(`The golden input ${fileName} cannot be read: ${String(error)}`);
  }
};

const cases = readdirSync(GOLDENS_DIRECTORY)
  .filter((fileName) => fileName.endsWith(INPUT_SUFFIX))
  .sort()
  .map((fileName): [string, GoldenInput, string] => {
    const name = fileName.slice(0, -INPUT_SUFFIX.length);
    return [name, readInput(fileName), join(GOLDENS_DIRECTORY, `${name}.output.json`)];
  });

describe('reducer: the recorded states of complete forms', () => {
  it.each(cases)('gives the recorded states for %s', async (_name, input, outputPath) => {
    await expect(record(input)).toMatchFileSnapshot(outputPath);
  });
});
