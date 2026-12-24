import { formatIssuePath } from 'ts.data.json';
import { compileForm } from '../../compile/compile-form.js';
import {
  type CompiledExpression,
  type CompiledFailure,
  type CompiledForm,
  type CompiledState,
  type CompiledValue,
  type CompiledWidget,
  forEachCompiledWidget,
} from '../../compile/compiled-form.js';
import { errorCodes, errorMessage } from '../../errors.js';
import { type Form, formDefDecoder } from '../../form.js';
import { type FormWidget, isInputWidget, isLayoutWidget } from '../../form-widget.js';
import { buildWidgetInstances } from '../../instances/build-instances.js';
import { type ExpressionPolicy } from '../../utils/check-expression.js';
import { isDevMode } from '../../utils/dev-mode.js';
import { isRepeaterWidget } from '../../utils/repeater.js';
import { createUidCollisionChecker } from '../../utils/widget-uid.js';
import type { INITIALIZE } from '../actions.js';
import { createInitialState, type FormHealth, type State } from '../model.js';

/**
 * Builds the state of a form from a new definition. Only the language of the state before
 * stays. A definition that cannot be used gives a state with an errored form health.
 *
 * @param state - The state before. Only its language is read.
 * @param action - The action with the form definition and the form name.
 * @param expressionPolicy - Which issues of the expression check make an expression fail.
 * @param metaScopeRoots - The names of the form config key `metaScopeRoots`, for the params of
 *   the translation configs.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   in each expression of the form.
 * @returns The new state. No widget is computed yet.
 */
export const initialize = (
  { lang }: State,
  action: INITIALIZE,
  expressionPolicy: ExpressionPolicy = 'warn',
  metaScopeRoots: readonly string[] = [],
  missingReadsGiveUndefined = false,
): State => {
  const initialState = {
    ...createInitialState(lang),
    formName: action.payload.formName,
  };

  const decoded = decodeDefinition(action.payload.formDef);
  if ('formHealth' in decoded) {
    return { ...initialState, formHealth: decoded.formHealth };
  }
  const decodedFormDef = decoded.formDef;
  const formHealth: FormHealth = repeatedUidHealth(decodedFormDef) ?? { status: 'ok' };

  let compiled: CompiledForm;
  try {
    compiled = compileForm(
      decodedFormDef,
      expressionPolicy,
      undefined,
      metaScopeRoots,
      missingReadsGiveUndefined,
    );
  } catch (error) {
    // A read of the definition object threw after the decode, for example the keys of a prop
    // object that can be listed only one time.
    return { ...initialState, formHealth: unreadableDefinitionHealth(error) };
  }
  if (formHealth.status !== 'ok') {
    // A definition with a repeated uid computes no widget. Its states are still evaluated
    // when the host clears the error.
    compiled = { ...compiled, root: undefined };
  }
  reportDefinitionIssues(compiled, decodedFormDef.states);

  // No data yet, so no repeater has a row. The first derive builds the rows.
  const instances = buildWidgetInstances(compiled.root, {}, initialState.instances);
  return {
    ...initialState,
    formDef: decodedFormDef,
    compiled,
    instances,
    formHealth,
    ...(formHealth.status === 'ok'
      ? {}
      : ({ definitionHasDuplicateUids: true, isFormValid: false } as const)),
  };
};

/**
 * The state of a form whose config cannot be used. The definition is not read, so the form has
 * no definition and no widget, as after a definition that does not decode.
 *
 * @param state - The state before. Only its language is read.
 * @param action - The action with the form definition and the form name.
 * @param formHealth - The errored form health of the config.
 * @returns The initial state with the form name and the form health.
 *
 * @example
 * ```ts
 * const state = initializeWithConfigError(previous, action, {
 *   status: 'errored',
 *   code: 24,
 *   message: '[24] metaScopeRoots must be an array of names, for example ["route"].',
 * });
 * // state.instances.root is undefined
 * ```
 */
export const initializeWithConfigError = (
  { lang }: State,
  action: INITIALIZE,
  formHealth: FormHealth,
): State => ({
  ...createInitialState(lang),
  formName: action.payload.formName,
  formHealth,
});

/** A form definition that the decoder accepts, or the form health of the step that failed. */
export type DecodedDefinition = { formDef: Form<string> } | { formHealth: FormHealth };

