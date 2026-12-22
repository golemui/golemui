import { type FormWidget } from '../form-widget.js';
import { type TranslationConfig } from '../i18n.js';
import { type DotPath } from '../shared.js';

/**
 * A form definition in which everything that does not depend on the form data is already
 * computed: the parsed expressions, the values that each widget field can take, and the place of
 * the row indexes in each path. It is built one time for a definition.
 */
export type CompiledForm = {
  /** The root layout of the form. `undefined` when the form has no usable definition. */
  root: CompiledWidget | undefined;
  /** The declared states, in the order of the declaration. */
  states: CompiledState[];
};

/** One declared state of a form definition. */
export type CompiledState = {
  name: string;
  /** The expression of the state, joined with the expressions of its parent states. */
  condition: CompiledExpression;
};

/**
 * One widget of a form definition. A widget of a repeater row template is compiled one time, for
 * all the rows.
 */
export type CompiledWidget = {
  /**
   * The widget of the form definition. For the first definition of a form it is the decoded
   * widget, the same object. For a later definition, a layout or a repeater that is compiled
   * again can be a copy of the decoded widget that holds the sources of the compiled widgets
   * below it.
   */
  source: FormWidget<string>;
  /**
   * The number of the definition that this widget was compiled for: 1 for the first definition
   * of a form, and one more for each later definition that compiles a widget again. A compiled
   * widget that a later definition does not change stays the same object and keeps its number.
   * So the uid and the revision name one compiled widget of a form.
   */
  revision: number;
  /** The children of a layout, in the order of the definition. Empty for the other kinds. */
  children: CompiledWidget[];
  /**
   * The rows of a repeater, and `undefined` for every other widget. A repeater whose path is
   * outside the row of the repeater around it has no rows either, because the repeater itself
   * cannot be built.
   */
  repeater: CompiledRepeater | undefined;
  /** The path of an input, and `undefined` for the other kinds. */
  path: CompiledPath | undefined;
  conditions: CompiledConditions;
  /** True when this widget, or a widget below it or in its rows, has a condition. */
  hasConditionsBelow: boolean;
  /**
   * True when a value of this widget, or of a widget below it or in its rows, is exactly one
   * `{{ }}` and reads `$errors`. Only a form with such a value keeps `$errors` the same object
   * while no message changes, because the comparison of two `$errors` needs time for each message.
   */
  readsErrorsBelow: boolean;
  /** The fields that the widget kind has, in the order in which the computed widget gets them. */
  coreFields: CompiledField[];
  /** The props of the definition, in the order of the definition. */
  propFields: CompiledPropField[];
  /** The events of an action or an input. */
  onFields: CompiledField[];
};

/** The rows of a repeater. */
export type CompiledRepeater = {
  /** The layout of one row. */
  rowLayout: CompiledWidget;
  /** The path of one row as the paths of the row template write it, for example `users.items`. */
  declaredItemPath: DotPath;
};

/**
 * The path of an input, with the place of each row index.
 *
 * `parts` are the texts between the row indexes. An input in the row `[2, 1]` with the parts
 * `['teams.', '.devs.', '.name']` has the path `teams.2.devs.1.name`. An input outside a
 * repeater has one part.
 *
 * `error` replaces `parts` for a path that is not inside the row of its repeater. No widget can
 * be built for such a path, and the error says so when a row exists.
 */
export type CompiledPath =
  | { declared: DotPath; parts: string[] }
  | { declared: DotPath; error: Error };

/** The conditions that hide, disable or lock a widget. */
export type CompiledConditions = {
  include?: { in: string[] } | { when: CompiledExpression };
  exclude?: { from: string[] } | { when: CompiledExpression };
  /**
   * The field `disabled` of an input or an action. Only for a field that has a `{ when }`, with or
   * without a state suffix.
   */
  disabled?: CompiledField;
  /** The field `readonly` of an input. Only for a field that has a `{ when }`, as `disabled`. */
  readonly?: CompiledField;
};

/**
 * One field of a widget, for example `label` or the prop `placeholder`, with every value that
 * the definition gives it.
 */
