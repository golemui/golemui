import type {
  AppActionWidget,
  AppDisplayWidget,
  AppExclude,
  AppFlag,
  AppInclude,
  AppInputWidget,
  AppLabel,
  AppLayoutWidget,
  AppPropValue,
  AppValidator,
  AppWidget,
  AppWidgetKind,
  WhenRule,
} from '../format/app-widget.js';
import type { DecodeContext, Decoder, ObjectRules, Place } from './decoders.js';
import {
  arrayOf,
  decodeEntries,
  decodeJson,
  decodeKeys,
  decodeString,
  mapOf,
  oneOf,
  oneTemplateOr,
  optional,
  rejectType,
  rejectValue,
  reportIssue,
  reportMissingKey,
  reportWrongValue,
  required,
  strictObject,
  TEMPLATE_HINT,
  templateHint,
} from './decoders.js';
import type { PlainObject } from './describe-value.js';
import { hasKey, isPlainObject, quoteText, valueOfKey } from './describe-value.js';

const WIDGET_KINDS: readonly AppWidgetKind[] = ['input', 'action', 'display', 'layout'];
/** The widget type of a repeater. It is the one widget type that the format knows by name. */
export const REPEATER_TYPE = 'repeater';
/** The prop of a repeater that holds its row template. */
export const ROW_TEMPLATE_PROP = 'template';
const SMALLEST_SIZE = 1;
const LARGEST_SIZE = 12;

const WIDGET_EXPECTED = 'a widget object';
const SIZE_EXPECTED = `a number from ${SMALLEST_SIZE} to ${LARGEST_SIZE}`;
const FLAG_EXPECTED = 'a boolean or { "when": "..." }';
const LABEL_EXPECTED = 'a string or a translation object';
const VALIDATOR_EXPECTED = 'a validator object or a string that is exactly one {{ }}';

const WHEN_RULE_HINT = `${TEMPLATE_HINT} Write { "when": "..." } with the expression and no braces.`;
const REPEATER_PROPS_OWNER = 'the props of a repeater';

/** The sentence of a message for a row template that is no layout widget. */
export const ROW_TEMPLATE_HINT = ' The row template of a repeater is a layout widget.';
/** The sentence that says where the widget of another kind goes. */
export const WIDGET_IN_ROW_HINT =
  ' To show this widget in each row, put it into "children" of a layout widget.';

/**
 * What decides the rules of a widget besides its kind: the position as the row template of a
 * repeater, and the type `repeater`. The position decides the kind, so the rules read it before
 * the type.
 */
type WidgetRole = 'widget' | 'repeater' | 'rowTemplate' | 'repeaterAsRowTemplate';

type RulesByRole<Widget> = { [Role in WidgetRole]: ObjectRules<Widget> };

const decodeSize: Decoder<number> = (input, place, context) => {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    return rejectType(context, place, SIZE_EXPECTED, input, templateHint(input, TEMPLATE_HINT));
  }
  const isInRange = input >= SMALLEST_SIZE && input <= LARGEST_SIZE;
  return isInRange ? input : rejectValue(context, place, SIZE_EXPECTED, input);
};

const decodeWhenRule = strictObject<WhenRule>({
  expected: FLAG_EXPECTED,
  owner: 'a when rule',
  shape: { when: required(decodeString) },
});

const decodeFlag: Decoder<AppFlag> = (input, place, context) => {
  if (typeof input === 'boolean') {
    return input;
  }
  if (isPlainObject(input)) {
    return decodeWhenRule(input, place, context);
  }
  return rejectType(context, place, FLAG_EXPECTED, input, templateHint(input, WHEN_RULE_HINT));
};

const decodeTranslation = strictObject<Exclude<AppLabel, string>>({
  expected: LABEL_EXPECTED,
  owner: 'a translation object',
  shape: {
    key: required(decodeString),
    default: optional(decodeString),
    params: optional(mapOf('param', decodeJson)),
  },
});

