import { lazy, object, optional, record, string } from 'ts.data.json';
import { type WidgetLoaders } from './context/widget-registry.js';
import { type FormWidget, type LayoutWidget, layoutWidgetDecoder } from './form-widget.js';
import { type I18nTranslator } from './i18n.js';
import { type ItemRenderer } from './item-renderer.js';
import {
  type ExpressionFunctions,
  type ReactiveExpression,
  type UiState,
  type ValidateOn,
} from './shared.js';
import { type Action } from './store/actions.js';
import { type Middleware, type State } from './store/model.js';
import { type ExpressionPolicy } from './utils/check-expression.js';
import { noFunction } from './utils/decoder.js';
import { assignDeterministicUids } from './utils/deterministic-uids.js';

// --------------------------------
//
// Types
//
// --------------------------------

export type Form<StateKeys extends UiState = never, FormType extends Record<string, any> = any> = {
  states?: Record<StateKeys, ReactiveExpression>;
  form: LayoutWidget<StateKeys, FormType>;
};

/**
 * Creates a type-safe form definition using TypeScript.
 *
 * Use this helper to enforce strong typing in form structures.
 */
export function defineForm<
  FormType extends Record<string, any> = any,
  States extends Record<string, ReactiveExpression> = Record<string, ReactiveExpression>,
>(config: {
  states?: States;
  form: FormWidget<Extract<keyof States, string>, FormType>[]; // this Extract<> removes number and symbol from the indexed type
}): Form<Extract<keyof States, string>, FormType> {
  return {
    ...config,
    form: {
      uid: '',
      type: 'grid',
      kind: 'layout',
      children: config.form,
    },
  };
}

// --------------------------------
//
// Schema
//
// --------------------------------

export interface FormInitConfig<ComponentType = unknown> {
  formDef: string | Record<string, any>;
  widgetLoaders: WidgetLoaders<ComponentType>;
  /**
   * The name of the form: the id of its `<form>` element and the prefix of every DOM id inside
   * it, so two forms on one page never share an id (`name-textinput` renders as
   * `signup-name-textinput`). Widget uids, form events and `data-cy` attributes do not take it.
   *
   * Optional: without it the form generates one. Set it when the server renders the form, and
   * when CSS or tests select GolemUI elements by id.
   */
  formName?: string;
  itemRenderers?: Record<string, ItemRenderer>;
  localization?: I18nTranslator;
  dependencies?: Record<string, unknown>;
  /**
   * Pure functions callable from reactive expressions under the `$fn` namespace,
   * e.g. `"text": "Total: {{ $fn.grandTotal($form.lineItems) }}"`.
   *
   * Available in every expression context: `{{...}}` string interpolation, i18n params,
   * `when` expressions (include/exclude/disabled/readonly) and state expressions.
   *
   * A function must give the same result for the same arguments. The form keeps the result of a
   * value that is exactly one `{{ }}`: `"rows": "{{ $fn.visibleRows($meta.rows) }}"` calls
   * `visibleRows` again when `$meta` is another object, after each language notification of the
   * translator, when the translator has another language, and when the widget is shown again or
   * a new definition changes it. A change of `$form` alone does not call it. A function that
   * needs the time gets it as an argument, for example from `$meta`.
   */
  functions?: ExpressionFunctions;
  /**
   * How the form treats an expression that the expression check rejects. Defaults to `'warn'`.
   *
   * An expression that can run code or write into the form data or `$meta` always fails when the
   * form evaluates it. In a widget, that widget gets an error with code 50 and the other widgets
   * work. In `states`, the form gets an errored `formHealth`. The form does not evaluate the
   * texts of a hidden widget, or the conditions of a widget below a hidden widget, until that
   * widget is shown. With `'warn'`, any other issue (a method outside the allowed list, a read such
   * as `$errors.address.street`, an expression over the size limits) prints one warning in dev mode
   * and the expression runs. With `'strict'`, those issues fail too.
   *
   * The policy also says what happens when one evaluation needs too much work. One evaluation
   * may use 1000000 steps, and may build 10000000 characters, list items and object keys. A call
   * counts 1 step. Each call of an arrow function counts 1 step, and about 1 more for each 8
   * names, operators and literals of the function. A text or a list whose content is read counts
   * 1 step for each 1000 characters or items, and more for a search, for a comparison of two
   * texts, for a conversion and for the characters that `trim` removes.
   * With `'strict'`, an evaluation that passes a limit fails in the same way. With
   * `'warn'`, it prints one warning in dev mode and runs to the end. The limits do not bound a
   * host function of `functions`.
   */
  expressionPolicy?: ExpressionPolicy;
  /**
   * Names of keys of `meta` that expressions read as scope values of their own. With
   * `metaScopeRoots: ['user']`, the expression `$user.name` reads `meta.user.name`, in each
   * place in which an expression can read `$meta`. Defaults to no name.
   *
   * `$<name>` is `undefined` when `meta` has no own key with that name. A name has only the
   * letters a to z and A to Z, digits and `_`, and it does not start with a digit. It cannot be
   * a scope value that the form has already: `form`, `meta`, `errors`, `formIsInvalid`, `fn`,
   * `item`, `index` or `log`. A list with a name that is not allowed gives an errored
   * `formHealth` with code 24 when the form starts, and the form shows no widget.
   *
   * The form reads the list one time, when it is created.
   *
   * @example
   * ```ts
   * const config = {
   *   formDef: {
   *     form: [{ kind: 'display', type: 'typography', props: { text: 'Hello {{ $user.name }}' } }],
   *   },
   *   meta: { user: { name: 'Ada' } },
   *   metaScopeRoots: ['user'],
   * };
   * // The text shows "Hello Ada".
   * ```
   */
  metaScopeRoots?: readonly string[];
  middlewares?: Middleware<State, Action>[];
  validateOn?: ValidateOn;
  data?: Record<string, any>;
  meta?: Record<string, any>;
}

/**
 * Decodes a form definition. A function is an issue as the document, the states, a state, the
 * widget list, a widget, the value of a widget key, an event name or a prop.
 */
export const formDefDecoder = noFunction(
  object({
    states: noFunction(optional(record(noFunction(string())))),
    form: noFunction(lazy(() => layoutWidgetDecoder)),
  }).map((formDef) => {
    assignDeterministicUids(formDef.form);
    return formDef;
  }),
);
