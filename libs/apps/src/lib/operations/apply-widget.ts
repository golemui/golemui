import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import { didYouMean, missingKeyMessage } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText, valueOfKey } from '../decode/describe-value.js';
import { nameOfWidget } from '../validate/check-names.js';
import { namesForHint } from '../validate/validation.js';
import type { AppWidgetOperation } from './app-operation.js';
import type { FoundWidgets, PlaceOfWidget, SurfaceOfOperation } from './find-widget.js';
import {
  existingWidget,
  findWidgets,
  hintOfWidgetName,
  isLayout,
  surfaceOfOperation,
  widgetWithName,
} from './find-widget.js';
import { OperationFault } from './operation-fault.js';
import { startsWithParts } from './parse-pointer.js';
import { countPlaces, differenceOf, keysWithValue } from './walk-value.js';
import { rowTemplateOf, walkWidgetsInside } from './walk-widgets.js';
import type { WorkingCopy } from './working-copy.js';
import {
  insertItem,
  noteBroughtValue,
  noteKeptPart,
  noteMovedPart,
  removeValue,
  writeValue,
} from './working-copy.js';

type OperationOf<Name extends AppWidgetOperation['op']> = Extract<AppWidgetOperation, { op: Name }>;

/** A widget of these kinds has no children. A repeater, which is an input, has a row template. */
const KINDS_WITH_NO_CHILDREN: readonly unknown[] = ['input', 'display', 'action'];

/** The keys of an `upsertWidget` that name a position. */
type KeyOfPosition = 'after' | 'before' | 'parent';

/** An `upsertWidget` with everything that its parts read from the page. */
type Upsert = {
  operation: OperationOf<'upsertWidget'>;
  /** The widget of the operation. Nobody checked its keys. */
  widget: PlainObject;
  /** `undefined` for a widget with no name, which is always new. */
  name: string | undefined;
  surface: SurfaceOfOperation;
  /** The widgets of the page that the operation names. */
  found: FoundWidgets;
  /** The widget that the operation replaces. `undefined` for a new widget. */
  target: PlaceOfWidget | undefined;
};

function isRowTemplate({ parts }: PlaceOfWidget): boolean {
  return parts[parts.length - 1] === ROW_TEMPLATE_PROP;
}

/** Says why an operation cannot put a widget beside a row template, or move one. */
function faultOfRowTemplate({ name }: PlaceOfWidget, key: KeyOfPosition, rule: string) {
  const message = `The widget ${quoteText(name)} is the row template of a repeater, so ${rule}`;
  return new OperationFault('INVALID_POSITION', key, message);
}

/** Refuses a position at the widget of the operation or inside it. */
function checkIsOutside(
  target: PlaceOfWidget | undefined,
  place: PlaceOfWidget,
  key: KeyOfPosition,
) {
  if (target === undefined || !startsWithParts(place.parts, target.parts)) {
    return;
  }
  const where =
    place.parts.length === target.parts.length ? 'the widget itself' : 'a widget inside the widget';
  const message =
    `The value of "${key}" names ${where} of the operation, ${quoteText(place.name)}. Name a ` +
    `widget outside ${quoteText(target.name)}.`;
  throw new OperationFault('INVALID_POSITION', key, message);
}

/** Finds the layout that `parent` names, and the list of its children. */
function parentOf(
  { found, operation: { op }, surface, target }: Upsert,
  name: string,
): PlaceOfWidget & { children: readonly unknown[] } {
  const place = existingWidget(found, name, { op, surface, key: 'parent' });
  checkIsOutside(target, place, 'parent');
  const { widget } = place;
  if (!isLayout(widget)) {
    const isRepeater = valueOfKey(widget, 'type') === REPEATER_TYPE;
    const hint = isRepeater ? ' For a repeater, name its row template.' : '';
    const message = `The widget ${quoteText(name)} is no layout, so it has no children.${hint}`;
    throw new OperationFault('INVALID_POSITION', 'parent', message);
  }
  const children = valueOfKey(widget, 'children');
  if (!Array.isArray(children)) {
    const message =
      `The "children" of the layout ${quoteText(name)} is ${describeValue(children)} and no list. ` +
      'Write the whole layout first, with "children".';
    throw new OperationFault('INVALID_POSITION', 'parent', message);
  }
  return { ...place, children };
}

