import type {
  AppEffectName,
  CloseDialogStep,
  EmitStep,
  FormDataStep,
  FormErrorsStep,
  FormPropStep,
  HandlerStep,
  NavigateStep,
  OpenDialogStep,
  ReloadStep,
  RequestStep,
  SetStep,
  ToastStep,
  ValidateStep,
} from '../format/handler-steps.js';
import { appEffectNames } from '../format/handler-steps.js';
import type { DecodeContext, Decoder, Place, Shape } from './decoders.js';
import {
  arrayOf,
  decodeBoolean,
  decodeJson,
  decodeString,
  mapOf,
  oneOf,
  oneTemplateOr,
  optional,
  reference,
  rejectType,
  reportMissingKey,
  required,
  strictObject,
} from './decoders.js';
import { isPlainObject, quoteText, valueOfKey } from './describe-value.js';
import { childPointer } from './json-pointer.js';

const STEP_EXPECTED = 'a step object';
const STEP_WITH_NO_EFFECT = 'a step';
const OBJECT_OR_TEMPLATE_EXPECTED = 'an object or a string that is exactly one {{ }}';

const decodeEffect = oneOf(appEffectNames);
const decodeSteps = arrayOf('step', decodeStep);
const decodeStrings = arrayOf('item', decodeString);

/** Decodes the `data` of a page and the one of a step `openDialog`. */
export const decodeFirstValues = oneTemplateOr(
  OBJECT_OR_TEMPLATE_EXPECTED,
  mapOf('data value', decodeJson),
);

/** The keys that every step takes besides `effect`. */
const sharedKeys = {
  id: optional(decodeString),
  when: optional(decodeString),
  onError: optional(decodeSteps),
};

const decodeIssueMessages: Decoder<string | string[] | null> = (input, place, context) => {
  if (input === null || typeof input === 'string') {
    return input;
  }
  return Array.isArray(input)
    ? decodeStrings(input, place, context)
    : rejectType(context, place, 'a string, an array of strings or null', input);
};

function stepDecoder<Step extends HandlerStep>(
  effect: Step['effect'],
  shape: Shape<Step>,
): Decoder<Step> {
  return strictObject<Step>({
    expected: STEP_EXPECTED,
    owner: `step ${quoteText(effect)}`,
    shape,
  });
}

const stepDecoders: {
  [Effect in AppEffectName]: Decoder<Extract<HandlerStep, { effect: Effect }>>;
} = {
  navigate: stepDecoder<NavigateStep>('navigate', {
    effect: required(oneOf(['navigate'])),
    ...sharedKeys,
    page: required(reference('pages')),
    params: optional(mapOf('param', decodeJson)),
    query: optional(mapOf('query value', decodeJson)),
    replace: optional(decodeBoolean),
  }),
  request: stepDecoder<RequestStep>('request', {
    effect: required(oneOf(['request'])),
    ...sharedKeys,
    request: required(reference('requests')),
    args: optional(mapOf('arg', decodeJson)),
  }),
  reload: stepDecoder<ReloadStep>('reload', {
    effect: required(oneOf(['reload'])),
    ...sharedKeys,
    source: required(reference('sources')),
  }),
  set: stepDecoder<SetStep>('set', {
    effect: required(oneOf(['set'])),
    ...sharedKeys,
    path: required(reference('app')),
    value: required(decodeJson),
  }),
  validate: stepDecoder<ValidateStep>('validate', {
    effect: required(oneOf(['validate'])),
    ...sharedKeys,
  }),
  formData: stepDecoder<FormDataStep>('formData', {
    effect: required(oneOf(['formData'])),
    ...sharedKeys,
    path: required(decodeString),
    value: required(decodeJson),
  }),
  formErrors: stepDecoder<FormErrorsStep>('formErrors', {
    effect: required(oneOf(['formErrors'])),
    ...sharedKeys,
    issues: required(
      oneTemplateOr(OBJECT_OR_TEMPLATE_EXPECTED, mapOf('issue', decodeIssueMessages)),
    ),
  }),
  formProp: stepDecoder<FormPropStep>('formProp', {
    effect: required(oneOf(['formProp'])),
    ...sharedKeys,
    uid: required(decodeString),
    prop: required(decodeString),
    value: required(decodeJson),
  }),
  toast: stepDecoder<ToastStep>('toast', {
    effect: required(oneOf(['toast'])),
    ...sharedKeys,
    level: required(oneOf(['info', 'success', 'warning', 'error'])),
    text: required(decodeString),
  }),
  openDialog: stepDecoder<OpenDialogStep>('openDialog', {
    effect: required(oneOf(['openDialog'])),
    ...sharedKeys,
    dialog: required(reference('dialogs')),
    context: optional(mapOf('context value', decodeJson)),
    data: optional(decodeFirstValues),
  }),
  closeDialog: stepDecoder<CloseDialogStep>('closeDialog', {
    effect: required(oneOf(['closeDialog'])),
    ...sharedKeys,
    result: optional(decodeJson),
  }),
  emit: stepDecoder<EmitStep>('emit', {
    effect: required(oneOf(['emit'])),
    ...sharedKeys,
    name: required(decodeString),
    context: optional(mapOf('context value', decodeJson)),
  }),
};

/**
 * Checks one step of a handler and the steps of its `onError` list.
 *
 * The effect decides the keys of the step. A step with no valid effect gets one issue, and
 * its other keys are not read.
 *
 * @param input - The value to check.
 * @param place - The place of the value.
 * @param context - The state of the call.
 * @returns The copy of the step, or `undefined` when it has an issue.
 */
export function decodeStep(
  input: unknown,
  place: Place,
  context: DecodeContext,
): HandlerStep | undefined {
  if (!isPlainObject(input)) {
    return rejectType(context, place, STEP_EXPECTED, input);
  }
  const writtenEffect = valueOfKey(input, 'effect');
  if (writtenEffect === undefined) {
    const hint = ` It is one of ${appEffectNames.map(quoteText).join(', ')}.`;
    reportMissingKey(context, place.pointer, 'effect', STEP_WITH_NO_EFFECT, hint);
    return undefined;
  }
  const effectPlace = {
    pointer: childPointer(place.pointer, 'effect'),
    name: `value of "effect" on ${STEP_WITH_NO_EFFECT}`,
  };
  const effect = decodeEffect(writtenEffect, effectPlace, context);
  return effect === undefined ? undefined : stepDecoders[effect](input, place, context);
}
