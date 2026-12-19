import { isOneTemplate } from '@golemui/core/internals';
import type { ErrorObject } from 'ajv';
import {
  customWidgetKinds,
  templateWidgetTypes,
  validatorTypes,
  widgetKindByType,
} from './schemas/generated/metadata.js';
import { lookupOwn, type ValidatorLookup } from './schemas/validator-lookup.js';

export type FormattedError = {
  path: string;
  message: string;
  suggestion?: string;
  keyword: string;
  params?: Record<string, unknown>;
};

export type FormattedResult = {
  errors: FormattedError[];
  warnings: FormattedError[];
};

const STRING_FORMATS = [
  'email',
  'hostname',
  'ipv4',
  'ipv6',
  'url',
  'uuid',
  'date',
  'time',
  'date-time',
  'duration',
];
const WIDGET_TYPES = Object.keys(widgetKindByType);

// The state variants of a repeater template, as the repeater schema's patternProperties has them.
const TEMPLATE_STATE_KEY = /^template\.[^.]+$/;

// The path of a prop inside its widget, also with a state suffix: `/props/<key>`.
const PROP_PATH_IN_WIDGET = /^\/props\/([^/]+)$/;
// `/validator` and `/validator.<state>`.
const VALIDATOR_PATH_IN_WIDGET = /^\/validator(?:\.[^./]+)?$/;
// The keys of the two, as the patternProperties of the schemas have them.
const VALIDATOR_KEY = /^validator(?:\.[^.]+)?$/;

// The path of a rule inside its validator object: `/<rule>`. The `type` takes no `{{ }}`.
const RULE_PATH_IN_VALIDATOR = /^\/(?!type$)[^/]+$/;

const SPACE_OUTSIDE_TEMPLATE_SUGGESTION =
  'Remove the space or the line break outside the `{{ }}`. Only a text that is exactly one `{{ }}`, with no character before or after it, gives the result of the expression with its type.';
const TEXT_OUTSIDE_TEMPLATE_SUGGESTION =
  'This value gives a text. Only a text that is exactly one `{{ }}`, with no character before or after it, gives the result of the expression with its type: build the whole value inside one `{{ }}`.';
const EARLY_TEMPLATE_END_SUGGESTION =
  'The first `}}` ends the `{{ }}`. Put a space between two closing braces of the expression, and before the closing `}}`: `{{ { a: 1 } }}`.';

/**
 * @param text - A text with `{{` that is not exactly one `{{ }}`.
 * @returns The suggestion that names the cause.
 */
