import { type DotPath, type Uid, type ValidateOn } from '../shared.js';
import { type FormHealth } from './model.js';

export type INITIALIZE = {
  type: 'INITIALIZE';
  payload: { formDef: string | Record<string, any>; formName: string };
};

/**
 * Gives a form that is on the screen a new definition. The form keeps its data, its `meta`, its
 * language and what the user did. `INITIALIZE` starts the form again and keeps only the language.
 *
 * - A widget of the new definition is the widget of before when it has the same uid. It keeps its
 *   prop overrides. The value, the touched state, the validation result and the injected issues
 *   of an input belong to its path. They stay while the new definition has an input with that
 *   path. An input with another path starts as a new input. An input with no written uid has the
 *   uid `<path>-<type>`. Any other widget with no written uid has a uid from its position, so a
 *   widget that is added before it gives it another uid.
 * - An issue that a widget reported itself, such as a date that it rejected, is removed unless an
 *   input at its path has the same uid and the same type in both definitions. The store does not
 *   record which input reported the issue. So with two inputs on one path, the issue stays when
 *   one of them keeps its uid and its type.
 * - The value of an input that the new definition does not have is removed from the data, and an
 *   entry of an array becomes `undefined`. The value of an input that stays does not change: a
 *   value stays when an input of the new definition has its path or a path inside it, and when
 *   it is a part of the value of an input that stays. A repeater that stays does not keep the
 *   value of a row input that is gone. When the removal leaves an object with no key, that
 *   object is removed too, unless it is an item of a list.
 * - The override of a prop is removed when the new definition gives that prop another value.
 *   Values that cannot be compared count as another value. Every override of a widget is removed
 *   when its `kind` or its `type` changed.
 * - A form that the user touched is validated again when a visible input that stays has another
 *   validator or another path. It is also validated again when it keeps a validation result for
 *   a visible input that another validator gave. A form that the user has not touched is not
 *   validated.
 * - A definition that cannot be used changes only the form health (the codes 20 to 23), and the
 *   form keeps the definition that it has. The next definition that can be used clears that
 *   error. Until then no change of the data is computed, as with a code that `SET_FORM_HEALTH`
 *   set.
 * - The new definition changes the form only when its derive works. An error of one widget does
 *   not stop the derive: the form shows the definition, and that widget has an error. While the
 *   derive fails as a whole (for example for a row input with a path outside its row), the
 *   definition waits, and the form stays as it is: its widgets, its data, its prop overrides and
 *   what the user did. Nothing is removed. The form health has the error in that time. Each later
 *   action that runs the derive computes the definition again, for example a change of the data.
 * - When the form computes a definition that waited, it removes the values of the inputs that the
 *   definition does not have. That includes a value that `SET_WIDGET_DATA` wrote in that time,
 *   such as a text that the user typed into an input of before. A value that `SET_DATA` set in
 *   that time stays while no widget changes it. It stays also when it is the value that the input
 *   had. Data that comes after a new definition is the data for that definition. So a definition
 *   and a `SET_DATA` after it give the same data, whether the definition waited or not.
 * - Two more rules apply to the data that `SET_DATA` set while a definition waited. A plain object
 *   of that data stays, also when the removal leaves it with no key. A row removal that a repeater
 *   reports with `rowChange` is no change of the other rows: their values are still values of that
 *   data. This holds only for a list inside lists and plain objects.
 * - The form computes a new definition without the values of the inputs that it removes. An
 *   expression of the definition that needs such a value fails, and its widget has an error until
 *   a `SET_DATA` sets the value.
 * - A health error of another kind stays: a widget that could not be loaded, a code that
 *   `SET_FORM_HEALTH` set. While the form has such an error, a definition
 *   that cannot be used changes nothing, and a definition that can be used waits. The form
 *   computes it when `SET_FORM_HEALTH` clears the error. The form health keeps its error in that
 *   time, so a definition that cannot be used is reported with a `console.error` only.
 * - While a definition waits, every other action applies to the definition that the form shows.
 *   So `OVERRIDE_WIDGET_PROP` finds no widget that only the new definition has. An override that
 *   it sets in that time for a widget of both definitions is compared when the form computes the
 *   new definition, as every other override: it is removed when the new definition gives that
 *   prop another value. A newer definition that can be used takes the place of a definition that
 *   waits. Data that `SET_DATA` set while that one waited is then the data for the newer one. The
 *   form compares the newer one with the definition that it shows. A definition that it never
 *   computed removes no value. The definition that the form shows, sent again, removes the
 *   definition that waits.
 *
 * The store keeps the objects of a definition and reads them again when the next definition
 * comes. So do not change an object of a definition after it was sent, and a read of it must give
 * the same value each time. To change a widget, send new objects for the values that change. A
 * host that changes its own definition object sends a plain copy each time: the JSON text, or
 * `structuredClone(definition)` when the definition is plain data.
 *
 * A widget whose values are the same in the new definition is not built again, so a binding does
 * not render it again. Two lists, or two plain objects, are the same when they have the same keys
 * in the same order, each with the same value. A key that is a symbol counts too, and so does
 * whether a key is enumerable. Whether a key can be written, and whether an object is frozen,
 * does not count. Any other object, such as a `Date` or an instance of a class, is the same only
 * when it is the same object. To keep a widget with such a value, send the same object again.
 *
 * A definition is data. An object that a state library made observable or reactive is not plain
 * data. It can hold an object of the library under a key that a listing of its keys does not
 * show. Then it is the same only when it is the same object. Send a plain copy of it, for example
 * the result of `toJS` of MobX.
 *
 * The store reads every own key of a value of a definition, also a key that is not enumerable and
 * a key that is a symbol. So a getter under such a key runs.
 *
 * @param payload.formDef The new definition, in the format of `INITIALIZE`: a JSON text, or an
 * object whose `form` is a list of widgets or a layout.
 *
 * @example
 * ```ts
 * store.dispatch({
 *   type: 'REPLACE_DEFINITION',
 *   payload: { formDef: { form: [nameInput, vatInput] } },
 * });
 * // The input `name` keeps the text that the user typed, and `vat` is new.
 * ```
 */
