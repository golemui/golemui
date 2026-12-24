import type { FormWidget, LayoutWidget } from '@golemui/core';
import { WidgetRegistry } from '@golemui/core/internals';
import type { AppSurfaceView } from '../runtime/app-runtime-view.js';

/** The code of the widgets of one page or dialog. */
export type WidgetLoad = {
  /**
   * `true` when the component can draw the page or dialog. It is `true` from the start when the
   * code of each widget is there already, and it never becomes `false` again.
   */
  readonly ready: boolean;
  /**
   * Loads the code that is missing, and calls the listener one time when `ready` is `true`. With
   * `ready` already, it calls the listener at once. Call it only in a browser.
   *
   * @returns The function that ends the wait. Call it when the page or dialog goes away.
   */
  whenReady(listener: () => void): () => void;
};

/** A slow server must not hide the complete page because of one widget. */
const LONGEST_WAIT_IN_MILLISECONDS = 2000;

/**
 * The pages and dialogs whose wait ended one time. The runtime draws one again with another key
 * when the code of a widget did not load, and it must not disappear for a second wait.
 */
const storesAfterWait = new WeakSet<AppSurfaceView['store']>();

/**
 * Loads the code of all widgets of a page or dialog, so that it appears complete. `ready` becomes
 * `true` when each loader ended, also with an error: the form loads such a widget again and reports
 * the second error. After two seconds `ready` is `true` in any case, and a widget whose code comes
 * later appears later. A page or dialog waits only one time: when the runtime draws it again after
 * a failed load, `ready` is `true` from the start.
 *
 * @param surface - The page or dialog. Its store has the widgets, also the ones that are hidden and
 * the ones inside a repeater.
 * @param widgetLoaders - The loaders of the widget set and of the host, by widget type.
 * @returns The load. It starts with `whenReady`.
 */
export function loadSurfaceWidgets(
  surface: AppSurfaceView,
  widgetLoaders: { readonly [type: string]: () => Promise<unknown> },
): WidgetLoad {
  const registry = new WidgetRegistry<unknown>();
  registry.setWidgetLoaders(widgetLoaders);
  // A type with no loader has no code to wait for. The form reports it.
  const types = widgetTypesOf(surface).filter(
    (type) => Object.hasOwn(widgetLoaders, type) && widgetLoaders[type] !== undefined,
  );
  const missingTypes = () => types.filter((type) => registry.getIfLoaded(type) === undefined);
  let ready = storesAfterWait.has(surface.store) || missingTypes().length === 0;

  return {
    get ready() {
      return ready;
    },
    whenReady(listener) {
      const typesToLoad = ready ? [] : missingTypes();
      if (typesToLoad.length === 0) {
        ready = true;
        listener();
        return () => undefined;
      }

      let waits = true;
      const endWait = () => {
        waits = false;
        clearTimeout(timer);
      };
      const becomeReady = () => {
        if (waits) {
          endWait();
          ready = true;
          storesAfterWait.add(surface.store);
          listener();
        }
      };
      const timer = setTimeout(becomeReady, LONGEST_WAIT_IN_MILLISECONDS);
      // One call for each type, because one call for all of them ends at the first error.
      void Promise.allSettled(typesToLoad.map((type) => registry.preloadWidgets([type]))).then(
        becomeReady,
      );
      return endWait;
    },
  };
}

/** The type of each widget in the definition, one time. */
function widgetTypesOf(surface: AppSurfaceView): string[] {
  const types = new Set<string>();
  const visit = (widget: FormWidget<string>): void => {
    types.add(widget.type);
    if (widget.kind === 'layout') {
      widget.children.forEach(visit);
    }
    if (widget.kind === 'input' && widget.type === 'repeater') {
      // A decoded repeater always has the layout of its rows here.
      visit((widget.props as { template: LayoutWidget<string> }).template);
    }
  };
  visit(surface.store.getState().formDef.form);
  return [...types];
}
