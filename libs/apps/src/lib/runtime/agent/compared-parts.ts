import { childPointer } from '../../decode/json-pointer.js';
import type { AppCatalog, AppPropShape } from '../../catalog/app-catalog.js';
import type { AppDialog, AppPage } from '../../format/app-document.js';
import type { AppLayoutWidget, AppWidget } from '../../format/app-widget.js';
import { nameOfWidget } from '../../validate/check-names.js';
import { splitKeyInState } from '../../validate/validation.js';
import { handlerIdOf, idOfReference } from '../state/app-scope.js';
import { type DocumentReader, everyWidget, type SurfaceReference } from './document-reader.js';

/** One part of a document that decides what a page or a dialog sends, when and where. */
export type ComparedPart = {
  /** What the comparison compares. It leaves out the texts of a page. */
  readonly value: unknown;
  /** The JSON Pointers of the parts of the document that the value comes from. */
  readonly places: readonly string[];
  /** The names of the widgets whose change the host sees, for a page or a dialog. */
  readonly widgets?: ReadonlySet<string>;
  /**
   * What decides what a click sends, and what the user reads on the button. The rest of a page only
   * says what a widget lists and if a button is there. A dialog counts completely.
   */
  readonly valueForClick?: unknown;
};

/** The compared parts by a key that is equal in both documents. */
export type ComparedParts = ReadonlyMap<string, ComparedPart>;

/**
 * Gives the JSON Pointer of a page or a dialog.
 *
 * @param reference - For example `pages.order`.
 * @returns For example `/pages/order`.
 */
export function pointerOfSurface(reference: SurfaceReference): string {
  const [list] = reference.split('.', 1);
  return childPointer(childPointer('', list), idOfReference(reference));
}

/** What a layout says about its look, and what counts in another place. */
const UNCOUNTED_KEYS_OF_LAYOUT: ReadonlySet<string> = new Set([
  'kind',
  'type',
  'uid',
  'size',
  'props',
  'on',
  'children',
]);

/** The keys that say if the user can press a widget. */
const CONDITIONS_OF_WIDGET: ReadonlySet<string> = new Set(['include', 'exclude', 'disabled']);

/** One widget of a page that counts. */
type CountedWidget = {
  /** A layout has no children here, except when the user presses it to start a counted handler. */
  readonly widget: AppWidget;
  /** The conditions of each layout around it, the outermost one first. */
  readonly conditions: readonly object[];
};

const hasEvent = ({ on = {} }: AppWidget) => Object.keys(on).length > 0;

/**
 * Names the events of a layout that the user can start with a press on its content. A part of the
 * layout itself sends `change`, such as the label of a tab, and that text is in the props.
 */
const eventsOfContent = ({ on = {} }: AppWidget) =>
  Object.entries(on).flatMap(([event, handler]) =>
    splitKeyInState(event).name === 'change' ? [] : [handler],
  );

/** Gives each key of a layout that can hide what is inside it, also a key of a later version. */
function conditionsOf(layout: AppWidget): object[] {
  const entries = Object.entries(layout).filter(
    ([key]) => !UNCOUNTED_KEYS_OF_LAYOUT.has(splitKeyInState(key).name),
  );
  return entries.length === 0 ? [] : [Object.fromEntries(entries)];
}

/**
 * Finds the widgets of a page that decide what the page sends: each one that is no layout and no
 * display widget, and each one with an event. The rest is what the user only reads. A repeater is
 * one input with its complete row.
 *
 * @param hasContent - Says if the content of a layout with an event counts. The user can press the
 * layout at the text inside it.
 */
function countedWidgetsOf(
  widgets: readonly AppWidget[],
  hasContent: (layout: AppWidget) => boolean,
  conditions: readonly object[] = [],
): [name: string, counted: CountedWidget][] {
  return widgets.flatMap((widget) => {
    const isOnlyRead = widget.kind === 'display' || widget.kind === 'layout';
    const { children = [] } = widget as Partial<AppLayoutWidget>;
    const counted =
      widget.kind === 'layout' && !hasContent(widget) ? { ...widget, children: [] } : widget;
    const own: [string, CountedWidget][] =
      isOnlyRead && !hasEvent(widget)
        ? []
        : [[nameOfWidget(widget) as string, { widget: counted, conditions }]];
    return widget.kind === 'layout'
      ? [
          ...own,
          ...countedWidgetsOf(children, hasContent, [...conditions, ...conditionsOf(widget)]),
        ]
      : own;
  });
}