const decodeLabel: Decoder<AppLabel> = (input, place, context) => {
  return typeof input === 'string' ? input : decodeTranslation(input, place, context);
};

const decodeValidatorType: Decoder<string> = (input, place, context) => {
  const typePlace = { pointer: place.pointer, name: 'value of "type" on a validator' };
  return decodeString(input, typePlace, context);
};

function decodeValidatorObject(
  input: PlainObject,
  place: Place,
  context: DecodeContext,
): Exclude<AppValidator, string> | undefined {
  const rules = decodeEntries(input, place, context, 'rule', (key) => {
    return key === 'type' ? decodeValidatorType : decodeJson;
  });
  if (!hasKey(input, 'type')) {
    reportMissingKey(context, place.pointer, 'type', 'a validator');
    return undefined;
  }
  const type = rules?.['type'];
  return rules !== undefined && typeof type === 'string' ? { ...rules, type } : undefined;
}

const decodeValidator: Decoder<AppValidator> = oneTemplateOr(
  VALIDATOR_EXPECTED,
  decodeValidatorObject,
);

/**
 * Makes the decoder of the keys of an `include` rule or an `exclude` rule. Such a rule has a
 * list of states or a `when` expression, and never both.
 */
function listOrWhen<Keys>(options: {
  listKey: string;
  owner: string;
  expected: string;
  decodeRuleKeys: Decoder<Keys>;
}): Decoder<Keys> {
  return (input, place, context) => {
    if (!isPlainObject(input)) {
      const hint = templateHint(input, WHEN_RULE_HINT);
      return rejectType(context, place, options.expected, input, hint);
    }
    const hasList = valueOfKey(input, options.listKey) !== undefined;
    const hasWhen = valueOfKey(input, 'when') !== undefined;
    if (hasList && hasWhen) {
      const got = 'an object with both keys';
      reportWrongValue(
        context,
        'INVALID_VALUE',
        place,
        options.expected,
        got,
        ' Keep one of them.',
      );
    }
    const keys = options.decodeRuleKeys(input, place, context);
    if (!hasList && !hasWhen) {
      const message = `Missing required key "${options.listKey}" or "when" on ${options.owner}.`;
      reportIssue(context, 'MISSING_KEY', place.pointer, message);
    }
    return hasList === hasWhen ? undefined : keys;
  };
}

const INCLUDE_EXPECTED = '{ "in": [...] } or { "when": "..." }';
const decodeIncludeKeys = listOrWhen({
  listKey: 'in',
  owner: 'an include rule',
  expected: INCLUDE_EXPECTED,
  decodeRuleKeys: strictObject<{ in?: string[]; when?: string }>({
    expected: INCLUDE_EXPECTED,
    owner: 'an include rule',
    shape: { in: optional(arrayOf('item', decodeString)), when: optional(decodeString) },
  }),
});

const decodeInclude: Decoder<AppInclude> = (input, place, context) => {
  const keys = decodeIncludeKeys(input, place, context);
  if (keys?.in !== undefined) {
    return { in: keys.in };
  }
  return keys?.when === undefined ? undefined : { when: keys.when };
};

const EXCLUDE_EXPECTED = '{ "from": [...] } or { "when": "..." }';
const decodeExcludeKeys = listOrWhen({
  listKey: 'from',
  owner: 'an exclude rule',
  expected: EXCLUDE_EXPECTED,
  decodeRuleKeys: strictObject<{ from?: string[]; when?: string }>({
    expected: EXCLUDE_EXPECTED,
    owner: 'an exclude rule',
    shape: { from: optional(arrayOf('item', decodeString)), when: optional(decodeString) },
  }),
});

const decodeExclude: Decoder<AppExclude> = (input, place, context) => {
  const keys = decodeExcludeKeys(input, place, context);
  if (keys?.from !== undefined) {
    return { from: keys.from };
  }
  return keys?.when === undefined ? undefined : { when: keys.when };
};