export type REPLACE_DEFINITION = {
  type: 'REPLACE_DEFINITION';
  payload: { formDef: string | Record<string, any> };
};

/**
 * Sets the data for the entire form.
 *
 * The form copies only the root object of the data. After a change of the data object in place,
 * send the action again with the same object: it evaluates again each value that is exactly one
 * `{{ }}` and reads `$form` or `$item`. Before that, such a value keeps its result until a value
 * that it reads is another object: `$form` after each change of the data, and `$item` after a
 * change of an input of its row.
 *
 * A list or an object of the data that changed in place is the same object before and after the
 * change. So a value that is such an object, or a list of such objects, is equal to the value of
 * before, and its widget does not render again: `{{ $item.tags }}` and an input at the path of
 * `tags` after `tags.push('b')`. Give a new list or object for such a change.
 */
export type SET_DATA = {
  type: 'SET_DATA';
  payload: { data: Record<string, any> };
};

/**
 * Sets supplemental runtime context for the form.
 *
 * @param payload.meta An object with contextual data (e.g. session info or external references)
 */
export type SET_META = {
  type: 'SET_META';
  payload: { meta: Record<string, any> };
};

/**
 * Sets the i18n language
 */
export type SET_LANGUAGE = {
  type: 'SET_LANGUAGE';
  payload: {
    /**
     * The BCP 47 language tag of the current locale (e.g., 'en-US', 'es', 'fr-CA').
     */
    lang: string;
  };
};

// TODO: rename all _WIDGET_ to _INPUT_ when the widget has a path (it's an input)
/**
 * A row that a repeater control removed. `index` is the position of the row before the removal.
 * An added row needs no report: the control appends it, so no other row changes its position.
 */
export type RepeaterRowChange = { type: 'removed'; index: number };

/**
 * Sets the data for a single form widget.
 *
 * @param payload.rowChange Set it when `data` is the new array of the repeater at `path` after a
 * row removal. The touched state, errors, injected issues and prop overrides of the other rows
 * then move with their rows. Without it they stay at their positions. While a new definition
 * waits, the row is also removed from the data that `SET_DATA` set in that time (see
 * `REPLACE_DEFINITION`).
 */
export type SET_WIDGET_DATA = {
  type: 'SET_WIDGET_DATA';
  payload: { path: DotPath; data: any; rowChange?: RepeaterRowChange };
};

/**
 * Overwrites a property in a form widget's `props` object.
 * Targets widgets via `path` (for 'control' kinds) or `uid` (for all kinds).
 */
export type OVERRIDE_WIDGET_PROP = {
  type: 'OVERRIDE_WIDGET_PROP';
  payload: { path: DotPath; prop: string; value: any } | { uid: string; prop: string; value: any };
};

/**
 * Sets the health of the form. An error that the derive does not own, such as a code of the host,
 * stops the derive. `{ status: 'ok' }` after such an error computes the changes that came in that
 * time.
 */
export type SET_FORM_HEALTH = {
  type: 'SET_FORM_HEALTH';
  payload: { formHealth: FormHealth };
};

/**
 * Action type indicating an attempt to validate form data.
 *
 * When dispatched, this action triggers validation for the entire form based on
 * the form's validation configuration. However, validation errors will only be
 * displayed for the specific widget identified by the `path` property, which will
 * be marked as _touched_.
 *
 * The actual validation behavior is determined by the form's configuration and
 * may not execute immediately upon dispatch.
 */
export type ATTEMPT_VALIDATION = {
  type: 'ATTEMPT_VALIDATION';
  payload: { reason: Exclude<ValidateOn, any[] | 'eager' | 'submit'>; path: DotPath; uid: Uid };
};

/**
 * Action type that validates all form widgets and marks them as _touched_.
 *
 * When dispatched, this action triggers validation for every widget in the form
 * and marks all widgets as _touched_, causing validation errors to be displayed
 * for all invalid widgets regardless of the form's validation configuration.
 *
 * This action is typically dispatched when the user attempts to submit the form,
 * ensuring all validation errors are visible before submission proceeds.
 */
export type VALIDATE_ALL = {
  type: 'VALIDATE_ALL';
};

/**
 * Sets or clears the injected validation issues of one input.
 *
 * @param payload.reportedByWidget Set by a widget that reports the issue itself, such as a rejected
 * date. A row removal leaves this issue at its position, because rejected text stays in the web
 * component at that position. An issue without this flag moves with its row. `SET_DATA` with
 * another value at the path removes an issue with this flag, and keeps an issue without it.
 */
export type INJECT_VALIDATION_ISSUES = {
  type: 'INJECT_VALIDATION_ISSUES';
  payload: { issues: string[] | null; path: DotPath; reportedByWidget?: boolean };
};

export type Action =
  | INITIALIZE
  | REPLACE_DEFINITION
  | SET_LANGUAGE
  | SET_DATA
  | SET_META
  | SET_WIDGET_DATA
  | OVERRIDE_WIDGET_PROP
  | SET_FORM_HEALTH
  | INJECT_VALIDATION_ISSUES
  | ATTEMPT_VALIDATION
  | VALIDATE_ALL;
