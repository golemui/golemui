import type { AppEffectName, HandlerStep } from '../../../format/handler-steps.js';
import { formData, formErrors, formProp, validate } from './form-effects.js';
import { emit, toast } from './message-effects.js';
import { closeDialog, navigate, openDialog } from './open-effects.js';
import { reload, request } from './request-effects.js';
import { set } from './set-effect.js';
import type { Effect, StepEnd, StepWork } from './step-work.js';

const EFFECTS: { readonly [Name in AppEffectName]: Effect<Name> } = {
  navigate,
  request,
  reload,
  set,
  validate,
  formData,
  formErrors,
  formProp,
  toast,
  openDialog,
  closeDialog,
  emit,
};

/**
 * Does the work of one step.
 *
 * @param step - The step of the document.
 * @param work - What the step gets.
 * @returns How the step ended. Only an effect that waits gives a promise.
 * @throws StepFailure for a step that fails.
 */
export function runEffect<Name extends AppEffectName>(
  step: Extract<HandlerStep, { effect: Name }>,
  work: StepWork,
): StepEnd | Promise<StepEnd> {
  const effect: Effect<Name> = EFFECTS[step.effect as Name];
  return effect(step, work);
}
