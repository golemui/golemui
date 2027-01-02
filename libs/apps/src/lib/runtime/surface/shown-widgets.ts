import type { FormWidget, State } from '@golemui/core';
import { forEachInstanceOnScreen } from '@golemui/core/internals';
import type { AppCatalog } from '../../catalog/app-catalog.js';

/**
 * Says if an input on the screen has one of the messages that the app gave to the form.
 *
 * @param state - The state of the form.
 * @param messages - The values of `injectedValidations` after the app gave the messages. A message
 * moves with its row to another path, and it stays the same object.
 * @param catalog - Says which layouts can hide their children.
 * @returns `false` when each message is gone, or at an input that is hidden or in a closed part.
 */
export function hasMessageOnScreen(
  state: State,
  messages: ReadonlySet<unknown>,
  catalog: AppCatalog,
): boolean {
  let isFound = false;
  forEachInstanceOnScreen(
    state,
    ({ path }) => {
      const message = path === undefined ? undefined : state.injectedValidations[path];
      isFound ||= Array.isArray(message) && messages.has(message);
    },
    canHideChildrenIn(catalog),
  );
  return isFound;
}

/** The `display` widgets on the screen that say something, by `uid`. */
export type DisplaysOnScreen = ReadonlyMap<string, ShownDisplay>;

/** What one widget says now. */
export type ShownDisplay = {
  /** The widget as the document has it. */
  readonly definition: Pick<FormWidget<string>, 'include' | 'props'>;
  /** The computed props that the widget cannot do without. */
  readonly props: { readonly [name: string]: unknown };
};

/**
 * Lists what the `display` widgets on the screen show.
 *
 * @param state - The state of the form.
 * @param catalog - Says which layouts can hide their children, and which props a widget cannot do
 * without. No other prop is in the list, because a widget can have no use for it, such as a table
 * with rows for its text about no rows.
 * @returns No entry for a widget that says nothing: it has an empty text, or it needs no prop, such
 * as a spinner.
 */
export function displaysOnScreen(state: State, catalog: AppCatalog): DisplaysOnScreen {
  const displays = new Map<string, ShownDisplay>();
  forEachInstanceOnScreen(
    state,
    ({ uid, source, calculated }) => {
      const { kind, required = [] } = catalog[source.type] ?? {};
      const computed: { readonly [name: string]: unknown } = calculated?.current.props ?? {};
      if (kind === 'display' && required.some((name) => !isBlank(computed[name]))) {
        const props = Object.fromEntries(required.map((name) => [name, computed[name]]));
        displays.set(uid, { definition: source, props });
      }
    },
    canHideChildrenIn(catalog),
  );
  return displays;
}

/** A layout sends `change` when the user opens one of its parts, so it can hide its children. */
function canHideChildrenIn(catalog: AppCatalog): (type: string) => boolean {
  return (type) => {
    const entry = catalog[type];
    return entry?.kind === 'layout' && entry.events.includes('change');
  };
}

function isBlank(value: unknown): boolean {
  const text = Array.isArray(value) && value.length === 0 ? '' : (value ?? '');
  return typeof text === 'string' && text.trim() === '';
}