/** Finds the widget that `after` or `before` names. */
function siblingOf(
  { found, operation, surface, target }: Upsert,
  name: string,
  key: 'after' | 'before',
  parent: PlaceOfWidget | undefined,
): PlaceOfWidget {
  const sibling = existingWidget(found, name, { op: operation.op, surface, key });
  checkIsOutside(target, sibling, key);
  if (isRowTemplate(sibling)) {
    const rule = `no widget can stand beside it. Use "parent" to put a widget into the row.`;
    throw faultOfRowTemplate(sibling, key, rule);
  }
  // The path of a child is the path of its layout, `children` and a position.
  const isChild =
    parent === undefined ||
    (sibling.parts.length === parent.parts.length + 2 &&
      startsWithParts(sibling.parts, parent.parts));
  if (!isChild) {
    const message =
      `The widget ${quoteText(name)} is no child of ${quoteText(parent.name)}. Name a child of ` +
      'it, or leave out "parent".';
    throw new OperationFault('INVALID_POSITION', key, message);
  }
  return sibling;
}

/**
 * Finds the place that the operation names, in the page before the operation.
 *
 * @returns The path of the new item in its list. `undefined` when the operation names no place, and
 * when it names only the layout that has the widget already.
 */
function namedPlaceOf(upsert: Upsert): readonly string[] | undefined {
  const { operation, target } = upsert;
  const keyOfSibling = operation.after === undefined ? 'before' : 'after';
  const siblingName = operation.after ?? operation.before;
  const hasPosition = siblingName !== undefined || operation.parent !== undefined;
  if (target !== undefined && hasPosition && isRowTemplate(target)) {
    const key = siblingName === undefined ? 'parent' : keyOfSibling;
    throw faultOfRowTemplate(target, key, `it cannot move. Leave out "${key}".`);
  }
  const parent = operation.parent === undefined ? undefined : parentOf(upsert, operation.parent);
  if (siblingName !== undefined) {
    const { parts } = siblingOf(upsert, siblingName, keyOfSibling, parent);
    const position = Number(parts[parts.length - 1]) + (keyOfSibling === 'after' ? 1 : 0);
    return [...parts.slice(0, -1), String(position)];
  }
  if (parent === undefined) {
    return undefined;
  }
  const isChild =
    target !== undefined &&
    target.parts.length === parent.parts.length + 2 &&
    startsWithParts(target.parts, parent.parts);
  return isChild ? undefined : [...parent.parts, 'children', String(parent.children.length)];
}

/** Gives a path as it is after the removal of an item, which moves the later items of its list. */
function partsAfterRemoval(
  parts: readonly string[],
  removedParts: readonly string[],
): readonly string[] {
  const depth = removedParts.length - 1;
  const isInList = parts.length > depth && startsWithParts(parts, removedParts.slice(0, depth));
  if (!isInList || Number(parts[depth]) <= Number(removedParts[depth])) {
    return parts;
  }
  return [...parts.slice(0, depth), String(Number(parts[depth]) - 1), ...parts.slice(depth + 1)];
}

/** Says what to do with a widget outside the one of the operation that has a name inside it. */
function hintForOutsideWidget(
  outside: PlaceOfWidget,
  widget: PlainObject,
  name: string | undefined,
  place: readonly string[],
): string {
  if (isRowTemplate(outside)) {
    return (
      ' It is the row template of a repeater, so it cannot move. Remove that repeater first, or ' +
      'use another name.'
    );
  }
  if (startsWithParts(place, outside.parts)) {
    return ' It is around the widget of the operation, so it cannot move into it. Use another name.';
  }
  // A repeater holds a widget too, but it cannot be a `parent`.
  const parentWords = isLayout(widget) && name !== undefined ? `: ${quoteText(name)}` : '';
  return (
    ' To move it, leave it out here, and send an "upsertWidget" for it with ' +
    `"parent"${parentWords}. For a new widget, use another name.`
  );
}

/**
 * Refuses a name inside the widget of the operation that a widget outside the replaced one has.
 *
 * @param upsert - The operation.
 * @param namesInside - The names inside the widget, each with its place in the widget.
 * @param placeAfter - The path that the operation gives to the widget.
 */
function checkNamesInside(
  { found, surface, target, name, widget }: Upsert,
  namesInside: ReadonlyMap<string, readonly string[]>,
  placeAfter: readonly string[],
): void {
  for (const [nameInside, partsInside] of namesInside) {
    const isOutside = ({ parts }: PlaceOfWidget) =>
      target === undefined || !startsWithParts(parts, target.parts);
    const outside = found.get(nameInside)?.find(isOutside);
    if (outside !== undefined) {
      const start =
        `The ${surface.words} has the widget ${quoteText(nameInside)} already, outside the ` +
        'widget of the operation.';
      const hint = hintForOutsideWidget(outside, widget, name, placeAfter);
      throw new OperationFault('DUPLICATE_NAME', 'widget', start + hint, partsInside);
    }
  }
}

