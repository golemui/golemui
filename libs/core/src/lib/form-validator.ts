import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { I18nTranslator } from './i18n';

export type ValidatorFn<V> = (validator: V, localization?: I18nTranslator) => StandardSchemaV1;

/** The message of the error for a schema that gives a Promise. A form validates in one step. */
export const SYNCHRONOUS_VALIDATION_MESSAGE = 'Schema validation must be synchronous';

export function standardValidate<T extends StandardSchemaV1>(
  schema: T,
  input: StandardSchemaV1.InferInput<T>,
): StandardSchemaV1.InferOutput<T> {
  const result = schema['~standard'].validate(input);
  if (result instanceof Promise) {
    throw new TypeError(SYNCHRONOUS_VALIDATION_MESSAGE);
  }
  return result;
}

export function isStandardValidateSuccess<O>(
  result: StandardSchemaV1.Result<O>,
): result is StandardSchemaV1.SuccessResult<O> {
  return result.issues === undefined;
}