function templateSuggestionOf(text: string): string {
  const trimmed = text.trim();
  if (isOneTemplate(trimmed)) {
    return SPACE_OUTSIDE_TEMPLATE_SUGGESTION;
  }
  // One `{{ }}` whose expression has a `}}`, as `{{ {a: 1}}}`: no second `{{` follows, and the
  // expression before the first `}}` has more `{` than `}`. In `{{ a }}}`, a typo, it has no `{`.
  const firstEnd = trimmed.indexOf('}}');
  const expression = trimmed.slice(2, firstEnd);
  const hasEarlyEnd =
    trimmed.startsWith('{{') &&
    trimmed.endsWith('}}') &&
    !trimmed.includes('{{', firstEnd) &&
    expression.split('{').length > expression.split('}').length;
  return hasEarlyEnd ? EARLY_TEMPLATE_END_SUGGESTION : TEXT_OUTSIDE_TEMPLATE_SUGGESTION;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  // One-row dynamic programming - O(min(a,b)) memory, no nested arrays to defensively assert on.
  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (curr[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length] ?? 0;
}

/**
 * Finds the candidate closest to `target`, or undefined when none is close enough.
 * @param maxDistance - Edit distance budget. Defaults to half the target's length.
 */
function nearest(
  target: string,
  candidates: readonly string[],
  maxDistance?: number,
): string | undefined {
  let best: string | undefined;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = levenshtein(target.toLowerCase(), c.toLowerCase());
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  const budget = maxDistance ?? Math.max(2, Math.floor(target.length / 2));
  return bestDist <= budget ? best : undefined;
}

/**
 * Edit distance budget for widget types. Tighter than the default: a type name is a custom widget
 * unless it is a near-miss of a built-in, and half the length is loose enough to turn distinct
 * names into false typos (`custom` is 3 edits from `button`).
 */
function widgetTypeDistance(widgetType: string): number {
  return Math.max(1, Math.floor(widgetType.length / 3));
}

/**
 * The rule of custom widget types: the types without a hyphen are reserved for GolemUI, and a
 * custom type has one, as a custom element has (`acme-mapPicker`). No built-in type has a hyphen.
 */
function isCustomWidgetType(widgetType: string): boolean {
  return widgetType.includes('-');
}

/**
 * The warning of a widget whose type is not a built-in, so it is taken as a custom widget whose
 * props are not validated.
 *
 * - Without a hyphen, the type breaks the rule of custom types: a later version of GolemUI can add
 *   a widget of that name. The warning names the closest built-in type, as the type may be a typo.
 * - With a hyphen, the type follows the rule and gets no warning, unless it is a built-in type
 *   written in kebab case (`date-picker` for `datePicker`), which is a typo.
 *
 * @returns The warning, or undefined for a custom type that follows the rule.
 */
function customWidgetTypeWarning(
  widgetType: string,
  widgetPath: string,
): FormattedError | undefined {
  if (isCustomWidgetType(widgetType)) {
    const unhyphenated = widgetType.replace(/-/g, '').toLowerCase();
    const builtIn = WIDGET_TYPES.find((type) => type.toLowerCase() === unhyphenated);
    if (!builtIn) return undefined;
    return {
      path: `${widgetPath}/type`,
      keyword: 'customWidget',
      message: `Widget type \`${widgetType}\` at \`${widgetPath}\` has a hyphen, so it is a custom widget, but it reads as the built-in \`${builtIn}\`. Its props were not validated.`,
      suggestion: `Did you mean \`type: '${builtIn}'\`? A custom widget keeps its type.`,
      params: { type: widgetType, closestType: builtIn },
    };
  }
  // The type is a custom one because no built-in of its `kind` is close. A built-in of another
  // kind can still be close (`buton` of kind `display`), so all of them are searched here, with
  // the budget of the type match: a looser one names `rating` for `heading`.
  const closest = nearest(widgetType, WIDGET_TYPES, widgetTypeDistance(widgetType));
  return {
    path: `${widgetPath}/type`,
    keyword: 'customWidget',
    message:
      `Widget type \`${widgetType}\` at \`${widgetPath}\` is not a built-in GolemUI widget, so it is taken as a custom widget and its props were not validated. ` +
      'The types without a hyphen are reserved for GolemUI: a later version can add a widget with this name.',
    suggestion:
      (closest
        ? `Did you mean \`type: '${closest}'\`? If not, give`
        : `Built-in widget types: ${WIDGET_TYPES.join(', ')}. For a custom widget, give`) +
      ` the custom type a hyphen, such as \`acme-${widgetType}\`, in the form definition and in \`customWidgetLoaders\`.`,
    params: closest ? { type: widgetType, closestType: closest } : { type: widgetType },
  };
}

function suggestForAdditional(propertyName: string, instancePath: string): string | undefined {
  if (/\/validator(\/|$)/.test(instancePath)) {
    const validatorKeys = [
      'type',
      'required',
      'minLength',
      'maxLength',
      'exactLength',
      'minimum',
      'maximum',
      'pattern',
      'format',
      'const',
      'enum',
      'messages',
      'minItems',
      'maxItems',
      'uniqueItems',
      'multipleOf',
      'exclusiveMinimum',
      'exclusiveMaximum',
    ];
    const guess = nearest(propertyName, validatorKeys);
    // Don't suggest the same name back (valid for another validator type, the message says so).
    if (guess && guess !== propertyName) return `Did you mean \`${guess}\`?`;
    return undefined;
  }
  return undefined;
}

function suggestForEnum(value: unknown, allowed: unknown[]): string | undefined {
  if (typeof value !== 'string') return undefined;
  const stringAllowed = allowed.filter((v): v is string => typeof v === 'string');
  if (!stringAllowed.length) return undefined;
  const guess = nearest(value, stringAllowed);
  if (guess)
    return `Did you mean \`${guess}\`? Allowed values: ${stringAllowed.map((v) => `\`${v}\``).join(', ')}.`;
  return `Allowed values: ${stringAllowed.map((v) => `\`${v}\``).join(', ')}.`;
}

const VALIDATOR_TYPES = validatorTypes;

function suggestForConst(
  value: unknown,
  allowed: unknown,
  instancePath: string,
): string | undefined {
  if (typeof value !== 'string' || typeof allowed !== 'string') return undefined;
  // Common: a widget has wrong `type` value. Match only widget-level `/type` paths, NOT nested
  // type fields like `/validator/type` or `/props/items/type`. `children` and `props/template`
  // segments can alternate any number of times (a template holds children that hold templates),
  // and a template can be a state variant (`template.<state>`).
  if (/^\/form\/\d+(?:\/children\/\d+|\/props\/template(?:\.[^/]+)?)*\/type$/.test(instancePath)) {
    const guess = nearest(value, WIDGET_TYPES, widgetTypeDistance(value));
    return guess
      ? `Did you mean \`type: '${guess}'\`?`
      : `Valid widget types: ${WIDGET_TYPES.map((v) => `\`${v}\``).join(', ')}.`;
  }
  if (instancePath.endsWith('/validator/type')) {
    const guess = nearest(value, VALIDATOR_TYPES);
    return guess
      ? `Did you mean \`type: '${guess}'\`?`
      : `Allowed validator types: ${VALIDATOR_TYPES.map((v) => `\`${v}\``).join(', ')}.`;
  }
  return undefined;
}

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return JSON.stringify(value);
}

/**
 * Validates a form definition and formats the errors into messages with concrete fix
 * suggestions, aimed at an LLM self-correcting the form it produced.
 *
 * The root validator checks everything outside the widgets (the root keys, `states`, the shape of
 * `form`). Then every widget is validated on its own, against the branch picked from its `kind`
 * and `type`, and the walk descends into children and repeater templates. Validating the whole
 * form at once would report about 30 errors for one typo (one per branch of the widget `oneOf`),
 * and grows exponentially with the depth of the layouts.
 */
export function collectFormErrors(dataRoot: unknown, validators: ValidatorLookup): FormattedResult {
  const rootValidator = validators.root();
  rootValidator(dataRoot);
  const context: WalkContext = {
    validators,
    errors: [...(rootValidator.errors ?? [])],
    warnings: [],
    templateSuggestions: new Map(),
  };
  const form = (dataRoot as { form?: unknown } | null | undefined)?.form;
  if (Array.isArray(form)) {
    form.forEach((widget, i) => {
      collectWidgetErrors(widget, `/form/${i}`, 'any', context);
    });
  }
  const errors = dedupe(context.errors.map(formatError)).map((error) => {
    const suggestion = context.templateSuggestions.get(error.path);
    return suggestion === undefined ? error : { ...error, suggestion };
  });
  return { errors, warnings: context.warnings };
}

function formatError(err: ErrorObject): FormattedError {
  const path = err.instancePath || '/';
  let message = err.message ?? 'invalid value';
  let suggestion: string | undefined;

  switch (err.keyword) {
    case 'additionalProperties':
    case 'unevaluatedProperties': {
      // Ajv names the offending key differently per keyword.
      const params = err.params as {
        additionalProperty?: string;
        unevaluatedProperty?: string;
      };
      const prop = params.additionalProperty ?? params.unevaluatedProperty;
      if (prop) {
        message = `Unknown property \`${prop}\` at \`${path}\``;
        suggestion = suggestForAdditional(prop, path);
      }
      break;
    }
    case 'required': {
      const prop = (err.params as { missingProperty?: string }).missingProperty;
      if (prop) {
        message = `Missing required property \`${prop}\` at \`${path || '/'}\``;
      }
      break;
    }
    case 'enum': {
      const allowed = (err.params as { allowedValues?: unknown[] }).allowedValues ?? [];
      const v = describe(err.data);
      message = `Value ${v} at \`${path}\` is not one of the allowed values`;
      suggestion = suggestForEnum(err.data, allowed);
      break;
    }
    case 'const': {
      const allowed = (err.params as { allowedValue?: unknown }).allowedValue;
      message = `Expected \`${describe(allowed)}\` at \`${path}\`, got \`${describe(err.data)}\``;
      suggestion = suggestForConst(err.data, allowed, path);
      break;
    }
    case 'type': {
      const expected = (err.params as { type?: string | string[] }).type;
      message = `Expected type ${Array.isArray(expected) ? expected.join('|') : expected} at \`${path}\`, got ${describe(err.data)}`;
      break;
    }
    case 'position': {
      const { widget } = err.params as PositionParams;
      suggestion =
        widget === 'chunkRef'
          ? 'Make the template a layout and put the chunk reference in its `children`, for example `{ "kind": "layout", "type": "grid", "children": [{ "$ref": "./x.form-chunk.json" }] }`.'
          : 'Wrap the widget in a layout, for example `{ "kind": "layout", "type": "grid", "children": [<the widget>] }`.';
      break;
    }
    case 'oneOf':
    case 'anyOf': {
      message = `Value at \`${path}\` does not match any allowed variant`;
      // Most useful errors here come from the sibling errors at the same path; ajv emits both.
      // We'll keep this one as a backstop summary.
      break;
    }
    default:
      message = `${err.message ?? 'invalid value'} at \`${path}\``;
  }

  // Widget-specific hint: validator.format
  if (path.endsWith('/validator/format') && err.keyword === 'enum') {
    suggestion = `Allowed string formats: ${STRING_FORMATS.map((f) => `\`${f}\``).join(', ')}.`;
  }

  return {
    path,
    message,
    suggestion,
    keyword: err.keyword,
    params: err.params as Record<string, unknown>,
  };
}

type WalkContext = {
  validators: ValidatorLookup;
  errors: ErrorObject[];
  warnings: FormattedError[];
  /**
   * The suggestion for each path whose value is a text with `{{ }}` that is not exactly one
   * `{{ }}`, in a field that takes no such text. It replaces the suggestion of the keyword.
   */
  templateSuggestions: Map<string, string>;
};

/**
 * Where a widget sits, for the position rules. The schemas accept any widget in the root `form`
 * and in `children` (`any`), and only the built-in layouts as a repeater template (`template`).
 * `assertWidgetPositions` in `validator-schemas.ts` fails the generator when the schemas let a
 * widget appear anywhere else.
 */
type WidgetPosition = 'any' | 'template';

type PositionParams = {
  /** What was found: a built-in widget, a custom widget or a chunk reference. */
  widget: 'builtIn' | 'custom' | 'chunkRef';
  /** The widget's type, after the fuzzy match for a built-in. Absent for a chunk reference. */
  type?: string;
  allowedTypes: readonly string[];
};

/**
 * Picks the built-in widget type the widget *intended* to be, from its `kind` and `type`.
 *
 * Priority:
 *   1. Exact `type` match (covers the happy path and all non-type errors).
 *   2. Fuzzy `type` match within the types whose `kind` matches the widget's kind.
 *   3. Fuzzy `type` match across all types (when kind is also wrong/missing).
 */
function pickIntendedBranch(widget: unknown): { type: string } | null {
  if (!widget || typeof widget !== 'object') return null;
  const w = widget as { kind?: unknown; type?: unknown };
  const widgetType = typeof w.type === 'string' ? w.type : undefined;
  const widgetKind = typeof w.kind === 'string' ? w.kind : undefined;

  if (widgetType && lookupOwn(widgetKindByType, widgetType) !== null) {
    return { type: widgetType };
  }
  // A type with a hyphen is a custom widget by the rule of custom types, so it is never taken
  // for a typo of a built-in (`acme-mapPicker` is not `datePicker`).
  if (!widgetType || isCustomWidgetType(widgetType)) return null;

  const kindMatched = WIDGET_TYPES.filter((type) => widgetKindByType[type] === widgetKind);
  const candidateTypes = kindMatched.length ? kindMatched : WIDGET_TYPES;
  const match = nearest(widgetType, candidateTypes, widgetTypeDistance(widgetType));
  if (!match) return null;
  return { type: match };
}

/** True for `{ "$ref": "./x.form-chunk.json" }` style entries, which stand in for a widget. */
function isChunkRef(widget: unknown): boolean {
  return (
    typeof widget === 'object' && widget !== null && !Array.isArray(widget) && '$ref' in widget
  );
}

/**
 * Reports a widget that is valid on its own but not allowed where it is. Only a repeater template
 * restricts its widget: it must be one of the built-in layouts.
 */
function checkPosition(
  position: WidgetPosition,
  widgetPath: string,
  found: Omit<PositionParams, 'allowedTypes'>,
  context: WalkContext,
): void {
  if (position !== 'template') return;
  if (found.widget === 'builtIn' && templateWidgetTypes.includes(found.type ?? '')) return;
  const allowed = templateWidgetTypes.map((type) => `\`${type}\``).join(', ');
  const got =
    found.widget === 'chunkRef'
      ? 'a chunk reference'
      : found.widget === 'custom'
        ? `the custom widget \`${found.type}\``
        : `\`${found.type}\``;
  context.errors.push({
    keyword: 'position',
    instancePath: widgetPath,
    schemaPath: '',
    params: { ...found, allowedTypes: templateWidgetTypes } satisfies PositionParams,
    message: `A repeater template must be a built-in layout widget (${allowed}), got ${got} at \`${widgetPath}\``,
  } as unknown as ErrorObject);
}

