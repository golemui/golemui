/**
 * The codes below 100 belong to core. The codes from 100 to 999 belong to a runtime that shows a
 * form as one part of a larger document, and a host uses a code from 1000.
 */
export const errorCodes = {
  calculateCurrentStateError: 10,
  calculateWidgetFlagsError: 11,
  calculateWidgetPropsError: 12,
  initializeParseError: 20,
  initializeUidCollisionError: 21,
  initializeUnknownError: 22,
  initializeMalformedFormShapeError: 23,
  initializeConfigError: 24,
  widgetCouldNotBeLoaded: 30,
  resolveStringInterpolationError: 40,
  expressionRejectedError: 50,
  computationTooLargeError: 51,
  valueTooLargeError: 52,
  validationError: 60,
};

/**
 * Reads the message of a caught value. Code outside core can throw a value that is not an `Error`.
 *
 * @param error - The caught value.
 * @returns The message of an `Error`, otherwise the value as a string.
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Gives a text for a value that the computation of a form threw. Code outside core, such as a
 * function of the host or a translator, can throw a value of any type.
 *
 * @param thrown - The thrown value.
 * @returns The `message` of an object that has a text there, otherwise the value as a string.
 *   It never throws.
 */
export function messageOfThrownValue(thrown: unknown): string {
  try {
    if (typeof thrown === 'object' && thrown !== null) {
      const { message } = thrown as { message?: unknown };
      if (typeof message === 'string') {
        return message;
      }
    }
    return String(thrown);
  } catch {
    // The read of `message` can throw, and an object without a prototype has no conversion to
    // a string.
    return 'A value that has no text';
  }
}
