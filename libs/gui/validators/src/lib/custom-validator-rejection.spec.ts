import { FormContext } from '@golemui/core';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initValidators } from './validators';

describe('a custom rule that returns a Promise', () => {
  afterEach(() => vi.restoreAllMocks());

  it('preserves the Standard Schema metadata and the synchronous result of a working custom rule', () => {
    const validators = initValidators({
      check: () => ({
        '~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
      }),
    });
    const schema = validators({ type: 'custom', required: true, check: true })['~standard'];
    expect(schema.version).toBe(1);
    expect(schema.vendor).toBe('zod');
    expect(schema.validate('valid')).toEqual({ value: 'valid' });
  });

  it.each(['same', 'other'])('handles the original rejection from the %s realm', async (realm) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reasons: Error[] = [];
    const reject =
      realm === 'other'
        ? (runInNewContext('(reason) => Promise.reject(reason)') as (
            reason: Error,
          ) => Promise<never>)
        : (reason: Error) => Promise.reject(reason);
    const check = vi.fn((value: unknown) => {
      if (value === 'valid') {
        return { value };
      }
      if (value === 'pending') {
        return Promise.resolve({ value });
      }
      const reason = new Error(String(value));
      reasons.push(reason);
      return reject(reason);
    });
    const validators = initValidators({
      check: (): StandardSchemaV1 => ({
        '~standard': { version: 1, vendor: 'test', validate: check },
      }),
    });
    const context = new FormContext<unknown>();
    context.initialize({}, [], validators, 'eager', {}, undefined, {});
    context.store.dispatch({
      type: 'INITIALIZE',
      payload: {
        formName: 'form',
        formDef: {
          form: [
            {
              uid: 'code',
              kind: 'input',
              type: 'textinput',
              path: 'code',
              validator: { type: 'custom', required: true, check: true },
            },
          ],
        },
      },
    });
    const validate = async (value: string) => {
      context.store.dispatch({ type: 'SET_DATA', payload: { data: { code: value } } });
      context.store.dispatch({ type: 'VALIDATE_ALL' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      return context.store.getState();
    };
    const pending = await validate('pending');
    expect(pending.instances.errors['code']).toMatchObject({ code: 60, field: 'validator' });
    const failed = await validate('first rejection');
    await validate('first rejection');
    await validate('different rejection');
    expect(failed.formHealth).toEqual({ status: 'ok' });
    expect(failed.isFormValid).toBe(false);
    expect(failed.validations['code']).toEqual(['This field cannot be validated']);
    const recovered = await validate('valid');
    expect(recovered.isFormValid).toBe(true);
    await validate('first rejection');
    expect(check).toHaveBeenCalledTimes(6);
    const loggedReasons = consoleError.mock.calls.filter(([line]) =>
      String(line).includes('was rejected:'),
    );
    expect(loggedReasons).toHaveLength(3);
    expect(loggedReasons[0][1]).toBe(reasons[0]);
    expect(loggedReasons[1][1]).toBe(reasons[2]);
    expect(loggedReasons[2][1]).toBe(reasons[3]);
  });
});