export type CompiledField = {
  /** The name without a state suffix. */
  key: string;
  /**
   * The values of the keys with a state suffix, then the value of the key without a suffix. The
   * computed widget gets the first value whose state is active, see {@link pickCandidate}. The
   * order is the one of `stateOrder` in the compile step. A suffix with a state that is not
   * declared gives no entry.
   *
   * The field `validator` is different: the validators of two active states can both apply.
   */
  candidates: CompiledCandidate[];
};

/** One prop of a widget. */
export type CompiledPropField = CompiledField & {
  /**
   * True when the arrays and the objects of this prop are searched for translation configs.
   * False for the row template of a repeater, whose widgets are compiled as widgets.
   */
  translatesNestedConfigs: boolean;
  /** The error of a prop name that cannot be written, such as `__proto__`. */
  nameError?: Error;
};

/** One value of a field. `state` is `undefined` for the key without a state suffix. */
export type CompiledCandidate = {
  state: string | undefined;
  value: CompiledValue;
};

/**
 * How the value of a field is computed.
 *
 * - `constant`: the value of the definition, the same reference.
 * - `expression`: a text that is exactly one `{{ }}`, except the field `label` of an input or an
 *   action. The result is the result of the expression, with its type. The form evaluates the
 *   expression again only when a value that it reads is another one.
 * - `interpolation`: a text with `{{ }}`. The result is the texts and the results of the
 *   expressions, joined into one text.
 * - `translation`: a translation config. The result is what the translator returns.
 * - `validatorObject`: a validator object with a value at its first level that is exactly one
 *   `{{ }}`. The result is a new object with the result of each such value.
 * - `nested`: an array or an object of a prop that holds translation configs.
 * - `flag`: a `{ when }` value of `disabled` or `readonly`. The computation of the flags evaluates
 *   the condition, and the result is that flag.
 * - `path`: the path of the input, with the indexes of its row.
 * - `failure`: the value could not be read. The error is thrown when the value is used.
 */
export type CompiledValue =
  | { kind: 'constant'; value: unknown }
  | { kind: 'expression'; expression: CompiledExpression }
  | { kind: 'interpolation'; parts: (string | CompiledExpression<string>)[] }
  | CompiledTranslation
  | CompiledValidatorObject
  | CompiledNestedTranslations
  | { kind: 'flag'; flag: 'disabled' | 'readonly'; condition: CompiledExpression }
  | { kind: 'path' }
  | CompiledFailure;

/** A value of the definition that could not be read, with the error of the read. */
export type CompiledFailure = { kind: 'failure'; error: unknown };

/**
 * A validator object of the definition whose first level has at least one value that is exactly
 * one `{{ }}`. A validator object with no such value is a `constant`.
 */
export type CompiledValidatorObject = {
  kind: 'validatorObject';
  /** One entry for each key that `Object.keys` gives for the object, in that order. */
  rules: CompiledValidatorRule[];
};

/**
 * One key of a validator object: the value of the definition, or the expression of a value that
 * is exactly one `{{ }}`. A result of the expression that is `null` or `undefined` leaves the key
 * out of the computed validator.
 */
export type CompiledValidatorRule =
  | { key: string; value: unknown }
  | { key: string; expression: CompiledExpression };

/** A translation config of the definition. */
export type CompiledTranslation = {
  kind: 'translation';
  /** The config of the definition. The translator gets its `key` and its `default`. */
  config: TranslationConfig;
  /** `undefined` when the config has no params. The translator then gets `config.params`. */
  params: CompiledParam[] | undefined;
};

/** One param of a translation config: a value, or an expression that gives the value. */
export type CompiledParam =
  | { name: string; value: unknown }
  | { name: string; expression: CompiledExpression };

/**
 * An array or an object of a prop with translation configs inside it. The result is a copy of
 * `source` in which each entry of `entries` is replaced by its result, in the order of the
 * entries. The other entries keep their reference.
 *
 * An entry that could not be read is a `failure`, and it is the last entry. Its error is thrown
 * after the entries before it are computed.
 */
export type CompiledNestedTranslations = {
  kind: 'nested';
  source: unknown[] | Record<string, unknown>;
  entries: {
    key: string | number;
    value: CompiledTranslation | CompiledNestedTranslations | CompiledFailure;
  }[];
};

/** The values that an expression reads, by name: `$form`, `$meta`, `$item` and so on. */
export type ExpressionScope = Record<string, unknown>;