/** Refuses a new layout with no key `children`: a mistake in a name would make an empty layout. */
function checkChildrenOfNewLayout({ widget, name, surface, target }: Upsert): void {
  const isLayoutWithNoChildren = isLayout(widget) && valueOfKey(widget, 'children') === undefined;
  if (!isLayoutWithNoChildren || (target !== undefined && isLayout(target.widget))) {
    return;
  }
  const uid = valueOfKey(widget, 'uid');
  if (uid !== undefined && typeof uid !== 'string') {
    // With the rule for a new layout, an author would add an empty list for an old one.
    const message = `Invalid value of "uid" on a widget: expected a string, got ${describeValue(uid)}.`;
    throw new OperationFault('INVALID_TYPE', 'widget', message, ['uid']);
  }
  const owner = name === undefined ? 'a widget' : `widget ${quoteText(name)}`;
  const cause =
    name === undefined
      ? ' A widget with no "uid" is new.'
      : target === undefined
        ? ` The ${surface.words} has no widget with that name, so the layout is new.`
        : ' The widget with that name is no layout, and the operation replaces it.';
  const hint =
    name === undefined || target !== undefined ? '' : hintOfWidgetName(surface, name, isLayout);
  const rule = ' Write "children": [] for an empty layout.';
  const message = missingKeyMessage('children', owner, `${cause}${rule}${hint}`);
  throw new OperationFault('MISSING_KEY', 'widget', message, ['children']);
}

/** Refuses a new kind or a new type of a widget that would lose the widgets inside it. */
function checkKeepsInnerWidgets(widget: PlainObject, target: PlaceOfWidget): void {
  // A widget of another kind can have the key only by mistake. A wrong kind can mean a layout.
  const canHaveChildren = !KINDS_WITH_NO_CHILDREN.includes(valueOfKey(target.widget, 'kind'));
  const children = valueOfKey(target.widget, 'children');
  const hasChildren = canHaveChildren && Array.isArray(children) && children.length > 0;
  const isRepeater = rowTemplateOf(target.widget) !== undefined;
  const [key, neededValue] = isRepeater ? ['type', REPEATER_TYPE] : ['kind', 'layout'];
  const value = valueOfKey(widget, key);
  if ((!hasChildren && !isRepeater) || value === neededValue) {
    return;
  }
  const owner = `widget ${quoteText(target.name)}`;
  if (value === undefined) {
    throw new OperationFault('MISSING_KEY', 'widget', missingKeyMessage(key, owner), [key]);
  }
  const reason = isRepeater
    ? 'it is a repeater with a row template. Remove the repeater first'
    : 'it is a layout with widgets inside it. Remove these widgets first';
  const message =
    `Invalid value of "${key}" on ${owner}: expected "${neededValue}", got ` +
    `${describeValue(value)}, because ${reason}, or use another name.`;
  throw new OperationFault('INVALID_VALUE', 'widget', message, [key]);
}

/**
 * Adds a key that the operation does not send and that the page keeps. The key gets its old place
 * among the keys, so that a widget with the same content is equal to the old one.
 */
function withKeptKey(
  copy: WorkingCopy,
  sent: PlainObject,
  old: PlainObject,
  key: string,
  value: unknown,
): PlainObject {
  const oldKeys = keysWithValue(old);
  countPlaces(copy.work, oldKeys.length);
  const entries = Object.entries(sent);
  entries.splice(oldKeys.indexOf(key), 0, [key, value]);
  return Object.fromEntries(entries);
}

/**
 * Gives the path of the part of the old widget that stays because the operation does not send it:
 * the children of a layout, or the row template of a repeater.
 */
function keptPartOf(widget: PlainObject, old: PlainObject): readonly string[] | undefined {
  const isWithoutChildren = isLayout(widget) && valueOfKey(widget, 'children') === undefined;
  if (isWithoutChildren && valueOfKey(old, 'children') !== undefined) {
    return ['children'];
  }
  const props = valueOfKey(widget, 'props');
  const hasNoRowTemplate =
    props === undefined ||
    (isPlainObject(props) && valueOfKey(props, ROW_TEMPLATE_PROP) === undefined);
  const isWithoutRowTemplate = valueOfKey(widget, 'type') === REPEATER_TYPE && hasNoRowTemplate;
  return isWithoutRowTemplate && rowTemplateOf(old) !== undefined
    ? ['props', ROW_TEMPLATE_PROP]
    : undefined;
}