/**
 * Names the inputs that share a value, in the order of the page. The first one of a path gives the
 * default value and the validator, so their order counts. The row of a repeater is a part of its
 * value.
 */
function inputsOfSharedValues(counted: readonly (readonly [string, CountedWidget])[]): string[] {
  const inputs = counted.flatMap(([name, { widget }]) =>
    widget.kind === 'input' ? [{ name, path: widget.path }] : [],
  );
  const countOf = new Map<string, number>();
  for (const { path } of inputs) {
    path.split('.').forEach((_, index, keys) => {
      const pathAround = keys.slice(0, index + 1).join('.');
      countOf.set(pathAround, (countOf.get(pathAround) ?? 0) + 1);
    });
  }
  const paths = new Set(inputs.map(({ path }) => path));
  const isBelowOther = (path: string) =>
    path
      .split('.')
      .some((_, index, keys) => index > 0 && paths.has(keys.slice(0, index).join('.')));
  return inputs
    .filter(({ path }) => (countOf.get(path) as number) > 1 || isBelowOther(path))
    .map(({ name }) => name);
}

/**
 * Names the widgets whose change the host sees for a page. Only a display widget with no event
 * stays away, because the user only reads it. A layout can hide what is inside it.
 */
function namesOfCounted(widgets: readonly AppWidget[]): string[] {
  return widgets.flatMap((widget) => {
    const inLayout = widget.kind === 'layout' ? namesOfCounted(widget.children) : [];
    const [, ...inRow] = widget.kind === 'layout' ? [] : [...everyWidget([widget])];
    const isShown = widget.kind !== 'display' || hasEvent(widget);
    return [...(isShown ? [widget] : []), ...inRow]
      .map((each) => nameOfWidget(each) as string)
      .concat(inLayout);
  });
}

/** Gives the states whose name is in a text. It can give one state too many, never one too few. */
function statesNamedIn(text: string, { states = {} }: AppPage | AppDialog): [string, unknown][] {
  return Object.entries(states).filter(([name]) => text.includes(name));
}

/** Says if a prop is a list and nothing else, such as a text. */
function isList({ type }: AppPropShape): boolean {
  const types = [type ?? []].flat();
  return types.includes('array') && types.every((each) => each === 'array' || each === 'null');
}

/**
 * Gives the props that the user reads on a widget before the click there. The one list with an
 * expression is left out for a display widget, also its variants for a state, because it has the
 * rows. The user presses a row, and the row brings its own data.
 */
function pressedPropsOf({ kind, type, props = {} }: AppWidget, catalog: AppCatalog): object {
  const shapes = catalog[type]?.props ?? {};
  const nameOf = (key: string) => splitKeyInState(key).name;
  const isExpressionOfList = ([key, value]: [string, unknown]) =>
    typeof value === 'string' && Object.hasOwn(shapes, nameOf(key)) && isList(shapes[nameOf(key)]);
  const entries = Object.entries(props);
  const lists = entries.filter(isExpressionOfList);
  return kind === 'display' && new Set(lists.map(([key]) => nameOf(key))).size === 1
    ? Object.fromEntries(entries.filter((entry) => !lists.includes(entry)))
    : props;
}

/** Finds each widget inside a layout whose content starts an event. The user reads it there. */
function pressedContentIn(widget: AppWidget): ReadonlySet<AppWidget> {
  return new Set(
    [...everyWidget([widget])].flatMap((each) =>
      each.kind === 'layout' && eventsOfContent(each).length > 0
        ? [...everyWidget(each.children)]
        : [],
    ),
  );
}

