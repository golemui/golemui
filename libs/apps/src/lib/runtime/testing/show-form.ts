import { errorCodes, FormContext, type FormEvent, widgetViewModel } from '@golemui/core';
import { instancesByUid } from '@golemui/core/internals';
import type { AppRuntimeView, AppSurfaceView } from '../app-runtime-view.js';
import type { Json } from './widgets.js';

/** Does what the form component of a binding does, with no DOM. */
export type ShownForm = {
  view(): AppSurfaceView;
  /** The computed widget. A hidden widget is `undefined`. */
  widget(uid: string): Json;
  /** The messages that the user sees at an input. */
  messages(uid: string): string[];
  /** The uids of the widgets on the screen. */
  uids(): string[];
  /** Writes a value into an input, as the widget does for the user. */
  type(uid: string, value: Json): void;
  /** Sends an event of a widget. */
  send(uid: string, event: string, detail?: unknown): void;
  /** A click on a submit button. */
  submit(): void;
  /** The code of a widget type does not load. */
  failToLoad(type?: string): void;
};

/**
 * Shows a page or a dialog of a runtime.
 *
 * @param view - The view of the runtime.
 * @param index - 0 for the page, and 1 for the dialog.
 * @returns The component. Each call reads the state of that moment.
 */
export function showForm(
  view: Pick<AppRuntimeView, 'surfaces' | 'handleFormEvent' | 'handleFormSubmit'>,
  index = 0,
): ShownForm {
  const surface = () => view.surfaces()[index];
  const context = () => {
    const formContext = new FormContext<never>();
    formContext.store = surface().store;
    return formContext;
  };
  const widget = (uid: string): Json => widgetViewModel(surface().store.getState(), uid).widget;
  return {
    view: surface,
    widget,
    messages(uid) {
      const { errors, touched } = widgetViewModel(surface().store.getState(), uid);
      return touched ? errors : [];
    },
    uids: () => [...instancesByUid(surface().store.getState().instances).keys()],
    type(uid, value) {
      const { path } = widget(uid);
      surface().store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path, data: value } });
      this.send(uid, 'change', { value });
    },
    send(uid, event, detail) {
      const formContext = context();
      const { key } = surface();
      const subscription = formContext.events$.subscribe((formEvent: FormEvent) =>
        view.handleFormEvent(key, formEvent),
      );
      formContext.emitEvent(event as never, widget(uid), detail);
      subscription.unsubscribe();
    },
    submit() {
      const formContext = context();
      const { key } = surface();
      const subscription = formContext.submit$.subscribe(() => view.handleFormSubmit(key));
      formContext.emitSubmitEvent();
      subscription.unsubscribe();
    },
    failToLoad(type = 'chart') {
      const code = errorCodes.widgetCouldNotBeLoaded;
      const message = `[${code}] Widget "${type}" could not be loaded`;
      surface().store.dispatch({
        type: 'SET_FORM_HEALTH',
        payload: { formHealth: { status: 'errored', message, code } },
      });
    },
  };
}
