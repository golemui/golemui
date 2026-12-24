import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rejectionOf } from './rejection.js';

describe('rejectionOf', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the message, the texts of the inputs and the code, and nothing else', () => {
    const reason = Object.assign(new Error('Not saved'), {
      fields: { name: 'Taken' },
      code: 'conflict',
      token: 'secret',
      response: { body: 'secret' },
    });

    expect(rejectionOf(reason)).toEqual({
      error: { message: 'Not saved', fields: { name: 'Taken' }, code: 'conflict' },
      hasWrongFields: false,
    });
  });

  it('joins a list of texts for one input', () => {
    const { error } = rejectionOf({ message: 'No', fields: { name: ['Too short.', 'Taken.'] } });

    expect(error.fields).toEqual({ name: 'Too short. Taken.' });
  });

  it.each([undefined, null, 'a text', 7, {}, { message: '' }, { message: ' ' }, { message: {} }])(
    'has a fixed message for the reason %j',
    (reason) => {
      expect(rejectionOf(reason)).toEqual({
        error: { message: 'The request failed.' },
        hasWrongFields: false,
      });
    },
  );

  it.each([404, '', null, { a: 1 }])('leaves out the code %j', (code) => {
    expect(rejectionOf({ message: 'No', code }).error).toEqual({ message: 'No' });
  });

  it.each([
    [{ name: 'Taken', age: 7 }, { name: 'Taken' }],
    [{ name: 'Taken', age: ['Too low', {}] }, { name: 'Taken' }],
    [{ age: [] }, undefined],
    [{ age: '' }, undefined],
    [[{ field: 'age', message: 'Too low' }], undefined],
    ['Too low', undefined],
  ])('says that a part of the fields %j is no message', (fields, expected) => {
    const { error, hasWrongFields } = rejectionOf({ message: 'No', fields });

    expect(hasWrongFields).toBe(true);
    expect(error.fields).toEqual(expected);
  });

  it('accepts a key with no value, because a host can write a key for each input', () => {
    const fields = { name: 'Taken', phone: undefined, age: null };

    expect(rejectionOf({ message: 'No', fields })).toEqual({
      error: { message: 'No', fields: { name: 'Taken' } },
      hasWrongFields: false,
    });
  });

  it.each([undefined, null, {}])('reads the fields %j as no fields', (fields) => {
    expect(rejectionOf({ message: 'No', fields })).toEqual({
      error: { message: 'No' },
      hasWrongFields: false,
    });
  });

  it('keeps an input with the name `__proto__` as an own key', () => {
    const { error } = rejectionOf(JSON.parse('{"message":"No","fields":{"__proto__":"Taken"}}'));

    expect(Object.entries(error.fields ?? {})).toEqual([['__proto__', 'Taken']]);
  });

  it('does not throw for an error whose key throws', () => {
    const fault = new Error('no access');
    const reason = {
      get message() {
        throw fault;
      },
    };

    expect(rejectionOf(reason)).toEqual({
      error: { message: 'The request failed.' },
      hasWrongFields: false,
    });
    expect(console.error).toHaveBeenCalledWith(fault);
  });
});