const decodeProps = mapOf('prop', decodeJson);
const decodeEvents = mapOf('event', decodeString);

function decodeRowTemplate(
  input: unknown,
  place: Place,
  context: DecodeContext,
): AppWidget | undefined {
  return decodeWidgetAt(input, place, context, true);
}

/** A row template in one state has no effect, so its key is an issue. */
function rejectRowTemplateInState(name: string): Decoder<never> {
  return (_input, place, context) => {
    const start = `Unknown key ${quoteText(name)} on ${REPEATER_PROPS_OWNER}.`;
    const message = `${start} The row template takes no state suffix.`;
    reportIssue(context, 'UNKNOWN_KEY', place.pointer, message);
    return undefined;
  };
}

function decoderOfRepeaterProp(name: string): Decoder<AppPropValue> {
  if (name === ROW_TEMPLATE_PROP) {
    return decodeRowTemplate;
  }
  return name.startsWith(`${ROW_TEMPLATE_PROP}.`) ? rejectRowTemplateInState(name) : decodeJson;
}

const decodeRepeaterProps: Decoder<{ [name: string]: AppPropValue }> = (input, place, context) => {
  if (!isPlainObject(input)) {
    return rejectType(context, place, 'an object', input);
  }
  const props = decodeEntries(input, place, context, 'prop', decoderOfRepeaterProp);
  if (!hasKey(input, ROW_TEMPLATE_PROP)) {
    const hint = ' It is the layout widget of one row.';
    reportMissingKey(context, place.pointer, ROW_TEMPLATE_PROP, REPEATER_PROPS_OWNER, hint);
    return undefined;
  }
  return props;
};

/** Makes the rule of the key `kind` for a widget whose kind does not fit its role. */
function wrongKind(expected: string, hint: string): Decoder<never> {
  return (input, place, context) => rejectValue(context, place, expected, input, hint);
}

/** The rules of a widget that has the type `repeater` and is no input. */
function withKindOfRepeater<Widget extends AppWidget>(
  widgetRules: ObjectRules<Widget>,
): ObjectRules<Widget> {
  const kindOfRepeater = wrongKind('"input"', ' A widget of the type "repeater" is an input.');
  return { ...widgetRules, shape: { ...widgetRules.shape, kind: required(kindOfRepeater) } };
}

/** The rules of a row template that has a kind other than `layout`. */
function withKindOfRowTemplate<Widget extends AppWidget>(
  widgetRules: ObjectRules<Widget>,
): ObjectRules<Widget> {
  const kindOfRowTemplate = wrongKind('"layout"', `${ROW_TEMPLATE_HINT}${WIDGET_IN_ROW_HINT}`);
  return { ...widgetRules, shape: { ...widgetRules.shape, kind: required(kindOfRowTemplate) } };
}

/**
 * Makes the rules of a widget of a kind other than `layout` for each role.
 *
 * @param widgetRules - The rules of the kind.
 * @param repeaterRules - The rules of a widget of the kind that has the type `repeater`.
 * @param repeaterAsRowTemplateRules - The rules that the keys other than `kind` follow when a
 * widget of the type `repeater` stands in place of a row template.
 * @returns The rules by role.
 */
function rulesByRole<Widget extends AppWidget>(
  widgetRules: ObjectRules<Widget>,
  repeaterRules: ObjectRules<Widget>,
  repeaterAsRowTemplateRules: ObjectRules<Widget>,
): RulesByRole<Widget> {
  return {
    widget: widgetRules,
    repeater: repeaterRules,
    rowTemplate: withKindOfRowTemplate(widgetRules),
    repeaterAsRowTemplate: withKindOfRowTemplate(repeaterAsRowTemplateRules),
  };
}