/**
 * Validates one widget against its intended branch's shallow schema, then descends
 * into `children` / `props.template`, emitting full instance paths. A `type` that
 * matches no built-in (even fuzzily) is validated against the custom-widget schema
 * and produces a warning on top of any structural errors it has.
 */
function collectWidgetErrors(
  widget: unknown,
  widgetPath: string,
  position: WidgetPosition,
  context: WalkContext,
): void {
  const out = context.errors;
  // A chunk reference is a legal formWidget member with no `type`, so it has to be handled
  // before everything below, all of which assumes the widget declares a type.
  if (isChunkRef(widget)) {
    checkPosition(position, widgetPath, { widget: 'chunkRef' }, context);
    const chunkRefValidator = context.validators.chunkRef();
    chunkRefValidator(widget);
    for (const e of chunkRefValidator.errors ?? []) {
      out.push({ ...e, instancePath: widgetPath + e.instancePath });
    }
    return;
  }

  const widgetType = (widget as { type?: unknown } | undefined)?.type;
  const intended = pickIntendedBranch(widget);
  if (!intended) {
    if (typeof widgetType !== 'string' || !widgetType) {
      // No usable `type` at all - that's a hard error.
      out.push({
        keyword: 'required',
        instancePath: widgetPath,
        schemaPath: '',
        params: { missingProperty: 'type' },
        message: `Widget at ${widgetPath} is missing or has an invalid \`type\``,
      } as unknown as ErrorObject);
    } else {
      // The type is not a built-in, so the widget is a custom one. Its props are not validated.
      const warning = customWidgetTypeWarning(widgetType, widgetPath);
      if (warning) context.warnings.push(warning);
      checkPosition(position, widgetPath, { widget: 'custom', type: widgetType }, context);
      // `props` stays open, but the structure the widget's `kind` requires is still checked -
      // otherwise a custom widget missing e.g. `path` would come back valid.
      collectCustomWidgetErrors(widget, widgetPath, context);
    }
    // Even for an unknown widget, recurse into nested standard widgets so we don't miss errors
    // in their content (a custom layout may wrap normal form widgets in its `children`).
    recurseIntoChildren(widget, widgetPath, context);
    return;
  }

  checkPosition(position, widgetPath, { widget: 'builtIn', type: intended.type }, context);
  const validator = context.validators.shallowWidget(intended.type);
  if (validator) {
    validator(withObjectInPlaceOfOneTemplateValidators(widget));
    const widgetErrors = withoutAcceptedOneTemplates(
      validator.errors ?? [],
      widgetPath,
      intended.type,
      context,
    );
    for (const e of widgetErrors) {
      out.push({
        ...e,
        instancePath: widgetPath + e.instancePath,
      });
    }
  }

  collectValidatorFieldErrors(widget, widgetPath, context);
  recurseIntoChildren(widget, widgetPath, context, intended.type);
}