/** Adds the part of the old widget that stays. */
function withKeptPart(
  copy: WorkingCopy,
  sent: PlainObject,
  old: PlainObject,
  [key, ...partsInside]: readonly string[],
): PlainObject {
  const oldValue = valueOfKey(old, key);
  if (partsInside.length === 0) {
    return withKeptKey(copy, sent, old, key, oldValue);
  }
  const sentValue = valueOfKey(sent, key);
  const sentObject = (sentValue ?? {}) as PlainObject;
  const value = withKeptPart(copy, sentObject, oldValue as PlainObject, partsInside);
  return sentValue === undefined
    ? withKeptKey(copy, sent, old, key, value)
    : { ...sent, [key]: value };
}

/** Replaces a widget at its place, or takes it out and puts the new one at another place. */
function replaceWidget(
  copy: WorkingCopy,
  widget: PlainObject,
  target: PlaceOfWidget,
  namedPlace: readonly string[] | undefined,
): void {
  const newPlace =
    namedPlace === undefined ? target.parts : partsAfterRemoval(namedPlace, target.parts);
  const isOwnPlace =
    newPlace.length === target.parts.length && startsWithParts(newPlace, target.parts);
  const keptPart = keptPartOf(widget, target.widget);
  const newWidget =
    keptPart === undefined ? widget : withKeptPart(copy, widget, target.widget, keptPart);
  if (isOwnPlace && differenceOf(copy.work, newWidget, target.widget, 'compared') === undefined) {
    return;
  }
  if (keptPart !== undefined) {
    const noteOrigin = isOwnPlace ? noteKeptPart : noteMovedPart;
    noteOrigin(copy, [...target.parts, ...keptPart]);
  }
  noteBroughtValue(copy, newWidget);
  if (isOwnPlace) {
    writeValue(copy, target.parts, newWidget);
    return;
  }
  removeValue(copy, target.parts);
  insertAt(copy, newPlace, newWidget);
}

function insertAt(copy: WorkingCopy, parts: readonly string[], widget: PlainObject): void {
  insertItem(copy, parts.slice(0, -1), Number(parts[parts.length - 1]), widget);
}

/**
 * Gives the path of the widget with each name inside a widget, up to the key of the name. It
 * refuses a name that stands two times, also the one of the widget itself. A later operation that
 * names the widget would get this fault otherwise.
 */
function namesInsideOf(copy: WorkingCopy, widget: PlainObject): Map<string, readonly string[]> {
  const nameAround = nameOfWidget(widget);
  const names = new Map<string, readonly string[]>();
  const visit = (value: unknown, _around: undefined, trail: readonly string[]) => {
    const name = isPlainObject(value) ? nameOfWidget(value) : undefined;
    if (name === undefined) {
      return undefined;
    }
    countPlaces(copy.work, trail.length);
    const hasUid = valueOfKey(value as PlainObject, 'uid') === name;
    const partsOfName = [...trail, hasUid ? 'uid' : 'path'];
    if (name === nameAround || names.has(name)) {
      const message =
        `The widget of the operation has the name ${quoteText(name)} more than one time. Give each ` +
        'widget its own name.';
      throw new OperationFault('DUPLICATE_NAME', 'widget', message, partsOfName);
    }
    names.set(name, partsOfName);
    return undefined;
  };
  walkWidgetsInside(copy.work, widget, undefined, visit, []);
  return names;
}

function applyUpsertWidget(copy: WorkingCopy, operation: OperationOf<'upsertWidget'>): void {
  const { op, after, before, parent } = operation;
  const surface = surfaceOfOperation(copy, operation);
  const widget = operation.widget as PlainObject;
  const name = nameOfWidget(widget);
  const namesInside = namesInsideOf(copy, widget);
  const names = [name, after, before, parent, ...namesInside.keys()];
  const found = findWidgets(copy, surface, names);
  const keyOfName = name === valueOfKey(widget, 'uid') ? 'uid' : 'path';
  const use = { op, surface, key: 'widget', partsInside: [keyOfName] } as const;
  const target = name === undefined ? undefined : widgetWithName(found, name, use);
  const upsert: Upsert = { operation, widget, name, surface, found, target };

  // The positions come first: they are the ones of the page before the operation.
  const namedPlace = namedPlaceOf(upsert);
  checkChildrenOfNewLayout(upsert);
  const endOfBody = [...surface.bodyParts, String(surface.body.length)];
  checkNamesInside(upsert, namesInside, namedPlace ?? target?.parts ?? endOfBody);
  if (target !== undefined) {
    checkKeepsInnerWidgets(widget, target);
    replaceWidget(copy, widget, target, namedPlace);
    return;
  }
  noteBroughtValue(copy, widget);
  insertAt(copy, namedPlace ?? endOfBody, widget);
}