const inputRules: ObjectRules<AppInputWidget> = {
  shape: {
    kind: required(oneOf(['input'])),
    type: required(decodeString),
    uid: optional(decodeString),
    path: required(decodeString),
    label: optional(decodeLabel),
    size: optional(decodeSize),
    include: optional(decodeInclude),
    exclude: optional(decodeExclude),
    disabled: optional(decodeFlag),
    readonly: optional(decodeFlag),
    defaultValue: optional(decodeJson),
    validator: optional(decodeValidator),
    props: optional(decodeProps),
    on: optional(decodeEvents),
  },
  stateKeys: ['label', 'size', 'disabled', 'readonly', 'validator'],
};

const repeaterRules: ObjectRules<AppInputWidget> = {
  ...inputRules,
  shape: {
    ...inputRules.shape,
    props: required(
      decodeRepeaterProps,
      ' A repeater needs "props.template", the layout widget of one row.',
    ),
  },
};

const actionRules: ObjectRules<AppActionWidget> = {
  shape: {
    kind: required(oneOf(['action'])),
    type: required(decodeString),
    uid: optional(decodeString),
    label: optional(decodeLabel),
    size: optional(decodeSize),
    include: optional(decodeInclude),
    exclude: optional(decodeExclude),
    disabled: optional(decodeFlag),
    actionType: optional(oneOf(['button', 'submit'])),
    props: optional(decodeProps),
    on: optional(decodeEvents),
  },
  stateKeys: ['label', 'size', 'disabled'],
};

const displayRules: ObjectRules<AppDisplayWidget> = {
  shape: {
    kind: required(oneOf(['display'])),
    type: required(decodeString),
    uid: optional(decodeString),
    size: optional(decodeSize),
    include: optional(decodeInclude),
    exclude: optional(decodeExclude),
    props: optional(decodeProps),
    on: optional(decodeEvents),
  },
  stateKeys: ['size'],
};

const layoutRules: ObjectRules<AppLayoutWidget> = {
  shape: {
    kind: required(oneOf(['layout'])),
    type: required(decodeString),
    uid: optional(decodeString),
    size: optional(decodeSize),
    include: optional(decodeInclude),
    exclude: optional(decodeExclude),
    props: optional(decodeProps),
    on: optional(decodeEvents),
    children: required(arrayOf('widget', decodeWidget)),
  },
  stateKeys: ['size'],
};

/** The kind of the row template is right, so the type `repeater` is the wrong value. */
const decodeTypeOfRowTemplate: Decoder<string> = (input, place, context) => {
  if (input !== REPEATER_TYPE) {
    return decodeString(input, place, context);
  }
  const hint =
    ' A widget of the type "repeater" is an input. Put the inner repeater into "children" of the row template.';
  return rejectValue(context, place, 'the type of a layout widget', input, hint);
};

const layoutRowTemplateRules: ObjectRules<AppLayoutWidget> = {
  ...layoutRules,
  shape: { ...layoutRules.shape, type: required(decodeTypeOfRowTemplate) },
};

const inputRulesByRole = rulesByRole(inputRules, repeaterRules, repeaterRules);
const actionRulesByRole = rulesByRole(actionRules, withKindOfRepeater(actionRules), actionRules);
const displayRulesByRole = rulesByRole(
  displayRules,
  withKindOfRepeater(displayRules),
  displayRules,
);
const layoutRulesByRole: RulesByRole<AppLayoutWidget> = {
  widget: layoutRules,
  repeater: withKindOfRepeater(layoutRules),
  rowTemplate: layoutRowTemplateRules,
  repeaterAsRowTemplate: layoutRowTemplateRules,
};

/** The kind of a row template that names no kind of a widget. */
const decodeKindOfUnknownRowTemplate: Decoder<never> = (input, place, context) => {
  return typeof input === 'string'
    ? rejectValue(context, place, '"layout"', input, ROW_TEMPLATE_HINT)
    : rejectType(context, place, '"layout"', input, ROW_TEMPLATE_HINT);
};

/**
 * The rules of a widget with no valid kind: every key of every kind is allowed, so the widget
 * gets the issue of its kind and the issues of its other keys.
 */