/**
 * The form gives the result of a text that is exactly one `{{ }}` with its type, in every prop of
 * a built-in widget and in `validator`. The generated validators check the own shape of a prop
 * only (see `keepOwnShapeOfProps` in `validator-schemas.ts`), so this function leaves out the
 * errors that they report for such a text in a prop. For any other text with `{{ }}` in a prop or
 * in `validator` the errors stay, and the function records a suggestion that names the cause.
 *
 * @param errors - The errors of one widget, with paths that start at the widget.
 * @param widgetPath - The path of the widget in the form definition.
 * @param widgetType - The built-in type of the widget, or `undefined` for a custom widget.
 * @param context - The walk context, which gets the suggestions.
 * @returns The errors without the ones of an accepted text.
 */
function withoutAcceptedOneTemplates(
  errors: ErrorObject[],
  widgetPath: string,
  widgetType: string | undefined,
  context: WalkContext,
): ErrorObject[] {
  return errors.filter((error) => {
    const value: unknown = error.data;
    if (typeof value !== 'string') {
      return true;
    }
    const isProp = isPropThatTakesOneTemplate(error.instancePath, widgetType);
    if (isProp && isOneTemplate(value)) {
      return false;
    }
    // A `validator` that is exactly one `{{ }}` gives no error here: the generated validator got
    // an object in its place.
    const isValidator = VALIDATOR_PATH_IN_WIDGET.test(error.instancePath);
    if ((isProp || isValidator) && value.includes('{{')) {
      context.templateSuggestions.set(widgetPath + error.instancePath, templateSuggestionOf(value));
    }
    return true;
  });
}

