import { describe, expect, it } from 'vitest';
import { errorCodes, messageOfThrownValue } from './errors';

describe('errorCodes', () => {
  // errorCodes is public and the bindings set code 30, so a changed number is a breaking change.
  it('keeps the number of every error code', () => {
    expect(errorCodes).toEqual({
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
    });
  });
});

describe('messageOfThrownValue', () => {
  it('gives the message of an Error', () => {
    expect(messageOfThrownValue(new TypeError('no name'))).toBe('no name');
  });

  it('gives the message of an object that is no Error', () => {
    expect(messageOfThrownValue({ code: 77, message: 'no stock' })).toBe('no stock');
  });

  it.each([
    ['a text', 'boom', 'boom'],
    ['a number', 42, '42'],
    ['null', null, 'null'],
    ['undefined', undefined, 'undefined'],
    ['an object whose message is no text', { message: 42 }, '[object Object]'],
  ])('gives %s as a text', (_name, thrown, expected) => {
    expect(messageOfThrownValue(thrown)).toBe(expected);
  });

  it('gives a fixed text for an object that has no conversion to a text', () => {
    expect(messageOfThrownValue(Object.create(null))).toBe('A value that has no text');
  });

  it('gives a fixed text when the read of the message throws', () => {
    const thrown = {
      get message(): string {
        throw new Error('no read');
      },
    };

    expect(messageOfThrownValue(thrown)).toBe('A value that has no text');
  });
});