const unknownKindRules: ObjectRules<PlainObject> = {
  shape: {
    kind: required(oneOf(WIDGET_KINDS)),
    type: required(decodeString),
    uid: optional(decodeString),
    path: optional(decodeString),
    label: optional(decodeLabel),
    size: optional(decodeSize),
    include: optional(decodeInclude),
    exclude: optional(decodeExclude),
    disabled: optional(decodeFlag),
    readonly: optional(decodeFlag),
    actionType: optional(oneOf(['button', 'submit'])),
    defaultValue: optional(decodeJson),
    validator: optional(decodeValidator),
    props: optional(decodeProps),
    on: optional(decodeEvents),
    children: optional(arrayOf('widget', decodeWidget)),
  },
  stateKeys: ['label', 'size', 'disabled', 'readonly', 'validator'],
};

/**
 * Gives the words that name a widget in a message: its uid, or the path of an input.
 *
 * @param input - The widget.
 * @param kind - The kind of the widget. `undefined` for a widget with no valid kind.
 * @returns For example `widget "amount"`. `a widget` for a widget with no uid and no path.
 */
export function widgetOwner(input: PlainObject, kind: AppWidgetKind | undefined): string {
  const uid = valueOfKey(input, 'uid');
  if (typeof uid === 'string' && uid !== '') {
    return `widget ${quoteText(uid)}`;
  }
  const path = valueOfKey(input, 'path');
  if (kind === 'input' && typeof path === 'string' && path !== '') {
    return `widget ${quoteText(path)}`;
  }
  return 'a widget';
}

const unknownKindRowTemplateRules: ObjectRules<PlainObject> = {
  ...unknownKindRules,
  shape: {
    ...unknownKindRules.shape,
    kind: required(decodeKindOfUnknownRowTemplate, ROW_TEMPLATE_HINT),
  },
};

function widgetRole(input: PlainObject, isRowTemplate: boolean): WidgetRole {
  const isRepeater = valueOfKey(input, 'type') === REPEATER_TYPE;
  if (isRowTemplate) {
    return isRepeater ? 'repeaterAsRowTemplate' : 'rowTemplate';
  }
  return isRepeater ? 'repeater' : 'widget';
}

function decodeWidgetAt(
  input: unknown,
  place: Place,
  context: DecodeContext,
  isRowTemplate: boolean,
): AppWidget | undefined {
  if (!isPlainObject(input)) {
    return rejectType(context, place, WIDGET_EXPECTED, input);
  }
  const writtenKind = valueOfKey(input, 'kind');
  const kind = WIDGET_KINDS.find((widgetKind) => widgetKind === writtenKind);
  const owner = widgetOwner(input, kind);
  if (kind === undefined) {
    const rules = isRowTemplate ? unknownKindRowTemplateRules : unknownKindRules;
    decodeKeys(input, place, context, owner, rules);
    return undefined;
  }
  const role = widgetRole(input, isRowTemplate);
  switch (kind) {
    case 'input':
      return decodeKeys(input, place, context, owner, inputRulesByRole[role]);
    case 'action':
      return decodeKeys(input, place, context, owner, actionRulesByRole[role]);
    case 'display':
      return decodeKeys(input, place, context, owner, displayRulesByRole[role]);
    case 'layout':
      return decodeKeys(input, place, context, owner, layoutRulesByRole[role]);
  }
}

/**
 * Checks one widget and the widgets inside it.
 *
 * The keys depend on the kind of the widget. A key with a state suffix, such as
 * `size.<state>`, has the rule of the key with no suffix. The props are free JSON values. The
 * one exception is the prop `template` of a repeater, which is a layout widget.
 *
 * @param input - The value to check.
 * @param place - The place of the value.
 * @param context - The state of the call.
 * @returns The copy of the widget, or `undefined` when it has an issue.
 */
export function decodeWidget(
  input: unknown,
  place: Place,
  context: DecodeContext,
): AppWidget | undefined {
  return decodeWidgetAt(input, place, context, false);
}