/**
 * The form gives a rule of a validator object that is exactly one `{{ }}` the result of its
 * expression. The generated branch validators check the own shape of a rule only (see
 * `keepOwnShapeOfRules` in `validator-schemas.ts`), so this function leaves out the errors that
 * they report for such a text. For any other text with `{{ }}` in a rule the errors stay, and the
 * function records a suggestion that names the cause.
 *
 * @param errors - The errors of one validator object, with paths that start at the object.
 * @param validatorPath - The path of the validator object in the form definition.
 * @param context - The walk context, which gets the suggestions.
 * @returns The errors without the ones of an accepted text.
 */
function withoutAcceptedOneTemplateRules(
  errors: ErrorObject[],
  validatorPath: string,
  context: WalkContext,
): ErrorObject[] {
  return errors.filter((error) => {
    const value: unknown = error.data;
    if (typeof value !== 'string' || !RULE_PATH_IN_VALIDATOR.test(error.instancePath)) {
      return true;
    }
    if (isOneTemplate(value)) {
      return false;
    }
    if (value.includes('{{')) {
      context.templateSuggestions.set(
        validatorPath + error.instancePath,
        templateSuggestionOf(value),
      );
    }
    return true;
  });
}

/**
 * Returns the widget with an empty object in the place of each `validator` that is a text which
 * is exactly one `{{ }}`. The form computes that validator from the form data, and the generated
 * validators check only that the field is an object. The errors of the text cannot be left out
 * afterwards as for a prop: a custom widget with a wrong `validator` also gets an error for each
 * of its other fields.
 */
