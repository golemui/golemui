import type { FormEventRow, State } from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppWidgetError } from '../app-runtime-issue.js';
import type { AppHealth } from '../app-runtime-view.js';
import type { CompiledSurface, SurfaceEvent } from '../compile/compile-surface.js';
import type { FollowedRows } from './followed-rows.js';
import type { DisplaysOnScreen } from './shown-widgets.js';

/** What a request sent of the data of a form. */
export type SentPaths = {
  /**
   * The paths of the sent values. One can name a complete list or a complete row, and an empty text
   * names the complete data.
   */
  readonly values: readonly string[];
  /**
   * The lists of which the request sent each row, also when it left out some values of a row. The
   * number and the order of the rows count as saved.
   */
  readonly lists: readonly string[];
};

/**
 * Values that code wrote into a form. The key is the path that it wrote, the last one at the end.
 * The value is what `data()` gave after it, so the form knows which rows the user removed later.
 */
export type WrittenValues = { readonly [path: string]: JsonObject };

/**
 * One open page or dialog with its form. The parts of a running app read and change a form only
 * through this object, and never through its store.
 */
export type Surface = {
  readonly key: string;
  readonly id: string;
  readonly kind: 'page' | 'dialog';
  /**
   * Names the record on the form. A page with a `draft` gets another text each time its source
   * starts to load another record, also when it is one that the form had before. The text has the
   * key too.
   */
  recordKey(): string;
  /**
   * The values as a request, a submit and the host get them. A hidden input has no key. An input
   * with no value is `null`, and a date with a time has its time zone.
   */
  data(): JsonObject;
  /**
   * Replaces each secret value by `'[redacted]'`. Only the args of a request, `onSubmit` and
   * `getData()` get the values of `data()` as they are.
   *
   * @param data - What `data()` gave.
   * @returns A copy, or the same object when no input of the page is secret.
   */
  redacted(data: JsonObject): JsonObject;
  /** `true` for the path of an input whose value is secret or has a secret value inside. */
  hasSecretAt(path: string): boolean;
  /** `true` when a value for the path has `'[redacted]'` in the place of a secret value. */
  writesRedactedText(path: string, value: JsonValue): boolean;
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
   * never has a secret value: the one of an input that the catalog marks as `sensitive`, or whose
   * `autocomplete` names a secret value. The later visit takes a secret value that the user did not
   * change from its new data. It is `null` there when nothing says which record a row is: a changed
   * row with no `id`, when the new data has another row at its index.
   */
  typedText(): JsonObject;
  /**
   * The paths of the values that `typedText()` gives, and of the secret ones too. A path can name a
   * complete list.
   */
  typedPaths(): readonly string[];
  /**
   * `true` when a visible input differs from the values of the last `fill` or the last `markSaved`,
   * and when it has a text that it refused, such as half a date. Before both, it compares with the
   * values of the creation.
   */
  hasUnsavedChanges(): boolean;
  /**
   * Makes values that a request sent the new start values. A text typed after it is a change, and
   * so is a value with no key. For a request that sent only a part, pass the object of
   * `sentData()`.
   */
  markSaved(data: JsonObject): void;
  /**
   * Gives the data for `markSaved` after a request that sent only a part of the form.
   *
   * @param data - What `data()` gave before the request.
   * @param paths - What the request sent of `data`.
   * @param written - The values that code wrote after `data`. One that the input still has counts
   * as saved.
   * @returns The sent values. A value that was not sent has no key, so it stays an unsaved change.
   * So does a value of a row that the start values do not have.
   */
  sentData(data: JsonObject, paths: SentPaths, written: WrittenValues): JsonObject;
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
  /** The rows that a run needs after the user added or removed other rows. */
  readonly rows: FollowedRows;
  /**
   * Shows the messages of a server at the inputs. A message for a path with no visible input gives a
   * warning. `null` removes the message of an input.
   *
   * @param errors - The key is the path of an input.
   * @param sent - The data that the server refused. An input that has another value now gets no
   * message, because the user changed it already. Pass the object that `data()` gave: the form
   * knows which rows the user removed after that call. For a copy, it compares only the values.
   * @param written - The values that code wrote after `sent`. An input in such a value is compared
   * with it, because the request can have sent it.
   * @returns A function that says if one of these messages is at an input on the screen now.
   */
  setErrors(
    errors: { readonly [path: string]: string | readonly string[] | null },
    sent: JsonObject,
    written?: WrittenValues,
  ): () => boolean;
  /**
   * Changes a prop of a widget until the document changes that prop. A name that no widget has gives
   * a warning.
   *
   * @param uid - The name of the widget: its `uid`, or the `path` of an input with no `uid`.
   * @param row - The row of the event, at its place of now. A widget of the same repeater changes
   * only in this row, and nothing changes when the row is gone. With no row, and for a widget
   * outside of this repeater, the widget of each row changes, also of a row that comes later. A row
   * that comes later in another repeater of the same outer row does not get the prop. A prop of one
   * row stays at its index when a reload brings the rows in another order.
   * @returns `false` when nothing changed, because the row is gone.
   */
  setProp(uid: string, prop: string, value: JsonValue, row?: FormEventRow): boolean;
  /**
   * Says if the user changed a value or a row after `data()` gave this object.
   *
   * @param data - The object that `data()` gave.
   * @returns `false` when only the app changed the form, for example with a step or a load. A widget
   * that changes its own value counts as the user.
   */
  isTypedAfter(data: JsonObject): boolean;
  /**
   * Shows the messages of each input.
   *
   * @param options - With `opensPart`, the closed part with the first wrong input opens, such as a
   * tab, when the user sees no wrong input. Nothing opens before the record of a draft is there. The
   * default is `false`.
   * @returns `false` when the form must send nothing: it is not valid, it shows an error view, its
   * last computation was too large, or the source of its draft gave no data yet.
   */
  validate(options?: { readonly opensPart?: boolean }): boolean;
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
  /**
   * Shows another definition of the same page or dialog, in one computation with new values for the
   * names that its expressions read. The typed text, the marks and the focus stay. A `defaultValue`
   * that the definition brings is no change of the user. A definition with another `draft` needs a
   * new form.
   *
   * @returns `true` when the form had to start again, because its first data made too many widgets.
   * The form of a draft then waits for its data.
   */
  replaceDefinition(compiled: CompiledSurface, values: State['meta']): boolean;
  /** Gives the form new values for the names that its expressions read. */
  setValues(values: State['meta']): void;
  /** See `RuntimeCore.displaysOnScreen`. */
  displaysOnScreen(): DisplaysOnScreen;
  /** The language of the translator changed. */
  languageChanged(lang: string): void;
  /** Shows the error view of the host before the form. `null` ends it. */
  setHostError(error: AppHealth | null): void;
  /** The page or dialog is gone. Its form sends no submit any more. */
  close(): void;
};