/**
 * Reads a form definition: it parses a JSON text and decodes the document. It does not check
 * that each uid is unique, see {@link repeatedUidHealth}.
 *
 * @param formDef - The definition as a host gives it: a JSON text, or an object whose `form` is
 *   a list of widgets or a layout.
 * @returns The decoded definition, in which every widget has its uid. Or an errored form health:
 *   code 20 for a text that is not JSON, code 23 for a document with a wrong shape, and code 22
 *   for every other definition that the decoder rejects or that cannot be read.
 *
 * @example
 * ```ts
 * const decoded = decodeDefinition('{ "form": [] }');
 * // 'formDef' in decoded is true, and decoded.formDef.form is the root layout
 * ```
 */
export function decodeDefinition(formDef: string | Record<string, any>): DecodedDefinition {
  let parsed: unknown = formDef;
  if (typeof formDef === 'string') {
    try {
      parsed = JSON.parse(formDef);
    } catch (err) {
      const error = err as Error;
      const code = errorCodes.initializeParseError;
      return { formHealth: { status: 'errored', message: `[${code}] ${error.message}`, code } };
    }
  }

  let result: ReturnType<typeof formDefDecoder.decode>;
  try {
    result = formDefDecoder.decode(withRootLayout(parsed));
  } catch (error) {
    // A read of the definition object threw, for example a getter of a prop.
    return { formHealth: unreadableDefinitionHealth(error) };
  }
  if (result.isOk()) {
    return { formDef: result.value as Form };
  }

  const malformedShape = detectBareArrayForm(parsed) ?? detectDoubleWrappedForm(parsed);
  if (malformedShape) {
    return { formHealth: malformedShape };
  }
  const code = errorCodes.initializeUnknownError;
  const message = result.issues
    .map((issue) => {
      const location = issue.path.length > 0 ? formatIssuePath(issue.path) : 'root';
      return `${location}: ${issue.message}`;
    })
    .join('; ');
  return { formHealth: { status: 'errored', message: `[${code}] ${message}`, code } };
}

/**
 * @param formDef - A decoded form definition.
 * @returns The errored form health with code 21 when two widgets of the definition have one uid,
 *   also inside the row layouts of the repeaters. `undefined` when every uid is unique.
 */
export function repeatedUidHealth(formDef: Form<string>): FormHealth | undefined {
  const repeatedUid = findRepeatedUid(formDef.form);
  return repeatedUid === undefined ? undefined : uidCollisionError(repeatedUid);
}

/**
 * @param error - What a read of a definition object threw.
 * @returns The errored form health with code 22 for a definition that cannot be read.
 */
export function unreadableDefinitionHealth(error: unknown): FormHealth {
  return erroredHealth(
    errorCodes.initializeUnknownError,
    `The form definition cannot be read: ${errorMessage(error)}`,
  );
}

/**
 * Returns what the decoder reads. `defineForm()` converts the form array into a layout (the
 * `formDef.form` entry point). When the form declaration originates from JSON (not via
 * `defineForm()`), the layout is generated here.
 */
function withRootLayout(formDef: unknown): unknown {
  // `formDef` can be null, undefined or a function at runtime. The decoder reports those.
  if (typeof formDef !== 'object' || formDef === null) {
    return formDef;
  }
  const form = (formDef as Record<string, any>)['form'];
  if (!Array.isArray(form)) {
    return formDef;
  }
  const widgets: any[] = form;
  // A copy, because the caller keeps using the object it dispatched.
  return {
    ...(formDef as Record<string, any>),
    form: {
      uid: '',
      type: 'grid',
      kind: 'layout',
      children: widgets,
    },
  };
}

function erroredHealth(code: number, message: string): FormHealth {
  return { status: 'errored', code, message: `[${code}] ${message}` };
}

function malformedShapeMessage(): string {
  return 'Malformed form definition. Pass it directly as formDef - `config={{ formDef: { states, form: [...] } }}`. Do NOT wrap it in an extra `{ form: ... }`.';
}

function bareArrayMessage(): string {
  return 'The form definition is an array of widgets. Pass a document with a `form` key - `config={{ formDef: { form: [...] } }}`.';
}

/**
 * A form definition is a document with a `form` key. The bare widget array is not one.
 */
function detectBareArrayForm(formDef: unknown): FormHealth | null {
  if (!Array.isArray(formDef)) {
    return null;
  }
  return erroredHealth(errorCodes.initializeMalformedFormShapeError, bareArrayMessage());
}

/**
 * A valid `form` is an array or a `kind: 'layout'` widget; any other object is a double-wrap bug.
 */
