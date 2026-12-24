import type { FormEventRow, State } from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppWidgetError } from '../app-runtime-issue.js';
import type { AppHealth } from '../app-runtime-view.js';
import type { SurfaceEvent } from '../compile/compile-surface.js';

/**
 * One open page or dialog with its form. The parts of a running app read and change a form only
 * through this object, and never through its store.
 */
export type Surface = {
  readonly key: string;
  readonly id: string;
  readonly kind: 'page' | 'dialog';
  /**
   * The values as a request, a submit and the host get them. A hidden input has no key. An input
   * with no value is `null`, and a date with a time has its time zone.
   */
  data(): JsonObject;
  /**
   * Writes the data of the source of a draft. The first call gives the start values. A later call
   * keeps the text in each input that the user changed.
   *
   * @returns `false` when the data makes too many widgets. Then nothing is written. When the first
   * call gives `false`, the page or dialog shows an error view and sends nothing.
   */
  fill(data: JsonObject): boolean;
  /**
   * What the user changed, for a later visit of the page. It is empty when nothing changed. A part
   * keeps it and does not read it: the form of the later visit gets it as `typedText` of its page. It
   * never has the value of an input whose `autocomplete` names a secret value. An input of the type
   * `otp` or `password` with no such `autocomplete` counts as each other input. The later visit
   * takes a secret value that the user did not change from its new data. It is `null` there when
   * nothing says which record a row is: a changed row with no `id`, in a list where the user also
   * added or removed a row.
   */
  typedText(): JsonObject;
  /**
   * `true` when a visible input differs from the values of the last `fill` or the last `markSaved`,
   * and when it has a text that it refused, such as half a date. Before both, it compares with the
   * values of the creation.
   */
  hasUnsavedChanges(): boolean;
  /** Makes values that a request sent the new start values. A text typed after it is a change. */
  markSaved(data: JsonObject): void;
  /**
   * The widgets that have an error now, in the order of the document. It is the same list until
   * one of them changes.
   */
  widgetErrors(): readonly AppWidgetError[];
  /**
   * Writes the values of some inputs, as if the user changed them. It starts no handler. A path
   * with no input gives a warning.
   *
   * @param values - The key is the path of an input, with dots and with the index of a row.
   */
  setData(values: { readonly [path: string]: JsonValue }): void;
  /**
   * Shows the messages of a server at the inputs. A message for a path with no visible input gives a
   * warning. `null` removes the message of an input.
   *
   * @param errors - The key is the path of an input.
   * @param sent - The data that the server refused. An input that has another value now gets no
   * message, because the user changed it already.
   */
  setErrors(
    errors: { readonly [path: string]: string | readonly string[] | null },
    sent: JsonObject,
  ): void;
  /**
   * Changes a prop of a widget until the document changes that prop. A name that no widget has gives
   * a warning.
   *
   * @param uid - The name of the widget: its `uid`, or the `path` of an input with no `uid`.
   * @param row - The row of the event. A widget of the same repeater changes only in this row, and
   * nothing changes when the row is gone. With no row, and for a widget outside of this repeater,
   * the widget of each row changes, also of a row that comes later. A row that comes later in another
   * repeater of the same outer row does not get the prop. A prop of one row stays at its index when a
   * reload brings the rows in another order.
   */
  setProp(uid: string, prop: string, value: JsonValue, row?: FormEventRow): void;
  /**
   * Shows the messages of each input.
   *
   * @returns `false` when the form must send nothing: it is not valid, it shows an error view, its
   * last computation was too large, or the source of its draft gave no data yet.
   */
  validate(): boolean;
};

/** What the runtime itself reads from a page or dialog, beside what the parts read. */
export type OpenForm = Surface & {
  /**
   * The key for the component. It changes one time after a widget whose code did not load, and at
   * each `clear`, because half a date of the other record is only in the web component.
   */
  viewKey(): string;
  readonly store: FormStore;
  /** The health for the component and for `onHealth`. It is the same object until it changes. */
  health(): AppHealth;
  /**
   * Does the work after a change of the form: it reports each new fault, loads the code of the
   * widgets one more time after a failure, and gives the changed props to new rows.
   */
  settle(): void;
  /**
   * Reads the text that the form component gives as the name of an event.
   *
   * @returns `undefined` for a text that no `on` of the page has.
   */
  eventOf(text: string): SurfaceEvent | undefined;
  /**
   * The source of the draft has no data any more, for example for another record. The form is empty and
   * read-only again until the next `fill`, and the text of the user is gone.
   */
  clear(): void;
  /**
   * `true` for the first event `load` of a widget. A component sends it again after a new start.
   */
  isFirstLoadEvent(uid: string): boolean;
  /** Gives the form new values for the names that its expressions read. */
  setValues(values: State['meta']): void;
  /** The language of the translator changed. */
  languageChanged(lang: string): void;
  /** Shows the error view of the host before the form. `null` ends it. */
  setHostError(error: AppHealth | null): void;
  /** The page or dialog is gone. Its form sends no submit any more. */
  close(): void;
};
