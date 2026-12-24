import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';
import type { AppDocument } from '../format/app-document.js';
import { NAME_PATTERN, nameOfWidget } from '../validate/check-names.js';
import { newBatchWork, walkValue } from './walk-value.js';

/** The name of an input can be its path. A widget of these kinds has a name only with a uid. */
const KINDS_WITH_NO_PATH: readonly unknown[] = ['display', 'action', 'layout'];
/** The start of a new name for a widget whose type cannot be a name. */
const START_OF_NAME = 'widget';

type ChangeOfValue = (value: unknown) => unknown;
type ChangeOfWidget = (widget: PlainObject) => PlainObject;

/** The names in the steps of the handlers. All pages share it, because a document can have many. */
type NamesOfSteps = {
  names: Set<unknown>;
  /** For a name that a step has: the first number after it that makes a name of no step. */
  nextNumbers: Map<string, number>;
};

/**
 * Says if a display, an action or a layout widget has no name. The empty text is no uid.
 *
 * @param widget - A widget. The keys can have wrong values, because nobody checked them.
 * @returns `false` for an input and for a widget with a wrong `uid` or a wrong `kind`.
 */
export function needsUid(widget: PlainObject): boolean {
  const uid = valueOfKey(widget, 'uid');
  return (
    (uid === undefined || uid === '') && KINDS_WITH_NO_PATH.includes(valueOfKey(widget, 'kind'))
  );
}

/** Changes each value of an object. It gives the object itself when every value stays the same. */
function withChangedValues(value: unknown, change: ChangeOfValue): unknown {
  if (!isPlainObject(value)) {
    return value;
  }
  const entries = Object.keys(value).map((key) => [key, change(value[key])] as const);
  return entries.some(([key, newValue]) => newValue !== value[key])
    ? Object.fromEntries(entries)
    : value;
}

/** Changes one key of an object. It gives the object itself when the value stays the same. */
function withChangedKey(value: unknown, key: string, change: ChangeOfValue): unknown {
  if (!isPlainObject(value)) {
    return value;
  }
  const oldValue = valueOfKey(value, key);
  const newValue = oldValue === undefined ? undefined : change(oldValue);
  return newValue === oldValue ? value : { ...value, [key]: newValue };
}

/** Changes each widget of a list and each widget inside one, a widget before the ones inside it. */
function withChangedWidgets(list: unknown, change: ChangeOfWidget): unknown {
  if (!Array.isArray(list)) {
    return list;
  }
  const newList = list.map((item) => withChangedWidget(item, change));
  return newList.some((item, index) => item !== list[index]) ? newList : list;
}

function withChangedWidget(value: unknown, change: ChangeOfWidget): unknown {
  if (!isPlainObject(value)) {
    return value;
  }
  const widget = withChangedKey(change(value), 'children', (children) =>
    withChangedWidgets(children, change),
  );
  if (valueOfKey(value, 'type') !== REPEATER_TYPE) {
    return widget;
  }
  return withChangedKey(widget, 'props', (props) =>
    withChangedKey(props, ROW_TEMPLATE_PROP, (template) => withChangedWidget(template, change)),
  );
}

/** Says if a body has so few levels and places that a function can visit each widget of it. */
function isReadable(body: unknown): boolean {
  try {
    return walkValue(newBatchWork(), body, undefined, () => () => undefined);
  } catch {
    return false;
  }
}

/**
 * Finds the names that the steps of the handlers write a prop of. Pages can share a handler, so the
 * step can name a widget of another page. A new widget with that name would get the prop too.
 */
function namesInSteps(handlers: unknown): NamesOfSteps {
  const names = new Set<unknown>();
  const visit = (value: unknown) => {
    if (isPlainObject(value) && valueOfKey(value, 'effect') === 'formProp') {
      names.add(valueOfKey(value, 'uid'));
    }
    return () => undefined;
  };
  try {
    walkValue(newBatchWork(), handlers, undefined, visit);
  } catch {
    // The validator refuses handlers above the limits, so no step of them runs.
  }
  return { names, nextNumbers: new Map() };
}

/** Finds the first number from `number` on that makes a name of no step. */
function numberOfNoStep(steps: NamesOfSteps, start: string, number: number): number {
  const firstName = `${start}_${number}`;
  if (!steps.names.has(firstName)) {
    return number;
  }
  let next = steps.nextNumbers.get(firstName) ?? number + 1;
  while (steps.names.has(`${start}_${next}`)) {
    next += 1;
  }
  steps.nextNumbers.set(firstName, next);
  return next;
}

/** Gives a name to each widget of a body that has none. */
function withNames(body: unknown, steps: NamesOfSteps): unknown {
  if (!isReadable(body)) {
    return body;
  }
  const takenNames = new Set<unknown>();
  withChangedWidgets(body, (widget) => {
    // Also the path of an input that has a uid: one name for two things confuses an author.
    takenNames.add(nameOfWidget(widget)).add(valueOfKey(widget, 'path'));
    return widget;
  });
  const lastNumbers = new Map<string, number>();
  return withChangedWidgets(body, (widget) => {
    if (!needsUid(widget)) {
      return widget;
    }
    const type = valueOfKey(widget, 'type');
    const start = typeof type === 'string' && NAME_PATTERN.test(type) ? type : START_OF_NAME;
    let number = numberOfNoStep(steps, start, (lastNumbers.get(start) ?? 0) + 1);
    while (takenNames.has(`${start}_${number}`)) {
      number = numberOfNoStep(steps, start, number + 1);
    }
    lastNumbers.set(start, number);
    return { ...widget, uid: `${start}_${number}` };
  });
}

/**
 * Gives a `uid` to each display, action and layout widget that has none, also to a child of a
 * layout and to the row template of a repeater. An operation can then name every widget. An input
 * with no `uid` keeps its `path` as its name.
 *
 * A new name is the type of the widget and a number, such as `heading_1`. For a type that cannot be
 * a name it is `widget_1`. It is not the name of another widget of the page, not the `path` of an
 * input of the page, and not a name in a `formProp` step of a handler. The same document always
 * gives the same names.
 *
 * @param document - A document that `validateAppDocument` accepted. The function does not change
 * it. For another JSON value it names the widgets that it can read, and it throws no error.
 * @returns A document that shares every part with no new name. It is the argument itself when each
 * widget has a name.
 * @example
 * const document = nameWidgets(storedDocument);
 * const result = applyOperations(document, operations, options);
 */
export function nameWidgets(document: AppDocument): AppDocument {
  const handlers = isPlainObject(document) ? valueOfKey(document, 'handlers') : undefined;
  const steps = namesInSteps(handlers);
  const nameBody: ChangeOfValue = (body) => withNames(body, steps);
  const nameSurfaces: ChangeOfValue = (surfaces) =>
    withChangedValues(surfaces, (surface) => withChangedKey(surface, 'body', nameBody));
  const withNamedPages = withChangedKey(document, 'pages', nameSurfaces);
  return withChangedKey(withNamedPages, 'dialogs', nameSurfaces) as AppDocument;
}