function detectDoubleWrappedForm(formDef: unknown): FormHealth | null {
  if (!formDef || typeof formDef !== 'object' || Array.isArray(formDef)) {
    return null;
  }
  const form = (formDef as Record<string, any>)['form'];

  if (
    form &&
    typeof form === 'object' &&
    !Array.isArray(form) &&
    !isLayoutWidget(form as FormWidget)
  ) {
    return erroredHealth(errorCodes.initializeMalformedFormShapeError, malformedShapeMessage());
  }

  return null;
}

/** Two widgets of a form definition with one uid, the earlier one first. */
type RepeatedUid = {
  uid: string;
  existingWidget: FormWidget<string>;
  newWidget: FormWidget<string>;
};

/**
 * Finds the first widget whose uid an earlier widget has, anywhere in the definition, also in the
 * row layouts of the repeaters. The order is the order of the document: a widget, its children,
 * then the row layout of a repeater.
 *
 * @param root - The decoded root layout. Every widget has its uid.
 * @returns The two widgets, or `undefined` when no uid repeats.
 */
function findRepeatedUid(root: FormWidget<string>): RepeatedUid | undefined {
  const register = createUidCollisionChecker<FormWidget<string>>();
  const visit = (widget: FormWidget<string>, depth: number): RepeatedUid | undefined => {
    const collision = register(widget.uid as string, depth, widget);
    if (collision !== undefined) {
      return { uid: collision.uid, existingWidget: collision.first, newWidget: widget };
    }
    if (isLayoutWidget(widget)) {
      for (const child of widget.children) {
        const repeated = visit(child, depth);
        if (repeated !== undefined) {
          return repeated;
        }
      }
    }
    if (isInputWidget(widget) && isRepeaterWidget(widget)) {
      return visit(widget.props.template, depth + 1);
    }
    return undefined;
  };
  return visit(root, 0);
}

/** Errored FormHealth for two widgets sharing a UID. */
function uidCollisionError({ uid, existingWidget, newWidget }: RepeatedUid): FormHealth {
  const getPath = (f: FormWidget<string>) => (isInputWidget(f) ? ` at "${f.path}"` : '');
  let message = `Duplicate UID "${uid}": Assigned to widget "${existingWidget.type}"${getPath(existingWidget)} and "${newWidget.type}"${getPath(newWidget)}.`;
  if (existingWidget.uid !== newWidget.uid) {
    message += ` The definition uids "${existingWidget.uid}" and "${newWidget.uid}" can produce the same row uid. Give one widget a unique written uid.`;
  }
  return erroredHealth(errorCodes.initializeUidCollisionError, message);
}

/**
 * Prints the messages for the author of a form definition: an error for each state name of an
 * `include.in` or an `exclude.from` that is not declared, and in dev mode the warning of each
 * expression that has one.
 *
 * @param compiled - The compiled form of the definition.
 * @param declaredStates - The `states` of the definition.
 * @param previous - The compiled form of the definition before, for a form that gets a new
 *   definition. Then a message is printed only for what is new: a widget that this definition
 *   compiled, and a state that the definition before did not have with the same expression. The
 *   state names of every widget are checked again when the declared state names changed.
 */
export function reportDefinitionIssues(
  compiled: CompiledForm,
  declaredStates: Form['states'],
  previous?: CompiledForm,
): void {
  // The root is compiled again together with every widget that is. When the root is the one of
  // before, no widget is new, although each widget of its last compile has its revision.
  const isNewWidget = (widget: CompiledWidget): boolean =>
    previous === undefined ||
    (compiled.root !== previous.root && widget.revision === compiled.root?.revision);
  const isNewState = (state: CompiledState): boolean =>
    previous === undefined || !previous.states.includes(state);
  const hasSameStateNames =
    previous !== undefined &&
    previous.states.length === compiled.states.length &&
    compiled.states.every((state, position) => state.name === previous.states[position].name);

  warnUndeclaredStateReferences(
    compiled.root,
    declaredStates,
    hasSameStateNames ? isNewWidget : () => true,
  );
  warnAboutExpressions(compiled, isNewWidget, isNewState);
}

/**
 * console.error when an `include.in` / `exclude.from` names an undeclared state.
 *
 * @param isChecked - Says if the state names of a widget are checked.
 */
