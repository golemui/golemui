import type { Json } from './operations.spec.utils.js';

/** A fault of the plain implementation. The message is the code of the issue. */
export class PlainFault extends Error {}

/** One widget of a body. `holder[key]` is the widget. */
type PlainPlace = {
  widget: Json;
  holder: Json;
  key: number | 'template';
  parent: Json;
  /** The widget itself and each one around it. */
  chain: Json[];
};

const nameOf = (widget: Json): string | undefined =>
  widget?.uid ?? (widget?.kind === 'input' ? widget.path : undefined);

/** Lists each widget of a list, a widget before the ones inside it. */
function placesIn(holder: Json, keys: (number | 'template')[], parent: Json, around: Json[]) {
  return keys.flatMap((key): PlainPlace[] => {
    const widget = holder[key];
    const chain = [...around, widget];
    const children = widget?.children ?? [];
    const { template } = widget?.props ?? {};
    return [
      { widget, holder, key, parent, chain },
      ...placesIn(children, [...children.keys()], widget, chain),
      ...(template === undefined ? [] : placesIn(widget.props, ['template'], widget, chain)),
    ];
  });
}

/**
 * Lists each widget of a list and each widget inside one.
 *
 * @param widgets - A `body`, or the `children` of a layout.
 * @returns A widget before the ones inside it.
 */
export function plainPlacesOf(widgets: Json[]): PlainPlace[] {
  return placesIn(widgets, [...widgets.keys()], undefined, []);
}

function placeWithName(places: PlainPlace[], name: string): PlainPlace {
  const place = places.find(({ widget }) => nameOf(widget) === name);
  if (place === undefined) {
    throw new PlainFault('UNKNOWN_WIDGET');
  }
  return place;
}

function check(isRight: boolean, code: string): void {
  if (!isRight) {
    throw new PlainFault(code);
  }
}

/** Puts a key into an object at a position among its keys. */
function withKeyAt(object: Json, position: number, key: string, value: Json): Json {
  const entries = Object.entries(object);
  entries.splice(position, 0, [key, value]);
  return Object.fromEntries(entries);
}

const positionOfKey = (object: Json, key: string): number => Object.keys(object).indexOf(key);

/** Adds the children or the row template of the old widget, when the new one does not have it. */
function withOldWidgets(widget: Json, old: Json): Json {
  if (widget.kind === 'layout' && widget.children === undefined) {
    return withKeyAt(widget, positionOfKey(old, 'children'), 'children', old.children);
  }
  if (widget.type === 'repeater' && widget.props?.template === undefined) {
    const { template } = old.props;
    const position = positionOfKey(old.props, 'template');
    const props = withKeyAt(widget.props ?? {}, position, 'template', template);
    return widget.props === undefined
      ? withKeyAt(widget, positionOfKey(old, 'props'), 'props', props)
      : { ...widget, props };
  }
  return widget;
}

function upsertPlainly(body: Json[], { widget, after, before, parent }: Json): void {
  const places = plainPlacesOf(body);
  const name = nameOf(widget);
  const names = plainPlacesOf([widget])
    .map((place) => nameOf(place.widget))
    .filter((nameInside) => nameInside !== undefined);
  check(new Set(names).size === names.length, 'DUPLICATE_NAME');
  const target = places.find((place) => name !== undefined && nameOf(place.widget) === name);
  const siblingName = after ?? before;
  const isOutside = ({ chain }: PlainPlace) => !chain.includes(target?.widget);

  const hasPosition = siblingName !== undefined || parent !== undefined;
  check(!hasPosition || target?.key !== 'template', 'INVALID_POSITION');
  const layout = parent === undefined ? undefined : placeWithName(places, parent);
  check(layout === undefined || isOutside(layout), 'INVALID_POSITION');
  check(layout === undefined || layout.widget.kind === 'layout', 'INVALID_POSITION');
  const sibling = siblingName === undefined ? undefined : placeWithName(places, siblingName);
  check(sibling === undefined || isOutside(sibling), 'INVALID_POSITION');
  check(sibling?.key !== 'template', 'INVALID_POSITION');
  check(
    sibling === undefined || layout === undefined || sibling.parent === layout.widget,
    'INVALID_POSITION',
  );

  const isNewLayout = widget.kind === 'layout' && target?.widget.kind !== 'layout';
  check(!isNewLayout || widget.children !== undefined, 'MISSING_KEY');
  const namesInside = plainPlacesOf([widget])
    .slice(1)
    .map((place) => nameOf(place.widget));
  const namesOutside = places.filter(isOutside).map((place) => nameOf(place.widget));
  check(
    namesInside.every((name) => name === undefined || !namesOutside.includes(name)),
    'DUPLICATE_NAME',
  );
  const isRepeater = target?.widget.type === 'repeater';
  const isFullLayout = (target?.widget.children?.length ?? 0) > 0;
  check(!isRepeater || widget.type === 'repeater', 'INVALID_VALUE');
  check(!isFullLayout || widget.kind === 'layout', 'INVALID_VALUE');

  const newWidget = target === undefined ? widget : withOldWidgets(widget, target.widget);
  const isChildAlready = sibling === undefined && target?.parent === layout?.widget;
  if (target !== undefined && (!hasPosition || (parent !== undefined && isChildAlready))) {
    target.holder[target.key] = newWidget;
    return;
  }
  target?.holder.splice(target.key, 1);
  if (sibling === undefined) {
    (layout === undefined ? body : layout.widget.children).push(newWidget);
    return;
  }
  const position = sibling.holder.indexOf(sibling.widget) + (after === undefined ? 0 : 1);
  sibling.holder.splice(position, 0, newWidget);
}

function setPropsPlainly({ widget }: PlainPlace, props: Json): void {
  for (const [name, value] of Object.entries(props)) {
    if (value === null) {
      check(name !== 'template' || widget.type !== 'repeater', 'INVALID_POSITION');
      check(widget.props !== undefined && Object.hasOwn(widget.props, name), 'UNKNOWN_PATH');
      delete widget.props[name];
    } else {
      widget.props ??= {};
      widget.props[name] = value;
    }
  }
}

/**
 * Applies an operation on a widget to a document in the most simple way: it writes into the
 * document.
 *
 * @param document - A copy of the document that nobody else uses.
 * @param operation - The operation. The document has its page, and no two widgets have one name.
 * @throws A `PlainFault` with the code of the issue.
 */
export function applyWidgetPlainly(document: Json, operation: Json): void {
  const [collection, id] = (operation.page ?? operation.dialog).split('.');
  const surface = document[collection][id];
  check(surface !== undefined, collection === 'pages' ? 'UNKNOWN_PAGE' : 'UNKNOWN_DIALOG');
  const { body } = surface;
  const newOperation = structuredClone(operation);
  if (operation.op === 'upsertWidget') {
    upsertPlainly(body, newOperation);
    return;
  }
  const place = placeWithName(plainPlacesOf(body), operation.uid);
  if (operation.op === 'setProps') {
    setPropsPlainly(place, newOperation.props);
    return;
  }
  check(place.key !== 'template', 'INVALID_POSITION');
  place.holder.splice(place.key, 1);
}
