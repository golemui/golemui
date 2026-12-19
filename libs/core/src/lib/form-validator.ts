import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { I18nTranslator } from './i18n.js';

export type ValidatorFn<V> = (validator: V, localization?: I18nTranslator) => StandardSchemaV1;

/** The message of the error for a schema that gives a Promise. A form validates in one step. */
export const SYNCHRONOUS_VALIDATION_MESSAGE = 'Schema validation must be synchronous';

type SchemaSettlement = { rejected: false } | { rejected: true; reason: unknown };
const settlements = new WeakMap<object, Promise<SchemaSettlement>>();

/** The original async result associated with a synchronous-validation failure. */
export function schemaSettlementOf(thrown: unknown): Promise<SchemaSettlement> | undefined {
  return typeof thrown === 'object' && thrown !== null ? settlements.get(thrown) : undefined;
}

export function standardValidate<T extends StandardSchemaV1>(
  schema: T,
  input: StandardSchemaV1.InferInput<T>,
): StandardSchemaV1.InferOutput<T> {
  const result = schema['~standard'].validate(input);
  if ('then' in result && typeof result.then === 'function') {
    const error = new TypeError(SYNCHRONOUS_VALIDATION_MESSAGE);
    // Observe the original thenable before throwing, including when a nested adapter catches
    // the error. The settlement always fulfills, even if the caller discards the error.
    settlements.set(
      error,
      Promise.resolve(result).then(
        () => ({ rejected: false as const }),
        (reason: unknown) => ({ rejected: true as const, reason }),
      ),
    );
    throw error;
  }
  return result;
}

export function isStandardValidateSuccess<O>(
  result: StandardSchemaV1.Result<O>,
): result is StandardSchemaV1.SuccessResult<O> {
  return result.issues === undefined;
}