function withObjectInPlaceOfOneTemplateValidators(widget: unknown): unknown {
  // Both callers pass a widget that has a `type` or a `kind`, so it is an object.
  const fields = Object.entries(widget as Record<string, unknown>);
  return Object.fromEntries(
    fields.map(([key, value]) => {
      const isOneTemplateValidator =
        VALIDATOR_KEY.test(key) && typeof value === 'string' && isOneTemplate(value);
      return [key, isOneTemplateValidator ? {} : value];
    }),
  );
}

/**
 * True for the path of a prop of the widget itself, also with a state suffix. The form evaluates
 * a text that is exactly one `{{ }}` in each of them, except in the row template of a repeater.
 */
function isPropThatTakesOneTemplate(pathInWidget: string, widgetType: string | undefined): boolean {
  const propKey = PROP_PATH_IN_WIDGET.exec(pathInWidget)?.[1];
  if (propKey === undefined) {
    return false;
  }
  // The row template of a repeater is a widget, and the form evaluates no `{{ }}` in its place.
  const isRowTemplate =
    widgetType === 'repeater' && (propKey === 'template' || TEMPLATE_STATE_KEY.test(propKey));
  return !isRowTemplate;
}

/**
 * Validates a custom widget against the `custom.schema.json` branch matching its `kind`. The
 * type itself is already known to be non-built-in, so only the structure is checked here.
 */