/**
 * Gives what counts of some widgets for a click. See `ComparedPart.valueForClick`.
 *
 * @param catalog - The catalog of the host.
 * @param part - The page or the dialog, for its states.
 * @param counted - The widgets.
 * @param hasData - `true` when the click also reads the data of the inputs. Only then it matters
 * which inputs are there, what the user reads next to them, and if they are valid.
 */
function valueForClickOf(
  catalog: AppCatalog,
  part: AppPage | AppDialog,
  counted: readonly (readonly [name: string, counted: CountedWidget])[],
  hasData: boolean,
): unknown {
  const isInput = ({ kind }: AppWidget) => kind === 'input';
  const isCounted = (widget: AppWidget, name: string) =>
    name === 'on' ||
    (name === 'label' && hasEvent(widget)) ||
    (widget.kind === 'action'
      ? !CONDITIONS_OF_WIDGET.has(name)
      : isInput(widget) && hasData && name !== 'props');
  const widgets = counted.map(([, { widget, conditions }]) => {
    const pressedContent = pressedContentIn(widget);
    const countedPartsOf = (each: AppWidget) => [
      ...Object.entries(each).filter(([key]) => isCounted(each, splitKeyInState(key).name)),
      ...(!isInput(each) && hasEvent(each) ? [pressedPropsOf(each, catalog)] : []),
    ];
    return [
      hasData && isInput(widget) ? conditions : [],
      [...everyWidget([widget])].map((each) =>
        pressedContent.has(each) ? each : countedPartsOf(each),
      ),
    ];
  });
  return { widgets, states: statesNamedIn(JSON.stringify(widgets), part) };
}

/** Names what the user can press, in the order of the page. It has the buttons of a row too. */
function namesInOrder(body: readonly AppWidget[]): string[] {
  return [...everyWidget(body)]
    .filter((widget) => widget.kind === 'action' || (widget.kind !== 'input' && hasEvent(widget)))
    .map((widget) => nameOfWidget(widget) as string);
}

/** Gives the part of a page or a dialog itself, without its handlers and its sources. */
function contentOf(
  reader: DocumentReader,
  reference: SurfaceReference,
  part: AppPage | AppDialog,
): ComparedPart {
  const places = [pointerOfSurface(reference)];
  const { title, states = {}, body, ...otherKeys } = part;
  // The order of the states decides which one of two active states wins.
  const keys = { ...otherKeys, states: Object.entries(states) };
  if (reference.startsWith('dialogs.')) {
    const names = [...everyWidget(body)].map((widget) => nameOfWidget(widget) as string);
    const value = { ...keys, title, body };
    return { value, places, widgets: new Set(names), valueForClick: value };
  }
  const { hasSecretInput } = reader.protectionOf(reference);
  const startsProtected = (layout: AppWidget) =>
    eventsOfContent(layout).some((name) => {
      const id = handlerIdOf(name);
      return hasSecretInput || (id !== undefined && reader.requestsOfHandler(id).size > 0);
    });
  const counted = countedWidgetsOf(body, startsProtected);
  return {
    value: {
      ...keys,
      widgets: Object.fromEntries(counted),
      order: namesInOrder(body),
      sharedValues: inputsOfSharedValues(counted),
    },
    places,
    widgets: new Set(namesOfCounted(body)),
    valueForClick: valueForClickOf(reader.rules.catalog, part, counted, false),
  };
}

/**
 * Gives what counts of a page or a dialog itself, without its handlers and its sources.
 *
 * @param reader - The document.
 * @param reference - The page or the dialog.
 * @returns The part, the same object at each call. `undefined` when the document has no such page
 * or dialog.
 */
export function contentOfSurface(
  reader: DocumentReader,
  reference: SurfaceReference,
): ComparedPart | undefined {
  const part = reader.surface(reference);
  return part && reader.once(`content of ${reference}`, () => contentOf(reader, reference, part));
}

/** Some widgets of a page or a dialog, with the states that decide something for them. */
type WidgetsWithStates = Pick<ComparedPart, 'value' | 'widgets' | 'valueForClick'>;

