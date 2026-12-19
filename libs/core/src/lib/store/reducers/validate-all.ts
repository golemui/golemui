import { type StandardSchemaV1 } from '@standard-schema/spec';
import { messageOfThrownValue } from '../../errors.js';
import {
  isStandardValidateSuccess,
  schemaSettlementOf,
  standardValidate,
  type ValidatorFn,
} from '../../form-validator.js';
import { type InputWidget, isInputWidget } from '../../form-widget.js';
import { type I18nTranslator } from '../../i18n.js';
import { withValidatorErrors } from '../../instances/errors-of-tree.js';
import { forEachInstance } from '../../instances/widget-instance.js';
import { type DotPath, type ValidationStatus } from '../../shared.js';
import { zipEvery } from '../../utils/array.js';
import { get } from '../../utils/object.js';
import { type State } from '../model.js';

/**
 * The validation message of an input whose validator threw. The user sees it at the field. The
 * cause is in the error of the widget and in the console, not in this text.
 */
export const VALIDATOR_FAILED_MESSAGE = 'This field cannot be validated';

/**
 * Validates the visible inputs. A validator that throws does not stop the validation: its input
 * gets the message {@link VALIDATOR_FAILED_MESSAGE} and an error with code 60 in the errors of
 * the widgets, and the other inputs are validated. Each validation runs every validator again,
 * so the error is gone when the validator works.
 *
 * @param validators - The factory that makes a schema from a widget validator.
 * @param localization - The translator of the validation messages.
 * @returns A function from the state to the state after validation.
 */
export const validateAll = (validators: ValidatorFn<any>, localization: I18nTranslator) => {
  const loggedRejections = new Map<DotPath, { message?: string }>();
  return (state: State): State => {
    const validations: State['validations'] = {};
    const validatorErrors: State['validatorErrors'] = {};
    // The failure of one input of a path is the result of that path, also when a later input of
    // the same path has a validator that works.
    const failedPaths = new Set<DotPath>();

    for (const input of computedInputsOf(state)) {
      const { path } = input;
      const hasEarlierFailure = failedPaths.has(path);
      let status: ValidationStatus = null;
      if (input.validator) {
        // The cause of before is read only for a validator that fails. A read for each input
        // costs time in a form with many inputs.
        try {
          const schema = validators(input.validator, localization);
          status = messagesOf(schema, get(state.data, path));
        } catch (thrown) {
          if (hasEarlierFailure) {
            continue;
          }
          const cause = messageOfThrownValue(thrown);
          failedPaths.add(path);
          validatorErrors[path] = cause;
          status = [VALIDATOR_FAILED_MESSAGE];
          // The error of the widget has no stack, and this can be a bug in the code of the app.
          // An error that stays is written one time, not at each validation.
          const sameCause = causeBeforeOf(state, path) === cause;
          if (!sameCause) {
            console.error(`[GolemUI] The validator of input "${path}" failed:`, thrown);
          }
          const settlement = schemaSettlementOf(thrown);
          if (settlement !== undefined) {
            const episode = (sameCause && loggedRejections.get(path)) || {};
            loggedRejections.set(path, episode);
            void settlement.then((result) => {
              if (!result.rejected) {
                return;
              }
              const message = messageOfThrownValue(result.reason);
              if (episode.message === message) {
                return;
              }
              episode.message = message;
              console.error(
                `[GolemUI] The validator of input "${path}" gave a Promise that was rejected:`,
                result.reason,
              );
            });
          } else {
            loggedRejections.delete(path);
          }
        }
      }
      if (!hasEarlierFailure) {
        validations[path] = withArrayOfBefore(status, state.validations[path]);
      }
    }

    for (const path of loggedRejections.keys()) {
      if (!failedPaths.has(path)) {
        loggedRejections.delete(path);
      }
    }
    const nextValidatorErrors = hasSameEntries(validatorErrors, state.validatorErrors)
      ? state.validatorErrors
      : validatorErrors;
    const hasValidatorError = failedPaths.size > 0 || Object.keys(state.validatorErrors).length > 0;
    return {
      ...state,
      validations,
      validatorErrors: nextValidatorErrors,
      // The errors of the widgets hold the errors of the validators. No computation of the values
      // follows some validations, so the validation writes them.
      instances: hasValidatorError
        ? withValidatorErrors(state.instances, nextValidatorErrors)
        : state.instances,
    };
  };
};

/** What the validator of the path threw in the validation before. `undefined` when it worked. */
function causeBeforeOf(state: State, path: DotPath): unknown {
  // `unknown`, because a path such as `toString` reads a function that every object has.
  return state.validatorErrors[path];
}

/**
 * The computed inputs, in the order of the document. When two inputs have one path, the last one
 * gives the result of that path unless a validator throws.
 */
function computedInputsOf(state: State): InputWidget<unknown, string>[] {
  const inputs: InputWidget<unknown, string>[] = [];
  forEachInstance(state.instances.root, ({ calculated }) => {
    if (calculated !== undefined && isInputWidget(calculated.current)) {
      inputs.push(calculated.current);
    }
  });
  return inputs;
}

/**
 * @param schema - The schema of the validator of one input.
 * @param value - The value of the input.
 * @returns The messages of the issues of the value, or `null` for a valid value.
 * @throws What the schema throws, and a `TypeError` for a schema that gives a Promise.
 */
function messagesOf(schema: StandardSchemaV1<unknown>, value: unknown): ValidationStatus {
  const result = standardValidate(schema, value) as StandardSchemaV1.Result<unknown>;
  return isStandardValidateSuccess(result) ? null : result.issues.map((issue) => issue.message);
}

/**
 * @returns The array of before when it has the same messages, so that a reader that compares
 *   with `===` sees no change. Otherwise `status`.
 */
function withArrayOfBefore(
  status: ValidationStatus,
  before: ValidationStatus | undefined,
): ValidationStatus {
  if (
    Array.isArray(status) &&
    Array.isArray(before) &&
    zipEvery(status, before, (message, messageBefore) => message === messageBefore)
  ) {
    return before;
  }
  return status;
}

function hasSameEntries(
  record: Readonly<Record<DotPath, string>>,
  other: Readonly<Record<DotPath, string>>,
): boolean {
  const paths = Object.keys(record);
  return (
    paths.length === Object.keys(other).length &&
    paths.every((path) => record[path] === other[path])
  );
}