function warnUndeclaredStateReferences(
  root: CompiledWidget | undefined,
  declaredStates: Form['states'],
  isChecked: (widget: CompiledWidget) => boolean,
): void {
  const declared = new Set(Object.keys(declaredStates ?? {}));
  const offenders = new Map<string, string[]>(); // state name -> widget uids that reference it
  forEachCompiledWidget(root, (widget) => {
    if (!isChecked(widget)) {
      return;
    }
    const { include, exclude } = widget.conditions;
    const refs: string[] = [];
    if (include !== undefined && 'in' in include) {
      refs.push(...include.in);
    }
    if (exclude !== undefined && 'from' in exclude) {
      refs.push(...exclude.from);
    }
    for (const name of refs) {
      if (declared.has(name)) {
        continue;
      }
      const uids = offenders.get(name) ?? [];
      uids.push(widget.source.uid || '(unknown)');
      offenders.set(name, uids);
    }
  });
  if (offenders.size === 0) {
    return;
  }
  const available = declared.size ? [...declared].join(', ') : '(none declared)';
  for (const [name, uids] of offenders) {
    console.error(
      `[GolemUI] include/exclude references undefined state "${name}" (on ${uids.join(', ')}); ` +
        `these widgets will stay hidden. Declared states: ${available}. ` +
        `Fix: declare "${name}" in the "states" of the form definition, or correct the name.`,
    );
  }
}

/**
 * In dev mode, prints the warning of each expression of the form definition that has one: the
 * states, the conditions, the texts with `{{ }}` and the params of the translation configs. A
 * text that the form uses in several places gives one warning.
 *
 * @param isReported - Says if the warnings of the expressions of a widget are printed.
 * @param isReportedState - Says if the warning of the expression of a state is printed.
 */
function warnAboutExpressions(
  compiled: CompiledForm,
  isReported: (widget: CompiledWidget) => boolean,
  isReportedState: (state: CompiledState) => boolean,
): void {
  if (!isDevMode()) {
    return;
  }
  const warnings = new Set<string>();
  const collect = (expression: CompiledExpression | undefined): void => {
    if (expression?.warning !== undefined) {
      warnings.add(expression.warning);
    }
  };
  for (const state of compiled.states) {
    if (isReportedState(state)) {
      collect(state.condition);
    }
  }
  forEachCompiledWidget(compiled.root, (widget) => {
    if (!isReported(widget)) {
      return;
    }
    const { conditions } = widget;
    collect(
      conditions.include !== undefined && 'when' in conditions.include
        ? conditions.include.when
        : undefined,
    );
    collect(
      conditions.exclude !== undefined && 'when' in conditions.exclude
        ? conditions.exclude.when
        : undefined,
    );
    for (const field of [conditions.disabled, conditions.readonly]) {
      for (const { value } of field?.candidates ?? []) {
        collect(value.kind === 'flag' ? value.condition : undefined);
      }
    }
  });
  forEachCompiledWidget(compiled.root, (widget) => {
    if (!isReported(widget)) {
      return;
    }
    const { coreFields, propFields, onFields } = widget;
    for (const field of [...coreFields, ...propFields, ...onFields]) {
      for (const candidate of field.candidates) {
        collectFromValue(candidate.value, collect);
      }
    }
  });
  for (const warning of warnings) {
    console.warn(warning);
  }
}

/** Gives every expression of one compiled value to a function, in the order of the value. */
function collectFromValue(
  value: CompiledValue | CompiledFailure,
  collect: (expression: CompiledExpression) => void,
): void {
  // A loop over a list of the values still to visit, and no recursion: for a prop value with a
  // cycle, the compile step gives a chain of nested values as deep as the call stack allows.
  const pending: (CompiledValue | CompiledFailure)[] = [value];
  let next = pending.pop();
  while (next !== undefined) {
    if (next.kind === 'expression') {
      collect(next.expression);
    } else if (next.kind === 'interpolation') {
      for (const part of next.parts) {
        if (typeof part !== 'string') {
          collect(part);
        }
      }
    } else if (next.kind === 'translation') {
      for (const param of next.params ?? []) {
        if ('expression' in param) {
          collect(param.expression);
        }
      }
    } else if (next.kind === 'validatorObject') {
      for (const rule of next.rules) {
        if ('expression' in rule) {
          collect(rule.expression);
        }
      }
    } else if (next.kind === 'nested') {
      // In reverse order, so that the list gives the entries back in their own order.
      for (let index = next.entries.length - 1; index >= 0; index -= 1) {
        pending.push(next.entries[index].value);
      }
    }
    next = pending.pop();
  }
}