/** Names each layout around one of the widgets, because it can hide the widget. */
function layoutsAround(widgets: readonly AppWidget[], names: ReadonlySet<string>): string[] {
  return widgets.flatMap((widget) => {
    if (widget.kind !== 'layout') {
      return [];
    }
    const inner = layoutsAround(widget.children, names);
    const isAround =
      inner.length > 0 || widget.children.some((child) => names.has(nameOfWidget(child) as string));
    return isAround ? [nameOfWidget(widget) as string, ...inner] : [];
  });
}

function withTheirStates(
  catalog: AppCatalog,
  part: AppPage | AppDialog,
  counted: readonly (readonly [name: string, counted: CountedWidget])[],
): WidgetsWithStates {
  const all = [...everyWidget(counted.map(([, { widget }]) => widget))];
  const names = all.map((widget) => nameOfWidget(widget) as string);
  return {
    value: {
      widgets: Object.fromEntries(counted),
      states: statesNamedIn(JSON.stringify(counted), part),
      sharedValues: inputsOfSharedValues(counted),
    },
    widgets: new Set([...names, ...layoutsAround(part.body, new Set(names))]),
    valueForClick: valueForClickOf(catalog, part, counted, true),
  };
}

/**
 * Gives the inputs of a page, for another part of the document that reads its data.
 *
 * @param reader - The document.
 * @param reference - The page.
 * @returns The part, the same object at each call. `undefined` when the document has no such page.
 */
export function inputsOfSurface(
  reader: DocumentReader,
  reference: SurfaceReference,
): ComparedPart | undefined {
  const part = reader.surface(reference);
  return (
    part &&
    reader.once(`inputs of ${reference}`, () => ({
      ...withTheirStates(
        reader.rules.catalog,
        part,
        countedWidgetsOf(part.body, () => false).filter(
          ([, { widget }]) => widget.kind === 'input',
        ),
      ),
      places: [pointerOfSurface(reference)],
    }))
  );
}

/** Lists the handlers that a widget of a page or dialog starts, also with a widget of its row. */
function handlersStartedBy(widget: AppWidget, submit: string | undefined): ReadonlySet<string> {
  // Each widget inside a layout is one of its own.
  const parts = widget.kind === 'layout' ? [widget] : [...everyWidget([widget])];
  const names = parts.flatMap((part) => [
    ...Object.values(part.on ?? {}),
    ...(submit !== undefined && part.kind === 'action' && part.actionType === 'submit'
      ? [submit]
      : []),
  ]);
  return new Set(names.flatMap((name) => handlerIdOf(name) ?? []));
}

/** What starts a handler in one page or dialog. */
export type Starters = {
  readonly surface: SurfaceReference;
  /** The widgets that send the event, and the buttons that submit the page. */
  readonly compared: ComparedPart;
  /** `true` for a handler that starts only after the form of the page is valid. */
  readonly needsValidForm: boolean;
};

/**
 * Finds what the user presses or changes to start each handler.
 *
 * @param reader - The document.
 * @returns The starters by the id of the handler, the same object at each call.
 */
export function startersOf(reader: DocumentReader): ReadonlyMap<string, readonly Starters[]> {
  return reader.once('the starters of each handler', () => {
    const hasContent = (layout: AppWidget) => eventsOfContent(layout).length > 0;
    const starters = new Map<string, Starters[]>();
    for (const surface of reader.surfaces) {
      const part = reader.surface(surface) as AppPage | AppDialog;
      const submit = 'on' in part ? part.on?.submit : undefined;
      const widgets = new Map(
        reader.handlersOf(surface).map((id): [string, [string, CountedWidget][]] => [id, []]),
      );
      for (const [name, counted] of countedWidgetsOf(part.body, hasContent)) {
        for (const id of handlersStartedBy(counted.widget, submit)) {
          widgets.get(id)?.push([name, counted]);
        }
      }
      for (const [id, startedBy] of widgets) {
        const places = [pointerOfSurface(surface)];
        const compared = { ...withTheirStates(reader.rules.catalog, part, startedBy), places };
        const needsValidForm = submit !== undefined && handlerIdOf(submit) === id;
        starters.set(id, [...(starters.get(id) ?? []), { surface, compared, needsValidForm }]);
      }
    }
    return starters;
  });
}
