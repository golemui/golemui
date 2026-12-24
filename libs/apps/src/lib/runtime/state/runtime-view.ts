import type { FormEvent } from '@golemui/core';
import type { AppRuntimeView, AppSurfaceView } from '../app-runtime-view.js';
import { jsonCopyOf } from '../json-copy.js';
import type { OpenForm } from '../surface/surface.js';

/** Gives the list of the pages and dialogs for a component, see `createSurfaceViews`. */
export type SurfaceViews = () => readonly AppSurfaceView[];

/** What a component draws beside the form. */
export type SurfaceDetails = Pick<AppSurfaceView, 'title' | 'focusHeading'>;

/**
 * Creates the function `surfaces()` of a view. A component compares the results with `===`, so the
 * function gives the same list and the same objects while nothing in them changes.
 *
 * @param forms - The open forms now, the page first.
 * @param detailsOf - The other facts of a page or dialog.
 * @returns The function `surfaces()`.
 */
export function createSurfaceViews(
  forms: () => readonly OpenForm[],
  detailsOf: (form: OpenForm) => SurfaceDetails,
): SurfaceViews {
  let views: readonly AppSurfaceView[] = [];
  return () => {
    const next = forms().map((form) => {
      const { title, focusHeading } = detailsOf(form);
      const view: AppSurfaceView = {
        id: form.id,
        kind: form.kind,
        key: form.viewKey(),
        ...(title === undefined ? {} : { title }),
        store: form.store,
        health: form.health(),
        focusHeading,
      };
      return views.find((known) => isSameView(known, view)) ?? view;
    });
    if (next.length !== views.length || next.some((view, index) => view !== views[index])) {
      views = next;
    }
    return views;
  };
}

function isSameView(first: AppSurfaceView, second: AppSurfaceView): boolean {
  return (
    first.key === second.key &&
    first.title === second.title &&
    first.store === second.store &&
    first.health === second.health &&
    first.focusHeading === second.focusHeading
  );
}

/** An event of a widget with what its text in the compiled page says. */
export type SurfaceFormEvent = {
  /** The event with no state, such as `click`. */
  readonly event: string;
  /** The reference to the handler, or the name of the event of the host. */
  readonly name: string;
  readonly formEvent: FormEvent;
};

/**
 * Creates the two methods that a component calls for an event and for a submit.
 *
 * @param forms - The open forms now.
 * @param run - The queue of the runtime.
 * @param calls - What the runtime does. An event `load` that came before does not arrive.
 * @returns The two methods of the view.
 */
export function createFormCalls(
  forms: () => readonly OpenForm[],
  run: (task: () => void) => void,
  calls: {
    onEvent(form: OpenForm, event: SurfaceFormEvent): void;
    onSubmit(form: OpenForm): void;
  },
): Pick<AppRuntimeView, 'handleFormEvent' | 'handleFormSubmit'> {
  // The page can be gone when the queue comes to the call, so the search is a part of the task.
  const withForm = (key: string, call: (form: OpenForm) => void) =>
    run(() => {
      const form = forms().find((open) => open.viewKey() === key);
      if (form !== undefined) {
        call(form);
      }
    });
  return {
    handleFormEvent(key, event) {
      // The copy is made now, because the call can wait while the host changes the object.
      const formEvent = { ...event, detail: copyOfDetail(event.detail) };
      withForm(key, (form) => {
        const compiled = form.eventOf(formEvent.name);
        if (compiled === undefined) {
          return;
        }
        if (compiled.event !== 'load' || form.isFirstLoadEvent(formEvent.widget.uid)) {
          calls.onEvent(form, { ...compiled, formEvent });
        }
      });
    },
    handleFormSubmit: (key) => withForm(key, calls.onSubmit),
  };
}

/**
 * Copies a detail that is JSON, such as the row of a table. The row can be a part of the data of a
 * source, and a host that writes into it must not change the source.
 */
function copyOfDetail(detail: unknown): unknown {
  const copy = detail === undefined ? undefined : jsonCopyOf(detail, 'leaveOut');
  return copy?.ok === true ? copy.value : detail;
}