function collectCustomWidgetErrors(
  widget: unknown,
  widgetPath: string,
  context: WalkContext,
): void {
  const out = context.errors;
  const kind = (widget as { kind?: unknown } | undefined)?.kind;
  if (typeof kind !== 'string') {
    out.push({
      keyword: 'required',
      instancePath: widgetPath,
      schemaPath: '',
      params: { missingProperty: 'kind' },
      message: `Widget at ${widgetPath} is missing or has an invalid \`kind\``,
    } as unknown as ErrorObject);
    return;
  }
  const validator = context.validators.customWidget(kind);
  if (!validator) {
    out.push({
      keyword: 'enum',
      instancePath: `${widgetPath}/kind`,
      schemaPath: '',
      params: { allowedValues: customWidgetKinds },
      message: `Widget kind is not one of ${customWidgetKinds.join(', ')}`,
      data: kind,
    } as unknown as ErrorObject);
    return;
  }
  validator(withObjectInPlaceOfOneTemplateValidators(widget));
  const branchErrors = withoutAcceptedOneTemplates(
    validator.errors ?? [],
    widgetPath,
    undefined,
    context,
  );
  // A failing branch leaves its own properties unevaluated, so `unevaluatedProperties` fires as a
  // consequence of the real error. Report it only when it is the only thing wrong.
  const hasSpecificError = branchErrors.some((e) => e.keyword !== 'unevaluatedProperties');
  for (const e of branchErrors) {
    if (hasSpecificError && e.keyword === 'unevaluatedProperties') continue;
    out.push({ ...e, instancePath: widgetPath + e.instancePath });
  }
  // Only the input branch accepts a `validator` field, and only there is it loosened to a plain
  // object by the generated custom widget validator, so only there does it need its own pass.
  if (kind === 'input') {
    collectValidatorFieldErrors(widget, widgetPath, context);
  }
}

