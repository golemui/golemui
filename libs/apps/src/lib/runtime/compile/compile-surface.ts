import type { AppCatalog } from '../../catalog/app-catalog.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../../decode/decode-widget.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppStates } from '../../format/app-document.js';
import type { AppWidget } from '../../format/app-widget.js';
import { nameOfWidget } from '../../validate/check-names.js';
import { shapeOfSurface, type SurfaceShape } from './surface-shape.js';

/** The parts of a page, of a dialog or of one page body that make its form. */
export type SurfaceToCompile = {
  readonly states?: AppStates;
  /** Each widget has a name, see `nameWidgets`. */
  readonly body: readonly AppWidget[];
};

/** What the text in `on` of a compiled widget says. */
export type SurfaceEvent = {
  /** The name of the event with no state, such as `click`. */
  readonly event: string;
  /** The reference to the handler, or the name of the event of the host. */
  readonly name: string;
};

/** A page as the form engine reads it, with what the runtime needs beside it. */
export type CompiledSurface = {
  readonly formDef: { readonly states: AppStates; readonly form: readonly object[] };
  /** The event of each text that the compile wrote into `on`. */
  readonly events: ReadonlyMap<string, SurfaceEvent>;
  readonly shape: SurfaceShape;
  /** The JSON Pointer of each widget from the page, by its name. */
  readonly pointers: ReadonlyMap<string, string>;
  /** Each widget as the document has it, by its name. */
  readonly widgets: ReadonlyMap<string, AppWidget>;
  /** Each input is read-only until the values say that the page is filled. */
  readonly hasLock: boolean;
};

/**
 * The name under which the lock reads if the page is filled. The validator lets no author read it.
 */
export const LOCK_ROOT = 'draft';
const LOCK_CONDITION = `$${LOCK_ROOT}.isFilled !== true`;
/** A state of an author starts with a letter, so no state of a page has this name. */
const LOCK_STATE = '$draft';

type Compilation = {
  readonly events: Map<string, SurfaceEvent>;
  readonly pointers: Map<string, string>;
  readonly widgets: Map<string, AppWidget>;
  /** The key that makes an input read-only, for a page with a lock. */
  readonly lockKey: string | undefined;
};

/**
 * Gives the state of the lock a name with more parts than each state of the author. The form uses
 * the value of the state with the most parts, so the lock wins against each `readonly` of the
 * author, and no expression of the author changes.
 */
function nameOfLockState(states: AppStates): string {
  // `Math.max(...parts)` throws for a page with very many states.
  const mostParts = Object.keys(states).reduce(
    (most, state) => Math.max(most, state.split(':').length),
    0,
  );
  return Array.from({ length: mostParts + 1 }, () => LOCK_STATE).join(':');
}

/** Writes the event into the text, because the form gives the runtime only this text. */
function compiledEvents(on: { [event: string]: string }, { events }: Compilation) {
  const compiled = Object.entries(on).map(([key, name]) => {
    const [event] = key.split('.');
    let text = `${key}:${name}`;
    // A state and a name can both hold a `:`, so two pairs can give one text.
    for (let known = events.get(text); known !== undefined; known = events.get(text)) {
      if (known.event === event && known.name === name) {
        break;
      }
      text += ' ';
    }
    events.set(text, { event, name });
    return [key, text];
  });
  return Object.fromEntries(compiled);
}

function compiledWidget(widget: AppWidget, pointer: string, compilation: Compilation): object {
  const uid = nameOfWidget(widget) as string;
  compilation.pointers.set(uid, pointer);
  compilation.widgets.set(uid, widget);
  const compiled: { [key: string]: unknown } = { ...widget, uid };
  if (widget.on !== undefined) {
    compiled['on'] = compiledEvents(widget.on, compilation);
  }
  if (widget.kind === 'layout') {
    const childrenPointer = childPointer(pointer, 'children');
    compiled['children'] = compiledWidgets(widget.children, childrenPointer, compilation);
  }
  if (widget.kind === 'input' && compilation.lockKey !== undefined) {
    compiled[compilation.lockKey] = true;
  }
  if (widget.type === REPEATER_TYPE) {
    const propsPointer = childPointer(pointer, 'props');
    const template = compiledWidget(
      widget.props?.[ROW_TEMPLATE_PROP] as AppWidget,
      childPointer(propsPointer, ROW_TEMPLATE_PROP),
      compilation,
    );
    compiled['props'] = { ...widget.props, [ROW_TEMPLATE_PROP]: template };
  }
  return compiled;
}

function compiledWidgets(
  widgets: readonly AppWidget[],
  listPointer: string,
  compilation: Compilation,
): object[] {
  return widgets.map((widget, index) =>
    compiledWidget(widget, childPointer(listPointer, index), compilation),
  );
}

/**
 * Makes the definition of a form from the body of a page. It writes the name of each widget as its
 * uid and the event into each value of `on`, and it keeps each other value and the order of the
 * states.
 *
 * @param surface - The parts of a page that the validator accepted.
 * @param catalog - The catalog of the host.
 * @param hasLock - `true` for a page whose form starts with the data of a source.
 * @returns The compiled page. It shares the unchanged values with the document.
 * @example
 * const { formDef } = compileSurface({ body: [saveButton] }, catalog, false);
 * // formDef.form[0].on is { 'click.busy': 'click.busy:handlers.stop' }
 */
export function compileSurface(
  { states = {}, body }: SurfaceToCompile,
  catalog: AppCatalog,
  hasLock: boolean,
): CompiledSurface {
  const lockState = nameOfLockState(states);
  const compilation: Compilation = {
    events: new Map(),
    pointers: new Map(),
    widgets: new Map(),
    lockKey: hasLock ? `readonly.${lockState}` : undefined,
  };
  return {
    formDef: {
      states: hasLock ? { ...states, [lockState]: LOCK_CONDITION } : states,
      form: compiledWidgets(body, childPointer('', 'body'), compilation),
    },
    events: compilation.events,
    shape: shapeOfSurface(body, catalog),
    pointers: compilation.pointers,
    widgets: compilation.widgets,
    hasLock,
  };
}