/** Finds the widget that a `removeWidget` or a `setProps` names. */
function widgetOfOperation(
  copy: WorkingCopy,
  operation: OperationOf<'removeWidget' | 'setProps'>,
): PlaceOfWidget {
  const { op, uid } = operation;
  const surface = surfaceOfOperation(copy, operation);
  return existingWidget(findWidgets(copy, surface, [uid]), uid, { op, surface, key: 'uid' });
}

function applyRemoveWidget(copy: WorkingCopy, operation: OperationOf<'removeWidget'>): void {
  const target = widgetOfOperation(copy, operation);
  if (isRowTemplate(target)) {
    const message =
      `The widget ${quoteText(target.name)} is the row template of a repeater, so it cannot be ` +
      `removed. Remove the repeater, or send another "props.${ROW_TEMPLATE_PROP}" for it with ` +
      '"upsertWidget".';
    throw new OperationFault('INVALID_POSITION', 'uid', message);
  }
  removeValue(copy, target.parts);
}

/** Removes one prop, for the value `null` of a `setProps`. */
function removeProp(
  copy: WorkingCopy,
  { name: widgetName, widget, parts }: PlaceOfWidget,
  props: PlainObject,
  name: string,
): void {
  const owner = `widget ${quoteText(widgetName)}`;
  if (name === ROW_TEMPLATE_PROP && valueOfKey(widget, 'type') === REPEATER_TYPE) {
    const message =
      `The prop "${ROW_TEMPLATE_PROP}" of the ${owner} is the row template of a repeater, so it ` +
      'cannot be removed. Send another row template, or remove the repeater.';
    throw new OperationFault('INVALID_POSITION', 'props', message, [name]);
  }
  if (valueOfKey(props, name) === undefined) {
    const hint = didYouMean(name, namesForHint(keysWithValue(props)));
    const message = `The ${owner} has no prop ${quoteText(name)}, so nothing can be removed.${hint}`;
    throw new OperationFault('UNKNOWN_PATH', 'props', message, [name]);
  }
  removeValue(copy, [...parts, 'props', name]);
}

function applySetProps(copy: WorkingCopy, operation: OperationOf<'setProps'>): void {
  const target = widgetOfOperation(copy, operation);
  const writtenProps = valueOfKey(target.widget, 'props');
  if (writtenProps !== undefined && !isPlainObject(writtenProps)) {
    const message =
      `The "props" of the widget ${quoteText(target.name)} is ${describeValue(writtenProps)} and ` +
      'no object, so no prop can be written. Send the whole widget with "upsertWidget".';
    throw new OperationFault('INVALID_TYPE', 'uid', message);
  }
  let hasProps = writtenProps !== undefined;
  const oldProps = writtenProps ?? {};
  const partsOfProps = [...target.parts, 'props'];
  for (const [name, value] of Object.entries(operation.props)) {
    countPlaces(copy.work, partsOfProps.length);
    if (value === null) {
      removeProp(copy, target, oldProps, name);
      continue;
    }
    // The names of one operation are all different, so the old props have the present value.
    const oldValue = valueOfKey(oldProps, name);
    if (differenceOf(copy.work, value, oldValue, 'compared') === undefined) {
      continue;
    }
    if (!hasProps) {
      const newProps = {};
      noteBroughtValue(copy, newProps);
      writeValue(copy, partsOfProps, newProps);
      hasProps = true;
    }
    noteBroughtValue(copy, value);
    writeValue(copy, [...partsOfProps, name], value);
  }
}

/**
 * Applies an operation on a widget to the working copy.
 *
 * @param copy - The working copy. After a thrown fault, nobody uses it.
 * @param operation - An operation that `decodeOperations` accepted.
 * @throws An `OperationFault` when the operation cannot apply.
 */
export function applyWidgetOperation(copy: WorkingCopy, operation: AppWidgetOperation): void {
  switch (operation.op) {
    case 'upsertWidget':
      return applyUpsertWidget(copy, operation);
    case 'removeWidget':
      return applyRemoveWidget(copy, operation);
    case 'setProps':
      return applySetProps(copy, operation);
  }
}