/**
 * One expression of a form definition, parsed and checked one time.
 *
 * A row condition that names its row outside code is the one case that is compiled when a row
 * evaluates it: it has no `failure` and no `warning`. See `compileRowCondition`.
 *
 * `Result` is `string` for an expression of a text with `{{ }}`, whose `evaluate` gives the text
 * of the result.
 */
export type CompiledExpression<Result = unknown> = {
  /** The text that a message about this expression quotes. */
  source: string;
  /**
   * Returns the result for the scope. It throws `failure` when the expression has one. With the
   * `strict` policy it also throws an `ExpressionRejectedError` when an evaluation passes a run
   * limit.
   */
  evaluate: (scope: ExpressionScope) => Result;
  /**
   * Why the expression cannot run: it does not parse, the expression check rejects it (an
   * `ExpressionRejectedError`), or the compiler of the parsed text rejects it.
   */
  failure?: Error;
  /** The developer warning for an issue that the expression policy of the form allows. */
  warning?: string;
  /**
   * The names that the expression reads from its scope, such as `$form`. Only the expression of
   * a value that is exactly one `{{ }}` has this list, and only when it can run. The form keeps
   * the result of such an expression while the values of these names are the same.
   */
  reads?: readonly string[];
  /**
   * True when `reads` has `$item`. The app can change a row of the form data in place and give
   * the data again with `SET_DATA`. `$item` is then the same object, so the form uses the result
   * of such an expression again only until the next `SET_DATA`.
   */
  readsItem?: boolean;
};

/**
 * @returns The compiled form of a store that has no definition, or whose definition has an
 *   error. It has no widget and no state.
 */
export function emptyCompiledForm(): CompiledForm {
  return { root: undefined, states: [] };
}

/**
 * Finds the value of a field that applies now.
 *
 * @param field - The field, with its values in the order in which they are tried.
 * @param activeStates - The names of the states that are active now.
 * @returns The first value whose state is active, or the value of the key without a state suffix.
 *
 * @example
 * ```ts
 * // The definition has `label`, `label.busy` and the declared state `busy`.
 * pickCandidate(label, new Set(['busy'])).state; // 'busy'
 * pickCandidate(label, new Set()).state; // undefined
 * ```
 */
export function pickCandidate(
  field: CompiledField,
  activeStates: ReadonlySet<string>,
): CompiledCandidate {
  const { candidates } = field;
  for (const candidate of candidates) {
    if (candidate.state !== undefined && activeStates.has(candidate.state)) {
      return candidate;
    }
  }
  return candidates[candidates.length - 1];
}

/**
 * Calls a function for a compiled widget and for every compiled widget below it: the children
 * of a layout, and the widgets of the row layout of a repeater.
 *
 * @param widget - The first widget. `undefined` calls nothing.
 * @param visit - The function to call with each widget.
 *
 * @example
 * ```ts
 * const uids: string[] = [];
 * forEachCompiledWidget(compiled.root, (widget) => uids.push(widget.source.uid));
 * // ['#0', 'users', 'row', 'name', 'save'], with the widgets of the row layout one time
 * ```
 */
export function forEachCompiledWidget(
  widget: CompiledWidget | undefined,
  visit: (widget: CompiledWidget) => void,
): void {
  if (widget === undefined) {
    return;
  }
  visit(widget);
  for (const child of widget.children) {
    forEachCompiledWidget(child, visit);
  }
  forEachCompiledWidget(widget.repeater?.rowLayout, visit);
}

/**
 * Writes the indexes of a row between the parts of a path.
 *
 * @param parts - The texts between the row indexes, see {@link CompiledPath}.
 * @param rowIndexes - The index of the row in each repeater around the widget, the outermost
 *   first. The indexes after the last part are not used.
 * @returns The path with the indexes.
 *
 * @example
 * ```ts
 * pathInRow(['teams.', '.devs.', '.name'], [2, 1]); // 'teams.2.devs.1.name'
 * ```
 */
export function pathInRow(parts: string[], rowIndexes: readonly number[]): DotPath {
  let path = parts[0];
  for (let level = 1; level < parts.length; level++) {
    path += `${rowIndexes[level - 1]}${parts[level]}`;
  }
  return path;
}
