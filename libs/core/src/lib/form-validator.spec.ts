import { type StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';
import { isStandardValidateSuccess, schemaSettlementOf, standardValidate } from './form-validator';

const requiredSchema: StandardSchemaV1<unknown> = {
  '~standard': {
    version: 1,
    vendor: 'form-validator-spec',
    validate: (value) => (value === '' ? { issues: [{ message: 'required' }] } : { value }),
  },
};

const asyncSchema: StandardSchemaV1<unknown> = {
  '~standard': {
    version: 1,
    vendor: 'form-validator-spec',
    validate: async (value) => ({ value }),
  },
};

describe('standardValidate', () => {
  it('accepts a synchronous schema result with a non-callable then property', () => {
    const result = { value: 'valid', then: 'metadata' };
    const schema = { '~standard': { ...requiredSchema['~standard'], validate: () => result } };
    expect(standardValidate(schema, 'valid')).toBe(result);
  });

  it('preserves the original reason from a thenable whose then method returns nothing', async () => {
    const reason = new Error('Rejected by the rule');
    const thenable = {
      then(_resolve: unknown, reject: (error: Error) => void) {
        reject(reason);
      },
    };
    // A JS validator can return a thenable without the other methods of a native Promise.
    const schema = {
      '~standard': {
        ...requiredSchema['~standard'],
        validate: () => thenable as unknown as Promise<StandardSchemaV1.Result<unknown>>,
      },
    };
    function settlementOf(schema: StandardSchemaV1) {
      try {
        standardValidate(schema, 'value');
      } catch (error) {
        expect(error).toBeInstanceOf(TypeError);
        return schemaSettlementOf(error);
      }
      throw new Error('Expected the validator to report a synchronous-validation failure');
    }
    expect(await settlementOf(schema)).toEqual({ rejected: true, reason });
    expect(await settlementOf(asyncSchema)).toEqual({ rejected: false });
  });

  it('returns the result of a synchronous schema', () => {
    // The return type is the schema output, so the result is cast as `validateAll` does.
    const success = standardValidate(requiredSchema, 'Joan') as StandardSchemaV1.Result<unknown>;
    const failure = standardValidate(requiredSchema, '') as StandardSchemaV1.Result<unknown>;

    expect(success).toEqual({ value: 'Joan' });
    expect(isStandardValidateSuccess(success)).toBe(true);
    expect(failure).toEqual({ issues: [{ message: 'required' }] });
    expect(isStandardValidateSuccess(failure)).toBe(false);
  });

  it('throws a TypeError for a schema that validates asynchronously', () => {
    expect(() => standardValidate(asyncSchema, 'Joan')).toThrow(TypeError);
    expect(() => standardValidate(asyncSchema, 'Joan')).toThrow(
      'Schema validation must be synchronous',
    );
  });
});