/**
 * Validates the widget's `validator` field and its state-scoped variants (e.g.
 * `validator.register`). Both are loosened to plain objects by the shallow widget schemas,
 * because the validator's own oneOf would otherwise produce 5 branches of noise. Here the
 * matching branch is picked from `validator.type` instead. A text that is exactly one `{{ }}`
 * has no rules to check: the form gets its validator from the form data.
 */
function collectValidatorFieldErrors(
  widget: unknown,
  widgetPath: string,
  context: WalkContext,
): void {
  if (!widget || typeof widget !== 'object' || Array.isArray(widget)) return;
  const w = widget as Record<string, unknown>;
  if (w['validator'] && typeof w['validator'] === 'object') {
    collectValidatorErrors(w['validator'], `${widgetPath}/validator`, context);
  }
  for (const [key, value] of Object.entries(w)) {
    if (key.startsWith('validator.') && value && typeof value === 'object') {
      collectValidatorErrors(value, `${widgetPath}/${key}`, context);
    }
  }
}

/**
 * Descends into nested widgets: `children`, and the template of a repeater with its state
 * variants (`template.<state>`). `resolvedType` is the type the fuzzy match settled on, so a
 * repeater with a typo'd type still gets its template checked.
 */
function recurseIntoChildren(
  widget: unknown,
  widgetPath: string,
  context: WalkContext,
  resolvedType?: string,
): void {
  const w = widget as { type?: unknown; children?: unknown; props?: unknown } | undefined;
  if (Array.isArray(w?.children)) {
    w.children.forEach((child, i) => {
      collectWidgetErrors(child, `${widgetPath}/children/${i}`, 'any', context);
    });
  }
  const props = w?.props;
  if ((resolvedType ?? w?.type) === 'repeater' && isPlainObject(props)) {
    for (const [key, template] of Object.entries(props)) {
      if ((key === 'template' || TEMPLATE_STATE_KEY.test(key)) && template) {
        const templatePath = `${widgetPath}/props/${escapePointerSegment(key)}`;
        collectWidgetErrors(template, templatePath, 'template', context);
      }
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Escapes a key for a JSON Pointer (RFC 6901), as ajv does in `instancePath`. */
function escapePointerSegment(key: string): string {
  return key.replace(/~/g, '~0').replace(/\//g, '~1');
}

function collectValidatorErrors(validator: unknown, path: string, context: WalkContext): void {
  const out = context.errors;
  const v = validator as { type?: unknown };
  const t = typeof v.type === 'string' ? v.type : null;
  const branches = validatorTypes;
  const matchedType = t && branches.includes(t) ? t : t ? nearest(t, branches) : undefined;
  if (!matchedType) {
    out.push({
      keyword: 'enum',
      instancePath: `${path}/type`,
      schemaPath: '',
      params: { allowedValues: branches },
      message: `Validator type is not one of ${branches.join(', ')}`,
      data: t,
    } as unknown as ErrorObject);
    return;
  }
  const compiled = context.validators.validatorBranch(matchedType);
  if (!compiled) return;
  compiled(validator);
  for (const e of withoutAcceptedOneTemplateRules(compiled.errors ?? [], path, context)) {
    out.push({ ...e, instancePath: path + e.instancePath });
  }
}

function dedupe(errors: FormattedError[]): FormattedError[] {
  const seen = new Set<string>();
  const result: FormattedError[] = [];
  for (const e of errors) {
    const key = `${e.path}|${e.keyword}|${e.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(e);
  }
  return result;
}

/**
 * Best-effort widget context: given a JSON Pointer path into a form definition, returns the
 * widget's `type` if discoverable. Used to add "in widget X" context to error messages.
 */
export function describePath(path: string): string {
  if (!path) return 'root';
  return path;
}

export { STRING_FORMATS };
